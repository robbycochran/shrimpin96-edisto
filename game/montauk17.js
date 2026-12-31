import {moulds,bottomEdges,hullSections,bowRail,railRadius,railSteps} from './hull.js';
import {box,creased,rod,pipe,surface,paint} from './shapes.js';
import {allRoundLight,bentRail,comboBowLight,hinge,hornCleat,latch,railBase,screenTrim,skeneChock,throughHull,towEye} from './whaler-fittings.js';
import {louvreDoor,teakBack,endBlock} from './teak.js';
import * as T from 'three';

const {stations}=moulds['17'],profiles=hullSections('17');
const aft=stations[0][0],deck=.655;
// Half-width of the motor notch at the deck and at the 20 inch mount, from
// the transom view on the plan.
const notch=[.42,.33],mount=.51;
const heightAt=z=>{
  const j=Math.max(1,stations.findIndex(v=>v[0]<=z)),a=stations[j-1],b=stations[j];
  return a[2]+(b[2]-a[2])*(a[0]-z)/(a[0]-b[0])+.03;
};
// The flat of the moulded gunwale, where every deck fitting is bolted.
const onDeck=z=>heightAt(z)+.012;
// A strip of the topsides, at a constant drop below the rail.
export function sidePanel(rows,sections,s,mid,span,drop,h){
  return [drop+h,drop].map(dy=>Array.from({length:19},(_,i)=>{
    const z=mid+s*span*(.5-i/18);
    const j=rows.findIndex(v=>v[0]<=z);
    const t=(rows[j-1][0]-z)/(rows[j-1][0]-rows[j][0]);
    const face=k=>{
      const [p,q]=sections[k].side;
      return [p[0]+(q[0]-p[0])*dy/(p[1]-q[1]),p[1]-dy];
    };
    const [x,y]=face(j-1),[a,b]=face(j);
    return [s*(x+(a-x)*t+.0035),y+(b-y)*t,z];
  }));
}

// The 1996 boat has a white liner and a black rail. The outside
// skin keeps the skipper's gelcoat so paint and decals work on both hulls.
export function classicShell(g,m){
  const {gel,ice,rail,steel,foam,black,seam}=m;
  for(const s of [-1,1]){
    for(const [name,material] of Object.entries({
      gunwale:gel,inside:gel,floor:foam,railTop:rail,steel:rail,railBase:rail,side:ice,bottom:ice
    })){
      const rows=[];
      for(const profile of profiles){
        const row=profile[name];
        rows.push(row.map(([x,y,z])=>[s*x,y,z]));
        if((name==='inside'||name==='floor')&&row.every(p=>p[0]===0))break;
      }
      const inward=name==='inside'||name==='gunwale';
      if(name==='bottom')creased(g,material,rows,bottomEdges('17'),s<0);
      else surface(g,material,rows,inward?s>0:s<0);
    }
    // Split bow rail. The plan puts its bases 94, 111 and 160 inches from the
    // transom, and the low side rail's at 7, 37 and 68.
    const path=bowRail(s,'17');
    pipe(g,steel,path,railRadius,railSteps,false,16);
    const base=(x,z,post=[0,1,0])=>railBase(g,m,[s*x,onDeck(z),z],{post});
    const aim=(i,j)=>path[j].map((v,k)=>v-path[i][k]);
    base(.862,-.17,aim(0,1));base(.3,-2.678,aim(10,9));
    for(const [i,z,x] of [[3,-.61,.862],[5,-1.83,.795],[7,-2.4,.56]]){
      const [u,y,v]=path[i],from=[s*x,onDeck(z),z];
      rod(g,steel,from,[u,y,v],.0115);
      base(x,z,[u-from[0],y-from[1],v-z]);
    }
    const low=[[s*.832,onDeck(2.02),2.02],[s*.846,.862,1.95],[s*.856,.866,1.26],[s*.861,.872,.54],[s*.861,onDeck(.47),.47]];
    bentRail(g,m,low,{radius:.0127,bend:.09});
    rod(g,steel,[s*.853,onDeck(1.26),1.26],low[2],.0115);
    base(.832,2.02,[0,1,-.25]);base(.853,1.26);base(.861,.47,[0,1,.25]);
    // Cleats on the plan's wood at the stern, and each side of the bow.
    for(const [x,z,turn] of [[.79,1.86,0],[.735,-2.1,.32]])
      hornCleat(g,m,[s*x,onDeck(z),z],{length:.152,ahead:[-s*Math.sin(turn),0,-Math.cos(turn)]});
    skeneChock(g,m,[s*.44,onDeck(-2.68),-2.68],{hand:s,ahead:[-s*.86,0,-.5]});
    // Splash well. Its rim runs forward from the notch and angles in to the
    // bulkhead, leaving a narrow deck in each corner.
    const inner=[[notch[0],aft],[.41,2.12],[.385,2.07],[.29,1.955],[0,1.955]];
    const outer=[[.71,aft],[.73,2.115],[.47,2.105],[.335,1.9],[0,1.9]];
    const at=(line,y,by=0)=>line.map(([x,z])=>[s*Math.max(0,x-by),y,z]);
    surface(g,gel,[at(inner,deck),at(outer,deck)],s>0);
    surface(g,gel,[at(inner,deck),at(inner,.43,.045)],s<0);
    surface(g,gel,[at(outer,deck),at(outer,.306)],s>0);
    // Drain tubes low in the transom and a ski eye above each.
    throughHull(g,m,[s*.6,.29,aft+.001],{up:[0,0,1]});
    towEye(g,m,[s*.7,.44,aft+.001],{up:[0,0,1],ahead:[0,1,0]});
  }
  stern(g,{gel,ice,rail});
  bow(g,{gel,steel,black,foam,seam});
  lettering(g);
  // A teardrop bow light on the tip, and a white light on a pole that plugs
  // into the starboard corner. With no top there is no other lamp aboard.
  g.userData.lights=[...comboBowLight(g,m,[0,onDeck(-2.7),-2.7]),
    ...allRoundLight(g,m,[.6,deck,2.165],{height:.92})];
}

