import * as T from 'three';
import {moulds,bottomEdges,hullSections,bowRail,railRadius,railSteps} from './hull.js';
import {creased,finish,box,mesh,rod,pipe,surface,seamless,paint} from './shapes.js';
import {sidePanel} from './montauk17.js';
import {louvreDoor,swimPlatform} from './teak.js';
import {transom} from './transom.js';
import {railBase,railTee,grabRail,pullUpCleat,rodHolder,rocketLauncher,towEye,throughHull,scupper,fuelFill,fuelVent,
  latch,hinge,deckPlate,sideLight,allRoundLight,spreaderLight} from './whaler-fittings.js';

// The 1996 Outrage 19 with the console and T-top it is usually seen with.
const {stations}=moulds['19'],profiles=hullSections('19');
const aft=stations[0][0],seat=.635;
const heightAt=z=>{
  const j=Math.max(1,stations.findIndex(v=>v[0]<=z)),a=stations[j-1],b=stations[j];
  return a[2]+(b[2]-a[2])*(a[0]-z)/(a[0]-b[0])+.03;
};
const outline=(g,m,path,r=.005)=>path.forEach((p,i)=>rod(g,m,p,path[(i+1)%path.length],r,r,6));

export function outrageShell(g,m){
  const {gel,ice,rail,steel,black}=m,lights=g.userData.lights=[];
  for(const s of [-1,1]){
    for(const [name,material] of Object.entries({
      gunwale:gel,inside:gel,railTop:rail,steel:rail,railBase:rail,side:ice,chine:ice,bottom:ice
    })){
      const rows=[];
      for(const profile of profiles){
        const row=profile[name];
        if(!row)continue;
        rows.push(row.map(([x,y,z])=>[s*x,y,z]));
        if(name==='inside'&&row.every(p=>p[0]===0))break;
      }
      const inward=name==='inside'||name==='gunwale';
      if(name==='bottom')creased(g,material,rows,bottomEdges('19'),s<0);
      else if(name==='chine')creased(g,material,rows,[1],s<0);
      else surface(g,material,rows,inward?s>0:s<0);
    }
    sole(g,m,s);
    // Each side runs to the centre, where the two meet as one tube. The
    // stanchions lean farther forward as the rail draws ahead of the deck.
    const path=bowRail(s,'19');
    pipe(g,steel,path,railRadius,railSteps,false,16);
    const away=(p,q)=>q.map((v,k)=>v-p[k]);
    railBase(g,m,path[0].map((v,k)=>k===1?heightAt(.4):v),{post:away(path[0],path[1])});
    for(const [i,x,z] of [[3,1.085,-.32],[5,1.0,-1.45],[7,.79,-2.27]]){
      const from=[s*x,heightAt(z),z],post=away(from,path[i]);
      rod(g,steel,from,path[i],.0125);
      railBase(g,m,from,{post});
      railTee(g,m,path[i],{run:away(path[i-1],path[i+1]),branch:post.map(v=>-v),radius:railRadius,post:.0125});
    }
    // A stainless cap protects the rub rail at the stem.
    for(const name of ['railTop','steel','railBase'])surface(g,steel,profiles.slice(-5).map(p=>
      p[name].map(([x,y,z])=>[s*(x+(x&&.003)),y,z-.003])),s<0);
    // Pull-up cleats stand ready for a line, each along the sheer.
    for(const [x,z,turn] of [[1.13,2.62,0],[1.03,-1.85,.2]])
      pullUpCleat(g,m,[s*x,heightAt(z),z],{raised:true,ahead:[-s*Math.sin(turn),0,-Math.cos(turn)]});
    for(const z of [2.2,.62])rodHolder(g,m,[s*1.145,heightAt(z),z]);
    // Quarter seats on each side of the well. The oil tank is under the
    // starboard cushion. To port the chest stands on the livewell lid.
    box(g,gel,s*.79,.741,2.73,.6,.17,.3,.026);
    box(g,gel,s*.77,.42,2.655,.55,.53,.2,.02);
    if(s>0){
      box(g,gel,.76,.45,2.27,.52,.283,.56,.032);
      m.cushion(g,.76,.65,2.27,.5,.13,.54);
    }else{
      box(g,gel,-.578,.43,1.985,.511,.244,.952,.036);
      for(const z of [1.689,2.281])box(g,black,-.578,.556,z,.438,.012,.061,.005);
    }
    const lid=[[.58,2.64],[1,2.64],[1,2.85],[.58,2.85]].map(([x,z])=>[s*x,.827,z]);
    outline(g,m.seam,lid);
    latch(g,m,[s*.79,.826,2.68]);
    // Drains and a tow eye, square to the leaning transom.
    const on=(x,y)=>[s*x,y,aft-.23*(profiles[0].side[0][1]-y)+.002],up=[0,-.224,.975];
    scupper(g,m,on(.86,.3),{up,ahead:[0,1,0]});
    throughHull(g,m,on(.98,.62),{up});
    towEye(g,m,on(.44,.17),{up,ahead:[0,1,0]});
    // Separate red and green lamps on the gunwales. Each stands on a moulded
    // pad, so the rising bow does not hide it from a boat ahead.
    box(g,gel,s*.72,heightAt(-2.62)+.02,-2.62,.086,.056,.176,.012);
    lights.push(...sideLight(g,m,[s*.72,heightAt(-2.62)+.047,-2.62],{kind:s<0?'port':'starboard',up:[0,1,0],scale:1.6}));
  }
  transom(g,{ice,lip:rail,railTop:rail,steel:rail,railBase:rail},{section:profiles[0],aft,well:.475,mount:.32});
  // To port of the motor, a hand above the water and under the scupper.
  const face=y=>aft-.23*(profiles[0].side[0][1]-y)+.002;
  swimPlatform(g,m,[-.752,.238,face(.238)+.004],face);
  box(g,gel,0,.306,2.655,.96,.03,.31,.01);
  box(g,gel,0,.44,2.54,.98,.31,.05,.02);
  deckPlate(g,m,[.3,.321,2.64],{bore:.05});
  bow(g,m);
  // The fuel fill is in the starboard gunwale with its vent below the rail.
  fuelFill(g,m,[1.145,heightAt(1.45),1.45]);
  fuelVent(g,m,sidePanel(stations,profiles,1,1.62,.02,.05,.01)[1][9],{up:[1,0,0]});
  // The all-round white on its pole plugs into the starboard quarter.
  lights.push(...allRoundLight(g,m,[1.145,heightAt(2.42),2.42]));
  towEye(g,m,[0,.8,-2.878],{up:[0,-.35,-1],ahead:[0,1,0],bar:.0127,width:.05,reach:.06});
  lettering(g);
}

