import {fadedHull} from '../workboat.js';
import {MAIN_DETAIL,DECK_DETAIL} from '../mirror.js';
import * as T from 'three';
import {bankAt} from '../bank.js';
import {UNIT} from '../channel.js';
import {fixedPlacement,setElevation} from '../placement.js';
import {firstPointDock} from './point-shore.js';
import {randomSeed} from '../math.js';
import {ageFrom,ditherFade,worn,wornAs} from '../finishes.js';
import {batch,box,finish,footless,mesh,rod,surface,trimBox} from '../shapes.js';

// The things people leave along Big Bay Creek: boats on lifts, kayaks, crab
// traps, old pilings and low timber walls at the edge of the lawns. The 2003
// aerial shows the walls and the lifts, and the photos show the rest. Each
// stretch of bank is two draws, one for the floats and one for the land.
// The last two are the row up the marsh side at Live Oak and Bennett's Point.
const STRETCHES=[200,262,300,345,405,Infinity,Infinity,Infinity];
// Farther off than this, weathered timber can't be told from paint.
const CLOSE=70;

const pickFrom=(list,rand)=>list[Math.floor(rand()*list.length)];
const isYardPier=p=>p.span||p.x>380*UNIT&&p.x<440*UNIT&&p.z>80*UNIT&&p.z<125*UNIT;
const stretchIndex=p=>p.x<0?STRETCHES.length-1:p.z<0?STRETCHES.length-2:STRETCHES.findIndex(end=>p.x<end*UNIT);

// These parts join the existing double-sided yard palette. Only the wood
// belongs in the close timber draw, which supplies grain and the wet line.
function fixturePaint(){
  const coat=(color,roughness=.78,metalness=0)=>finish(color,roughness,metalness,{side:T.DoubleSide});
  return {
    pine:coat(0xb2a189),heart:coat(0x705741),zinc:coat(0x9aa19f,.72,.12),
    iron:coat(0x44494a,.64,.36),oxide:coat(0x935231),
    chalk:coat(0xeee7d5),seal:coat(0x393e40),
  };
}

// Flat straps and angle iron are thin enough that both sides share a face.
function panel(g,m,a,b,c,d){
  surface(g,m,[[a,b],[d,c]]);
}

// Six faces around a pile. The beam covers its end grain and the foot
// disappears into the bed. The saved caps pay for four knee braces.
function liftFrame(g,p,x,z,full){
  const {pine,heart,iron,zinc,oxide}=p;
  for(const s of [-1,1]){
    const rail=x+s*1.55;
    box(g,pine,rail,3.72,z,.30,.26,5);
    for(const t of [-1,1]){
      const end=z+t*2.1;
      mesh(g,new T.CylinderGeometry(.133,.16,6,6,1,true),s===t?p.wood:p.grey,rail,.6,end);
      // The ends of each three-sided brace land inside the pile and rail.
      const brace=mesh(g,new T.CylinderGeometry(.077,.077,.82,3,1,true),heart,rail,3.36,end-t*.27);
      brace.rotation.x=-t*Math.PI/4;
    }
    if(!full)continue;
    // The bottom of the drive cover sits on the header. A folded hood
    // overhangs the dark drive face on the outside of the lift.
    const drive=trimBox(box(g,p.chalk,rail,3.94,z,.34,.25,.68),3,s===1?0:1);
    const pos=drive.geometry.attributes.position;
    for(let i=0;i<pos.count;i++)if(pos.getY(i)>0)pos.setZ(i,pos.getZ(i)*.77);
    const a=rail+s*.17;
    panel(g,iron,[a,3.815,z-.34],[a,3.815,z+.34],[a,4.065,z+.2618],[a,4.065,z-.2618]);
    for(const t of [-1,1]){
      const stop=z+t*1.6;
      // Two taut falls meet the cradle. Their different angles keep
      // them legible when looking nearly along a cable's thin edge.
      for(const j of [-1,1]){
        const u=rail-s*.109,v=stop+j*.085,w=stop+j*.036;
        panel(g,j===1?iron:zinc,[u-.014,3.61,v-j*.013],[u+.014,3.61,v+j*.013],
          [u+.014,1.78,w+j*.013],[u-.014,1.78,w-j*.013]);
      }
      const out=rail+s*.152;
      panel(g,iron,[out,3.55,stop-.116],[out,3.55,stop+.116],[out,3.85,stop+.081],[out,3.85,stop-.081]);
      const pin=out+s*.009;
      panel(g,oxide,[pin,3.61,stop],[pin,3.70,stop+.083],[pin,3.79,stop],[pin,3.70,stop-.083]);
    }
  }
  for(const b of [-1.6,1.6]){
    const at=z+b;
    if(!full){box(g,p.metal,x,1.72,at,3.1,.14,.16);continue}
    // I-section steel cradle. Each flange and web is one double-sided panel.
    for(const y of [1.64,1.79])panel(g,zinc,[x-1.55,y,at-.098],[x+1.55,y,at-.098],
      [x+1.55,y,at+.098],[x-1.55,y,at+.098]);
    panel(g,zinc,[x-1.55,1.64,at],[x+1.55,1.64,at],[x+1.55,1.79,at],[x-1.55,1.79,at]);
    for(const edge of [x-1.55,x+1.55])
      panel(g,iron,[edge,1.64,at-.098],[edge,1.64,at+.098],[edge,1.79,at+.098],[edge,1.79,at-.098]);
  }
}

