import * as T from 'three';
import {batch,box,creased,finish,mesh,paint,pipe,rod,surface} from './shapes.js';
import {placeSkiff} from './skiff.js';
import {showLamps,sideLamps,whiteLamp} from './whaler-fittings.js';
import {loft} from './hull.js';
import {topsides,cleanPaint,cockpit,gauges,hornCleat,workMotor,waterline,polished,lacquered} from './workboat.js';
import {makePortrait,portraitDistance} from './crew/portraits.js';
import {contour} from './crew/anatomy.js';
import {oval} from './crew/crew.js';
import {clamp,mix,randomSeed} from './math.js';

function officer(root,olive,black,gold){
  const skin=finish(0xab7055,.84),khaki=finish(0x817862,.86);
  const body=new T.Group();
  body.position.set(-.094,.285,.699);root.add(body);
  const head=new T.Group();
  head.position.set(0,1.536,-.046);body.add(head);
  makePortrait(head,false,skin,olive);
  rod(body,skin,[0,1.45,0],[0,1.585,-.04],.08,.065);
  contour(body,olive,[[0,.84,.02,.138,.104],[0,.963,0,.19,.144],[0,1.13,0,.157,.142],
    [0,1.29,-.018,.203,.15],[0,1.433,-.022,.217,.143],[0,1.52,-.032,.073,.072]]);
  contour(body,black,[[0,1.063,0,.16,.141],[0,1.092,0,.184,.158],
    [0,1.266,-.008,.214,.176],[0,1.383,-.017,.231,.174],
    [0,1.451,-.024,.199,.135],[0,1.482,-.035,.141,.095]],16);
  for(const s of [-1,1]){
    const x=s*.103;
    pipe(body,black,[[x,1.333,-.175],[s*.128,1.47,-.089],[x,1.502,-.038],
      [x,1.469,.062],[x,1.367,.142]],.031,11,false,6);
    box(body,black,s*.099,1.143,.107,.143,.074,.064);
    box(body,olive,s*.116,1.156,.144,.073,.031,.015);
    box(body,black,s*.17,1.002,.081,.083,.168,.067,.021);
  }
  const patch=paint(256,82,c=>{
    c.fillStyle='#1b2533';c.fillRect(0,0,256,82);
    c.fillStyle='#e6cea0';c.font='900 61px Arial';c.textAlign='center';c.fillText('DNR',128,64,231);
  });
  mesh(body,new T.PlaneGeometry(.229,.074),finish(0xffffff,.71,0,{map:patch}),0,1.314,.169).rotation.x=.104;
  box(body,olive,0,1.31,-.17,.255,.108,.048,.013);
  box(body,black,0,1.003,0,.38,.069,.283,.033);
  rod(body,black,[.138,1.368,-.122],[.154,1.609,-.085],.008,.004);
  for(const s of [-1,1]){
    const x=s*.115;
    contour(body,khaki,[[s*.17,.08,-.079,.061,.068],[s*.169,.281,-.021,.079,.069],
      [s*.14,.471,-.065,.084,.086],[x,.594,-.04,.083,.087],
      [x,.81,.011,.101,.123],[s*.085,.985,0,.104,.128]]);
    box(body,black,s*.17,.065,-.119,.14,.13,.293,.05);
    contour(body,olive,[[s*.144,1.43,-.03,.092],[s*.222,1.38,-.021,.084],
      [s*.248,1.262,-.075,.068],[s*.258,1.19,-.11,.062]]);
    oval(body,gold,s*.312,1.314,-.047,.006,.039,.032);
    contour(body,skin,[[s*.259,1.218,-.1,.052],[s*.259,1.159,-.156,.05],
      [s*.19,1.15,-.279,.048],[s*.14,1.13,-.39,.029]]);
    oval(body,skin,s*.14,1.126,-.404,.047,.042,.063);
  }
  batch(body,{palette:true});
  return head;
}

