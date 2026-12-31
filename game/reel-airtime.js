import {fishAnatomy} from './fishing/fish-atlas.js';
import {takeLine} from './fishing/spinning-reel.js';
import {RodLoad} from './fishing/rod-load.js';
import {clamp} from './math.js';
import {jumps} from './jumps.js';
import {grounds,places} from './pilot.js';
import {excursions,crossing,roost} from './sites.js';
import {atMarina} from './shore/marina.js';
import {crossingTime} from './reel-creek.js';
import {fly,takeoff} from './reel-storm.js';

export const beat=.529,openingBeats=28;
export const faceIn=15*beat,faceOut=18*beat,lip=22*beat;
// A single track, from behind the shrimp to the Marina jump. The two
// cameras can cut independently of the boat, even in a frame that skips
// the lip or when a visitor takes over on the ramp.
// Both the picture and the trip use this rig. The stock motor would
// immediately clamp the run-in speed if the player tapped before the lip.
const montauk={model:'190',power:800,top:'Navy'};
const rocket={model:'17r',power:90,top:'None'};
export const smokerBeats=18;
export const filmBoat=name=>name==='smoker'||name==='grin'?rocket:montauk;
export const filmSkipper=(skipper,loan)=>({...skipper,decal:loan.model==='17r'?'none':'tail'});
const gate=jumps.find(j=>j.name==='Marina jump').pad;
// Two 400s reach 60.6 m/s. Earl opens them up during his close-up, so they
// get there by the lip.
const runIn=3,cruise=17,top=60.1;
const run=cruise*(lip-runIn-crossingTime)+runIn*(cruise+top)/2,marinaArc=takeoff(gate,top);
export const marina={
  x:gate.x-Math.sin(gate.yaw)*run,z:gate.z+Math.cos(gate.yaw)*run,yaw:gate.yaw,
  speed:cruise,sea:.055,anchor:crossingTime/(openingBeats*beat)
};
function smooth(x){
  const t=clamp(x);
  return t*t*(3-2*t);
}

export function runUp(age){
  const t=age-lip;
  if(t>=0){
    const coast=Math.max(0,t-marinaArc.flight),speed=marinaArc.launch.speed;
    return {along:run+speed*(t-.085*coast),speed:speed*(coast>0?.915:1)};
  }
  const dt=age-crossingTime,u=clamp((age-lip+runIn)/runIn);
  // Integral of smoothstep. Both position and speed match at the pass.
  return {along:cruise*dt+(top-cruise)*runIn*u**3*(1-.5*u),speed:cruise+(top-cruise)*smooth(u)};
}
export function marinaLeap(boat,age,along){
  fly(boat,marinaArc,age-lip,along-run);
}

export function followSkiff({eye,aim,focus,boat,local,age,aspect},half){
  const t=age-lip;
  if(t<0){
    // Track the pass just long enough to recognize the skipper. The
    // close-up keeps running down the same stretch of channel.
    if(age<faceIn){
      const dt=age-crossingTime,pan=smooth(dt/(faceIn-crossingTime));
      local(focus,-5*pan,14,1.75+1.96*pan);
      eye.lerp(focus,pan);
      local(focus,aspect<1?1.4:2.74,0,1.34);
      aim.lerp(focus,pan);
      return half+(eye.distanceTo(aim)*Math.max(.31,.415/aspect)-half)*pan;
    }
    // Come back wide over his shoulder with a clear line to the ramp.
    // Close the distance and tighten the lens as the boat accelerates.
    const zoom=smooth((age-faceOut)/(lip-faceOut));
    local(eye,-21+8.1*zoom,6.6-4.9*zoom,8.7-3.63*zoom);
    local(aim,(aspect<1?5.1:8.1)*(1-zoom)+1.16*zoom,0,1.53+boat.air);
    return eye.distanceTo(aim)*Math.max(.344-.047*zoom,(.389-.128*zoom)/aspect);
  }
  // Cut as the keel leaves the gate. Keep the boardwalk in the distance
  // to show the length of the flight, then open up for the splash.
  const [x,z]=atMarina(188-t*34.2,91);
  eye.set(x,11.28+1.65*Math.sin(t*1.21),z);
  aim.set(boat.x,boat.air+boat.heave+1.41-.33*Math.cos(t*1.74),boat.z);
  return Math.max(4.23,5.4/aspect)*(1.14-.25*smooth((t-.1)/.96)+.34*smooth((t-1.54)/1.1));
}

