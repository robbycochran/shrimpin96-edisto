import {describe} from '../finishes.js';
import * as T from 'three';
import {finish,box,mesh,rod,pipe,paint,surface,batch,compactParts} from '../shapes.js';
import {oval,portrait,tee,skipperSkin} from '../crew/crew.js';
import {clamp,randomSeed} from '../math.js';

// A 1985 square-body Suburban in metres. The origin is the ball, +z points
// downhill. The body is 5.565 long and 2.03 wide on the real 3.289 wheelbase.
// ramp.js steers a slightly shorter truck about the same ball.
export const rearAxle=-1.56,frontAxle=rearAxle-3.289;
const front=-5.695,nose=-5.575,back=-.13,tau=Math.PI*2;
const radius=.4,belt=1.16,eaves=1.78,cowl=-4.22;
const series=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n));
const mix=(a,b,t)=>a+(b-a)*t;
const pad=finish(0x15181b,.59,.05),shadow=finish(0x0a0b0d,.85);
const well=finish(0x0a0b0d,.93,0,{side:T.DoubleSide});
const bright=finish(0xe0dfd7,.19,.77),rally=finish(0xa9abac,.36,.5,{side:T.DoubleSide});
const chrome=finish(0xd3d3cb,.17,.82,{side:T.DoubleSide});
const vinyl=finish(0x7d4c30,.62),piping=finish(0x9a6847,.66),carpet=finish(0x4b2f22,.95);

const face=(g,mat,rows)=>surface(g,mat,rows);

function tireMaterial(){
  const tread=paint(256,512,c=>{
    c.fillStyle='#514e48';c.fillRect(0,0,256,512);
    const rng=randomSeed(5151);
    for(let i=0;i<6000;i++){
      c.fillStyle=i%2?'#0805052a':'#e1e7cd17';
      c.fillRect(rng()*256,rng()*512,2,1);
    }
    for(let i=0;i<6;i++){
      const x=i*43;
      c.fillStyle='#19191b';c.fillRect(x-3,0,6,512);
      for(let j=-1;j<=16;j++){
        const y=j*32+(i%2)*14;
        c.beginPath();c.moveTo(x,y);c.lineTo(x+19,y+(i<3?12:-12));c.lineTo(x+43,y+3);
        c.lineWidth=i===0||i===5?9:6;c.strokeStyle='#1a191b';c.stroke();
        c.translate(0,12);c.lineWidth=2;c.stroke();c.translate(0,-12);
      }
    }
  });
  tread.wrapS=tread.wrapT=T.RepeatWrapping;tread.repeat.set(4,1);
  return finish(0x979490,.92,0,{map:tread,bumpMap:tread,bumpScale:.07,side:T.DoubleSide});
}

// Raised white letters, stroked on a two by two grid.
const letters={E:[0,0,0,2,0,0,1,0,0,1,1,1,0,2,1,2],D:[0,0,0,2,0,0,1,0,0,2,1,2,1,0,1,2],I:[.5,0,.5,2],
  S:[0,0,1,0,1,0,1,1,0,1,1,1,0,1,0,2,0,2,1,2],T:[0,2,1,2,.5,0,.5,2],O:[0,0,0,2,0,0,1,0,0,2,1,2,1,0,1,2]};