// Four original boxes per chair give us 48 triangles. Fan the five boards
// out from the seat and cut the tops in an arc. Daylight shows between them.
function porchChair(g,p,paint,x,z){
  const at=(a,b,c)=>[x+a,1.35+b,z+c];
  for(let i=-2;i<=2;i++){
    const h=1.10-.032*i*i,a=.101*i,b=.122*i;
    panel(g,paint,at(a-.046,.34,-.21),at(a+.046,.34,-.21),
      at(b+.056,h,-.425),at(b-.056,h,-.425));
  }
  panel(g,p.seal,at(-.3,.68,-.34),at(.3,.68,-.34),at(.3,.75,-.367),at(-.3,.75,-.367));
  for(let i=0;i<4;i++){
    const a=-.228+i*.133,y=.356+i*.019;
    panel(g,paint,at(-.272,y,a),at(.272,y,a),at(.272,y+.018,a+.124),at(-.272,y+.018,a+.124));
  }
  for(const s of [-1,1]){
    const arm=.306*s;
    panel(g,paint,at(arm-.063,.636,-.312),at(arm+.063,.636,-.312),
      at(arm+.07,.636,.36),at(arm-.07,.636,.36));
    const edge=arm+.067*s;
    panel(g,paint,at(edge,.636,-.312),at(edge,.636,.36),at(edge,.593,.36),at(edge,.593,-.312));
    for(const t of [-1,1]){
      const a=.27*s,b=t*.29,c=t*.21;
      panel(g,paint,at(a,0,b-.047),at(a,0,b+.047),at(a,.636,c+.047),at(a,.636,c-.047));
      panel(g,paint,at(a,0,b+.047),at(a+s*.047,0,b+.047),at(a+s*.047,.636,c+.047),at(a,.636,c+.047));
    }
    panel(g,paint,at(arm-.07,.593,.36),at(arm+.07,.593,.36),at(arm+.07,.636,.36),at(arm-.07,.636,.36));
  }
}

// A tapered locker, a timber lid and a dark seal below the hasp.
// The bottom sits flush on the dock and the lid closes the open rim.
function dockBox(g,p,x,y,z){
  const lower=(s,t)=>[x+s*.584,y,z+t*.245],upper=(s,t)=>[x+s*.625,y+.55,z+t*.275];
  for(const s of [-1,1]){
    panel(g,p.white,lower(s,-1),lower(s,1),upper(s,1),upper(s,-1));
    panel(g,p.chalk,lower(-1,s),lower(1,s),upper(1,s),upper(-1,s));
  }
  box(g,p.grey,x,y+.59,z,1.31,.08,.61);
  panel(g,p.seal,[x-.625,y+.522,z+.277],[x+.625,y+.522,z+.277],[x+.625,y+.55,z+.277],[x-.625,y+.55,z+.277]);
  panel(g,p.iron,[x-.055,y+.426,z+.277],[x+.055,y+.426,z+.277],[x+.055,y+.61,z+.324],[x-.055,y+.61,z+.324]);
}