// One fan-shaped locker lid covers the casting deck and the anchor stows
// under a hatch at the stem.
// The step under the angler is the one on every boat.
function bow(g,m){
  const {gel,black,foam,seam}=m;
  const deck=[];
  for(const {inside:[,a,b]} of profiles){
    if(a[2]>-1.4)continue;
    const v=(a[1]-seat)/(a[1]-b[1]),x=a[0]+(b[0]-a[0])*v,z=a[2]+(b[2]-a[2])*v;
    deck.push([[x,seat,z],[-x,seat,z]]);
    if(!x)break;
  }
  surface(g,foam,deck,true);
  surface(g,gel,[deck[0].map(([x,,z])=>[x,.306,z]),deck[0]]);
  box(g,gel,0,.847,-2.39,.518,.267,.244,.069);
  const lid=[[-.62,-1.5],[.62,-1.5],[.6,-1.86],[.5,-2.08],[.3,-2.24],[-.3,-2.24],[-.5,-2.08],[-.6,-1.86]];
  outline(g,seam,lid.map(([x,z])=>[x,seat,z]));
  for(const x of [-.22,.22])hinge(g,{steel:black},[x,seat+.001,-2.24]);
  latch(g,m,[0,seat+.001,-1.56]);
  outline(g,seam,[[-.17,-2.62],[.17,-2.62],[.13,-2.81],[-.13,-2.81]].map(([x,z])=>[x,heightAt(z)+.016,z]));
  latch(g,m,[0,heightAt(-2.66)+.014,-2.66]);
}