function truckRotor(s,tread){
  const rotor=new T.Group();rotor.name='Truck wheel';
  const rubber=finish(0x1d1c1d,.84,0,{side:T.DoubleSide}),white=finish(0xe5e1d3,.8);
  const lathe=(m,cross)=>face(rotor,m,cross.map(([x,r])=>
    series(40,u=>[s*x,r*Math.cos(tau*u),r*Math.sin(tau*u)])));
  // Tall 31-inch tyres around a steel rally wheel and its trim ring.
  lathe(tread,[[-.108,.375],[-.092,.396],[0,radius],[.092,.396],[.108,.375]]);
  for(const k of [-1,1])lathe(rubber,[[.108*k,.375],[.121*k,.352],[.126*k,.315],[.123*k,.268],[.112*k,.222],[.1*k,.205]]);
  lathe(chrome,[[.1,.214],[.117,.211],[.121,.203],[.108,.187],[.086,.18]]);
  lathe(rally,[[.088,.181],[.05,.168],[.046,.153],[.062,.116],[.083,.088],[.088,.05]]);
  function disc(m,x,r,d,n=28){
    mesh(rotor,new T.CylinderGeometry(r,r,d,n),m,s*x).rotation.z=Math.PI/2;
  }
  disc(shadow,-.02,.205,.1);
  for(let i=0;i<5;i++){
    const a=tau*i/5;
    box(rotor,shadow,s*.05,.146*Math.cos(a),.146*Math.sin(a),.02,.034,.09,.009).rotation.x=a;
    const b=a+tau/10;
    mesh(rotor,new T.CylinderGeometry(.011,.011,.024,6),bright,s*.088,.083*Math.cos(b),.083*Math.sin(b)).rotation.z=Math.PI/2;
  }
  disc(bright,.1,.062,.04);disc(bright,.121,.05,.012);disc(pad,.127,.024,.004);
  for(const half of [0,Math.PI])[...'EDISTO'].forEach((key,i)=>{
    const strokes=letters[key],at=half+s*(2.5-i)*.165;
    for(let k=0;k<strokes.length;k+=4){
      const [a,b]=[0,2].map(j=>{
        const r=.274+strokes[k+j+1]*.02,t=at-s*(strokes[k+j]-.5)*.095;
        return [s*(.1255+.0015*strokes[k+j+1]),r*Math.cos(t),r*Math.sin(t)];
      });
      rod(rotor,white,a,b,.0045,.0045,4);
    }
  });
  return batch(rotor,{palette:true});
}

// The painted words, plate and both badges share one sheet and one draw.
function decals(){
  const map=paint(1024,512,c=>{
    c.textAlign='center';
    c.fillStyle='#8c1c1e';c.font='bold 128px "Arial Narrow", Arial, sans-serif';
    [...'CHEVROLET'].forEach((key,i)=>c.fillText(key,64+112*i,138));
    c.fillStyle='#eeece2';c.font='italic bold 84px Georgia, serif';c.fillText('Suburban',250,262,480);
    c.fillStyle='#efece0';c.fillRect(512,200,512,265);
    c.fillStyle='#243343';
    c.font='bold 39px Georgia';c.fillText('South Carolina',768,257);
    c.font='bold 111px Arial';c.fillText('SHRMP 96',768,381,460);
    c.font='bold 25px Georgia';c.fillText('THE PALMETTO STATE',768,437);
  });
  return finish(0xffffff,.42,.1,{map,alphaTest:.4});
}
function decal(g,mat,name,[u,v,w,h],x,y,z,width,yaw=0,lean=0){
  const geo=new T.PlaneGeometry(width,width*h/w),uv=geo.attributes.uv;
  for(let i=0;i<4;i++)uv.setXY(i,(u+uv.getX(i)*w)/1024,1-(v+(1-uv.getY(i))*h)/512);
  const tag=mesh(g,geo,mat,x,y,z);
  tag.name=name;tag.castShadow=false;tag.rotation.set(lean,yaw,0,'YXZ');
}
// A plain gold bow-tie outline, front and back.
function badge(g,y,z,w,yaw){
  const tie=new T.Shape(),h=w*.17;
  [[-.5,-.5],[-.42,.5],[-.2,.5],[-.18,1],[.2,1],[.18,.5],[.5,.5],[.42,-.5],[.2,-.5],[.18,-1],[-.2,-1],[-.18,-.5]]
    .forEach(([x,q],i)=>i?tie.lineTo(x*w,q*h):tie.moveTo(x*w,q*h));
  tie.closePath();
  mesh(g,new T.ExtrudeGeometry(tie,{depth:.01,bevelSize:.004,bevelThickness:.004,bevelSegments:1}),
    finish(0xb08a35,.3,.6),0,y,z).rotation.y=yaw;
}

