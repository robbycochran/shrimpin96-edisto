// A mid-90s flats rig. The deck stays open above the low molded toe rail.
// Dimensions from Mako's 1994 table, fittings and layout estimated for play.
import * as T from 'three';
import {boats} from './boats.js';
import {bowRail,railRadius,railSteps,hullSections,moulds} from './hull.js';
import {surface,box,pipe,rod,finish,paint} from './shapes.js';
import {veeSide} from './transom.js';
import {sidePanel} from './montauk17.js';
import {hinge,latch,panel,fuelFill,rodHolder,pullUpCleat,comboBowLight,allRoundLight,towEye,throughHull} from './whaler-fittings.js';

const rig=boats['161'],{stations}=moulds['161'],aft=stations[0][0],deck=.635;

export function flatsShell(g,m){
  const {gel}=m,sections=hullSections('161');
  for(const s of [-1,1]){
    veeSide(g,m,'161',sections,s,gel);
    pipe(g,gel,bowRail(s,'161'),railRadius,railSteps);
    for(const [x,y,z] of rig.cleats)pullUpCleat(g,m,[s*x,y-.005,z],{ahead:[z<0?-s*.46:0,0,-1]});
    rodHolder(g,m,[s*.949,.656,1.38]);
  }
  foredeck(g,m,sections);
  transom(g,m,sections[0]);
  pushPole(g,m);
  cove(g,sections);
  g.userData.lights=[...comboBowLight(g,m,[0,.722,-2.69],{style:'dome'}),
    ...allRoundLight(g,m,[.92,.654,2.09],{height:1.26,lean:6})];
}

// A flush lift ring and two flat hinges leave the hatch clear of the net.
function hatch(g,m,x,y,z,width,length){
  panel(g,m.seam,[x,y,z],{width,length,height:.003,corner:.039});
  panel(g,m.foam,[x,y+.002,z],{width:width-.017,length:length-.017,height:.003,corner:.032});
  for(const s of [-1,1])hinge(g,m,[x+s*width*.32,y+.005,z-length/2]);
  latch(g,m,[x,y+.005,z+length/2-.055]);
}

function foredeck(g,m,sections){
  const rows=[];
  for(const {inside:[,a,b]} of sections){
    if(a[2]>-1.4)continue;
    const t=(a[1]-deck)/(a[1]-b[1]),x=a[0]+(b[0]-a[0])*t,z=a[2]+(b[2]-a[2])*t;
    rows.push([[x,deck,z],[-x,deck,z]]);
    if(!x)break;
  }
  surface(g,m.foam,rows,true);
  surface(g,m.gel,[rows[0].map(([x,,z])=>[x,.308,z]),rows[0]],true);
  hatch(g,m,0,deck,-1.76,.88,.564);
  // The angler braces one foot on the small removable casting platform.
  // Nonskid top at the shared boot contact height, four tubular legs below.
  for(const x of [-.202,.202])for(const z of [-2.456,-2.32]){
    rod(g,m.steel,[x,deck,z],[x,.94,z],.013);
    rod(g,m.steel,[x,deck,z],[x,deck+.008,z],.032);
  }
  box(g,m.gel,0,.947,-2.39,.518,.054,.244,.016);
  box(g,m.foam,0,.976,-2.39,.503,.009,.228,.004);
  // U-bolt where the sloping stem meets the tow rope.
  towEye(g,m,rig.eye,{up:[0,-.89,-.46],ahead:[0,.46,-.89]});
}

// The 20 inch motor mount ends within the rub rail itself. Leave the
// middle open above that point and carry the black molding round each wing.
function transom(g,m,section){
  const {ice,gel,rubber,foam}=m;
  const mount=section.bottom.at(-1)[1]+.508,well=.39;
  const outline=[...section.side,...section.chine.slice(1),...section.bottom.slice(1)];
  surface(g,ice,outline.map(([x,y])=>[[-x,y,aft],[x,y,aft]]),true);
  box(g,gel,0,(mount+.547)/2,aft-.028,well*2,mount-.547,.058,.006);
  box(g,gel,0,.401,2.086,well*2,.025,.267,.008);
  box(g,gel,0,.357,1.946,well*2,.099,.024,.006);
  for(const s of [-1,1]){
    for(const [name,mat] of [['railTop',rubber],['steel',gel],['railBase',rubber]]){
      surface(g,mat,section[name].map(([x,y])=>[[s*well,y,aft+Math.max(0,x-section.side[0][0])],[s*x,y,aft]]),s>0);
    }
    box(g,gel,s*.607,.478,2.075,.436,.344,.332,.017);
    box(g,foam,s*.607,.652,2.074,.433,.009,.328,.004);
    hatch(g,m,s*.607,.656,2.074,.353,.251);
    towEye(g,m,[s*.727,.488,aft+.002],{up:[0,0,1],ahead:[0,1,0]});
    throughHull(g,m,[s*.616,.316,aft+.002],{up:[0,0,1]});
  }
  fuelFill(g,m,[-.955,.655,1.66]);
}

