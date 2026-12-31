import * as T from 'three';
import {fitted} from './boats.js';
import {contactGroup} from './water-contacts.js';
import {spacing} from './motor-rack.js';
import {hullSections} from './hull.js';
import {clamp,mix,randomSeed} from './math.js';
import {atMarina,quayAngle} from './shore/marina.js';
import {pilingGrowth,shellDetail} from './shore/piling-growth.js';
import {box,mesh,rod,pipe,surface,finish,batch,paint,ditherFade} from './shapes.js';
import {rust,cable,yellow,white,wood,red,trawler,windowPane} from './shore/marine-gear.js';
import {height,spans,rampRise,wreckRail,sparJoint,towAside,towBehind} from './jumps.js';

// Project the same shell bed in metres onto the *resting* model. Ordinary
// hull UVs would put the high-water line sideways on the capsized boat.
let crust;
function colony(){
  const map=paint(512,128,(c,w,h)=>{
    const rand=randomSeed(814);
    const disk=(x,y,r,color)=>{
      c.fillStyle=color;
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    };
    for(let x=0;x<w;x++){
      const edge=44+10*Math.sin(.049*x)+5*Math.cos(.11*x)+rand()*11;
      c.fillStyle=rand()>.4?'#49503a':'#554937';
      c.fillRect(x,edge,1,h-edge);
      for(let j=0;j<32;j++){
        c.fillStyle=rand()<.5?'#c7b07677':'#161b17a9';
        c.fillRect(x,edge-11+rand()*85,1,rand()*5);
      }
    }
    // A dark skirt, a chalk rim catching the sun and a recessed aperture.
    // Leave stretches of bare weed between the clumps.
    for(let i=0;i<24;i++){
      const u=rand()*w,v=48+rand()*50;
      for(let k=0;k<11;k++){
        const x=u+(rand()-.5)*39,y=v+(rand()-.5)*23,r=1.1+rand()*2.7;
        disk(x,y,r*1.22,'#302f24');
        disk(x,y-.31*r,r,rand()>.5?'#cabda0':'#968d76');
        disk(x-.15*r,y-.5*r,.7*r,'#e7dabc');
        disk(x-.1*r,y-.43*r,.42*r,'#514732');
      }
    }
  });
  map.wrapS=T.RepeatWrapping;
  return finish(0xffffff,.93,0,{map,alphaTest:.5,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
}

function tideWear(group){
  const positions=[],uv=[],a=new T.Vector3(),b=a.clone(),c=a.clone(),normal=a.clone(),edge=a.clone();
  group.updateMatrixWorld(true);
  group.traverse(o=>{
    if(!o.isMesh||o.material.transparent)return;
    const {index,attributes:{position}}=o.geometry;
    const read=(p,i)=>p.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(o.matrixWorld);
    for(let i=0;i<(index?.count??position.count);i+=3){
      read(a,i);read(b,i+1);read(c,i+2);
      if(Math.min(a.y,b.y,c.y)>.44||Math.max(a.y,b.y,c.y)<-.24)continue;
      normal.subVectors(b,a).cross(edge.subVectors(c,a));
      if(normal.lengthSq()<.0004)continue;
      normal.normalize();
      const side=Math.abs(normal.x)>Math.abs(normal.z);
      // Keep a little separation at grazing angles. Ignore flat decks
      // where a vertical projection would smear shells into stripes.
      const incline=Math.hypot(normal.x,normal.z);
      if(incline<.32)continue;
      for(const p of [a,b,c]){
        positions.push(p.x+.006*normal.x,p.y+.006*normal.y,p.z+.006*normal.z);
        uv.push((side?p.z:p.x)/4,.454+p.y/incline);
      }
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  const skin=mesh(group,g,crust??=colony());
  skin.name='Waterline barnacles';
  skin.castShadow=false;
  ditherFade(skin,60,88);
}

// Salt scuffs run with the water. Zinc also streaks from rusty fasteners.
function weatherMap(tin=false){
  return paint(256,256,(c,w,h)=>{
    const rand=randomSeed(tin?216:521);
    c.fillStyle='#f3f0e7';c.fillRect(0,0,w,h);
    for(let i=0;i<1800;i++){
      c.fillStyle=i%4?'#65573b0c':'#ffffff72';
      c.fillRect(rand()*w,rand()*h,rand()*3+.3,rand()**3*28+.4);
    }
    if(tin)for(let i=0;i<55;i++){
      const x=rand()*w,y=rand()*h,r=1+rand()**3*11;
      for(let j=0;j<24;j++){
        c.fillStyle=j%4?'#89421c28':'#b45a2273';
        c.fillRect(x+rand()*r,y+rand()*3,1+rand()*3,rand()**3*41+.52);
      }
    }
  });
}

// Local +Z is the direction the player comes from. There is no separate
// launch mesh. The keel runs on the hull, hatch, tin, chutes or fabric.
const sides=[-1,1];
const steel=finish(0x65716c,.6,.43),zinc=finish(0x9ba6a4,.38,.4);
const plank=finish(0x93806a),fresh=finish(0xc49866),tar=finish(0x393c35);
const enamel=finish(0xede6ce,.36),pool=finish(0x5dabb4,.32),blue=finish(0x255978,.36);
const vinyl=finish(0xd2733a,.43),cork=finish(0xe67732);

function tire(g,x,y,z){
  mesh(g,new T.TorusGeometry(.42,.14,6,16),cable,x,y,z).rotation.y=Math.PI/2;
  for(const t of sides)rod(g,cable,[x,y+.38,z+t*.21],[x,y+.95,z+t*.33],.026);
}

// The scuff runs along the grain of the actual starboard strakes. Each
// plank loses paint for a different length, with blue still in the seams.
function strippedHull(){
  const map=paint(1024,256,(c,w,h)=>{
    const rand=randomSeed(2741);
    c.fillStyle='#17435a';c.fillRect(0,0,w,h);
    for(let i=0;i<21;i++){
      const y=i*12.2,edge=Math.abs(i-6);
      const start=243+rand()*84+edge*9,end=913-rand()*88;
      c.fillStyle=i>12?'#142e40':'#24596c';
      c.fillRect(0,y,w,11.4);
      if(i<=12){
        c.fillStyle=['#c69e70','#deb98b','#cdaa83','#b9976d'][i%4];
        c.fillRect(start,y,end-start,11.4);
        for(let j=0;j<65;j++){
          const x=start+rand()*(end-start);
          c.fillStyle=j%3?'#67401d38':'#ffefd279';
          c.fillRect(x,y+rand()*11,rand()**2*100,.35+rand()*.8);
        }
        for(let j=0;j<31;j++){
          const x=j%2?start+rand()*60:end-rand()*106;
          c.fillStyle='#214f60b5';
          c.fillRect(x,y+rand()*11,-22+rand()*45,.42+rand());
        }
        for(let j=0;j<18;j++){
          c.fillStyle=j%3?'#225264b0':'#68513979';
          c.fillRect(start+rand()*(end-start),y+(j%2?10:0),rand()**2*65,.5+rand()*1.6);
        }
        for(let x=348;x<end;x+=68){
          c.fillStyle='#543e2c';c.fillRect(x,y+2,1.5,1.6);c.fillRect(x,y+8,1.5,1.6);
        }
      }
      c.fillStyle='#1a292c';c.fillRect(0,y,w,1);
      c.fillStyle='#ffffff44';c.fillRect(0,y+1,w,.64);
    }
  });
  return finish(0xffffff,.76,0,{map,bumpMap:map,bumpScale:.032,side:T.DoubleSide});
}

// A snapped mast on the sheer and one lattice boom on the chine. The
// broken ends spread apart below the water. Keep the lashings outboard.
function fallenSpars(g){
  const run=spans.wreck.run,map=weatherMap(true);
  const spar=finish(0xf4ebcc,.61,.13,{map,bumpMap:map,bumpScale:.019});
  const point=(s,z,out=0)=>{
    const u=1-z/run,x=s*(wreckRail(u)+out);
    return [x,height*u-.104*x+.106,z];
  };
  for(const s of sides){
    const m=s<0?spar:rust,r=s<0?.171:.129;
    for(const [a,b] of [[-.33,sparJoint],[sparJoint,18.4]]){
      rod(g,m,point(s,a),point(s,b),r,r-.016,12);
      if(s<0)continue;
      const outer=z=>{
        const p=point(s,z,.08+.036*z);
        p[1]-=.09+.039*z;
        return p;
      };
      rod(g,rust,outer(a),outer(b),.087,.086,9);
      for(let i=0;i<7;i++){
        const z=a+(b-a)*i/7;
        rod(g,rust,point(s,z),outer(z+(b-a)/7),.042,.042,6);
        rod(g,rust,outer(z),point(s,z+(b-a)/7),.033,.033,6);
      }
    }
    for(const z of [.08,4.36,8.98,13.47]){
      rod(g,steel,point(s,z-.13),point(s,z+.13),r+.034,r+.034,10);
      for(const d of [-.19,.19])rod(g,tar,point(s,z+d),point(s,z+d+.045),r+.039,r+.039,10);
    }
    const [x,y,z]=point(s,sparJoint);
    pipe(g,cable,[[x,y,z],[x+s*.44,y-.25,z+.45],[x+s*.9,.16,z+.78],[x+s*1.16,-.2,z+1.1]],.046,9);
  }
}

// Roll a full shrimp trawler onto her port side. Register the starboard
// planking at the forward shoulder with the takeoff point. The stern,
// other outrigger and most of the deck lie below the waterline.
function wreck(g,floating){
  const boat=new T.Group();
  trawler(boat,false,undefined,strippedHull());
  batch(boat);
  boat.scale.setScalar(1.8);
  boat.rotation.set(Math.atan2(height,spans.wreck.run),0,1.77);
  boat.position.set(2.27,.55,-3.4).multiplyScalar(-boat.scale.x).applyQuaternion(boat.quaternion);
  boat.position.y+=height;
  g.add(boat);
  fallenSpars(g);
  if(!floating)stringCorks(g);
}

const interval=.62;
function stringCorks(g,pale=white){
  const line=[];
  for(let i=0;i<17;i++){
    const p=[-4.1-i*interval,.09+.05*Math.cos(i*1.4),10+1.1*Math.sin(i*.41)+i*.37];
    line.push(p);
    mesh(g,new T.SphereGeometry(.135,7,5),i%4?cork:pale,...p).scale.y=1.45;
  }
  pipe(g,cable,line,.023,22);
  return line;
}

// One moving mesh for the whole string. Keep each cork rigid and bend
// only the cord between them. The wreck itself rolls about a different
// point, so take its heave and heel back out of each sampled height.
function floatingCorks(g,submit){
  const bundle=new T.Group(),line=stringCorks(bundle,finish(white.color,white.roughness));
  bundle.name='Wreck cork line';
  g.add(batch(bundle,{palette:true}));
  const position=bundle.children[0].geometry.attributes.position;
  position.setUsage(T.DynamicDrawUsage);
  const rise=new Float32Array(line.length),rest=new Float32Array(position.count);
  const from=new Uint8Array(position.count),blend=new Float32Array(position.count);
  for(let i=0;i<position.count;i++){
    const u=clamp((line[0][0]-position.getX(i))/interval,0,line.length-1);
    from[i]=Math.min(Math.floor(u),line.length-2);
    blend[i]=T.MathUtils.smoothstep(u-from[i],.23,.77);
    rest[i]=position.getY(i);
  }
  return (levelAt,distance)=>{
    g.updateMatrix();
    const m=g.matrix.elements,weight=1-T.MathUtils.smoothstep(distance,48,88);
    for(let i=0;i<line.length;i++){
      const [x,y,z]=line[i];
      const east=m[0]*x+m[8]*z+m[12],south=m[2]*x+m[10]*z+m[14];
      const center=levelAt(east,south)+.045;
      rise[i]=weight*((center-m[1]*x-m[9]*z-m[13])/m[5]-y);
      submit(east,south,.13,.61);
    }
    for(let i=0;i<position.count;i++){
      const j=from[i];
      position.setY(i,rest[i]+mix(rise[j],rise[j+1],blend[i]));
    }
    position.needsUpdate=true;
  };
}

// The dredger's spoil scow has a dropped end gate. Recess the steel
// stiffeners between worn oak planks, with the winch on just one side.
function scow(g){
  const {beam,run}=spans.gate,edge=beam/2;
  const rake=Math.atan2(height,run),span=Math.hypot(height,run);
  const plate=(m,x,w,h,y)=>box(g,m,x,height/2+y,run/2,w,h,span).rotation.x=rake;
  plate(rust,0,beam,.23,-.23);
  for(let i=0;i<32;i++){
    const w=beam/32;
    plate(i%9===2?plank:i%7===0?tar:wood,(i-15.5)*w,w-.006,.136,-.058);
  }
  for(let i=-3;i<=3;i++)plate(steel,i*1.67,.12,.09,.005);
  box(g,rust,0,-.14,.48,beam+2,1.81,6.4);
  box(g,tar,0,.77,.48,beam+2.1,.17,6.44);
  for(const s of sides){
    const x=s*(edge+.5);
    box(g,rust,x,.04,6.6,1.04,1.34,9.1);
    box(g,steel,x,.76,6.6,1.06,.13,9.17);
    for(const z of [-1.9,1,4.2,7.4,10])tire(g,s*(edge+1.09),.08,z);
    rod(g,steel,[x,.8,-1],[x,4.05,-1],.138);
    rod(g,yellow,[x,.8,2.1],[x,3.96,-1],.097);
    rod(g,steel,[x,3.95,-1],[s*edge,.16,run-.31],.037);
    rod(g,rust,[x,3.05,0],[s*2.9,3.05,0],.18);
    for(const z of [-1.93,3,8.6])rod(g,tar,[x,.8,z],[x,1.18,z],.115);
    for(let i=0;i<5;i++)box(g,rust,x,1.21,.61+i*1.98,.19,.86,.24);
    for(const y of [1.48,1.64])rod(g,rust,[x,y,.58],[x,y,8.61],.043);
    for(const z of [-1.91,-1.57])rod(g,cable,[s*2.24,.8,z],[s*2.24,1.21,z],.123);
  }
  // Riveted crossbars at the hinges. The drain hose,
  // pump and spare pipe are lashed down along the starboard catwalk.
  for(const z of [.18,.49,3.6,7.1,10.6])
    box(g,steel,0,height*(1-z/run)+.03,z,beam,.068,.13).rotation.x=rake;
  for(const z of [.18,3.6,7.1,10.6])for(let i=-6;i<=6;i++)
    rod(g,tar,[i*.71,height*(1-z/run)+.05,z],[i*.71,height*(1-z/run)+.093,z],.046,.046,6);
  const pump=new T.Group();
  box(pump,rust,5.64,.06,2.4,1.46,1.58,10.18);
  box(pump,steel,5.64,.91,2.4,1.52,.14,10.28);
  box(pump,yellow,5.58,1.66,.15,1.31,1.32,2.73);
  for(let i=0;i<8;i++)box(pump,tar,6.25,1.66,-.64+.14*i,.045,.82,.08);
  rod(pump,steel,[5.9,2.32,-.7],[5.9,3.43,-.7],.094);
  rod(pump,cable,[5.9,3.4,-.7],[5.9,3.54,-.98],.102);
  for(const z of [2.5,6.3])box(pump,wood,5.62,1.11,z,1.5,.26,.22);
  for(const [x,y] of [[5.3,1.53],[5.96,1.53],[5.62,2.06]]){
    rod(pump,rust,[x,y,1.73],[x,y,7.19],.313,.313,12);
    for(const z of [1.73,7.19])rod(pump,steel,[x,y,z-.043],[x,y,z+.043],.36,.36,12);
    rod(pump,tar,[x,y,7.22],[x,y,7.24],.273,.273,12);
  }
  for(const z of [2.51,6.29])pipe(pump,cable,[[4.96,1,z],[5,1.78,z],[5.62,2.4,z],[6.27,1.82,z],[6.36,1,z]],.045,9);
  for(let i=0;i<16;i++)rod(pump,cable,[4.56,1.33,4+i*.074],[4.56,1.33,4.06+i*.074],.33,.33,12);
  for(const z of [3.94,5.22])rod(pump,yellow,[4.56,1.33,z],[4.56,1.33,z+.08],.46,.46,16);
  for(const z of [3.9,5.36])box(pump,rust,4.56,1.09,z,.71,.76,.12);
  pump.position.x=edge-4;
  g.add(batch(pump,{palette:true}));
}

function piling(g,x,z,h){
  rod(g,wood,[x,-1.24,z],[x,h,z],.153,.128,9);
  rod(g,tar,[x,-.27,z],[x,.41,z],.163,.155,9);
  rod(g,plank,[x,h,z],[x,h+.026,z],.129,.129,9);
}

// One roof plane has slipped off its seaward posts. An intact ridge,
// a short back slope and an unsheeted bay still stand over the slip.
function roof(g){
  const {run,beam}=spans.roof,edge=beam/2;
  const rake=Math.atan2(height,run),span=Math.hypot(height,run);
  const map=weatherMap(true),tin=finish(0xb9bfbd,.54,.33,{map,bumpMap:map,bumpScale:.045});
  const sheet=(m,x,w,y,cut=0)=>{
    const panel=box(g,m,x,height/2+y+cut*Math.sin(rake)/2,run/2-cut*Math.cos(rake)/2,w,.056,span-cut);
    panel.rotation.x=rake;
    return panel;
  };
  for(let i=0;i<10;i++){
    const x=(i-4.5)*beam/10;
    const cut=i===0?2.26:i===9?1.15:0;
    const panel=sheet(i===1||i===8?steel:tin,x,beam/10,-.03,cut);
    // Each sheet takes a different strip of the oxidized zinc.
    const uv=panel.geometry.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setX(j,(uv.getX(j)+i)/10);
    for(const d of [-.34,-.15,.04,.23])sheet(zinc,x+d,.042,.017,cut);
  }
  for(const x of [-edge,0,edge,edge+3.2]){
    for(const z of [0,-4.4])piling(g,x,z,z?1.64:2.87);
    rod(g,wood,[x,1.32,0],[x,2.74,-1.23],.092,.092,4);
    rod(g,wood,[x,1.41,-4.4],[x,2.92,0],.12,.12,4);
    box(g,fresh,x,height/2-.17,run/2,.14,.23,span).rotation.x=rake;
  }
  for(const z of [0,2.05,4.1,6.15,8.2,10.25])
    box(g,wood,1.6,height*(1-z/run)-.315,z,beam+3.6,.16,.21);
  for(let i=0;i<14;i++){
    const x=-edge+i*.83;
    rod(g,fresh,[x,3.01,0],[x,1.42,-4.9],.093,.093,4);
  }
  for(let i=0;i<6;i++)box(g,plank,-edge+.42+i*.83,2.31,-2.45,.826,.087,5.18).rotation.x=-.314;
  for(let i=0;i<56;i++)box(g,i%7?plank:wood,6.14,.78,-4.8+i*.25,1.9,.13,.242);
  for(const x of [5.45,6.88])box(g,wood,x,.56,2.1,.17,.31,14.04);
  // Beside the broken run, an upright gable makes the missing
  // sheets and the drop from the ridge into the creek visible.
  for(const z of [-4.4,0,4.4,8.8]){
    for(const x of [4.63,7.06]){
      piling(g,x,z,3.23);
      rod(g,wood,[x,2.23,z],[5.84,3.22,z],.083,.083,4);
      rod(g,fresh,[x,3.22,z],[5.84,4.24,z],.097,.097,4);
    }
    box(g,fresh,5.84,3.22,z,2.73,.176,.16);
    rod(g,wood,[5.84,3.24,z],[5.84,4.24,z],.087,.087,4);
  }
  for(const x of [4.63,7.06])box(g,fresh,x,3.14,2.2,.184,.23,13.88);
  box(g,wood,5.84,4.23,2.2,.147,.152,13.88);
  for(let i=0;i<16;i++){
    const z=-4.51+i*.86;
    for(const s of sides){
      rod(g,fresh,[5.84,4.22,z],[5.84+1.51*s,2.97,z],.065,.065,4);
      if(i<(s<0?7:12))box(g,i%5?zinc:steel,5.84+.79*s,3.69,z,2.12,.09,.854).rotation.z=-s*.69;
    }
  }
  for(const x of [-edge-.42,edge+.11]){
    piling(g,x,8.14,1.64);
    rod(g,wood,[x,.78,8.14],[Math.sign(x)*edge,1.21,5.93],.083,.083,4);
  }
  for(const x of [5.46,6.04])rod(g,zinc,[x,.81,1.22],[x,3.61,-.22],.047);
  for(let i=0;i<10;i++)rod(g,zinc,[5.46,1+i*.27,1.12-i*.139],[6.04,1+i*.27,1.12-i*.139],.033);
  for(let i=0;i<5;i++)box(g,fresh,6.35,.92+i*.094,5.53,.3,.09,4.12).rotation.y=.014*i;
  rod(g,white,[5.76,.86,3.1],[5.76,1.32,3.1],.17,.2,14);
  rod(g,red,[5.76,1,3.1],[5.76,1.16,3.1],.193,.2,14);
}

// A weathered swim float with a boarding ladder and life ring.
function float(g,x,z){
  for(const s of sides){
    for(const d of [-1.75,0,1.75])
      rod(g,blue,[x+s*1.11,.04,z+d-.81],[x+s*1.11,.04,z+d+.81],.39,.39,12);
    box(g,wood,x+s*1.48,.4,z,.18,.32,5.38);
  }
  for(let i=0;i<26;i++)box(g,i%6?plank:wood,x,.602,z+(i-12.5)*.21,3.31,.1,.2);
  for(const dx of [-.38,.38])pipe(g,zinc,[[x+dx,.65,z+2.12],[x+dx,1.21,z+2.17],
    [x+dx,1.24,z+2.83],[x+dx,-.61,z+2.95]],.043,12);
  for(let i=0;i<4;i++)rod(g,zinc,[x-.38,.66-i*.3,z+2.95],[x+.38,.66-i*.3,z+2.95],.035);
  for(const d of [-2.4,0,2.4])rod(g,wood,[x+1.47,.61,z+d],[x+1.47,1.69,z+d],.066);
  rod(g,wood,[x+1.47,1.66,z-2.52],[x+1.47,1.66,z+2.52],.075);
  mesh(g,new T.TorusGeometry(.369,.092,6,24),red,x+1.47,1.21,z+2.51);
  for(let i=0;i<4;i++)mesh(g,new T.TorusGeometry(.369,.098,5,3,.28),white,x+1.47,1.21,z+2.51).rotation.z=i*1.571+.65;
}

function slides(g){
  const {run,beam}=spans.slides;
  float(g,beam/2+1.44,-.55);
  for(const s of sides){
    const x=s*beam/4,m=s<0?pool:enamel;
    // Moulded half pipes. The inside edges meet in a low rolled seam.
    const rows=[],rim=[],divider=[];
    for(let i=0;i<=32;i++){
      const u=i/32,z=(1-u)*run,y=rampRise('slides',u,x);
      const w=beam/4+.33*(1-u)**6,h=.57*(1-(1-u)**5);
      const row=[[-beam/4,h*.58],[-1.24,h*.56],[-1.12,h*.21],[-.92,.028],[-.55,0],[.51,0],
        [.76*w,.04],[w-.18,h*.45],[w-.12,h],[w,h+.03],[w+.05,h-.08],
        [w-.05,-.06],[.5,-.14],[-beam/4,-.14]].map(([dx,dy])=>[x+s*dx,y+dy,z]);
      rows.push(row);rim.push(row[9]);divider.push(row[0]);
    }
    surface(g,m,rows,s<0);
    pipe(g,m,rim,.073,26);
    if(s>0)pipe(g,enamel,divider,.082,26);
    for(const d of [.23,.51,.76,1]){
      const z=run*(1-d),y=rampRise('slides',d,x)-.16;
      box(g,steel,x,y,z,2.43,.12,.15);
      for(const t of sides)rod(g,zinc,[x+t*.85,-.54,z],[x+t*.85,y,z],.065);
    }
    // The two inner handles and the back rail have broken away. Leave
    // the outside handholds on the far edges of the platform.
    const rail=s*2.66;
    pipe(g,zinc,[[rail,3.07,.88],[rail,3.94,.13],
      [rail,4.01,-.94],[rail,3,-1.66]],.048,11);
  }
  box(g,wood,0,3,-.93,5.46,.2,1.85);
  for(const s of sides)rod(g,zinc,[s*2.54,-.27,-1.65],[s*2.54,4.03,-1.65],.078);
  for(const s of sides)rod(g,zinc,[s*2.54,4.02,-1.65],[s*2.66,4.01,-.94],.041);
  for(const z of [-1.53,-.42])rod(g,zinc,[3.79,.6,z],[2.56,3.62,z],.059);
  for(let i=0;i<8;i++)box(g,plank,3.68-i*.13,.86+i*.318,-.99,.29,.097,1.13);
}

function blob(g){
  const {run,beam}=spans.blob;
  // Inflated panels bulge a little between welded seams. Roll the
  // crown all the way under at the far end, beside the jumping tower.
  const rings=[];
  for(let i=0;i<=36;i++){
    const z=(i-12)*run/21;
    const cap=Math.sqrt(Math.max(0,1-(z<0?z/(run*12/21):z/(run*24/21))**4));
    const y=rampRise('blob',1-Math.max(z,0)/run);
    const r=beam*.56*cap;
    const ring=[];
    for(let j=0;j<=32;j++){
      const a=j*Math.PI/16,k=1-.023*Math.cos(8*a);
      ring.push([r*k*Math.sin(a),y-1.91+1.94*k*Math.cos(a)*(z>0?Math.min(1,cap*1.59):cap),z]);
    }
    rings.push(ring);
  }
  const panels=[vinyl,enamel,blue,pool,pool,blue,enamel,vinyl];
  for(let i=0;i<8;i++)surface(g,panels[i],rings.map(r=>r.slice(i*4,i*4+5)),true);
  for(const i of [5,12,21,28])pipe(g,blue,rings[i].slice(0,-1),.032,32,true,5);
  float(g,5.06,-1.32);
  for(const x of [3.79,5.44])for(const z of [-3.13,-1.1])rod(g,wood,[x,.61,z],[x,4.92,z],.094);
  for(const z of [-3.13,-1.1]){
    rod(g,wood,[3.79,.68,z],[5.44,3.74,z],.069);
    rod(g,wood,[5.44,.68,z],[3.79,3.74,z],.069);
    for(const y of [4.35,4.89])rod(g,wood,[3.79,y,z],[5.44,y,z],.061);
  }
  for(let i=0;i<10;i++)box(g,plank,4.46,3.85,-3.15+i*.23,2.35,.124,.22);
  for(const x of [4.23,4.89])rod(g,zinc,[x,.65,.28],[x,4.52,-1.05],.055);
  for(let i=0;i<11;i++)rod(g,zinc,[4.23,.91+i*.287,.19-i*.099],[4.89,.91+i*.287,.19-i*.099],.038);
  for(const z of [-2,.44])pipe(g,cable,[[2.77,.74,z],[3.17,.49,z],[3.56,.61,z]],.043,7);
}

// The physics tracks a point at the console. Place the rigid hull on the
// surface before choosing a camera, without changing the scored trajectory.
// Retain both runners on a cathedral hull and the chines on a deep vee.
const bottoms=new Map();
// Maximum tilt before each power head reaches its well, and low points
// of the gear case and skeg in rack coordinates at that angle.
const deep={tilt:-.95,foot:[[-.15,3.63],[-.05,3.99]]};
const classic={tilt:-.7,foot:[[-.3,3.49],[-.29,3.87]]};
const short={tilt:-.64,foot:[[-.34,3.45],[-.34,3.8]]};
const bracket=id=>id==='190'?deep:id==='19'?classic:short;
export const rampTrim=id=>bracket(id).tilt;
function bottom({hull:id,motor},count){
  const key=id+'/'+count;
  if(!bottoms.has(key)){
    const points=[];
    const rows=hullSections(id);
    for(let i=0;i<rows.length;i+=3){
      for(const [x,y,z] of rows[i].bottom){
        points.push(new T.Vector3(x,y,z));
        if(x)points.push(new T.Vector3(-x,y,z));
      }
    }
    // Lower edge of the raised gear case, including the outer motors on
    // a multi-engine rack. The 17 has a shorter leg and a higher bracket.
    const {at,size=1}=motor;
    for(let i=0;i<count;i++){
      const x=spacing*(i-(count-1)/2);
      for(const [y,z] of bracket(id).foot)for(const dx of [-.06,0,.06])
        points.push(new T.Vector3(x+dx*size,at[1]+y*size,at[2]+z*size));
    }
    bottoms.set(key,points);
  }
  return bottoms.get(key);
}

// Running faces in ramp coordinates, including the rolled center seam,
// raised battens, corrugation and the slight taper of the trawler.
function contactHeight(kind,x,z){
  const {run}=spans[kind];
  // Let the last point of contact roll off the edge gradually, even
  // when the transom crosses the lip between two rendered frames.
  if(z<0){
    const lip=contactHeight(kind,x,0);
    if(kind==='wreck')return Math.max(lip-.14*z*z,Math.min(3.37,3.185-.05*x-.16*z));
    return lip-.19*z*z;
  }
  if(z>run)return contactHeight(kind,x,run)-(kind==='blob'?1:.32)*(z-run);
  const u=1-z/run;
  if(kind==='wreck'){
    const planking=height*u-.05*x+.11*u-.045;
    const dx=Math.abs(x)-wreckRail(u),r=x<0?.208:.167;
    if(Math.abs(dx)>r)return planking;
    return Math.max(planking,height*u-.104*x+.106+Math.sqrt(r*r-dx*dx));
  }
  if(kind==='slides'){
    const h=1-(1-u)**5;
    const lip=Math.max(0,1-Math.abs(x)/.365)*(.33*h+.098);
    const rim=clamp((Math.abs(x)-2.36)/.23)*(.57*h+.05);
    return rampRise(kind,u,1.35)+Math.max(lip,rim,.03);
  }
  if(kind==='blob'){
    const radius=spans.blob.beam*.56*Math.sqrt(1-(z/(spans.blob.run*24/21))**4);
    const a=Math.asin(clamp(x/radius,-1,1));
    return rampRise(kind,u)-1.91+1.94*(1-.023*Math.cos(8*a))*Math.cos(a)+.018;
  }
  return height*u+(kind==='gate'?.078:.05);
}

const local=new T.Matrix4(),point=new T.Vector3();
// Let the bow meet the ramp ahead of the physics point at the console.
// A visual approach never arms a jump or changes speed, position or score.
export function rampPose(model,boat,driving,film){
  const onJump=boat.riding||boat.airborne&&boat.launchKind==='ramp'&&boat.flight<14||film&&boat.air;
  if(!onJump&&(!driving||boat.disabled||boat.airborne||boat.speed<4))return 0;
  return seatOnRamp(model,boat.ramps,boat.tip,boat.engines,!onJump,boat.air);
}

export function seatOnRamp(model,ramps,tip=0,count=1,approaching=false,air=Infinity){
  for(const pad of ramps){
    const g=pad.model;
    if(!g||!g.visible)continue;
    const dx=model.position.x-pad.x,dz=model.position.z-pad.z;
    if(Math.abs(dx)>22||Math.abs(dz)>22)continue;
    const {kind,yaw}=pad,{run,beam}=spans[kind];
    const s=Math.sin(yaw),c=Math.cos(yaw),x=dx*c+dz*s,z=dz*c-dx*s;
    const before=z-run;
    if(before>5||z< -11||Math.abs(x)>beam/2)continue;
    const delta=-model.rotation.y-yaw,forward=Math.cos(delta),side=Math.sin(delta);
    if(forward<.5)continue;
    // A bow reaches the ramp before the console enters the riding
    // interval. Only anticipate a line that intersects the entrance.
    if(approaching&&(before<0||forward<.74||Math.abs(x+side*Math.max(0,before-2)/forward)>beam/2-.38))continue;
    // Take a chord under the boat. A point tangent at the toe of the
    // inflatable or the break in a slide can bury the other end.
    const sample=d=>{
      const start=kind==='blob'?1.65:2.2;
      const at=clamp(Math.min(z,run-start)-forward*d,0,run);
      if(kind==='blob'||kind==='slides')return rampRise(kind,1-at/run,x);
      return height*(1-(z-forward*d)/run);
    };
    // The aft half spans the slide's concave entry. Give the stern
    // room to clear that bend without balancing on the skeg.
    const aft=kind==='slides'?1.1:0;
    const slope=(sample(1.65-aft)-sample(-1.65-aft))/3.3;
    const entry=clamp(1-before/5);
    const release=kind==='blob'||kind==='slides'?clamp(-z/5):clamp((-z-3.5)/7.5);
    // A coasting boat can splash down before its stern passes the lip.
    // As it falls, hand the whole pose back to the flight and landing.
    const rise=rampRise(kind,clamp(1-z/run),x);
    const support=rise>0?clamp(air/rise)**2:1;
    const weight=entry*(1-release)*support;
    const pitch=Math.atan(slope)+g.rotation.x*forward+g.rotation.z*side;
    const roll=tip+g.rotation.z*forward-g.rotation.x*side-(kind==='wreck'?.05:0);
    // Ease the bow toward the launch angle before restoring the free
    // running pitch. Otherwise the buried stern jacks the hull up at speed.
    const bow=mix(pitch,Math.min(pitch,.164),clamp(-z/3));
    model.rotation.x=mix(model.rotation.x,bow,weight);
    model.rotation.z=mix(model.rotation.z,roll,weight);

    // Work in the moving deck's frame. Keep the highest required lift,
    // including the stern until it clears the edge on takeoff.
    const freeY=model.position.y;
    model.position.y=g.position.y;
    g.updateMatrix();model.updateMatrix();
    local.copy(g.matrix).invert().multiply(model.matrix);
    const overrun=3.5;
    let lift=-Infinity,stern=z;
    for(const p of bottom(fitted(model),count)){
      point.copy(p).applyMatrix4(local);
      if(point.z< -overrun||point.z>run+.75||Math.abs(point.x)>beam/2)continue;
      stern=Math.max(stern,point.z);
      lift=Math.max(lift,contactHeight(kind,point.x,point.z)-point.y);
    }
    lift+=g.position.y-freeY;
    model.position.y=freeY;
    if(before>0||kind==='blob'&&z>0){
      // The shoulders of the inflatable are underwater. Lead from its
      // crown, tapering across the beam until the hull finds support.
      const toe=contactHeight(kind,kind==='blob'?0:x,run);
      const depth=(fitted(model).hull==='17'?.04:.36)+(kind==='blob'?.22-.04*x*x:0);
      const lead=(g.position.y+toe+depth-freeY)*entry;
      lift=Math.max(lead,lift);
      if(before>0)lift=Math.max(0,lift);
    }
    if(Number.isFinite(lift)){
      // Once even the stern is beyond the lip, fade the remaining
      // support before the last sample leaves the contact range.
      const trailing=clamp(1+stern/overrun);
      model.position.y+=support*(lift<0?lift*entry*clamp(1+z/1.2):lift*trailing);
    }
    // Trim the lower unit up until the propeller is past the lip.
    return entry*clamp((9+z)/5)*support;
  }
  return 0;
}

// The high lip is the origin. The scow rests on two long rails, the
// ladder platforms on rows of barrels. Keep the dry roof out entirely.
function waterlines(p,submit){
  if(!submit||p.kind==='roof')return;
  const {run,beam}=spans[p.kind],group=contactGroup(submit),{add}=group;
  if(p.kind==='gate'){
    add(0,.48,3.2,3,Math.PI/2,2.5);
    for(const side of sides)add(side*(beam/2+.5),7.25,.52,3.6,0,2.5);
    if(!p.towed)add(-beam/2-5.83,2.1,3.8,7,0,5);
  }else if(p.kind==='wreck'){
    add(-3.6,2.9,2.28,10.8,0,5);
  }else{
    const slide=p.kind==='slides';
    if(slide)add(0,run,.22,beam/2,Math.PI/2);
    else add(0,1.98,beam/2,3.05,0,2.5);
    for(const side of sides)add((slide?beam/2+1.44:5.06)+side*1.11,slide?-.55:-1.32,.39,2.25);
  }
  return group;
}
// Keep the small collision footprints available at all times. Build
// the scenery synchronously on the first approach (also from the chart),
// well outside the fade. A teleport never has to wait for a download.
export function pontoon(scene,ramps,dredge,waterContact){
  const models=new Map(),dredger=dredge.clone();
  const builds={wreck:g=>wreck(g,waterContact),gate:scow,roof,slides,blob};
  function add(p){
    if(waterContact)p.water=waterlines(p,waterContact);
    if(!models.size){
      const map=weatherMap();
      for(const m of [enamel,pool,blue,vinyl,plank]){
        m.map=m.bumpMap=map;
        m.bumpScale=.021;
      }
    }
    if(!models.has(p.kind)){
      const base=new T.Group();
      builds[p.kind](base);
      batch(base,{palette:true});
      tideWear(base);
      models.set(p.kind,base);
    }
    const g=p.model=models.get(p.kind).clone();
    if(p.kind==='roof')g.scale.x=-1; // The channel is on the other side.
    g.name=p.towed?'Dredge tow':p.name;
    g.userData.urgent=1;
    if(waterContact&&p.kind==='wreck')p.corks=floatingCorks(g,waterContact);
    if(p.towed){
      for(const s of sides)pipe(g,cable,[[s*2.24,1.03,-1.87],[-towAside*.51+s*2.5,.41,-9.42],
        [-towAside+s*2.7,1.23,12.8-towBehind]],.063,12);
    }else if(p.kind==='gate'){
      const tender=dredger.clone();
      tideWear(tender);
      tender.position.set(-spans.gate.beam/2-5.83,-.35,2.1);
      tender.rotation.z=-.112;
      g.add(tender);
    }
    g.visible=false;
    g.traverse(o=>{o.castShadow=false;if(p.towed)o.userData.turn=-1.4});
    scene.add(ditherFade(g,470,570));
  }
  const docks=jumpDocks(scene,ramps,dredger);
  function prepare(b){
    for(const p of ramps)if(!p.model&&Math.hypot(b.x-p.x,b.z-p.z)<940)add(p);
    docks.prepare(b);
  }
  return {prepare,update:docks.update,clearance:docks.clearance};
}

const grey=finish(0x897960),dark=finish(0x57483b),cap=finish(0xd8cdb4);
function pile(g,growth,x,z,h){
  rod(g,wood,[x,-1.5,z],[x,h,z],.165,.137,8);
  rod(g,cap,[x,h,z],[x,h+.07,z],.15,.12,8);
  growth.add(x,z,.16);
}

// A short hinged gangway rises from the float to a timber walk. Keep
// the walk in its own frame so the slide float can roll underneath it.
function walk(shed){
  const foot=shed?7:5.74,top=shed?13:12,end=shed?46:97,z=shed?2.18:.65;
  const low=shed?.84:.68,high=1.48,slope=Math.atan2(high-low,top-foot);
  function build(g,growth){
    const deck=x=>low+(high-low)*Math.min(1,(x-foot)/(top-foot));
    const n=Math.ceil((end-foot)/.248),w=(end-foot)/n;
    for(let i=0;i<n;i++){
      const x=foot+(i+.5)*w;
      box(g,i%7===0?dark:i%11===4?wood:grey,x,deck(x)-.06,z,w-.009,.12,2.08).rotation.z=x<top?slope:0;
    }
    const bays=Math.ceil((end-top)/4.8),bay=(end-top)/bays;
    for(const s of [-1,1]){
      const v=z+s*.91;
      box(g,dark,(top+end)/2,high-.25,v,end-top,.27,.19);
      box(g,wood,(top+foot)/2,(high+low)/2-.21,v,(top-foot)/Math.cos(slope),.21,.14).rotation.z=slope;
      for(const x of [foot+.23,(top+foot)/2])box(g,grey,x,deck(x)+.43,v,.1,1.05,.1);
      rod(g,grey,[foot,low+.9,v],[top,high+.9,v],.069,.069,5);
      for(let i=0;i<=bays;i++){
        const x=top+i*bay;
        pile(g,growth,x,v,high+1.02);
        if(i===bays)break;
        box(g,grey,x+bay/2,high+.91,v,bay,.095,.12);
        rod(g,wood,[x,.14,v],[x+bay,high-.28,v],.095,.095,4);
        if(i<2)mesh(g,new T.TorusGeometry(.38,.12,6,14),cable,x,.73,v+.23*s);
      }
    }
  }
  return {build,bounds:[[foot,end,z-1.14,z+1.14]]};
}

// Oxide bleeds down from the rubbing strake and collects at welds.
// Keep these finishes local to the vessels lying up at the wharf.
function dockPaint(){
  const map=paint(512,128,(c,w,h)=>{
    const roll=randomSeed(977);
    c.fillStyle='#e4dfd1';c.fillRect(0,0,w,h);
    for(let i=0;i<4100;i++){
      c.fillStyle=i%5?'#37261317':'#fffeea50';
      c.fillRect(w*roll(),h*roll(),.4+roll()*3,.7+roll()**5*28);
    }
    for(let i=0;i<93;i++){
      const x=roll()*w,y=roll()**3*h,k=2+roll()**3*11;
      for(let n=0;n<19;n++){
        c.fillStyle=n%4?'#8036151f':'#46241258';
        c.fillRect(x+roll()*k,y+roll()*5,.7+roll(),roll()**2*63);
      }
    }
  });
  return color=>finish(color,.73,.12,{map,bumpMap:map,bumpScale:.038});
}

// The cutter is laid up with spare lengths of flanged discharge line,
// a service derrick over the hatch and slack lift cables.
function cutter(dredger,coat){
  const g=dredger.clone(),green=coat(0x738b7a),primer=coat(0x924e34),cream=coat(0xf8f1d9);
  for(const part of g.children){
    if(part.material===yellow)part.material=green;
    if(part.material===rust)part.material=primer;
    if(part.material===white)part.material=cream;
  }
  const gear=new T.Group();
  for(const s of sides){
    for(const y of [1.48,1.87])rod(gear,steel,[s*3.61,y,-11.5],[s*3.61,y,.7],.038);
    for(let z=-11.5;z<1;z+=2)rod(gear,steel,[s*3.61,1.22,z],[s*3.61,1.9,z],.045);
    for(const z of [-9.6,-5.2,-.9])box(gear,wood,s*2.93,1.39,z,1.1,.22,.21);
    for(const z of [-9.9,-5.6]){
      const a=[s*2.92,1.82,z],b=[s*2.92,1.82,z+4.1];
      rod(gear,primer,a,b,.31,.31,14);
      for(const end of [z,z+4.1])rod(gear,steel,[s*2.92,1.82,end-.06],[s*2.92,1.82,end+.06],.39,.39,14);
    }
    for(const z of [-10.5,-7.5,-4.5,-1.5,1.5,4.5,7.5,10.5])rod(gear,tar,[s*3.84,1.23,z],[s*3.84,1.62,z],.107);
    pipe(gear,cable,[[s*2.29,8.1,-9],[s*2.92,4.34,-5.1],[s*3.61,1.33,0]],.034,10);
    for(const z of [2.15,8.26])rod(gear,cream,[s*3.61,1.27,z],[s*3.61,2.26,z],.042);
    for(const y of [1.87,2.24])rod(gear,cream,[s*3.61,y,2.15],[s*3.61,y,8.26],.034);
    mesh(gear,new T.TorusGeometry(.42,.105,6,20),red,s*3.39,3,6.5).rotation.y=Math.PI/2;
  }
  rod(gear,green,[2.74,3.82,8],[2.74,7.2,8],.134);
  rod(gear,cream,[2.74,4.27,8],[2.74,6.76,1],.095);
  rod(gear,cable,[2.74,7.14,8],[2.74,6.76,1],.038);
  rod(gear,cable,[2.74,6.76,1],[2.74,4.83,1],.032);
  rod(gear,tar,[2.74,4.83,1],[2.74,4.58,1],.123);
  g.add(batch(gear,{palette:true}));
  return g;
}

// A smaller spud barge carries a tracked excavator. Fold the stick
// under the boom and rest the teeth on a timber mat for the night.
function backhoe(coat){
  const g=new T.Group(),ochre=coat(0xe4a049),oxide=coat(0x96482e),gunmetal=coat(0x505652);
  box(g,oxide,0,.04,0,20,1.77,7.28,.23);
  box(g,gunmetal,0,.94,0,20.06,.2,7.34,.08);
  for(const s of sides){
    for(const x of [-8.7,8.7]){
      const z=s*2.89;
      rod(g,gunmetal,[x,-1.2,z],[x,x<0?7.8:4.86,z],.207,.207,12);
      for(const h of [1.12,2])rod(g,oxide,[x,h,z],[x,h+.21,z],.33,.33,10);
      rod(g,steel,[x,2,z],[x-Math.sign(x)*.96,1,z],.096);
    }
    for(const x of [-8,-3,2,7]){
      mesh(g,new T.TorusGeometry(.449,.148,6,16),cable,x,.52,s*3.72);
      for(const t of sides)rod(g,cable,[x+.25*t,.9,s*3.81],[x+t*.37,1.19,s*3.46],.037);
    }
    for(let i=0;i<6;i++)box(g,gunmetal,-8.12+i*.35,1.12,s*2.16,.18,.17,.24);
    for(const h of [1.62,2.04])rod(g,gunmetal,[-8.55,h,s*3.29],[-3,h,s*3.29],.04);
    for(const x of [-8.55,-6.7,-4.85,-3])rod(g,gunmetal,[x,1.02,s*3.29],[x,2.05,s*3.29],.05);
  }
  box(g,gunmetal,-6.1,1.93,0,3.55,1.85,3.26,.09);
  for(let i=0;i<9;i++)box(g,tar,-7.24+i*.16,1.96,-1.645,.09,1.16,.085);
  rod(g,oxide,[-7.28,2.83,-.8],[-7.28,3.86,-.8],.151);
  for(let i=0;i<12;i++)box(g,plank,4.92+i*.27,1.11,0,.25,.14,3.05);
  // Tracks, turntable, counterweight and glazed cab.
  for(const s of sides){
    const z=s*1.21;
    box(g,cable,0,1.61,z,5.65,1.13,.89,.42);
    for(let i=-4;i<=4;i++){
      const r=Math.abs(i)===4?.434:.237;
      rod(g,gunmetal,[i*.554,1.56,z],[i*.554,1.56,z+s*.47],r,r,12);
      rod(g,tar,[i*.554,1.56,z+s*.47],[i*.554,1.56,z+s*.52],.106);
    }
    for(let i=-8;i<=8;i++)box(g,gunmetal,i*.292,2.16,z,.248,.083,.94);
  }
  rod(g,tar,[0,2.14,0],[0,2.59,0],1.37,1.37,20);
  box(g,ochre,-.96,2.99,0,4.39,1.03,3.46,.22);
  box(g,ochre,-1.71,3.69,.17,2.63,.77,3.09,.19);
  for(let i=0;i<7;i++)box(g,tar,-2.58+i*.2,3.63,-1.38,.115,.46,.07);
  rod(g,tar,[-1.88,4.02,.93],[-1.88,4.82,.93],.087);
  box(g,windowPane,.43,4.32,-1.12,1.71,1.83,1.28,.085);
  box(g,ochre,.43,5.27,-1.12,1.96,.16,1.41,.05);
  for(const x of [-.41,.17,1.25])box(g,tar,x,4.36,-1.77,.079,1.82,.063);
  for(const y of [3.54,4.01,5.14])box(g,tar,.43,y,-1.77,1.76,.073,.06);
  const beam=(x,y,u,v,w,d,z=0,m=ochre)=>{
    box(g,m,(x+u)/2,(y+v)/2,z,Math.hypot(u-x,v-y),w,d,.046).rotation.z=Math.atan2(v-y,u-x);
  };
  beam(.7,3.43,3.28,7.37,.81,.81);
  beam(3.04,7.24,7.56,6.39,.69,.78);
  beam(7.88,7.14,6.23,2.37,.58,.61);
  for(const [x,y] of [[.92,3.77],[3.2,7.22],[7.55,6.37],[6.27,2.44]])
    rod(g,gunmetal,[x,y,-.49],[x,y,.49],.237,.237,12);
  for(const z of [-.48,.48]){
    for(const [x,y,u,v] of [[1.22,3.12,4.15,7.01],[3.24,7.73,7.8,7.04],[7.92,6.08,6.94,2.04]]){
      rod(g,tar,[x,y,z],[u,v,z],.081);
      rod(g,ochre,[x,y,z],[(x+u)*.5,(y+v)*.5,z],.156);
      rod(g,zinc,[(x+u)*.5,(y+v)*.5,z],[u,v,z],.086);
    }
    pipe(g,cable,[[.44,3.62,z],[2.71,7.39,z],[3.4,7.65,z],[7.55,6.78,z],[7.89,6.17,z]],.049,14);
  }
  // Curved bucket cheeks taper to the cutting edge.
  for(const s of sides){
    const z=.79*s;
    beam(5.17,1.35,6.18,2.28,.21,.14,z,gunmetal);
    beam(6.18,2.28,6.75,1.49,.27,.14,z,gunmetal);
    beam(5.54,1.51,6.33,1.9,.51,.14,z,gunmetal);
  }
  beam(6.2,2.33,6.78,1.45,.22,1.68,0,gunmetal);
  beam(5.02,1.24,6.51,1.47,.18,1.66,0,oxide);
  for(let i=-2;i<=2;i++)box(g,steel,5.05,1.27,i*.34,.51,.15,.13);
  return batch(g,{palette:true});
}

function wharf(dredger){
  const bounds=[[-30,-10,-11.7,-4.1],[3,29,-10.1,-1.6]];
  for(const u of [-27,-13])bounds.push([u-.42,u+.42,-1.3,-.47]);
  function build(g,growth){
    const coat=dockPaint();
    for(const barge of [true,false]){
      const x=barge?-20:16,z=barge?-7.9:-5.85;
      const boat=barge?backhoe(coat):cutter(dredger,coat);
      tideWear(boat);
      boat.name='Moored dredger';
      boat.position.set(x,0,z);
      boat.rotation.y=barge?0:-Math.PI/2;
      g.add(boat);
      for(const s of sides){
        const u=x+s*(barge?7:8),v=barge?-.88:0;
        if(barge){
          for(const [dx,dz] of [[-.23,0],[.23,0],[0,.38]])pile(g,growth,u+dx,v+dz,2.25+dx);
        }
        rod(g,dark,[u,1.28,v],[u,1.88,v],.13);
        for(const lead of [1,-1]){
          const a=x+s*(barge?6:7)+lead*3.3,b=z+(barge?3.42:3.87);
          pipe(g,cable,[[u,1.75,v],[(a+u)/2,.93,(v+b)/2],[a,1.21,b]],.052,9);
        }
      }
    }
  }
  return {build,bounds};
}

function jumpDocks(scene,ramps,dredger){
  const docks=[];
  function place(x,z,yaw,sign,{build,bounds}){
    docks.push({x,z,yaw,c:Math.cos(yaw),s:Math.sin(yaw),sign,build,bounds});
  }
  for(const {x,z,yaw,kind} of ramps){
    if(kind!=='roof'&&kind!=='slides')continue;
    const shed=kind==='roof';
    place(x,z,yaw,shed?-1:1,walk(shed));
  }
  const [east,south]=atMarina(317,27.4);
  place(east,south,quayAngle,1,wharf(dredger));
  return {
    prepare(b){
      for(const d of docks){
        if(d.g||Math.hypot(d.x-b.x,d.z-b.z)>940)continue;
        const g=d.g=new T.Group(),growth=pilingGrowth();
        d.build(g,growth);
        batch(g,{palette:true});
        d.shells=growth.attach(g);
        g.visible=false;
        g.name='Waterfront pier';g.userData.urgent=3;
        g.position.set(d.x,0,d.z);
        g.rotation.y=-d.yaw;
        g.scale.x=d.sign;
        g.traverse(o=>{o.castShadow=false});
        scene.add(ditherFade(g,470,570));
      }
    },
    update(b){
      for(const {g,x,z,shells} of docks){
        if(!g)continue;
        g.visible=Math.hypot(x-b.x,z-b.z)<680;
        if(g.visible)shellDetail(shells,b);
      }
    },
    clearance(x,z){
      let gap=Infinity;
      for(const d of docks){
        const dx=x-d.x,dz=z-d.z;
        if(Math.abs(dx)>105||Math.abs(dz)>105)continue;
        const u=d.sign*(dx*d.c+dz*d.s),v=dz*d.c-dx*d.s;
        for(const [l,r,a,b] of d.bounds)
          gap=Math.min(gap,Math.hypot(Math.max(l-u,u-r,0),Math.max(a-v,v-b,0)));
      }
      return gap;
    }
  };
}