// A cleat is only 34 cm long. Its two feet and swept horns matter more
// than closing the underside. Two folded straps per foot, two faces on top.
function cleat(g,p,x,y,z){
  for(const s of [-1,1]){
    const a=x+s*.067;
    panel(g,p.iron,[a-.021,y,z+.024],[a+.021,y,z+.024],[a+.016,y+.078,z+.024],[a-.016,y+.078,z+.024]);
    panel(g,p.iron,[a,y,z-.03],[a,y,z+.03],[a,y+.078,z+.03],[a,y+.078,z-.03]);
    panel(g,p.zinc,[x,y+.082,z-.033],[x,y+.082,z+.033],[x+s*.18,y+.116,z+.02],[x+s*.18,y+.116,z-.02]);
  }
}

// Trade the solid walls and bands for a wire frame with two inward funnels.
function crabPot(g,p,x,y,z){
  for(const s of [-1,1]){
    const wall=z+s*.30;
    for(let i=-2;i<=2;i++){
      const a=x+i*.145;
      panel(g,p.wire,[a-.01,y-.21,wall],[a+.01,y-.21,wall],[a+.01,y+.21,wall],[a-.01,y+.21,wall]);
    }
    for(const h of [-.2,0,.2]){
      const b=y+h;
      panel(g,p.iron,[x-.3,b-.012,wall+s*.004],[x+.3,b-.012,wall+s*.004],
        [x+.3,b+.012,wall+s*.004],[x-.3,b+.012,wall+s*.004]);
      const a=x+s*.30;
      panel(g,p.wire,[a,b-.012,z-.3],[a,b-.012,z+.3],[a,b+.012,z+.3],[a,b+.012,z-.3]);
    }
    for(const t of [-1,1]){
      const a=x+s*.3,b=x+s*.09,c=z+t*.17;
      panel(g,p.iron,[a,y-.13,c],[a,y+.13,c],[b,y+.07,z+t*.064],[b,y-.07,z+t*.064]);
      const e=x+s*.156;
      panel(g,p.iron,[e-.011,y+t*.21,z-.30],[e+.011,y+t*.21,z-.30],
        [e+.011,y+t*.21,z+.30],[e-.011,y+t*.21,z+.30]);
    }
  }
}

// Shared matte double-sided finishes for creek yards, plus the weathered
// timber shader material swapped in at close range.
function createPalette(){
  const coat=c=>finish(c,.8,0,{side:T.DoubleSide});
  const wood=coat(0x81745f),wet=coat(0x2d2b25),algae=coat(0x4b5138),grey=coat(0x99917f),white=coat(0xe4e1d6);
  const metal=coat(0x8d9593),wire=coat(0x8a9189),black=coat(0x24272a),straw=coat(0xa99468),pane=coat(0x24343b);
  const line=coat(0x4d4234),cap=coat(0xe3d7bd);
  const bright=[0xd9a522,0xb8402a,0x2c6d99,0x4b8a57].map(coat);
  const hulls=[0xe9e6da,0xb9cdd0,0x2f4a62,0xd8d2b8,0x7d2f2b].map(coat);
  const fixtures=fixturePaint();
  const aged=worn(finish(0xffffff,.8,0,{vertexColors:true}),'pile');
  return {
    wood,wet,algae,grey,white,metal,wire,black,straw,pane,line,cap,
    ...fixtures,bright,hulls,aged,timber:[wood,wet,algae,grey,fixtures.pine,fixtures.heart],
  };
}