// The deep-vee center console South Carolina's officers run, 23 feet long.
// Stern to stem: sheer position, half-beam and height, then the chine's
// half-width and height and the keel. The sheer drops to a low transom and
// climbs to a sharp, flared bow. Proportions come from photographs.
const stations=loft([
  [2.88,1.1,.4,1,-.02,-.4],[2.62,1.13,.55,1.02,-.02,-.41],
  [2.2,1.16,.738,1.035,-.02,-.42],[1.5,1.185,.765,1.045,-.012,-.43],
  [.1,1.205,.82,1.04,.022,-.43],[-1.2,1.185,.893,.97,.1,-.41],
  [-2.1,1.1,.967,.79,.2,-.34],[-2.9,.885,1.044,.51,.325,-.17],
  [-3.5,.575,1.105,.255,.455,.1],[-3.85,.3,1.142,.1,.56,.36],
  [-4.02,.12,1.158,.035,.622,.53],[-4.1,0,1.165,0,.655,.655]
]);
const forward=z=>{const t=clamp((-z-1.1)/3);return t*t*(3-2*t)};
// The stem leans aft on its way down, so lower points sit further back.
const place=([z,,h],s,x,y)=>[s*x,y,z+.78*forward(z)*(h-y)];
// v runs from the chine to the sheer. The sides hollow out towards the bow.
const wall=(p,v)=>[mix(p[3],p[1],v**(1+1.15*forward(p[0]))),mix(p[4],p[2],v)];
const topside=(p,s,v,proud=0)=>{
  const [x,y]=wall(p,v);
  return place(p,s,x+proud,y);
};
const upTo=(p,y)=>wall(p,clamp((y-p[4])/(p[2]-p[4])))[0];
// Heights where the side bends. The print bends at the same ones.
const ribs=[.14,.3,.5,.72,.88,1];
// Vee bottom with two lifting strakes, then a chine flat that turns spray down.
function section(p,s){
  const [,,,c,cy,k]=p,lip=.026*clamp(c/.5);
  const vee=(t,drop=0)=>place(p,s,c*t,mix(k,cy,t)-drop);
  return [vee(0),vee(.35),vee(.4,lip),vee(.41),vee(.66),vee(.71,lip),vee(.72),vee(.9,lip),vee(1),
    ...ribs.map(v=>topside(p,s,v))];
}
const creases=[2,3,5,6,7,8];
const sole=.293,step=.56,stepAt=-1.36,bowAt=-3.32;
// Half the cockpit opening. It rounds off to a foredeck short of the stem.
const opening=([z,w])=>Math.max(0,w-.17)*Math.sqrt(1-clamp((z+2.3)/(bowAt+2.3))**2);

function patrolHull(hull,outer,inner,rail,seat){
  const inside=stations.filter(p=>p[0]>=bowAt);
  const floor=(p,s,y)=>place(p,s,Math.min(opening(p),Math.max(0,upTo(p,y)-.05)),y);
  const mid=(p,y)=>place(p,0,0,y);
  const aft=inside.filter(p=>p[0]>=stepAt),fore=inside.slice(aft.length-1);
  const transom=[];
  for(const s of [-1,1]){
    for(const part of creased(hull,outer,stations.map(p=>section(p,s)),creases,s<0)){
      topsides(part,2,.86,7.2,-.61,s<0);
    }
    transom.push(section(stations[0],s));
    surface(hull,inner,[stations.map(p=>topside(p,s,1)),
      stations.map(p=>place(p,s,opening(p),p[2]+.008))],s<0);
    for(const [run,y] of [[aft,sole],[fore,step]]){
      surface(hull,inner,[run.map(p=>place(p,s,opening(p),p[2]+.008)),run.map(p=>floor(p,s,y))],s<0);
    }
    cockpit(hull,[[aft.map(p=>floor(p,s,sole)),aft.map(p=>mid(p,sole))]],seat);
    surface(hull,inner,[fore.map(p=>floor(p,s,step)),fore.map(p=>mid(p,step))],s<0);
    // The black rub rail follows the sheer all the way down to the transom.
    pipe(hull,rail,stations.map(p=>topside(p,s,1)),.031,64);
    pipe(hull,rail,stations.map(p=>topside(p,s,.14)),.011,46,false,5);
  }
  topsides(surface(hull,outer,transom),0,.86,7);
  // Cap the rails where they meet on the stem.
  const stem=stations.at(-1);
  rod(hull,rail,[0,stem[2]-.034,stem[0]+.01],[0,stem[2]+.03,stem[0]-.004],.036);
  const lip=fore[0];
  surface(hull,inner,[[-1,1].map(s=>floor(lip,s,step)),[-1,1].map(s=>floor(lip,s,sole))]);
}

