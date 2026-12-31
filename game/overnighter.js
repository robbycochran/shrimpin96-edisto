// Grady-White 204-C, 1990 brochure pp. 18–19. The shorter, closed cuddy
// leaves the game's basket and casting step in their usual places.
import * as T from 'three';
import {boats} from './boats.js';
import {bowRail,railRadius,railSteps,hullSections,moulds} from './hull.js';
import {surface,box,pipe,rod,finish,paint} from './shapes.js';
import {transom,veeSide} from './transom.js';
import {sidePanel} from './montauk17.js';
import {louvreDoor} from './teak.js';
import {comboBowLight,allRoundLight,pullUpCleat,towEye,railBase,railTee,rodHolder,grabRail,
  deckPlate,fuelFill,hinge,latch} from './whaler-fittings.js';

const id='204c',rig=boats[id],{stations}=moulds[id],aft=stations[0][0],deck=.635;
const away=(p,q)=>q.map((v,k)=>v-p[k]);
const height=z=>{
  const j=stations.findIndex(row=>row[0]<=z),a=stations[j-1],b=stations[j];
  return a[2]+(b[2]-a[2])*(a[0]-z)/(a[0]-b[0])+.042;
};

export function overnighterShell(g,m){
  const {gel,ice,steel,foam,rubber,black}=m,sections=hullSections(id);
  for(const s of [-1,1]){
    veeSide(g,m,id,sections,s,rubber);
    const path=bowRail(s,id);
    pipe(g,steel,path,railRadius,railSteps,false,12);
    railBase(g,m,path[0],{post:away(path[0],path[1])});
    for(const [i,x,z] of [[3,1.106,.225],[4,1.086,-.58],[5,1.015,-1.22],[6,.94,-1.83],[7,.795,-2.36],[9,.373,-2.91]]){
      const foot=[s*x,height(z),z],post=away(foot,path[i]);
      rod(g,steel,foot,path[i],.011);
      railBase(g,m,foot,{post});
      railTee(g,m,path[i],{run:away(path[i-1],path[i+1]),branch:away(path[i],foot),radius:railRadius,post:.011});
    }
    for(const [x,,z] of rig.cleats)pullUpCleat(g,m,[s*x,height(z),z],{raised:true,ahead:[z<0?-s*.32:0,0,-1]});
    for(const z of [1.24,2.08])rodHolder(g,m,[s*1.098,height(z),z]);
    // Twin aft wells, with the port cushion lifted out to carry the cooler.
    box(g,gel,s*.735,.575,2.676,.514,.525,.24,.033);
    // Cap the gap between the well lid and the rub rail. Follow the
    // transom lean below the rim so the boxes stay inside the hull.
    const lip=sections[0].gunwale;
    surface(g,gel,lip.map(([x,y,z])=>[[s*.475,y,z],[s*x,y,z]]),s<0);
    box(g,gel,s*.727,.86,2.779,.507,.089,.272,.014);
    box(g,foam,s*.733,.908,2.764,.45,.018,.228,.008);
    if(s>0){
      box(g,gel,.76,.456,2.3,.487,.298,.55,.032);
      m.cushion(g,.76,.66,2.297,.485,.11,.514);
      box(g,m.vinyl,.76,.771,2.574,.48,.182,.077,.031);
    }else{
      box(g,gel,-.578,.43,1.985,.511,.244,.952,.036);
      for(const z of [1.689,2.281])box(g,black,-.578,.556,z,.438,.012,.061,.005);
    }
  }
  const band=finish(0x192124,.88,0,{side:T.DoubleSide});
  transom(g,{ice,lip:rubber,railTop:band,steel:band,railBase:band},
    {section:sections[0],aft,well:.475,mount:.32});
  box(g,gel,0,.304,2.658,.96,.03,.31,.01);
  box(g,gel,0,.439,2.535,.98,.31,.05,.02);
  deckPlate(g,m,[.31,.32,2.64],{bore:.05});
  fuelFill(g,m,[-1.096,height(1.65),1.65]);
  // The two side passages rise to the same level as the casting deck.
  const rows=[],walk=[];
  for(const {inside:[,a,b]} of sections){
    if(a[2]>.19)continue;
    const t=(a[1]-deck)/(a[1]-b[1]),x=a[0]+(b[0]-a[0])*t,z=a[2]+(b[2]-a[2])*t;
    if(z>=-1.4)walk.push([x,deck,z]);
    if(z<=-1.4)rows.push([[x,deck,z],[-x,deck,z]]);
    if(!x)break;
  }
  // Port stays clear past the bait pail. The starboard return narrows
  // beside the catch basket. Both inboard edges drop to the cockpit sole.
  for(const s of [-1,1]){
    const path=walk.map(([x,y,z])=>[[s*(z<-.9?(s>0?.748:.625):.68),y,z],[s*x,y,z]]);
    surface(g,foam,path,s<0);
    const wall=path.map(([p])=>[p,[p[0],.308,p[2]]]);
    surface(g,gel,wall,s>0);
    surface(g,gel,[path[0],path[0].map(([x,,z])=>[x,.308,z])],s>0);
  }
  surface(g,foam,rows,true);
  surface(g,gel,[rows[0].map(([x,,z])=>[x,.308,z]),rows[0]],true);
  box(g,gel,0,.804,-2.39,.518,.346,.244,.032);
  box(g,foam,0,.979,-2.39,.5,.008,.231,.003);
  towEye(g,m,rig.eye,{up:[0,-.46,-.89],ahead:[0,.89,-.46]});
  g.userData.lights=[...comboBowLight(g,m,[0,height(-3.045),-3.045],{style:'dome'}),
    ...allRoundLight(g,m,[1.087,height(2.738),2.738],{height:1.25})];
  cove(g,sections);
}