function metallic(color){
  const m=new T.MeshPhysicalMaterial({color,metalness:.34,roughness:.3,
    clearcoat:.8,clearcoatRoughness:.17,envMapIntensity:1.5,side:T.DoubleSide});
  // Soft reflected horizon and a salt/silt film on the rocker panels.
  describe(m,{steel:true});
  return m;
}

// Slab sides, one rounded shoulder below the glass and a tucked-in sill.
const slab=[[.4,.95],[.46,.975],[.58,.99],[.7,.996],[.85,1],[.985,1.004],[1.005,1.013],[1.04,1.013],[1.08,1.003],[1.115,.98],[1.14,.95],[belt,.905]];
function girth(y){
  const i=Math.max(1,slab.findIndex(([h])=>h>=y));
  const [a,b]=[slab[i-1],slab[i]];
  return mix(a[1],b[1],(y-a[0])/(b[0]-a[0]));
}
// The tailgate leans in above the bumper. Fenders fall toward the grille.
const lean=y=>-.27-.05*clamp((y-.6)/.56);
const crown=z=>belt-.075*clamp((cowl-z)/1.4)**1.5;
function skin(s,level,z){
  const tail=clamp((z+.34)/.07),snout=clamp((nose+.07-z)/.07);
  const y=level>1?1+(level-1)*(crown(z)-1)/(belt-1):level;
  return [s*(girth(level)-.055*(tail**3+snout**3)),y,z>-.6?mix(z,z+lean(y)-lean(.6),clamp((z+.6)/.26)):z];
}
// Flat-topped wheel openings with rounded corners.
const arch=[[-.505,.38],[-.482,.6],[-.45,.72],[-.395,.808],[-.31,.86],[-.19,.882],[0,.886]];
arch.push(...arch.slice(0,-1).reverse().map(([z,y])=>[-z,y]));
function sill(z){
  for(const axle of [frontAxle,rearAxle])for(let i=1;i<arch.length;i++){
    const [a,b]=[arch[i-1],arch[i]],d=z-axle;
    if(d>=a[0]&&d<=b[0])return mix(a[1],b[1],(d-a[0])/(b[0]-a[0]));
  }
  return z<frontAxle||z>rearAxle?.5:.4;
}
// Paint breaks at two mouldings, leaving a pale band down the flanks and
// around the tailgate.
const low=.7,high=.995;
const strips=[[.4,.46,.58,low],[low,.85,.985,high],[high,1.005,1.04,1.08,1.115,1.14,belt]];