// The remaining runs use the same landings, wharves and ramps as the helm.
// The local camera pairs are measured forward, abeam and above the water.
function quay(u,v,speed,hour,reverse=false){
  const [x,z]=atMarina(u,v);
  return {x,z,yaw:gate.yaw+(reverse?Math.PI:0),speed,hour,side:reverse?-1:1,sea:.13};
}
function stunt(index,speed,hour){
  const {pad}=jumps[index],arc=takeoff(pad,speed);
  return {...pad,speed,hour,sea:.24,side:1,
    jump(boat,age){
      const t=age-6*beat;
      fly(boat,arc,t,t*speed);
    }};
}
const inlet={...places[2],yaw:1.49,sea:.27};
const bank={x:roost.x,z:roost.z+39,yaw:Math.PI/2,side:1,sea:.13};
const chase={...grounds[0],yaw:-1.3,hour:17.22,speed:17,sea:.16};
const deep={x:3450,z:5650,sea:1,storm:true,side:1};
export const airtimeRuns={
  blue:quay(78,74,17,7.1),
  crosswake:{...quay(225,83,32,7.43),cross:18,waveStart:18.924},
  sunrun:quay(138,88,18.5,7.39,true),
  rollers:{...deep,yaw:-.62,speed:26.5,hour:9.12,waveStart:31},
  flock:{...bank,hour:7.5,speed:22},
  docks:quay(306,48,10,8.15),
  rain:{...quay(266,84,16,8.3),storm:true,sea:.58},
  tarpon:{...grounds[0],hour:7.4,yaw:-2.4,speed:0,sea:.08,rod:'tarpon'},
  smoker:quay(113,86,27.1,7.26,true),
  grin:quay(113+27.1*(smokerBeats+4)*beat/2,86,27.1,7.26,true),
  trail:{...grounds[0],hour:8.62,yaw:-2.84,speed:15.6,sea:.23},
  breach:{...grounds[1],hour:9.34,yaw:-.66,speed:0,sea:.11,rod:'tarpon'},
  inlet:{...inlet,speed:21,hour:10.04},
  flyby:{...excursions[0],yaw:1.047,side:1,hour:12.45,sea:.18,speed:18.8},
  plumes:{...grounds[2],hour:12.62,yaw:-2.69,speed:12,sea:.14},
  span:{x:crossing.x,z:crossing.z,yaw:1.144,hour:12.7,speed:26,sea:.24},
  lighthouse:{...excursions[5],yaw:.067,hour:13.83,speed:19.3,sea:.34},
  surf:{...inlet,hour:14.1,speed:27,sea:.47},
  highline:{...excursions[6],hour:14.33,yaw:1.42,speed:28,sea:.52},
  front:{...deep,hour:14.5,speed:24.7,yaw:-.2,waveStart:137},
  trawlers:{...quay(299,84,15,14.98,true),storm:true,sea:.52},
  rod:{...grounds[3],hour:15.06,yaw:1.08,speed:0,sea:.16,rod:'cobia'},
  charge:{...deep,hour:15.31,speed:26.5,yaw:-.2,waveStart:73},
  sound:stunt(0,30,15.62),
  spray:{...inlet,hour:15.85,speed:25.5,sea:.57},
  flats:{...places[5],yaw:1.309,side:1,hour:16,sea:.22,speed:21},
  wings:{...grounds[2],hour:16.3,speed:0,sea:0,wild:31.8},
  chase:{...chase,anchor:1},lights:{...chase,anchor:0},
  wharf:quay(82,61,16.4,17.3),
  blob:stunt(5,30,17.35),
  sunset:{...inlet,hour:16.95,speed:17.2},
  skipper:{...grounds[3],hour:17.5,yaw:1.08,speed:13.5,sea:.08},
  pier:quay(305,82,13.1,17.58),
  lantern:quay(120,61,9.8,18.21,true),
  moor:{...grounds[0],hour:17.75,yaw:-2.84,speed:15.6,sea:.09},
  glint:{...inlet,hour:17.81,speed:23.5},
  nightRun:{...inlet,hour:17.88,speed:26.5},
  home:quay(133,59,8.9,18.31)
};