// The transom is cut down in the middle for a 20 inch motor, only 5 inches
// below the corners. Close it from the mould section, runners included.
function stern(g,{gel,ice,rail}){
  const {side,bottom,...trim}=profiles[0],z=aft+.001;
  const [wide,narrow]=notch,[chine,base]=bottom[0],top=side[0][1];
  const x=y=>side[0][0]+(side.at(-1)[0]-side[0][0])*(top-y)/(top-side.at(-1)[1]);
  const cut=y=>narrow+(wide-narrow)*(y-mount)/(deck-mount);
  surface(g,ice,[bottom.map(([u])=>[u,base,z]).concat(bottom.slice(0,-1).reverse().map(([u])=>[-u,base,z])),
    bottom.map(([u,y])=>[u,y,z]).concat(bottom.slice(0,-1).reverse().map(([u,y])=>[-u,y,z]))]);
  surface(g,ice,[[[x(mount),mount,z],[-x(mount),mount,z]],[[chine,base,z],[-chine,base,z]]]);
  for(const s of [-1,1]){
    surface(g,ice,[[[s*cut(top),top,z],[s*side[0][0],top,z]],
      [[s*narrow,mount,z],[s*x(mount),mount,z]]],s>0);
    for(const strip of [trim.railTop,trim.steel,trim.railBase])surface(g,rail,strip.map(([u,y])=>{
      const out=aft+Math.max(0,u-trim.railTop[0][0]);
      return [[s*cut(y),y,out],[s*(trim.railTop[0][0]-.02),y,out],[s*u,y,aft]];
    }),s>0);
    // The moulded cheek of the notch, and the thickness of the transom.
    surface(g,gel,[[[s*wide,deck,aft+.004],[s*wide,deck,aft-.05]],[[s*narrow,mount,aft+.004],[s*narrow,mount,aft-.05]]],s<0);
  }
  box(g,gel,0,mount-.012,aft-.028,2*narrow,.03,.07,.01);
  box(g,gel,0,.425,(aft+1.955)/2,.72,.02,aft-1.955,.004);
}