function bodywork(g,steel,band){
  const cuts=[nose,nose+.012,nose+.035,nose+.07,-5.43,-3.85,-2.95,-2.2,-.6,-.34,-.317,-.295,-.27];
  for(const axle of [frontAxle,rearAxle])for(const [i,[z]] of arch.entries())
    cuts.push(axle+z+(i?0:-.001)+(i===arch.length-1?.001:0),axle+z);
  cuts.sort((a,b)=>a-b);
  // Even columns keep the highlight straight along the shoulder.
  const upper=[...cuts.slice(0,4),...series(11,t=>mix(-5.41,-.7,t)),-.6,-.42,...cuts.slice(-4)];
  for(const s of [-1,1]){
    strips.forEach((levels,i)=>face(g,i===1?band:steel,(i===2?upper:cuts).map(z=>levels.map(y=>skin(s,Math.max(y,Math.min(sill(z),levels.at(-1))),z)))));
    for(const axle of [frontAxle,rearAxle]){
      const lip=arch.map(([z,y])=>{
        const h=Math.max(y,sill(axle+1.01*z));
        return [s*(girth(h)+.002),h,axle+z];
      });
      pipe(g,chrome,lip,.011,30,false,5);
      face(g,well,[lip,lip.map(([,y,z])=>[s*.69,y,z])]);
    }
    // Bright mouldings on both paint breaks.
    const trim=(y,a,b)=>rod(g,chrome,[s*(girth(y)+.002),y,a],[s*(girth(y)+.002),y,b],.011,.011,6);
    trim(high,nose+.07,-.34);
    trim(low,nose+.07,frontAxle-.456);trim(low,frontAxle+.456,rearAxle-.456);trim(low,rearAxle+.456,-.34);
    // Door gaps, push-button handles and the lower hinge line.
    for(const z of [-4.335,-3.22,-2.245]){
      pipe(g,pad,[belt,1.1,1.05,1,.85,.7,.55,.42].map(y=>skin(s,y,z)),.0055,14,false,4);
    }
    pipe(g,pad,[[s*.968,.432,-4.335],[s*.968,.432,-2.245]],.005,1,false,4);
    for(const z of [-3.34,-2.36]){
      box(g,chrome,s*1.019,1.055,z,.02,.03,.15,.008);
      oval(g,chrome,s*1.027,1.055,z+.055,.012,.017,.017);
    }
    box(g,finish(0xb71712,.3,.1),s*.998,.79,-.44,.014,.035,.12,.005);
    if(s<0)box(g,band,s*1.001,.905,-.85,.008,.13,.17,.004);
  }
  // Tailgate skins carry the same band between the lamps.
  strips.forEach((levels,i)=>face(g,i===1?band:steel,levels.filter(y=>y>.5).map(y=>series(6,u=>{
    const [x,h]=skin(1,y,-.27);
    return [x*(2*u-1),h,lean(h)];
  }))));
  box(g,shadow,0,.64,-2.925,1.36,.52,5.15);
  box(g,carpet,0,.925,-2.26,1.8,.05,3.78);
  // A broad flat hood between separate fender tops, pinched at the nose.
  face(g,steel,[0,.004,.02,.05,.2,.4,.6,.8,1].map(f=>series(20,u=>{
    const x=2*u-1,dx=Math.abs(x)*.905,edge=clamp((.05-f)/.05);
    const z=mix(nose-.025*(1-x*x),cowl-.1*(1-x*x),f);
    const panel=T.MathUtils.smoothstep(dx,.6,.68);
    return [x*(.905-.055*clamp((nose+.07-z)/.07)**3),crown(z)+.022*(1-panel)+.012*Math.sin(Math.PI*x)**2-.05*edge**2,z];
  })));
  for(const s of [-1,1])pipe(g,pad,series(6,t=>{
    const z=mix(nose+.02,cowl-.06,t);
    return [s*.79,crown(z)+.0075,z];
  }),.005,8,false,4);
}

// Flat sheet with cutouts, wrapped onto the leaning sides of the cab.
function sheet(g,mat,outline,holes,wrap){
  const trace=(path,points,r)=>{
    points.forEach((p,i)=>{
      const a=new T.Vector2(...p),q=new T.Vector2(...points.at(i-1)),n=new T.Vector2(...points[(i+1)%points.length]);
      const from=q.sub(a).setLength(r).add(a),to=n.sub(a).setLength(r).add(a);
      if(i)path.lineTo(from.x,from.y);else path.moveTo(from.x,from.y);
      if(r)path.quadraticCurveTo(a.x,a.y,to.x,to.y);
    });
    path.closePath();
    return path;
  };
  const shape=trace(new T.Shape(),outline,0);
  shape.holes=holes.map(h=>trace(new T.Path(),h,.05));
  const geo=new T.ShapeGeometry(shape,5),p=geo.attributes.position;
  for(let i=0;i<p.count;i++)p.setXYZ(i,...wrap(p.getX(i),p.getY(i)));
  geo.computeVertexNormals();
  mesh(g,geo,mat);
  // A black seal inside a thin bright reveal around every pane.
  for(const h of shape.holes){
    const ring=h.getPoints(4).slice(0,-1),mid=new T.Box2().setFromPoints(ring).getCenter(new T.Vector2());
    for(const [m,r,out] of [[pad,.012,0],[chrome,.007,.017]]){
      const edge=ring.map(({x,y})=>wrap(x+out*Math.sign(x-mid.x),y+out*Math.sign(y-mid.y)));
      edge.forEach((q,i)=>rod(g,m,q,edge[(i+1)%edge.length],r,r,4));
    }
  }
}