// The cockpit sole with a fish box let into each side of it, between the
// legs of the T-top. A lid drops flush into its gutter, which drains aft.
const well={inner:.53,outer:.915,fore:-.615,stern:.125,level:.308,depth:.024};
function sole(g,m,s){
  const {gel,foam,black,rubber}=m,{inner,outer,fore,stern,level,depth}=well;
  const ends=profiles.map(p=>p.floor?.[1]).filter(Boolean),stop=ends.findIndex(p=>!p[0]);
  const edge=stop<0?ends:ends.slice(0,stop+1);
  const across=z=>{
    const j=Math.max(1,edge.findIndex(p=>p[2]<=z)),a=edge[j-1],b=edge[j],t=(z-a[2])/(b[2]-a[2]);
    return a.map((v,k)=>k===2?z:v+(b[k]-v)*t);
  };
  const strip=(rows,from,to)=>surface(g,foam,rows.map(p=>[[s*from,p[1],p[2]],[s*(to??p[0]),p[1],p[2]]]),s<0);
  const between=edge.filter(p=>p[2]<stern&&p[2]>fore);
  const beside=[across(stern),...between,across(fore)];
  strip([...edge.filter(p=>p[2]>=stern),across(stern)],0);
  strip(beside,0,inner);strip(beside,outer);
  strip([across(fore),...edge.filter(p=>p[2]<=fore)],0);
  // Straight sides fall to a gutter that runs right round the lid.
  const mid=[(inner+outer)/2,(fore+stern)/2],low=level-depth;
  const ring=(x,z,y)=>[[x,z],[-x,z],[-x,-z],[x,-z],[x,z]].map(([u,v])=>[s*mid[0]+u,y,mid[1]+v]);
  const w=(outer-inner)/2,l=(stern-fore)/2,gap=.013;
  surface(g,gel,[ring(w,l,level),ring(w,l,low),ring(0,0,low)]);
  const plate=(skin,inset,r,y,h,bevel)=>{
    const x=w-gap-inset-bevel,z=l-gap-inset-bevel,shape=new T.Shape();
    for(const [cx,cz,q] of [[x-r,z-r,0],[r-x,z-r,1],[r-x,r-z,2],[x-r,r-z,3]])shape.absarc(cx,cz,r,q*Math.PI/2,(q+1)*Math.PI/2);
    const lid=mesh(g,new T.ExtrudeGeometry(shape,{depth:h-bevel*2,bevelSize:bevel,bevelThickness:bevel,
      bevelEnabled:bevel>0,bevelSegments:2,curveSegments:5}),skin,s*mid[0],y-h+bevel,mid[1]);
    lid.rotation.x=-Math.PI/2;
  };
  // A gasket under the lip, the smooth lid, and nonskid inside its border.
  plate(rubber,.002,.02,level-.012,.008,0);
  plate(gel,0,.022,level,.011,.003);
  plate(foam,.034,.016,level+.0007,.003,.0006);
  const lip=level+.0002;
  for(const x of [-.105,.105])hinge(g,m,[s*mid[0]+x,lip,fore+gap/2]);
  latch(g,m,[s*mid[0],lip,stern-.05]);
  // The gutter drains overboard from its two aft corners.
  for(const x of [-1,1])rod(g,black,[s*mid[0]+x*(w-.0065),low,stern-.0065],[s*mid[0]+x*(w-.0065),low+.001,stern-.0065],.0055,.0055,10);
}