// Print between two heights on the side, with the lettering's own slope.
function sidePrint(hull,m,s,start,end,low,high){
  const span=stations.filter(([z])=>z<=start&&z>=end);
  const rows=[high,...ribs.filter(v=>v>low&&v<high).reverse(),low];
  const {uv}=surface(hull,m,rows.map(v=>span.map(p=>topside(p,s,v,.008))),s>0).geometry.attributes;
  const [a,b]=[span[0][0],span.at(-1)[0]];
  for(let i=0;i<uv.count;i++){
    const t=(a-span[i%span.length][0])/(a-b);
    const down=(high-rows[Math.floor(i/span.length)])/(high-low);
    uv.setXY(i,s>0?t:1-t,(s>0?1:.5)-down/2);
  }
}

// Dark lettering straight on white gelcoat. The seal is invented, and so is
// the registration. Both sides read left to right, so the starboard print is
// above and the port print, with its bow on the left, is below.
let sheet;
function lettering(){
  // The moored boat and the one that gives chase share one picture.
  return sheet??=paint(2048,320,c=>{
    c.fillStyle=c.strokeStyle='#17251f';c.textAlign='center';
    for(const [y,start,bow] of [[80,0,1830],[240,323,218]]){
      c.font='bold 118px Arial';
      c.fillText('SCDNR LAW',start+412,y+42,624);
      c.fillText('ENFORCEMENT',start+1265,y+42,720);
      c.font='bold 50px Arial';c.fillText('SC 1996 DN',bow,y-20,260);
      c.save();c.translate(start+815,y);
      c.lineWidth=5;c.beginPath();c.arc(0,0,70,0,7);c.stroke();
      c.lineWidth=3;c.beginPath();c.arc(0,0,52,0,7);c.stroke();
      for(let i=0;i<28;i++){c.rotate(Math.PI/14);c.fillRect(-2,-65,4,8)}
      // A sun going down behind the marsh.
      c.beginPath();c.arc(0,3,23,Math.PI,0);c.fill();
      for(let i=-4;i<5;i++){
        c.beginPath();c.moveTo(i*9-4,34);c.lineTo(i*9+(i%2?5:-3),6+3*Math.abs(i));c.lineTo(i*9+4,34);c.fill();
      }
      c.fillRect(-42,30,84,6);c.restore();
    }
  });
}