// Five-station lofted hull used for lifted boats, sportfishers, kayaks and
// overturned yard skiffs.
function hull(g,coat,inside,x,y,z,length,width,depth,turn=0,over=false){
  const boat=new T.Group(),w=width*.5;
  const rows=[[.5,.9,1,0],[.1,1,1,0],[-.25,.84,1.08,.05],[-.42,.45,1.2,.22],[-.5,.04,1.3,.5]];
  const across=([t,b,top,keel])=>[[-b*w,top*depth],[-b*w*.8,(keel+.22)*depth],[0,keel*depth],[b*w*.8,(keel+.22)*depth],[b*w,top*depth]]
    .map(([a,h])=>[a,h,t*length]);
  const shell=surface(boat,coat,rows.map(across));
  const [l,a,k,c,r]=across(rows[0]);
  const transom=surface(boat,coat,[[l,[0,l[1],l[2]],r],[a,k,c]]);
  if(width>1){ // The narrow polyethylene kayaks keep their bright colors.
    fadedHull(shell,depth);fadedHull(transom,depth);
  }
  if(!over)surface(boat,inside,rows.map(row=>{const s=across(row);return [[s[0][0]*.94,s[0][1]-.16*depth,s[0][2]],[s[4][0]*.94,s[4][1]-.16*depth,s[4][2]]]}));
  const pose=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(0,turn,over?Math.PI:0)),new T.Vector3(1,1,1));
  for(const part of [...boat.children]){part.applyMatrix4(pose);g.add(part)}
}

// Leaning remnant piling: wet and dark to the tide line, green above it in
// Fidelity, then bleached timber to the crown.
function buildPiling(g,pal,rand,full,x,y,z,h,r=.14){
  const lean=(rand()-.5)*.16*h,tilt=(rand()-.5)*.16*h,at=t=>[x+lean*t,y+h*t,z+tilt*t];
  footless(rod(g,pal.wet,at(-.6),at(.3),r,r,6));
  if(full)footless(rod(g,pal.algae,at(.3),at(.46),r,r,6));
  footless(rod(g,pal.wood,at(full?.46:.3),at(1),r,r*.93,6));
}

// Four-pile boat lift alongside a walkway, carrying a center-console hull,
// windshield, outboard, and an optional T-top.
function buildLift(g,pal,rand,full,s,z){
  const x=s*4.9;
  liftFrame(g,pal,x,z,full);
  const h=pickFrom(pal.hulls,rand);
  hull(g,h,pal.white,x,1.8,z,5.9,2.1,.95,s>0?0:Math.PI);
  box(g,pal.white,x,3.05,z+.3,.75,.95,.8);
  box(g,pal.pane,x,3.62,z-.06*s,.72,.34,.06);
  box(g,pal.black,x,2.95,z+(s>0?3.05:-3.05),.42,1.05,.5);
  if(rand()<.55){
    box(g,pickFrom([pal.white,pal.hulls[2],pal.bright[2]],rand),x,4.55,z+.2,1.7,.09,1.9);
    for(const a of [-.7,.7])for(const b of [-.5,.9])rod(g,pal.metal,[x+a*.75,2.7,z+b],[x+a,4.5,z+b],.028,.028,4);
  }
}

// 11.4 m sportfisher moored along the outer edge of a deep-water float.
function buildSportBoat(g,pal,full,p){
  const s=p.yacht,x=s*(p.span*.5-5.8),z=p.length+3.7,at=a=>x+s*a;
  // The bow points along the float. Lengths run aft from amidships.
  hull(g,pal.white,pal.white,x,-.45,z,11.4,3.7,1.75,-s*1.57);
  // A dark rub rail and boot stripe keep the white side from reading as a slab.
  for(const b of [-1,1])for(const [y,r,k] of [[1.31,.07,1],[.12,.09,.9]]){
    const run=[[5.65,.9],[1.1,1],[-2.85,.84],[-4.8,.45]].map(([a,q])=>[at(a),y+(a<0?-a*.055*k:0),z+b*1.86*q*k]);
    for(let j=1;j<run.length;j++)rod(g,pal.hulls[2],run[j-1],run[j],r,r,4);
  }
  box(g,pal.white,at(.9),1.75,z,3.9,1.15,2.7);
  box(g,pal.pane,at(.9),1.92,z,3.95,.5,2.74);
  box(g,pal.white,at(.6),2.5,z,3.3,.4,2.5);
  box(g,pal.hulls[2],at(.5),4.35,z,2.3,.1,2.3);
  box(g,pal.black,at(-1.9),1.35,z,.08,.5,1.6);
  for(const b of [-1.05,1.05]){
    for(const a of [-.5,1.5])rod(g,pal.metal,[at(a),2.6,z+b],[at(a),4.35,z+b],.035,.035,4);
    rod(g,pal.metal,[at(.6),2.6,z+b*1.2],[at(-3.6),7.9,z+b*2.1],.035,.015,4);
    if(full)for(let k=0;k<3;k++)rod(g,pal.metal,[at(2.4+k*.9),1.25,z+b*(1.3-k*.35)],[at(2.4+k*.9),1.95,z+b*(1.3-k*.35)],.02,.02,3);
  }
  if(full)rod(g,pal.metal,[at(.2),4.4,z],[at(.2),6.4,z],.02,.01,3);
}