function lettering(g){
  const sheet=map=>new T.MeshStandardMaterial({map,transparent:true,forceSinglePass:true,depthWrite:false,side:T.DoubleSide});
  const logo=sheet(paint(768,224,c=>{
    c.fillStyle=c.strokeStyle='#8a1c28';
    c.font='italic 900 42px Arial';c.fillText('BOSTON',70,52,190);
    c.fillRect(290,36,300,9);
    c.font='italic 900 118px Arial';c.fillText('WHALER',48,152,540);
    c.lineWidth=13;c.beginPath();c.moveTo(24,190);c.lineTo(580,190);
    c.quadraticCurveTo(668,188,706,22);c.stroke();
  }));
  const script=sheet(paint(640,112,c=>{
    c.fillStyle='#8a1c28';c.textAlign='center';c.font='italic bold 92px Georgia, serif';
    c.fillText('Outrage 19',320,82,610);
  }));
  const stripe=finish(0x8a1c28,.42,.05,{side:T.DoubleSide});
  for(const s of [-1,1]){
    const panel=(...at)=>sidePanel(stations,profiles,s,...at);
    surface(g,logo,panel(2.36,.7,.115,.2));
    surface(g,script,panel(.28,.5,.05,.088));
    // One thin line under the rail, broken for the name.
    for(const [mid,span] of [[1.705,2.27],[-.86,1.7]])surface(g,stripe,panel(mid,span,.075,.021));
  }
}

// Rounded-rectangle section of the console, front edge to back edge.
function plan([y,w,front,back,r=.075]){
  const path=[];
  for(const [cx,cz,a] of [[w-r,back-r,0],[r-w,back-r,1],[r-w,front+r,2],[w-r,front+r,3]])
    for(let i=0;i<=6;i++){
      const t=(a+i/6)*Math.PI/2;
      path.push([cx+r*Math.cos(t),y,cz+r*Math.sin(t)]);
    }
  path.push(path[0]);
  return path;
}
// The lower molding has a shelf across the front. A narrower housing holds
// the electronics behind a black flap above the gauges, and the dash hangs
// where the wheel and the skipper's hands expect it.
export function outrageConsole(g,m){
  const {gel,steel,black,glass}=m;
  const lid=(y,w,front,back)=>surface(g,gel,[[[-w,y,front],[w,y,front]],[[-w,y,back],[w,y,back]]],true);
  seamless(surface(g,gel,[[.306,.492,-.8,.2],[.36,.486,-.79,.193],[1.05,.48,-.772,.193],[1.085,.476,-.766,.186],
    [1.105,.462,-.752,.17],[1.11,.44,-.73,.15]].map(plan),true));
  lid(1.11,.44,-.71,.13);
  seamless(surface(g,gel,[[1.08,.478,-.57,.215],[1.12,.478,-.565,.24],[1.2,.476,-.553,.227],[1.42,.466,-.495,.115],
    [1.56,.452,-.455,.042],[1.588,.44,-.442,.02],[1.598,.415,-.42,-.005]].map(plan),true));
  lid(1.598,.415,-.4,-.02);
  // Electronics panel above the dash. The radio in it comes with the dash.
  const flap=new T.Group();flap.position.set(0,1.502,.082);flap.rotation.x=-.488;flap.updateMatrix();
  box(flap,black,0,0,0,.82,.148,.018,.006);
  for(const x of [-.39,-.2,.2,.39])for(const y of [-.066,.066])rod(flap,steel,[x,y,.008],[x,y,.0115],.0055,.0055,8);
  for(const part of [...flap.children]){part.applyMatrix4(flap.matrix);g.add(part)}
  // Aft locker beside the skipper's feet, then a teak door in each side.
  box(g,black,.17,.8,.196,.36,.26,.016,.006);
  box(g,black,.17,.8,.205,.31,.21,.012,.005);
  rod(g,steel,[.17,.87,.21],[.17,.87,.217],.013);
  for(const s of [-1,1])louvreDoor(g,m,{at:[s*.484,.72,-.17],out:[s,.0088,0],width:.465,height:.665,latch:-s});
  // Cup and rod recesses along the shelf.
  for(const x of [-.36,-.12,.12,.36]){
    rod(g,gel,[x,1.108,-.66],[x,1.116,-.66],.045,.041,20);
    rod(g,black,[x,1.116,-.66],[x,1.1175,-.66],.034,.034,20);
  }
  // A square screen of flat acrylic stands inside a stainless hoop. It is
  // kept below the skipper's eye line.
  const high=1.8,front=-.43,fore=-.36,after=.0,w=.44;
  surface(g,glass,[[1.585,1.585],[high-.012,high-.012]].map(([y],i)=>{
    const z=i?fore:front;
    return [[-w,y,after],[-w,y,z+.05],[-w+.05,y,z],[w-.05,y,z],[w,y,z+.05],[w,y,after]];
  }));
  for(const s of [-1,1]){
    const x=s*(w+.026);
    pipe(g,steel,[[x,1.27,.06],[x+s*.012,1.33,.09],[x,1.45,.085],[x,high-.07,.035],[x,high-.012,.0],
      [x,high,-.06],[x,high,-.25],[x,high-.006,fore+.02],[x,high-.05,fore-.02],[x,1.5,-.462]],.0135,60,false,12);
    rod(g,steel,[s*.466,1.27,.06],[x+s*.006,1.27,.06],.024,.02,14);
    rod(g,steel,[s*.45,1.5,-.462],[x+s*.006,1.5,-.462],.022,.018,14);
    // Grab rail along the shelf beside the front seat.
    grabRail(g,m,[s*.48,1.035,-.71],[s*.48,1.035,-.42],{up:[s,0,0],rise:.058});
  }
  for(const [y,z] of [[high,-.03],[high,fore+.03],[1.632,.055]])rod(g,steel,[-w-.026,y,z],[w+.026,y,z],.0125,.0125,12);
}