const side=y=>.905-.12*(y-belt)/(eaves-belt);
const hatch=y=>lean(belt)-.25*clamp((y-belt)/(eaves-belt))**1.15;
function greenhouse(g,steel){
  const glass=new T.MeshPhysicalMaterial({color:0x35505a,opacity:.42,
    roughness:.088,clearcoat:1,side:T.DoubleSide,envMapIntensity:1.92,depthWrite:false,name:'Truck glass'});
  const panes=new T.Group();
  const screen=(u,t)=>{
    const x=2*u-1,y=mix(belt+.012,eaves-.02,t);
    return [x*(side(y)-.012),y,cowl+.445*t-.1*(1-x*x)];
  };
  face(panes,glass,series(4,t=>series(14,u=>screen(u,t))));
  for(const t of [0,1])pipe(g,t?chrome:pad,series(10,u=>screen(u,t)),t?.012:.026,16,false,6);
  for(const s of [-1,1]){
    // Two wipers parked against the driver's side of a flat cowl.
    const x=.31+.2*s;
    pipe(g,pad,[screen(x+.16,.03),screen(x,.09),screen(x-.12,.12)],.008,8,false,5);
    rod(g,pad,screen(x+.17,.085),screen(x-.13,.125),.008,.008,5);
    rod(g,steel,[s*.9,belt-.01,cowl-.01],[s*.783,eaves-.01,-3.785],.034,.027,8);
    const wrap=(z,y)=>[s*side(y),y,z];
    // One piece of steel, three long panes and very thin pillars.
    sheet(g,steel,[[-4.22,belt],[lean(belt),belt],[hatch(1.47),1.47],[hatch(eaves),eaves],[-3.775,eaves]],[
      [[-4.09,1.2],[-3.285,1.2],[-3.285,1.73],[-3.74,1.73]],
      [[-3.155,1.2],[-2.31,1.2],[-2.31,1.73],[-3.155,1.73]],
      [[-2.175,1.2],[-.48,1.2],[-.66,1.71],[-2.175,1.71]]
    ],wrap);
    face(panes,glass,[1.18,1.74].map(y=>[s*(side(y)-.012),y]).map(([w,y])=>[[w,y,-4.12+.6*(y-1.18)],[w,y,-.42-.38*(y-1.18)]]));
    rod(g,pad,wrap(-3.84,1.2),wrap(-3.785,1.7),.009,.009,5);
    for(const z of [-3.22,-2.245])rod(g,pad,wrap(z,belt),wrap(z,eaves-.02),.0055,.0055,4);
    // Bright gutter over the doors and down the windshield post.
    rod(g,chrome,[s*(side(eaves)+.012),eaves+.004,-3.77],[s*(side(eaves)+.012),eaves+.004,hatch(eaves)-.02],.012,.012,6);
    // Square chrome mirrors on tripod arms.
    rod(g,chrome,[s*.94,1.17,-4.1],[s*1.08,1.29,-4.03],.011,.011,6);
    rod(g,chrome,[s*.9,1.235,-4],[s*1.08,1.3,-4.01],.011,.011,6);
    box(g,chrome,s*1.105,1.315,-4.035,.19,.15,.06,.022);
    box(g,bright,s*1.105,1.315,-4.003,.165,.125,.006);
    // Low luggage rails over the cargo floor.
    rod(g,chrome,[s*.63,1.905,-2.75],[s*.63,1.905,-.85],.012,.012,6);
    for(const z of [-2.75,-1.8,-.85])box(g,chrome,s*.63,1.873,z,.022,.055,.05);
  }
  for(const z of [-2.69,-1.8,-.91])rod(g,chrome,[-.63,1.9,z],[.63,1.9,z],.01,.01,6);
  // The long roof stays flat between its rounded edges.
  face(g,steel,series(16,t=>series(18,u=>{
    const x=2*u-1,w=Math.sign(x)*Math.abs(x)**.7;
    const z=mix(-3.775-.085*(1-w*w),hatch(eaves)+.025*(1-w*w),t);
    const end=clamp(Math.min(t,1-t)*9),ends=1-(1-end)**2;
    const bead=Math.abs(w)<.72&&t>.1&&t<.92?.004*Math.cos(w*26):0;
    return [w*side(eaves),eaves+.022*(1-w*w)+.062*ends*(1-w**6)+bead,z];
  })));
  box(g,piping,0,eaves+.008,-2.21,1.5,.012,3.1);
  // Tailgate glass drops into the gate below its single handle.
  const rear=(x,y)=>[x,y,hatch(y)];
  sheet(g,steel,[[-side(belt),belt],[side(belt),belt],[side(1.47),1.47],[side(eaves),eaves],[-side(eaves),eaves],[-side(1.47),1.47]],
    [[[-.75,1.2],[.75,1.2],[.665,1.71],[-.665,1.71]]],rear);
  face(panes,glass,[1.18,1.46,1.73].map(y=>[[-.77,y,hatch(y)-.012],[.77,y,hatch(y)-.012]]));
  // Every pane is one blended draw behind the opaque cab.
  batch(panes);
  glass.transparent=glass.forceSinglePass=true;
  panes.children[0].castShadow=false;
  g.add(panes);

  // Flat-faced dash, a thin wheel, and vinyl benches from door to door.
  box(g,vinyl,0,1.07,-4.05,1.66,.2,.3,.03);
  box(g,pad,0,1.175,-4.07,1.7,.035,.36,.015);
  box(g,pad,-.42,1.205,-3.99,.56,.065,.2,.02);
  box(g,rally,-.42,1.12,-3.894,.5,.1,.012);
  box(g,rally,.18,1.1,-3.894,.24,.08,.012);
  const helm=mesh(g,new T.TorusGeometry(.193,.0105,8,30),pad,-.435,1.285,-3.752);
  helm.rotation.x=-.524;
  for(const a of [.2,Math.PI-.2,-Math.PI/2]){
    const [x,y]=[.19*Math.cos(a),.19*Math.sin(a)];
    rod(g,pad,[-.435,1.275,-3.762],[-.435+x,1.285+y*.866,-3.752-y*.5],.008,.008,5);
  }
  rod(g,pad,[-.435,1.28,-3.758],[-.435,1.13,-4],.034);
  for(const z of [-3.24,-2.12]){
    box(g,vinyl,0,1.01,z-.24,1.56,.15,.52,.05);
    box(g,vinyl,0,1.2,z,1.56,.46,.13,.045).rotation.x=.14;
    for(let i=-7;i<=7;i++)box(g,piping,i*.1,1.21,z+.068,.012,.34,.01).rotation.x=.14;
    box(g,piping,0,1.4,z+.03,1.5,.035,.1,.015);
  }
  for(const s of [-1,1]){
    box(g,vinyl,s*.42,1.485,-3.2,.25,.13,.08,.035);
    box(g,vinyl,s*.88,1.06,-2.23,.02,.2,3.6);
  }
  const driver=new T.Group(),head=new T.Group();
  g.add(driver);driver.position.set(-.435,.896,-3.52);
  // Join the sleeves and hands before adding the shared shirt and face.
  for(const s of [-1,1]){
    const elbow=[s*.241,.285,-.128],grip=[s*.153,.43,-.269];
    rod(driver,vinyl,[s*.181,.444,-.005],elbow,.08,.072);
    rod(driver,skipperSkin,elbow,grip,.064,.038);
    oval(driver,skipperSkin,...grip,.041,.046,.051);
  }
  batch(driver);
  tee(driver,false);
  driver.traverse(o=>{if(o.material?.setPrint){o.material.setPrint(2);o.material.color.set(0x596349)}});
  driver.add(head);head.position.set(0,.59,-.01);
  portrait(head,false);head.rotation.y=.9;
  box(g,pad,0,1.695,-3.78,.23,.06,.03,.012);
}