function bow(g,{gel,steel,black,foam,seam}){
  // The casting deck covers the anchor locker. The step under the angler
  // is the same one as on the 190, but stands higher above the low sheer.
  const seat=.635,sole=[],feet=[];
  for(const {inside:[,a,b]} of profiles){
    if(a[2]>-1.4)continue;
    const v=(a[1]-seat)/(a[1]-b[1]),x=a[0]+(b[0]-a[0])*v,z=a[2]+(b[2]-a[2])*v;
    sole.push([[x,seat,z],[-x,seat,z]]);feet.push(b);
    if(!x)break;
  }
  surface(g,foam,sole,true);
  surface(g,gel,[[1,-1].map(v=>[v*feet[0][0],feet[0][1]-.002,feet[0][2]]),sole[0]],true);
  box(g,gel,0,.847,-2.39,.518,.267,.244,.069);
  // The lid tapers forward to a point, with its hinges to starboard.
  const lid=[[-.363,-1.52],[-.2,-1.97],[0,-2.015],[.2,-1.97],[.363,-1.52]].map(([x,z])=>[x,seat,z]);
  for(let i=0;i<5;i++)rod(g,seam,lid[i],lid[(i+1)%5],.005,.005,6);
  for(const [x,z] of [[.331,-1.6],[.244,-1.84]])hinge(g,{steel},[x,.6365,z],{ahead:[1,0,.36]});
  latch(g,{steel,black},[-.24,.6365,-1.74]);
  // The eye stands on the stem, a hand below the smirk.
  const eye=.42,j=profiles.findIndex(p=>p.bottom.at(-1)[1]>eye);
  const [a,b]=[profiles[j-1],profiles[j]].map(p=>p.bottom.at(-1)),stem=a[2]+(b[2]-a[2])*(eye-a[1])/(b[1]-a[1]);
  const lean=Math.hypot(b[1]-a[1],a[2]-b[2]);
  towEye(g,{steel},[0,eye,stem],{up:[0,(b[2]-a[2])/lean,(a[1]-b[1])/lean],ahead:[0,(b[1]-a[1])/lean,(b[2]-a[2])/lean]});
}

// The classic console is a low plain moulding, 30 inches across, with
// a short wraparound screen inside a stainless grab rail.
export function classicConsole(g,{gel,steel,black,rubber,glass}){
  const ring=(y,w,front,back,n=30)=>Array.from({length:n+1},(_,i)=>{
    const a=i/n*Math.PI*2,c=Math.cos(a),q=Math.sin(a),p=.3;
    return [w*Math.sign(c)*Math.abs(c)**p,y,(front+back)/2+(back-front)/2*Math.sign(q)*Math.abs(q)**p];
  });
  surface(g,gel,[ring(.308,.362,-.4,.17),ring(.95,.371,-.385,.19),ring(.99,.38,-.38,.225),
    ring(1.03,.384,-.375,.222),ring(1.17,.38,-.36,.15),ring(1.205,.369,-.345,.12),ring(1.218,.344,-.32,.095),ring(1.219,0,-.11,-.11)]);
  box(g,rubber,0,.325,.012,.7,.035,.35,.01);
  // Louvred doors in both sides, hinged forward, and one that drops down
  // below the wheel.
  for(const s of [-1,1])louvreDoor(g,{steel,black},{at:[s*.3672,.665,-.122],out:[s,-.0136,0],width:.335,height:.62,latch:-s});
  louvreDoor(g,{steel,black},{at:[0,.665,.182],out:[0,-.0153,1],width:.56,height:.47,drop:true,hinged:.052});
  const wrap=(w,z,back,y,n=32)=>Array.from({length:n+1},(_,j)=>{
    const a=(j/n-.5)*Math.PI,p=.42,c=Math.cos(a),u=Math.sin(a);
    return [w*Math.sign(u)*Math.abs(u)**p,y(c),back+(z-back)*c**p];
  });
  const base=wrap(.348,-.325,-.02,()=>1.212),edge=wrap(.33,-.265,.005,c=>1.25+.165*c**.4);
  surface(g,glass,base.map((p,i)=>[p,edge[i]]));
  screenTrim(g,{steel},base,{body:black,pitch:.11});
  pipe(g,steel,[[-.362,1.2,.02],[-.362,1.33,.0],[-.357,1.43,-.06],[-.339,1.455,-.2],[-.262,1.46,-.315],[-.12,1.46,-.345],
    [.12,1.46,-.345],[.262,1.46,-.315],[.339,1.455,-.2],[.357,1.43,-.06],[.362,1.33,.0],[.362,1.2,.02]],.0135,72,false,12);
  for(const x of [-.25,.25])rod(g,steel,[x,1.215,-.33],[x,1.46,-.322],.0115);
  for(const [x,z] of [[-.362,.02],[.362,.02],[-.25,-.33],[.25,-.33]])railBase(g,{steel},[x,1.205,z],{width:.05,radius:.0115});
}