function cove(g,sections){
  const navy=finish(0x152540,.41,.07,{side:T.DoubleSide});
  const map=paint(768,128,c=>{
    c.fillStyle='#152540';c.font='bold 85px Georgia, serif';c.textAlign='center';
    c.fillText('GRADY-WHITE',384,93,687);
  });
  const name=new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  for(const s of [-1,1]){
    const panel=(...args)=>sidePanel(stations,sections,s,...args);
    surface(g,name,panel(2.025,1.13,.013,.131));
    for(const [mid,len] of [[-.55,4.16],[2.665,.29]])surface(g,navy,panel(mid,len,.055,.046));
    surface(g,navy,panel(.09,5.44,.117,.01));
  }
}

export function walkaround(g,m){
  const {gel,steel,foam,black,glass,vinyl}=m;
  const dark=finish(0x182635,.22,.32,{side:T.DoubleSide});
  // Chamfered forward corners and a raked brow over the hatch.
  box(g,gel,0,.625,-.352,1.404,.637,1.02,.065);
  const shape=(y,w,z)=>[[w,y,.16],[w,y,z+.126],[w-.05,y,z+.047],[w-.16,y,z],
    [.16-w,y,z],[.05-w,y,z+.047],[-w,y,z+.126],[-w,y,.16],[w,y,.16]];
  surface(g,gel,[shape(.89,.694,-.917),shape(1.345,.652,-.816),shape(1.402,.62,-.765)],true);
  box(g,gel,0,1.382,-.332,1.332,.076,1.019,.035);
  box(g,gel,.774,1.379,-.106,.323,.081,.468,.029);
  louvreDoor(g,m,{at:[-.117,.846,.176],out:[0,0,1],width:.486,height:.954});
  box(g,gel,.53,1.13,.118,.78,.203,.218,.025);
  box(g,gel,.53,1.322,.068,.782,.266,.121,.02).rotation.x=-.478;
  for(const s of [-1,1]){
    const x=s*.45;
    box(g,gel,s*.847,.394,.311,.244,.165,.246,.021);
    // One long smoked slider and its aluminium sash on either side.
    const sash=(y,z)=>[s*(.705-.092*(y-.89)),y,z];
    const corners=[sash(1.052,-.739),sash(1.052,.084),sash(1.32,.084),sash(1.32,-.641)];
    const [a0,a1,b1,b0]=corners;
    surface(g,dark,[[a0,a1],[b0,b1]],s>0);
    for(const [i,p] of corners.entries())rod(g,steel,p,corners[(i+1)%4],.012);
    rod(g,steel,sash(1.052,-.291),sash(1.32,-.291),.007);
    // Twin pedestal chairs over insulated fish boxes.
    box(g,gel,x,.493,1.043,.542,.37,.576,.026);
    box(g,foam,x,.688,1.043,.538,.036,.572,.016);
    box(g,black,x,.492,1.335,.408,.226,.013,.005);
    for(const k of [-1,1])hinge(g,m,[x+k*.166,.707,.79]);
    rod(g,steel,[x,.696,1.035],[x,.737,1.035],.131,.107,24);
    rod(g,steel,[x,.732,1.035],[x,1.042,1.035],.054,.054,20);
    box(g,gel,x,1.035,1.03,.56,.073,.54,.035);
    m.cushion(g,x,1.101,1.015,.561,.102,.54);
    box(g,gel,x,1.24,1.31,.569,.459,.084,.039).rotation.x=.142;
    box(g,vinyl,x,1.314,1.263,.535,.28,.11,.049).rotation.x=.142;
    // A raked split screen with triangular wings and a stainless frame.
    const edge=s>0?.915:-.66;
    const a=[0,1.421,-.54],b=[edge,1.421,-.32],c=[edge*.924,1.983,.104],
      d=[0,1.983,-.079],e=[edge+s*.053,1.244,.655];
    surface(g,glass,[[a,b,e],[d,c,c]],s>0);
    const foot=[e[0],.964,.655],root=[edge,.964,s>0?-.32:.103];
    const start=s>0?b:b.map((v,i)=>v+(e[i]-v)*.434);
    surface(g,gel,[[root,foot],[start,e]],s>0);
    rod(g,dark,root,foot,.008);
    rod(g,steel,e,foot,.014);
    // The lower coaming also carries the narrow blue model flash.
    const mark=(u,v)=>root.map((n,i)=>n+(foot[i]-n)*u+v*(i===1?1:0)+(i===0?s*.007:0));
    surface(g,dark,[[mark(.09,.221),mark(.87,.092)],[mark(.09,.221),mark(.74,.163)]],s>0);
    if(s>0){
      // Park the wiper against the outboard mullion, clear of the horizon.
      rod(g,black,[.879,1.433,-.332],[.721,1.687,-.178],.009);
      rod(g,black,[.736,1.477,-.34],[.704,1.926,.004],.011);
    }
    for(const [u,v] of [[a,b],[b,c],[c,d],[c,e],[b,e]])rod(g,steel,u,v,.017);
    if(s>0)rod(g,steel,a,d,.018);
  }
  // Footrests for the companion and skipper.
  box(g,gel,-.486,.912,.431,.511,.047,.26,.016);
  for(const x of [-.683,-.294])rod(g,steel,[x,.716,.175],[x,.892,.458],.014);
  grabRail(g,m,[-.627,1.37,.203],[-.281,1.37,.203],{up:[0,0,1]});
  rod(g,steel,[.038,.634,.586],[.815,.634,.586],.023);
  for(const x of [.038,.815])rod(g,steel,[x,.634,.586],[x,.59,.167],.021);
  box(g,gel,0,1.434,-.695,.522,.045,.235,.02);
  box(g,dark,0,1.46,-.695,.471,.017,.199,.008);
  latch(g,m,[0,1.472,-.66]);
}