// These two finishes light up with the driver's controls, so every truck
// needs its own pair.
const lampSet=()=>({brake:finish(0xb21a11,.223,.27,{emissive:0x620601}),reverse:finish(0xeeeedf,.21,.33,{emissive:0x181613})});
function bumper(g,z,facing,y,h){
  box(g,chrome,0,y,z,1.98,h,.13,.045);
  for(const s of [-1,1])box(g,chrome,s*.985,y,z-facing*.12,.05,h*.92,.3,.02);
  box(g,pad,0,y+h*.12,z+facing*.066,1.86,.035,.012,.005);
}
function fascia(g,steel,bulbs){
  const lens=finish(0xd4e4e8,.12,.37,{emissive:0x4b4236});
  const amber=finish(0xc75e17,.27,.23,{emissive:0x552100});
  const {brake,reverse}=bulbs,signs=decals();
  bumper(g,front+.065,-1,.575,.2);
  box(g,shadow,0,.5,front+.16,1.7,.12,.1);
  box(g,steel,0,.72,nose+.03,1.87,.13,.1,.02);
  box(g,shadow,0,.91,nose+.035,1.84,.31,.08);
  // One full-width bright frame around the egg crate and stacked lamps.
  for(const y of [.775,1.052])box(g,chrome,0,y,nose-.022,1.86,.026,.07,.008);
  box(g,chrome,0,.914,nose-.028,1.24,.03,.05,.008);
  for(let i=1;i<6;i++)if(i!==3)box(g,chrome,0,.775+i*.0462,nose-.012,1.24,.009,.04);
  for(let i=-12;i<=12;i++)box(g,chrome,i*.0485,.914,nose-.008,.007,.26,.04);
  badge(g,.914,nose-.066,.17,0);
  for(const s of [-1,1]){
    for(const x of [.625,.919])box(g,chrome,s*x,.914,nose-.022,.024,.28,.07,.008);
    box(g,chrome,s*.772,.914,nose-.012,.28,.028,.06);
    for(const y of [.983,.845]){
      box(g,pad,s*.772,y,nose-.004,.262,.112,.03);
      box(g,bright,s*.772,y,nose-.014,.235,.105,.03,.012);
      box(g,lens,s*.772,y,nose-.026,.216,.09,.022,.01);
    }
    // Amber strips wrap the fender below the lamps.
    box(g,amber,s*.84,.724,nose-.022,.2,.042,.02,.006);
    box(g,amber,s*.962,.724,nose+.08,.012,.042,.13,.004);
  }
  rod(g,chrome,[.86,1.14,-4.48],[.87,1.92,-4.36],.0035,.0035,4);

  bumper(g,back-.065,1,.52,.17);
  for(const s of [-1,1]){
    // Narrow upright lamps, low on the corners beside the gate.
    const lamp=(m,y,w,h,d)=>{box(g,m,s*.872,y,lean(y)+d/2-.006,w,h,d,.008).rotation.x=-.089};
    lamp(chrome,.805,.15,.385,.03);
    lamp(brake,.86,.122,.235,.05);
    lamp(reverse,.68,.122,.1,.05);
    for(const y of [.8,.86,.92])lamp(chrome,y,.124,.005,.056);
    rod(g,pad,[s*.782,.6,lean(.6)+.002],[s*.782,belt,lean(belt)+.002],.0055,.0055,4);
  }
  rod(g,pad,[-.78,belt+.004,lean(belt)+.003],[.78,belt+.004,lean(belt)+.003],.008,.008,4);
  for(const y of [low,high])rod(g,chrome,[-.79,y,lean(y)+.002],[.79,y,lean(y)+.002],.011,.011,6);
  box(g,chrome,0,1.075,lean(1.075)+.012,.2,.05,.022,.01);
  box(g,pad,0,1.066,lean(1.075)+.024,.14,.018,.008);
  // A dealer-fitted lens on a bracket feeds the ramp's little screen.
  rod(g,pad,[0,belt,lean(belt)+.005],[0,1.3,-.265],.009,.009,5);
  box(g,pad,0,1.31,-.255,.075,.055,.055,.01);
  const flat=-.089;
  decal(g,signs,'Tailgate lettering',[0,20,1024,140],0,.85,lean(.85)+.006,1.18,0,flat);
  decal(g,signs,'Tailgate script',[10,185,480,110],.6,1.075,lean(1.075)+.006,.29,0,flat);
  for(const s of [-1,1])decal(g,signs,'Fender script',[10,185,480,110],s*1.018,1.045,-4.45,.2,s*Math.PI/2);
  box(g,pad,-.5,.52,back+.001,.34,.18,.012,.004);
  decal(g,signs,'Shrimp plate',[512,200,512,265],-.5,.52,back+.009,.3);
  box(g,pad,0,.371,back-.194,.097,.095,.737,.009);
  box(g,rally,0,.362,-.052,.102,.062,.208,.008);
  oval(g,bright,0,.428,0,.038,.038,.038);
}