// Gear sitting on the floating dock: kayaks or drying crab traps, dock box,
// and in Fidelity a swim ladder, cleats and a coiled hose.
function buildFloatProps(g,pal,rand,full,p,i){
  const half=p.span?p.span*.5:5,z=p.length,deck=.885,s=i%2?1:-1;
  const end=half-1;
  if(i%3===0)for(let k=full?0:1;k<3;k++)
    hull(g,pal.bright[(i+k)%4],pal.black,s*(end-1.1),deck,z-.95+k*.62,3.5,.66,.34,1.57+.05*(k-1),k===1);
  else if(i%3===1){
    // Crab traps stacked to dry, with their floats on top.
    const n=2+Math.floor(rand()*4);
    for(let k=0;k<n;k++){
      const x=s*(end-(k%3)*.7),y=deck+.22+Math.floor(k/3)*.44;
      if(full)crabPot(g,pal,x,y,z-.85);
      else box(g,pal.wire,x,y,z-.85,.6,.42,.6);
      if(k%2===0)mesh(g,new T.SphereGeometry(.13,6,4),pickFrom([pal.bright[0],pal.white,pal.bright[1]],rand),x,y+.33,z-.7);
    }
  }
  if(i%2===0){
    if(full)dockBox(g,pal,-s*(end-.4),deck,z-.95);
    else box(g,pal.white,-s*(end-.4),deck+.29,z-.95,1.25,.58,.55);
  }
  if(full){
    // Ladder, cleats and a coil of hose.
    for(const a of [-.2,.2])rod(g,pal.metal,[-s*half*.55+a,-.5,z+1.45],[-s*half*.55+a,1.75,z+1.45],.025,.025,4);
    for(let k=0;k<4;k++)box(g,pal.metal,-s*half*.55,-.2+k*.32,z+1.45,.4,.03,.05);
    for(const a of [-1,1])cleat(g,pal,a*(half-.8),deck,z+1.2);
    const coil=mesh(g,new T.TorusGeometry(.24,.05,4,9),pal.bright[3],s*.6,deck+.05,z-.8);coil.rotation.x=1.57;
  }
}

// White caps on the guide piles, and mooring lines for a boat tied at the float.
function buildMoorings(floats,land,pal,p){
  const span=p.span??10,n=Math.max(1,Math.round(span/11)),wide=span/n;
  for(let j=0;j<n;j++)for(const s of [-1,1])for(const b of [-1.24,1.24]){
    const x=(j-(n-1)*.5)*wide+s*.482*wide,z=p.length+b;
    footless(rod(land,pal.cap,[x,2.27,z],[x,2.45,z],.164,.02,7));
  }
  if(p.moored)for(const s of [-1,1]){
    rod(floats,pal.line,[s*2.1,.82,p.length+2.74],[s*3.77,.91,p.length+1.12],.021,.021,4);
    rod(floats,pal.line,[s*3.52,.897,p.length+1.12],[s*4.02,.897,p.length+1.12],.055,.061,6);
  }
}