// Position and size at the beginning and end of a traveling shot. The
// last two values are the vertical and horizontal half-frame, in metres.
const travel={
  flock:[[-13,23,3.8,8.4,9.6],[-8,28,2.4,10,11]],
  docks:[[8,29,15,12,16],[-8,27,9,10,12]],
  rain:[[-7,17,1.1,4.8,6.1],[6,15,2.8,4.7,5.6]],
  trail:[[-24,-13,15,12,10],[-11,-2,2.9,4.2,3.5]],
  inlet:[[18,-14,9,8.2,8.2],[9,-5,1.34,3.7,4.2]],
  flyby:[[21,22,5,10,12],[-18,14,11,8,9]],
  plumes:[[-6,-3,2.3,3.2,3.9],[-18,-1,9,8.7,7.8]],
  span:[[10,-19,4.2,8.6,8],[-13,-15,7,7,7]],
  lighthouse:[[16,-28,5,10,11],[-12,-33,11,13,14]],
  surf:[[10,.44,1.3,3,3.1],[9,5,2.2,3.4,4.3]],
  highline:[[-32,17,18,14,15],[-10,4,4,5,5]],
  trawlers:[[-16,19,4,7.6,8],[12,16,1.1,5.8,7]],
  spray:[[6,12,1.2,4.74,5.6],[-5,11,1.12,3.4,4.7]],
  flats:[[12,24,17,11,12],[-14,28,4,9,10]],
  chase:[[10,4.2,1.2,3.7,4.3],[14,10,3.6,6,6.8]],
  wharf:[[14,21,4,7.4,8],[-12,23,10,9,10]],
  pier:[[6,17,2,5.2,5.7],[-12,22,11,8.4,8.6]],
  moor:[[11,1,2,3.5,3.4],[8,-5,1.07,3.4,4]],
  glint:[[-8,9,1.5,3.7,4.5],[5,10,2.3,4.2,5.1]],
  nightRun:[[-20,6,10,8.6,8.3],[-10,0,4,4.2,3.8]],
};
export function track({name,u,age,boat,patrol,aspect,local,eye,aim,light}){
  const f=smooth(u),wide=aspect>1;
  if(name==='crosswake'){
    // See the patrol pass across the bow, then look along the breaking
    // crest from the side as the 190 clears it and punches down.
    if(age<1.24){
      local(eye,-13.4+age*1.72,3.8,6.4);
      local(aim,6.1,0,1.13);
      return Math.max(7.2,6.32/aspect);
    }
    local(eye,7.1-12*f,14.3,1.32+2.34*f);
    local(aim,.92,0,1.12+.67*boat.air);
    return Math.max(4.22,5.07/aspect);
  }
  if(name==='rollers'||name==='front'||name==='charge'){
    // A level horizon makes the size of the sea visible. Leave room for
    // the keel above a trough, and for the stem to vanish in the spray.
    if(name==='rollers')local(eye,10.4-21*f,16-2*f,3.2+2.1*f);
    if(name==='front')local(eye,-16.8+4.1*f,-8.2+5.9*f,5.3-2.24*f);
    if(name==='charge')local(eye,13.8-4.36*f,5.91,3.14);
    local(aim,name==='front'?2.6:.41,0,1.21+boat.swell*.48+boat.air*.65);
    return Math.max(name==='front'?6.6:5.21,5.72/aspect);
  }
  if(name==='sunrun'||name==='sunset'||name==='moon'){
    // Look directly down the glitter path. The light is the actual sun
    // or moon for this date and position, fixed on the same horizon.
    const night=name==='moon',range=night?18.3:17.4;
    const side=(night?-1:1)*(2.8-1.9*f)*Math.min(1,aspect);
    aim.set(boat.x-light.z*side,night?2.23:1.46,boat.z+light.x*side);
    eye.set(aim.x-range*light.x,night?2.18:1.94+.87*f,aim.z-range*light.z);
    return Math.max(night?6.93:5.1,5.62/aspect);
  }
  if(name==='lantern'||name==='home'){
    const along=name==='home'?8.1-12*f:-7.9+5.4*f;
    local(eye,along,name==='home'?18:-20,2.26+.71*f);
    local(aim,wide?1.2:.26,0,1.15);
    return Math.max(6.14,6.83/aspect);
  }
  if(name==='blue'||name==='lights'){
    const side=name==='blue',turn=patrol.yaw+(side?.58+.39*f:.23-.47*f);
    const d=side?23:16-4*u;
    eye.set(patrol.x+d*Math.sin(turn),side?2.2+1.1*u:1.6+1.5*f,patrol.z-d*Math.cos(turn));
    aim.set(patrol.x,1.54+.35*patrol.swell,patrol.z);
    return Math.max(side?3.6-.84*f:3.2,(side?5.2:3.82)/aspect);
  }
  if(name==='smoker'){
    // Give the homemade motor a full six beats on its own. Catch the
    // boat head-on, then run alongside it long enough to see the flame.
    const b=age/beat;
    if(b<6){
      const pan=smooth(b/6);
      local(eye,-3.24+2.13*pan,6.15,2.16+.42*pan);
      local(aim,-1.72,0,1.64+boat.swell);
      return Math.max(1.81,2.75/aspect);
    }
    if(b<10){
      const pan=smooth((b-6)/4);
      local(eye,10.8-2.4*pan,-4.2+3.1*pan,1.67);
      local(aim,.6,0,1.62+boat.swell);
      return Math.max(3.52,3.7/aspect);
    }
    const pan=smooth((b-10)/(smokerBeats-10));
    local(eye,6-17*pan,14+2*pan,1.86+3.1*pan);
    local(aim,-1.46,0,1.63);
    return Math.max(3.9+.82*pan,6.35/aspect);
  }
  if(airtimeRuns[name].rod){
    local(eye,-7,3.9,2.23);local(aim,0,0,1.3);
    return Math.max(3.42,4.1/aspect);
  }
  if(name==='sound'||name==='blob'){
    // Down the runway and then across it. Reverse the second jump.
    const back=(name==='sound')===(u<.5);
    local(eye,back?-15+4*u:10-17*(u-.5),back?2:-15,back?6.1:1.31+3*f);
    local(aim,back?1.22:.36,0,1.75+.94*boat.air);
    return Math.max((back?4.21:5.2)+.16*boat.air,(back?4.1:6.5)/aspect);
  }
  const [from,to]=travel[name];
  const at=i=>from[i]+(to[i]-from[i])*f;
  local(eye,at(0),at(1),at(2));
  local(aim,wide?1.48:.38,0,1.54+boat.swell*.48+.19*Math.max(0,at(2)-3));
  return Math.max(at(3),at(4)/aspect);
}