// Both public ramps keep a truck once visited. Build the shapes, plate and
// paint once, then copy only the parts that steer, roll and light up.
let pattern;
function assemble(){
  const suv=new T.Group(),body=new T.Group();
  suv.name='Suburban';suv.add(body);
  const steel=metallic(0x6b1317),band=metallic(0xc9c3b2),bulbs=lampSet();
  bodywork(body,steel,band);greenhouse(body,steel);fascia(body,steel,bulbs);
  batch(body,{palette:true});
  const tires=tireMaterial();
  // Each side has a handed rim. The rear shares the front's geometry
  // while its hub stays straight when the driver steers.
  for(const s of [-1,1]){
    const frontWheel=truckRotor(s,tires);
    for(const z of [frontAxle,rearAxle]){
      const steers=z===frontAxle,hub=new T.Group();
      hub.position.set(s*(steers?.850:.855),radius-.002,z);
      suv.add(hub);hub.add(steers?frontWheel:frontWheel.clone());
    }
  }
  return {suv:compactParts(suv),bulbs};
}

export function expedition(parent){
  pattern??=assemble();
  const suv=pattern.suv.clone(),[body,...hubs]=suv.children;
  const {brake,reverse}=lampSet();
  for(const part of body.children){
    if(part.material===pattern.bulbs.brake)part.material=brake;
    if(part.material===pattern.bulbs.reverse)part.material=reverse;
  }
  parent.add(suv);
  const wheels=hubs.map(hub=>({hub,rotor:hub.children[0],steers:hub.position.z===frontAxle}));
  return (state,held)=>{
    suv.position.set(state.x,0,state.z);
    suv.rotation.y=state.heading;
    body.rotation.z=-state.steer*state.speed*.004;
    for(const w of wheels){
      w.rotor.rotation.x=state.z/radius;
      if(w.steers)w.hub.rotation.y=state.steer;
    }
    const braking=state.failed||state.afloat||Math.abs(state.speed)<.06||held*state.speed<0||held===0;
    brake.emissive.setHex(braking?0xe91508:0x620601);
    reverse.emissive.setHex(held>0&&!state.failed&&!state.afloat?0xffecbf:0x181613);
    return body;
  };
}