// Yard lamp, meter box, and (in Fidelity) two porch chairs under a pier roof.
function buildWalkwayProps(g,pal,rand,full,p,i){
  // A lamp and a meter box where the walkway leaves the yard.
  const z=-p.back*.55;
  footless(rod(g,pal.grey,[1.12,.2,z],[1.12,4.1,z],.06,.05,5));
  box(g,pal.black,1.12,4.14,z,.3,.1,.3);box(g,pal.white,1.12,4,z,.2,.2,.2);
  if(i%2)box(g,pal.metal,-1.1,1.95,z+1.4,.16,.6,.4);
  // Always draw the color, so the later boats match in both settings.
  const c=p.roof&&pickFrom([pal.white,pal.bright[2],pal.bright[3]],rand);
  if(full&&p.roof){
    // Two porch chairs under the roof.
    const at=p.length-7.4;
    for(const a of [-1,1])porchChair(g,pal,c,a*.79,at);
  }
}

// Remnant old-dock pilings in the shallows, overturned yard skiffs, and
// high-tide reed wrack along the bank. Preserves exact PRNG draw sequence.
function buildBankClutter(land,pal,rand,full,p,i,gap,ground){
  if(gap>9){
    // What is left of older docks, still standing in the shallows.
    const n=gap>40?7:gap>16?4:2,a=-(gap>40?14:gap*.5);
    for(let j=0;j<n;j++){
      const out=1+Math.floor(j/2)*2.3,side=a+(j%2?1.5:0);
      if(rand()<.2)continue;
      buildPiling(land,pal,rand,full,side,ground(side,out),out,1.5+rand()*1.5);
    }
  }
  if(i%4===2){
    const a=i%8===2?5.5:-5.5,out=-p.back*.72;
    hull(land,pickFrom(pal.hulls,rand),pal.white,a,ground(a,out)+.72,out,3.9,1.4,.6,.5+rand(),true);
  }
  // Reeds and drift left in a line by the last high tide.
  for(let j=0;j<9;j++){
    const a=-9+18*rand(),out=-3.2-rand()*1.6,length=1.1+rand()*1.7,width=.25+.3*rand(),skew=(rand()-.5)*.5;
    if(Math.abs(a)<1.6||!full&&j>3)continue;
    box(land,pal.straw,a,ground(a,out)+.05,out,length,.09,width).rotation.y=skew;
  }
}

// Low timber retaining wall holding up the lawn between neighbouring piers.
function buildTimberWall(land,pal,basin,full,p,next){
  const end=(q,b)=>[q.x+q.dx*(q.back-b),q.z+q.dz*(q.back-b)];
  const [ax,az]=end(p,1.5),[bx,bz]=end(next,1.5),l=Math.hypot(bx-ax,bz-az),angle=-Math.atan2(bz-az,bx-ax);
  const cells=Math.max(1,Math.round(l/5));
  for(let j=0;j<cells;j++){
    const t=(j+.5)/cells,x=ax+(bx-ax)*t,z=az+(bz-az)*t,y=bankAt(basin,x,z).y;
    trimBox(box(land,pal.wood,x,y+.2,z,l/cells+.02,1.1,.14),3).rotation.y=angle;
    trimBox(box(land,pal.grey,x,y+.78,z,l/cells+.02,.08,.36),3).rotation.y=angle;
    if(full)for(const q of [-.33,0,.33]){
      const u=x+(bx-ax)/cells*q,v=z+(bz-az)/cells*q;
      footless(rod(land,pal.wet,[u-p.dx*.14,y-.5,v-p.dz*.14],[u-p.dx*.14,y+.72,v-p.dz*.14],.1,.1,6));
    }
  }
}