// Bare pipe and laced canvas after the T-tops of 1996. Two pairs of legs
// stand beside the console and lean together, with rungs between them.
export function outrageTop(g,m){
  const {canvas,steel,black,vinyl}=m;
  const pipework=finish(0xd3d8dc,.3,.82,{side:T.DoubleSide}),lace=finish(0xf4f3ec,.7);
  const crown=2.335,front=-1.12,back=1.17,wide=.93;
  const deck=(x,z)=>{
    const u=x/wide,v=(z-(front+back)/2)/((back-front)/2);
    return crown-.042*u*u-.03*v*v-.05*Math.max(0,-v-.7);
  };
  // The frame is a rounded rectangle, bent once from a single tube.
  const edge=(inset,drop=0)=>{
    const path=[],r=.2-inset*.7,w=wide-inset,a=front+inset,b=back-inset;
    for(const [cx,cz,q] of [[w-r,b-r,0],[r-w,b-r,1],[r-w,a+r,2],[w-r,a+r,3]]){
      for(let i=0;i<=7;i++){
        const t=(q+i/7)*Math.PI/2,x=cx+r*Math.cos(t),z=cz+r*Math.sin(t);
        path.push([x,deck(x,z)-drop,z]);
      }
      // Enough points along each straight to follow the crown.
      const next=[[r-w,b],[-w,a+r],[w-r,a],[w,b-r]][q],from=path.at(-1);
      for(let i=1;i<8;i++){
        const x=from[0]+(next[0]-from[0])*i/8,z=from[2]+(next[1]-from[2])*i/8;
        path.push([x,deck(x,z)-drop,z]);
      }
    }
    return path;
  };
  const frame=edge(0),hem=edge(.045);
  pipe(g,pipework,frame,.0215,150,true,10);
  pipe(g,canvas,hem,.011,150,true,6);
  // The cloth is one panel inside the hem, a grid pulled to its outline.
  const w=wide-.045,a=front+.045,b=back-.045,r=.2-.045*.7;
  const cloth=Array.from({length:49},(_,j)=>{
    const z=a+(b-a)*j/48,end=Math.max(0,r-Math.min(z-a,b-z));
    const half=w-r+Math.sqrt(Math.max(0,r*r-end*end));
    return Array.from({length:21},(v,i)=>{
      const x=half*(1-i/10);
      return [x,deck(x,z)+.002,z];
    });
  });
  surface(g,canvas,cloth);
  // White line laced round the frame through grommets in the hem.
  const loop=new T.CatmullRomCurve3(frame.map(p=>new T.Vector3(...p)),true);
  const ties=112,tangent=new T.Vector3(),up=new T.Vector3(0,0,1);
  for(let i=0;i<ties;i++){
    const u=i/ties,p=loop.getPointAt(u);loop.getTangentAt(u,tangent);
    const inward=new T.Vector3(-tangent.z,0,tangent.x).normalize();
    if(inward.dot(p)>0)inward.negate();
    const tie=mesh(g,new T.TorusGeometry(.029,.0038,4,11),lace,
      p.x+inward.x*.014,p.y,p.z+inward.z*.014);
    // Lean alternate turns so the line reads as one spiral.
    tie.quaternion.setFromUnitVectors(up,tangent.addScaledVector(inward,.35).normalize());
  }
  const tube=(path,size=.021,n=24)=>pipe(g,pipework,path,size,n,false,10);
  for(const z of [-.62,-.05,.52])tube([1,.6,.2,-.2,-.6,-1].map(u=>[u*wide,deck(u*wide,z)-.026,z]),.0165,16);
  for(const s of [-1,1]){
    const x=s*.618,under=(u,z)=>deck(u,z)-.03;
    // Fore and aft bearer, then the legs with a sweep out under the canvas.
    tube([[x,under(x,-.98),-.98],[x,under(x,-.3),-.3],[x,under(x,.4),.4],[x,under(x,1.05),1.05]],.0185,20);
    tube([[x,.32,-.7],[x,1.1,-.6],[x,1.75,-.505],[x,2.1,-.5],[x,2.23,-.6],[x,under(x,-.8),-.8]],.0225,30);
    tube([[x,.32,.21],[x,1.1,.135],[x,1.75,.075],[x,2.1,.1],[x,2.23,.24],[x,under(x,.5),.5]],.0225,30);
    for(const z of [-.7,.21]){
      rod(g,steel,[x,.306,z],[x,.32,z],.062,.058,18);
      for(const k of [-1,1])rod(g,black,[x+k*.043,.32,z],[x+k*.043,.324,z],.008);
    }
    for(const y of [.68,1.98]){
      const lean=y<1?[-.655,.176]:[-.499,.088];
      rod(g,pipework,[x,y,lean[0]],[x,y,lean[1]],.0165,.0165,10);
    }
    rod(g,pipework,[x,2.03,-.5],[s*.86,under(.86,-.5),-.5],.0145);
    rod(g,pipework,[x,2.03,.09],[s*.86,under(.86,.3),.3],.0145);
  }
  // The lamp keeps the place that the night lights expect.
  rod(g,steel,[0,2.234,.072],[0,2.262,.072],.08,.08,20);
  rod(g,vinyl,[0,2.228,.072],[0,2.235,.072],.066,.066,20);
  rod(g,pipework,[-.618,2.274,.072],[.618,2.274,.072],.0155);
  // Four rocket launchers lean aft from the back of the frame.
  const rack=1.215;
  rod(g,pipework,[-.72,2.17,rack-.075],[.72,2.17,rack-.075],.0165);
  for(const s of [-1,1])rod(g,pipework,[s*.72,2.17,rack-.075],[s*.72,deck(.72,1.1)-.01,1.13],.0145);
  for(const x of [-.63,-.21,.21,.63]){
    rocketLauncher(g,m,[x,2.1,rack-.1],{axis:[0,.3,.115],length:.33,body:pipework,radius:.0285});
  }
  // Whip antenna, folded down along the port side of the frame.
  box(g,black,-.9,2.36,-.78,.04,.05,.07,.01);
  rod(g,lace,[-.9,2.385,-.78],[-.955,2.47,1.33],.009,.005,8);
  // Deck floods under the canvas light the cockpit and the casting deck.
  g.userData.lights=[[-.5,.93,.44],[.5,.93,.44],[-.4,-.9,-.44],[.4,-.9,-.44]].flatMap(([x,z,out])=>
    spreaderLight(g,m,[x,deck(x,z)-.085,z],{aim:[0,-.9,out]}));
}