function plainBar(hull){
  const bloom=paint(96,96,c=>{
    const g=c.createRadialGradient(48,48,0,48,48,48);
    g.addColorStop(0,'#ffffff');g.addColorStop(.17,'#a5d9ffda');
    g.addColorStop(.42,'#207bff61');g.addColorStop(1,'#126dff00');
    c.fillStyle=g;c.fillRect(0,0,96,96);
  });
  return [-1,1].map(s=>{
    const led=new T.MeshBasicMaterial({color:0x365bea,toneMapped:false});
    box(hull,led,s*.332,2.578,-.541,.594,.118,.22,.031);
    const halo=new T.Sprite(new T.SpriteMaterial({map:bloom,transparent:true,
      blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    halo.position.set(s*.331,2.631,-.571);
    hull.add(halo);
    return {led,halo};
  });
}

// Fidelity fits turning lamps instead of the plain bar. See patrol-lights.js.
let fitBar;
export const barWith=fit=>{fitBar=fit};

// A small patrol boat. The alternating beacon and glow share a pair of
// materials. It deliberately adds no dynamic point lights to the scene or to
// the planar reflection pass.
export function patrolBoat(scene){
  const hull=new T.Group();hull.name='DNR · Marine patrol 96';hull.userData.urgent=1;
  const wear=paint(384,128,(c,w,h)=>{
    const roll=randomSeed(105);
    c.fillStyle='#f8faf5';c.fillRect(0,0,w,h);
    for(let i=0;i<1470;i++){
      c.fillStyle=roll()>.38?'#32221316':'#e4fafa36';
      c.fillRect(roll()*w,roll()*h,roll()**3*9+.5,roll()+.5);
    }
  });
  const white=polished(finish(0xf5f3e9,.32,.17,{side:T.DoubleSide,map:wear,bumpMap:wear,bumpScale:.009}));
  const green=polished(finish(0x1a2a24,.39,.13)),olive=finish(0x4c5646,.82);
  const rubber=finish(0x131a22,.44,.18),black=lacquered(finish(0x21303a,.27,.53));
  const steel=polished(finish(0xc7d4dd,.158,.83)),gold=finish(0xffc15d,.37,.42);
  const glass=polished(finish(0x607d82,.08,.21,{transparent:true,opacity:.41,depthWrite:false,side:T.DoubleSide}));
  const kit={black,rubber,steel,trim:green,white};
  patrolHull(hull,waterline(white),white,rubber,1.136);
  const sign=lettering();
  const decal=finish(0xffffff,.45,0,{map:sign,alphaTest:.38});
  for(const s of [-1,1]){
    sidePrint(hull,decal,s,1.95,-3,.23,.89);
    for(const z of [-2.7,-.2,2.05]){
      const p=stations.reduce((a,b)=>Math.abs(b[0]-z)<Math.abs(a[0]-z)?b:a);
      hornCleat(hull,steel,s*(p[1]+opening(p))/2,p[2]+.006,p[0]);
    }
    // A low grab rail inside the bow.
    pipe(hull,steel,stations.filter(([z])=>z<-1.5&&z>-3.1).map(p=>place(p,s,opening(p)-.045,p[2]-.06)),.014,18,false,6);
    // Twin outboards and steering hoses.
    workMotor(hull,s*.365,200,kit);
    rod(hull,steel,[s*.242,.682,2.545],[s*.811,.679,2.58],.021,.019);
    rod(hull,steel,[s*.77,.692,2.58],[s*.77,.37,2.67],.017);
    for(const z of [-.574,.838]){
      const end=z>0?.689:-.501;
      rod(hull,steel,[s*.471,.314,z],[s*.537,2.334,end],.031);
      rod(hull,steel,[s*.491,1.896,end],[s*.54,2.307,end+(z>0?-.31:.31)],.023);
    }
    rod(hull,steel,[s*.541,2.26,-.696],[s*.541,2.26,.942],.029);
    rod(hull,black,[s*.261,2.29,-.8],[s*.261,2.288,.892],.013,.012);
    box(hull,green,s*.841,2.383,.158,.052,.134,1.906,.016);
  }
  // Hatch in the casting deck, then the bitt and bow light on the foredeck.
  box(hull,rubber,0,step+.004,-2.02,1.02,.011,.72);
  box(hull,white,0,step+.014,-2.02,1.01,.014,.71);
  box(hull,steel,0,step+.025,-1.78,.14,.02,.057,.009);
  box(hull,steel,0,1.115,-3.5,.13,.03,.2,.012);
  rod(hull,steel,[0,1.12,-3.5],[0,1.215,-3.5],.032);
  rod(hull,steel,[-.1,1.19,-3.5],[.1,1.19,-3.5],.014);
  for(const s of [-1,1]){
    const color=s>0?0x1fcd89:0xee4113;
    box(hull,finish(color,.27,0,{emissive:color}),.036*s,1.187,-3.84,.066,.04,.09,.011);
    rod(hull,steel,[s*.664,.437,-.154],[s*.664,.801,-.154],.041,.037);
  }
  box(hull,white,0,.72,.015,.897,.851,.589,.064);
  box(hull,black,0,1.186,-.057,.782,.152,.45,.041);
  box(hull,glass,0,1.64,-.209,1.032,1.106,.023).rotation.x=.204;
  gauges(hull,-.032,1.184,.174,.604);
  for(const s of [-1,1]){
    box(hull,black,.47*s,1.683,-.206,.024,1.11,.038).rotation.x=.204;
    box(hull,glass,.479*s,1.673,.108,.017,1.012,.446);
    rod(hull,steel,[s*.467,1.102,.369],[s*.467,2.298,.37],.017);
    rod(hull,black,[s*.465,1.165,.369],[s*.465,1.592,.37],.027);
    // Foul-weather rail, canvas seams, antenna base and a folded aerial.
    box(hull,white,s*.751,2.319,.096,.027,.034,1.67);
    rod(hull,steel,[s*.646,2.458,.636],[s*.646,2.643,.636],.036);
    rod(hull,white,[s*.646,2.632,.636],[s*.768,4.48,1.02],.012,.005,5);
    rod(hull,green,[s*.74,2.456,-.19],[s*.74,2.58,-.19],.064);
    rod(hull,steel,[s*.702,2.421,.992],[s*.842,2.692,1.237],.044,.041);
  }
  for(const side of [-1,1]){
    box(hull,white,side*.45,.738,-.013,.029,.512,.436);
    box(hull,steel,side*.476,.885,-.02,.021,.066,.11);
    for(let j=0;j<4;j++)box(hull,green,side*.467,.544+j*.033,.019,.01,.013,.24);
    rod(hull,black,[side*.804,.316,2.821],[side*.804,.316,2.904],.042,.04);
  }
  box(hull,white,0,.719,-.391,.826,.489,.244,.045);
  box(hull,green,0,.951,-.47,.794,.126,.216,.056);
  box(hull,white,0,1.117,-.311,.838,.034,.21);
  box(hull,black,0,1.632,-.221,.891,.027,.035);
  rod(hull,black,[.232,1.117,-.35],[.079,1.878,-.191],.012,.012,6);
  rod(hull,rubber,[.009,1.824,-.194],[.386,1.865,-.192],.017,.017,6);
  mesh(hull,new T.TorusGeometry(.152,.015,7,27),steel,-.096,1.317,.283).rotation.x=-.47;
  box(hull,green,0,.876,1.136,1.18,.225,.414,.081);
  box(hull,white,0,.589,1.136,.83,.536,.362,.051);
  box(hull,green,0,2.384,.167,1.724,.135,2.163,.066);
  box(hull,white,0,2.444,.167,1.735,.054,2.17,.021);
  rod(hull,white,[0,2.471,.401],[0,2.689,.401],.218,.233,28);
  box(hull,black,0,2.49,-.546,1.29,.084,.215,.022);
  rod(hull,black,[0,2.568,.401],[0,2.592,.401],.232,.234,24);
  rod(hull,steel,[0,2.569,.959],[0,2.94,.959],.038);
  rod(hull,white,[0,2.925,.959],[0,3.042,.959],.061);
  // Stowage, padded rails and a life ring on the seat back.
  box(hull,white,0,.483,2.638,1.932,.358,.371,.045);
  box(hull,green,0,.655,2.638,1.926,.054,.38,.021);
  for(const s of [-1,1]){
    rod(hull,steel,[s*.409,.657,1.236],[s*.409,1.238,1.32],.021);
    box(hull,steel,s*.467,.696,2.63,.189,.02,.064);
  }
  box(hull,green,0,1.224,1.281,1.084,.211,.118,.051);
  const ring=mesh(hull,new T.TorusGeometry(.229,.052,7,26),finish(0xe24a19,.68),0,1.097,1.375);
  for(let i=0;i<4;i++){
    mesh(hull,new T.TorusGeometry(.23,.055,6,5,.262),white,...ring.position.toArray()).rotateZ(i*1.571-.13);
  }
  for(const part of hull.children)if(part.material===white)cleanPaint(part);
  batch(hull,{palette:true});
  const head=officer(hull,olive,rubber,gold),detail=portraitDistance(head);
  const lamps=fitBar?.(hull);
  const bar=lamps?[]:plainBar(hull);
  hull.visible=false;scene.add(hull);
  showLamps(hull,[...sideLamps([.05,1.19,-3.85],.8,.03),whiteLamp([0,3.06,.959])]);
  function update(ship,t,gap,depthAt,water,player,reduced){
    hull.visible=ship.active||ship.post;
    if(!hull.visible)return;
    placeSkiff(hull,ship,t,gap,depthAt,water);
    hull.userData.anchored=!ship.active;
    detail(Math.hypot(player.x-ship.x,player.z-ship.z));
    const a=Math.atan2(player.x-ship.x,ship.z-player.z)-ship.yaw;
    head.rotation.y=-clamp(Math.atan2(Math.sin(a),Math.cos(a)),-.842,.842);
    lamps?.(ship,t,reduced);
    const pulse=.5+.5*Math.sin(ship.age*(reduced?2.1:10));
    for(let i=0;i<bar.length;i++){
      const {led,halo}=bar[i],signal=reduced?.31+.23*pulse:(i?pulse:1-pulse)**3;
      halo.visible=!!ship.active;
      if(!ship.active){led.color.setHex(0x233b6a);continue}
      led.color.setRGB(.014+.51*signal,.12+.81*signal,1);
      halo.material.opacity=.21+signal*.77;
      halo.scale.setScalar(.83+1.88*signal+.024*Math.min(120,ship.range));
    }
  }
  return {hull,update};
}