// Build all float and land props for one pier in pier-local coordinates, then
// transform them into their stretch group and add any inter-pier timber wall.
function populatePier(set,pal,rand,basin,full,pier,next,i){
  const p={back:10,...pier};
  const turn=Math.atan2(-p.dx,-p.dz);
  const place=new T.Matrix4().makeRotationY(turn).setPosition(p.x,0,p.z);
  const floats=new T.Group(),land=new T.Group();
  const across=(a,out)=>[p.x+a*Math.cos(turn)+out*Math.sin(turn),p.z-a*Math.sin(turn)+out*Math.cos(turn)];
  const ground=(a,out)=>bankAt(basin,...across(a,out)).y;

  buildFloatProps(floats,pal,rand,full,p,i);
  buildMoorings(floats,land,pal,p);
  if(p.yacht)buildSportBoat(floats,pal,full,p);
  buildWalkwayProps(land,pal,rand,full,p,i);
  if(p.lift)buildLift(land,pal,rand,full,p.lift,p.length-5.2);
  const gap=next?.span&&p.span&&!(next.k>=firstPointDock)?Math.hypot(next.x-p.x,next.z-p.z):0;
  buildBankClutter(land,pal,rand,full,p,i,gap,ground);

  for(const [from,to] of [[floats,set.afloat],[land,set.land]])for(const part of [...from.children]){
    part.applyMatrix4(place);to.add(part);
  }
  set.points.push([p.x,p.z]);
  if(gap>5&&gap<34&&i%3!==1)buildTimberWall(set.land,pal,basin,full,p,next);
}

// One draw paints a whole yard. From close by, its timber moves to a second
// draw that weathers, in the shader that the pilings at Live Oak already need.
// Both read the same vertices, with the timber's at the end.
function attachWeatheredTimber(g,yard,from,aged){
  const {geometry}=yard,shape=new T.BufferGeometry(),end=geometry.index.count;
  for(const k of ['position','normal','color'])shape.setAttribute(k,geometry.attributes[k]);
  // The shared shader reads one white texel, so any coordinates will do.
  shape.setAttribute('uv',geometry.attributes.surface);
  shape.setIndex(geometry.index).setDrawRange(from,end-from);
  const old=mesh(g,shape,aged);
  return near=>{old.visible=near;geometry.setDrawRange(0,near?from:end)};
}

// Pack one stretch group into a single palette-batched mesh (with timber sorted
// last so close-range weathering can split the draw range without copying vertices).
function finalizeStretchGroup(scene,set,g,pal,full){
  const old=wornAs(pal.aged)?g.children.filter(part=>pal.timber.includes(part.material)):[];
  const size=old.reduce((n,{geometry:{index,attributes}})=>n+(index??attributes.position).count,0);
  g.remove(...old);if(size)g.add(...old);
  batch(g,{palette:true});
  if(size&&g.children.length===1)set.close.push(attachWeatheredTimber(g,g.children[0],g.children[0].geometry.index.count-size,pal.aged));
  if(g===set.afloat)ageFrom(g);
  g.name='Creek yards';
  g.traverse(part=>{
    part.castShadow=false;fixedPlacement(part);
    // Things lying on the bank barely reach the water's reflection.
    // Performance leaves them out of it. Boats and pilings stay.
    if(!full&&g===set.land){part.layers.set(MAIN_DETAIL);part.layers.enable(DECK_DETAIL)}
  });
  scene.add(g);
}

export function creekDetail(scene,basin,full){
  const rand=randomSeed(196833),pal=createPalette();
  const groups=STRETCHES.map(()=>({afloat:new T.Group(),land:new T.Group(),points:[],close:[]}));
  const row=basin.shore.piers.filter(isYardPier);
  for(const [i,pier] of row.entries()){
    populatePier(groups[stretchIndex(pier)],pal,rand,basin,full,pier,row[i+1],i);
  }
  const reach=full?620:420;
  // The switch measures from the boat to the nearest pier. Allow 57 m
  // for the longest yard and the rest for the chase camera. Fade each
  // vertex since a single draw can span several hundred metres of bank.
  const far=reach-100;
  for(const set of groups){
    if(!set.points.length)continue;
    for(const g of [set.afloat,set.land]){
      finalizeStretchGroup(scene,set,g,pal,full);
      ditherFade(g,far-80,far,true);
    }
  }
  return (b,tide)=>{
    for(const {afloat,land,points,close} of groups){
      afloat.visible=land.visible=points.some(([x,z])=>(x-b.x)**2+(z-b.z)**2<reach*reach);
      if(land.visible)setElevation(land,tide);
      if(close.length){
        const near=points.some(([x,z])=>(x-b.x)**2+(z-b.z)**2<CLOSE*CLOSE);
        for(const show of close)show(near);
      }
    }
  };
}