// The film can seek straight into the jump. Sample the centre of the fish
// from shot time and let the nose lead the tail into and out of the water.
function breach(pose,age,dist){
  const {game}=pose,t=age-1.47;
  const height=1.42-.5*9.81*t*t;
  const turn=clamp((t+.84)/1.68);
  const rise=smooth((t+.91)/.34),dive=1-smooth((t-.57)/.34);
  const arc=pose.breach;
  arc.height=height>0?height:.54*Math.tanh(height/.54);
  arc.pitch=-.9*Math.tanh(2.1*t)*rise*dive;
  arc.yaw=1.28+.12*Math.sin(5*t);
  arc.roll=.34*Math.sin(9*t)*rise*dive;
  // Stop winding before takeoff. The spool gives line under drag as
  // the fish dives, then the angler picks up the slack.
  const wound=.64*Math.min(age,.8)+.82*Math.max(0,t-.91);
  const drag=smooth((t-.38)/.46),paid=.46*drag;
  pose.reel=pose.drag=0;
  takeLine(pose,wound);
  takeLine(pose,-paid);
  game.travel=dist-wound+paid;
  game.jump=clamp(height/1.42);
  game.cross=.29-.72*(turn-.5);
  game.sweep=-.37-.53*turn;
  game.tension=.61-.36*game.jump+.25*Math.sin(Math.PI*drag);
  pose.lift=.46-.26*game.jump+.09*(1-dive);
}

// Use the live rod, line and fish rig. There is no cast, roll or award
// until the visitor takes the wheel and casts for real.
export function hookUp(gear,kind,boat){
  const fish={kind,size:kind==='tarpon'?76:46};
  const game={phase:'fight',fish,fighting:true,pull:1,slack:0,dig:0};
  const pose={game,turn:.22,drag:0,reel:0,lift:.46,load:new RodLoad(),flex:0};
  if(kind==='tarpon'){
    const {axis,end,stations:[[nose,upper,lower]]}=fishAnatomy.tarpon;
    pose.breach={lip:(axis-(upper+lower)/2)/(end-nose)};
  }
  return {
    pose:pose.breach?pose:null,close:gear.close,draw:gear.draw,
    compose(age,step){
      const t=clamp((age-.47)/2),turn=boat.yaw+pose.turn,dist=pose.breach?8.4:6.4;
      const mark={dist,x:boat.x+dist*Math.sin(turn),z:boat.z-dist*Math.cos(turn)};
      const previous=game.travel??dist,dt=Math.min(step,.18);
      Object.assign(game,{elapsed:.28+age*.73,runBeat:t,lastRush:true});
      if(pose.breach)breach(pose,age,dist);
      else{
        const wash=Math.sin(Math.PI*t);
        Object.assign(game,{jump:0,tension:.57+.16*wash,travel:dist-.69*age,cross:.72-.48*t,sweep:.37-.58*t});
        pose.lift=.46+.16*wash+.044*Math.sin(age*7);
        pose.reel=age*5.9;
      }
      pose.load.step(pose,dt,pose.breach?previous-game.travel:.38*dt,.74);
      gear.compose(pose,mark,age,false);
      return turn;
    }
  };
}