// The Reversible Pilot Seat straddles a loose cooler. Its back swings over on
// two pairs of arms to face aft. The catalog's was all white by 1996. This
// one has the teak of the earlier boats.
export function pilotSeat(g,{gel,steel,foam,black,cushion}){
  box(g,foam,0,.505,1.035,.74,.36,.4,.04);
  box(g,gel,0,.712,1.035,.77,.075,.43,.024);
  for(const s of [-1,1]){
    box(g,black,s*.27,.665,1.247,.05,.12,.018,.008);
    // Slab ends on the sole, tied together under the cushion.
    for(const z of [.84,1.215])box(g,gel,s*.455,.6,z,.034,.59,.085,.012);
    box(g,gel,s*.455,.375,1.027,.034,.07,.4,.012);
    box(g,gel,s*.455,.855,1.027,.034,.085,.47,.012);
    pipe(g,steel,[[s*.4,.86,.82],[s*.4,.6,.72],[s*.385,.435,.62],[s*.33,.434,.579],[0,.434,.579]],.0155,34,false,10);
  }
  box(g,gel,0,.858,1.022,.9,.06,.44,.016);
  cushion(g,0,.915,1.018,.93,.075,.47);
  // Dark piping round the top of the cushion.
  pipe(g,black,Array.from({length:32},(_,i)=>{
    const t=i*Math.PI/16,p=.22,c=Math.cos(t),q=Math.sin(t);
    return [.462*Math.sign(c)*Math.abs(c)**p,.939,1.018+.232*Math.sign(q)*Math.abs(q)**p];
  }),.0042,96,true,6);
  // Each end of the back hangs on two parallel tubes from the seat's side.
  const back=teakBack(g,{steel,gel,foam},{at:[0,.965,1.212],width:.93,height:.315,lean:.14});
  for(const s of [-1,1]){
    endBlock(back,{steel},s,{x:s*.465,y:.075,z:-.012});
    for(const z of [-.027,.027])rod(g,steel,[s*.503,.79,.985+z],[s*.503,1.075,1.207+z],.0095,.0095,12);
    box(g,steel,s*.494,.8,.99,.02,.05,.1,.006);
  }
}

function lettering(g){
  const logo=paint(768,256,c=>{
    c.fillStyle=c.strokeStyle='#b5271f';
    c.font='900 44px Arial';c.fillText('BOSTON',96,70,210);
    c.font='900 116px Arial';c.fillText('WHALER',60,176,540);
    c.lineWidth=13;c.beginPath();c.moveTo(20,216);c.lineTo(566,216);
    c.quadraticCurveTo(692,212,736,44);c.stroke();
  });
  const name=paint(512,72,c=>{
    c.fillStyle='#1b2a38';c.textAlign='center';c.font='bold 52px Arial';
    c.fillText('MONTAUK 17',256,55,490);
  });
  const ink=new T.MeshStandardMaterial({map:logo,transparent:true,forceSinglePass:true,depthWrite:false,side:T.DoubleSide});
  const small=ink.clone();small.map=name;
  for(const s of [-1,1]){
    surface(g,ink,sidePanel(stations,profiles,s,1.72,.62,.095,.2));
    surface(g,small,sidePanel(stations,profiles,s,1.12,.4,.1,.056));
  }
}