// A glass push pole sits in three rubber clips on the port gunwale.
// Fork aft, point forward. The shrimp poles stay to starboard.
function pushPole(g,{gel,steel,rubber}){
  const x=-.922,y=.753;
  rod(g,gel,[x,y,-1.97],[x,y,2.38],.018,.02,12);
  rod(g,steel,[x,y,-2.16],[x,y,-1.97],.002,.018);
  for(const z of [-1.18,.2,1.22]){
    rod(g,steel,[x,.654,z],[x,y-.022,z],.012);
    rod(g,rubber,[x,y,z-.031],[x,y,z+.031],.026);
  }
  for(const s of [-1,1])pipe(g,rubber,[[x,y,2.33],[x,y,2.407],[x+.061*s,y,2.486],[x+.098*s,y,2.5]],.014,14);
}

function cove(g,sections){
  const teal=finish(0x006673,.45),gold=finish(0xe1a24c,.44);
  const name=paint(768,160,c=>{
    c.fillStyle='#073942';c.font='italic 900 118px Arial';c.fillText('MAKO',12,117,442);
    c.fillStyle='#007779';c.font='italic bold 78px Arial';c.fillText('161',483,89);
    c.font='bold 37px Arial';c.fillText('F L A T S',488,131);
  });
  const ink=new T.MeshStandardMaterial({map:name,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  for(const s of [-1,1]){
    const stripe=(mid,span,drop,h)=>sidePanel(stations,sections,s,mid,span,drop,h);
    surface(g,ink,stripe(1.67,.814,.018,.153));
    for(const [mat,drop,h] of [[teal,.068,.042],[gold,.121,.009]]){
      surface(g,mat,stripe(-.46,3.32,drop,h));
      surface(g,mat,stripe(2.171,.117,drop,h));
    }
  }
}

export function flatsConsole(g,m){
  const {gel,steel,glass,black,seam,cushion}=m;
  // Compact fiberglass console with a gasketed service door and a short
  // acrylic screen. The shared slim panel carries analog gauges and VHF.
  box(g,gel,0,.701,-.106,.804,.79,.593,.046);
  box(g,gel,0,1.105,-.086,.831,.204,.57,.034);
  box(g,seam,0,.665,.191,.604,.486,.014,.007);
  box(g,gel,0,.665,.2,.582,.46,.015,.007);
  latch(g,m,[.208,.79,.208],{up:[0,0,1],ahead:[0,1,0]});
  for(const x of [-.195,.195])hinge(g,m,[x,.433,.209],{up:[0,0,1],ahead:[0,1,0]});
  const edge=[[-.36,-.047],[-.36,-.266],[-.328,-.304],[-.251,-.328],[0,-.343],
    [.251,-.328],[.328,-.304],[.36,-.266],[.36,-.047]];
  const pane=edge.map(([x,z])=>[[x,1.204,z],[x*.943,1.434,z+.043]]);
  surface(g,glass,pane);
  pipe(g,black,pane.map(row=>row[0]),.008,38);
  pipe(g,steel,[[-.395,1.19,-.1],[-.395,1.436,-.139],[-.349,1.49,-.286],[-.217,1.49,-.365],
    [0,1.49,-.38],[.217,1.49,-.365],[.349,1.49,-.286],[.395,1.436,-.139],[.395,1.19,-.1]],.014,48);
  // White vinyl bench on a molded livewell. Leave access between it and
  // the aft lockers for the working cooler and the deckhand.
  box(g,gel,0,.584,1.022,.873,.552,.433,.049);
  cushion(g,0,.901,1.02,.968,.109,.48);
  for(const s of [-1,1])rod(g,steel,[s*.395,.725,1.204],[s*.395,1.151,1.287],.016);
  cushion(g,0,1.111,1.253,.925,.212,.118);
}
