import {validPose} from './pose.js';
import {engines,tops} from '../drive.js';
import {boats,boatId,original,rated,topless} from '../boats.js';
import {profile,decalId} from '../crew/skipper.js';
import {clamp,angle} from '../math.js';
import {readSignal} from '../missions/distress.js';
import {readWorld} from './fleet-world.js';

// Multiplayer fleet wire codec. Only game state travels across the wire.
// Keep the 11-field JSON pose backward-compatible with older clients and
// within the 320-byte SQL row budget. The session ticket is a per-tab
// capability and never appears in fleet responses.
//
// Pose tuple (11 fields):
//   [x, z, yaw, speed, name, shirt, cotton, hull, rig, active, total]
//
// Rig tuple (variable length, trailing optional fields omitted when unused):
//   [open, hp, canopyCode, art?, signal?, world?, work?]
//
// Canopy compatibility rule:
//   Older clients inspect rig[0..2] and fall back to Navy for unknown colors.
//   The original 190 sends its plain color name ('Navy'); any other hull
//   encodes [colorInitial?] + hullId ('N17' under Navy canvas, '17' when open).
//   Because hull IDs start with a digit, they never collide with color names.
//   The rocket boat stays local; other crews see the underlying hull.

const MAX_SEATS=8;
const MAX_SNAPSHOT_AGE_MS=15000;
const DEFAULT_HP=150;
const DEFAULT_CANOPY='Navy';

const FLAG_PREFIX_CLEMSON='t/';
const FLAG_PREFIX_USC='s/';

// Base64 binary work payload ('f' + base64(bytes)) stored at rig[6]:
//   Header (10 bytes):
//     [0]    flags     bit0-1: phase (0..3), bit2: ride aft, bit3: stopped,
//                      bit4: done, bit5: port side (-1), bit6: borrowed, bit7: boarded
//     [1]    page      high nibble: pole count (0..10), low nibble: page start index
//     [2..3] lineId    uint16 big-endian
//     [4]    damage    high nibble: wreck stage (0..3), low nibble: snags (0..15)
//     [5]    controls  if wreck>0: wreckAge*10; else (steerAxis<<4)|throttleAxis
//     [6]    air       height above water * 20 (0..12.75 m)
//     [7]    airPitch  128 + pitch*128 (exact value 129 tags a level crew impulse)
//     [8]    stamp     flight vy (64..254), resting ramp (255), crew hit (64..223), or planted age*24
//     [9]    picked    count of picked-up poles
//   Optional active-working section (if active):
//     [+0]   target    (poleNumber<<4) | borrowedOwnerSeat
//     [+1..2]borrowed  uint16 borrowedLineId (only when FLAG_BORROWED set)
//     [+5B]  baitPos   5-byte packed chart point (x, z in 1/16 m around +/-20,000 m)
//     [+1B]  baitInfo  bit7: baited, bit2-5: claim (0..15), bit0-1: recipe index
//   Optional non-idle action section (if active && phase !== 'idle'):
//     [+3B]  cast      elapsed*24, radius*54, sink*80
//     [+7B]  flight    5-byte landing point + 2-byte sweep (128 + sweep*50) (only when phase !== 'bait')
//   Trailing pole page (N * 9 bytes, as many as fit inside MAX_POSE_BYTES):
//     [+5B]  polePos   5-byte packed chart point
//     [+1B]  bearing   bait angle (0..255 -> 0..2*PI) at BAIT_OFFSET_M from pole
//     [+1B]  meta      bit7: glow, bit4-6: mode (0..4), bit2-3: remaining, bit1: lock vs ack, bit0: casts
//     [+1B]  age       seconds since bait dropped * 4
//     [+1B]  state     (rev<<4) | (lock or ack seat 0..8)

const WORK_PREFIX='f';
const MAX_POSE_BYTES=320;
const MAX_WORK_CHARS=185;
const POLE_RECORD_BYTES=9;
const MAX_POLES=10;
const MAX_WRECK_STAGE=3;

const PAGE_BYTE_INDEX=1;

const FLAG_PHASE_MASK=3;
const FLAG_RIDE_AFT=4;
const FLAG_STOPPED=8;
const FLAG_DONE=16;
const FLAG_SIDE_PORT=32;
const FLAG_BORROWED=64;
const FLAG_BOARDED=128;
const INACTIVE_FORBIDDEN_FLAGS=FLAG_BORROWED|FLAG_PHASE_MASK;

const BAIT_FLAG_DROPPED=128;
const POLE_FLAG_CASTS=1;
const POLE_FLAG_LOCKED=2;
const POLE_FLAG_GLOW=128;

const COORD_OFFSET_M=20000;
const COORD_SCALE=16;
const MAX_VALID_COORD_M=19100;
const MAX_LANDING_FROM_BAIT_M=5;

const AIR_SCALE=20;
const PITCH_CENTER=128;
const PITCH_SCALE=128;
const CREW_HIT_PITCH_BYTE=129;

const MIN_FLIGHT_AIR_M=0.024;
const VY_CENTER=160;
const VY_SCALE=5;
const STAMP_FLIGHT_MIN=64;
const STAMP_FLIGHT_MAX=254;
const STAMP_CREW_HIT_MAX=224;
const STAMP_RESTING=255;

const TIMER_HZ=24;
const RADIUS_SCALE=54;
const SINK_SCALE=80;
const SWEEP_CENTER=128;
const SWEEP_SCALE=50;
const POLE_AGE_HZ=4;
const BAIT_OFFSET_M=2.6;

// Pole bait modes: 0=unbaited, 1=standard 8s, 2=reduced potency 4s, 3=slow 12s, 4=quick 4s.
const POLE_MODE_WAITS=[0,8,4,12,4];
const POLE_REDUCED_POTENCY=0.72;

const PHASES=['idle','bait','net','hauling'];
const BAIT_RECIPES=['meal','quick','clay'];
const CANOPY_COLORS=Object.keys(tops);
const UTF8=new TextEncoder();
const TAU=2*Math.PI;

// ---------------------------------------------------------------------------
// Rig, canopy, flag & scalar quantization helpers
// ---------------------------------------------------------------------------

function encodeCanopyCode(boat){
  const {hull}=boats[boatId(boat.model)];
  return hull===original?boat.canopy:(boat.open?'':boat.canopy[0])+hull;
}

function decodeCanopyCode(code){
  const [,top,id]=/^([A-Z]?)(\d\w{0,7})$/.exec(typeof code==='string'?code:'')||[];
  // Unknown hull IDs from a newer client fall back to the 190 under the same canvas.
  return {
    model:boatId(id),
    canopy:CANOPY_COLORS.find(name=>id?name[0]===top:name===code)??DEFAULT_CANOPY,
  };
}

function flagPrefixOf(flag){
  if(flag==='Clemson')return FLAG_PREFIX_CLEMSON;
  if(flag==='USC')return FLAG_PREFIX_USC;
  return '';
}

function decodeFlagAndDecal(art){
  const prefix=typeof art==='string'?art.slice(0,2):'';
  const flag=prefix===FLAG_PREFIX_CLEMSON?'Clemson':prefix===FLAG_PREFIX_USC?'USC':'USA';
  return {flag,decal:flag==='USA'?art:art.slice(2)};
}

// SQL pose size accounts for PostgreSQL jsonb serialization spacing after commas.
const serializedPoseBytes=pose=>UTF8.encode(JSON.stringify(pose).replaceAll(',',', ')).length;
const quantizeByte=n=>Math.round(clamp(n,0,255));

// A healthy boat has no running damage timer; reuse that byte for two 4-bit
// sign-magnitude helm axes (old snapshots send 0, which decodes to neutral).
const encodeHelmAxis=n=>Math.round(clamp(Math.abs(n||0))*7)|(n<0?8:0);
const decodeHelmAxis=n=>(n&7)/(n&8?-7:7)||0;

const encodeBearing=(x,z)=>Math.round(Math.atan2(z,x)*256/TAU)&255;
const encodePoleAge=(pole,now)=>pole.dropped===null?0:quantizeByte((now-pole.dropped)*POLE_AGE_HZ);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const isValidPoint=p=>Math.abs(p.x)<MAX_VALID_COORD_M&&Math.abs(p.z)<MAX_VALID_COORD_M;

// ---------------------------------------------------------------------------
// Public snapshot encode / unpack
// ---------------------------------------------------------------------------

export function encodeSnapshot(boat,trip,stopped,signal,world){
  const skipper=trip.skipper;
  // Share the artwork slot with the flag prefix; pre-flag clients see a plain
  // hull for college boats while USA preserves the exact original wire format.
  const art=flagPrefixOf(trip.rig?.flag)+decalId(skipper.decal);
  const rig=[boat.open,boat.hp,encodeCanopyCode(boat)];
  if(art!=='none'||signal||world)rig.push(art);
  if(signal||world)rig.push(signal??null);
  if(world)rig.push(world);

  const row=[
    Math.round(boat.x*100)/100,
    Math.round(boat.z*100)/100,
    Math.round(angle(boat.yaw)*1000)/1000,
    stopped?0:Math.round(boat.speed*100)/100,
    skipper.name,
    skipper.shirt,
    skipper.cotton,
    skipper.hull,
    rig,
    trip.active,
    trip.total,
  ];
  const nextPole=world?appendWorkPayload(row,boat,trip,stopped):undefined;
  return {row,nextPole};
}

export function unpack(row){
  if(!Array.isArray(row)||row.length!==5)return;
  const [seat,ageMs,data]=row;
  if(!Number.isInteger(seat)||seat<1||seat>MAX_SEATS||
    !Number.isFinite(ageMs)||ageMs<0||ageMs>MAX_SNAPSHOT_AGE_MS||!validPose(data)){
    return;
  }
  const [x,z,yaw,speed,name,shirt,cotton,hull,open,active,total]=data;
  const [bare,hp,canopy,art,signal,world,work]=Array.isArray(open)?open:[open];
  const {flag,decal}=decodeFlagAndDecal(art);
  const badge=profile({name,shirt,cotton,hull,decal});
  const fit=decodeCanopyCode(canopy);
  return {
    seat,
    age:clamp(ageMs*0.001),
    x,
    z,
    yaw,
    speed,
    badge,
    flag,
    open:topless(fit.model,bare===true),
    ...fit,
    hp:Number(rated(fit.model,engines.includes(hp)?hp:DEFAULT_HP)),
    active:active===true,
    signal:readSignal(signal),
    world:readWorld(world),
    work:readWork(work,active===true),
    total,
  };
}

// ---------------------------------------------------------------------------
// Binary work payload encoder (rig[6])
//
// Each write step appends the bytes of one section from the layout at the top
// of this file. The reader further down has a step for the same section, in
// the same order. Boats on different versions share a room, so a new field
// needs a spare bit or value that older readers already ignore.
// ---------------------------------------------------------------------------

const pushU16=(bytes,n)=>bytes.push((n>>8)&255,n&255);

// Two 20-bit coordinates share five bytes, with the middle byte split between them.
function pushPoint(bytes,p){
  const x=Math.round((p.x+COORD_OFFSET_M)*COORD_SCALE);
  const z=Math.round((p.z+COORD_OFFSET_M)*COORD_SCALE);
  bytes.push(x>>12,(x>>4)&255,(x&15)*16+(z>>16));
  pushU16(bytes,z);
}

// A boat advertises its own pole line even while fishing someone else's.
// Every page repeats the current action; max-length manual lines rotate
// through consecutive poles when weather, SOS, or long UTF-8 callsigns
// leave fewer bytes inside the 320-byte pose limit.
// Returns the pole that opens the next page, or undefined if nothing was sent.
function appendWorkPayload(row,boat,trip,stopped){
  const poles=trip.own;
  if(!poles)return;

  const working=trip.active;
  const target=working&&(trip.target||trip.approach(boat));
  // Add an empty payload now, so that measuring the row below already counts
  // its comma and quotes. The world is always sent with it, so slot 6 is next.
  const rig=row[8];
  rig.push('');

  const bytes=[];
  writeHeader(bytes,boat,trip,stopped);
  if(working){
    writeTarget(bytes,boat,trip,target);
    if(trip.phase!=='idle')writeCast(bytes,trip,target);
  }

  // Base64 turns 3 bytes into 4 characters, after one for the prefix.
  const capacity=Math.floor((MAX_POSE_BYTES-serializedPoseBytes(row)-1)/4)*3;
  if(bytes.length>capacity){
    rig.pop();
    return;
  }
  const nextPole=writePolePage(bytes,poles,trip,capacity);
  rig[6]=WORK_PREFIX+btoa(String.fromCharCode(...bytes));
  return nextPole;
}

// Header bytes [0..9]
function writeHeader(bytes,boat,trip,stopped){
  const wreck=boat.wreck||0;
  // The page byte stays 0 until writePolePage knows how many poles fit.
  bytes.push(workFlags(boat,trip,stopped),0);
  pushU16(bytes,trip.lineId);

  const controls=wreck
    ?quantizeByte((boat.wreckAge||0)*10)
    :(encodeHelmAxis(boat.steer)<<4)|encodeHelmAxis(boat.throttle);
  const crewHit=crewHitCode(boat,trip);
  bytes.push(
    (wreck<<4)|clamp(boat.snags||0,0,15),
    controls,
    quantizeByte((boat.air||0)*AIR_SCALE),
    crewHit?CREW_HIT_PITCH_BYTE:quantizeByte(PITCH_CENTER+(boat.airPitch||0)*PITCH_SCALE),
    crewHit||stampCode(boat,trip),
    trip.picked||0,
  );
}

function workFlags(boat,trip,stopped){
  // A wreck shows the side the rescue comes from in place of the casting side.
  const side=boat.wreck?boat.rescueSide:trip.side;
  return (trip.active?PHASES.indexOf(trip.phase):0)
    +(trip.ride==='aft'?FLAG_RIDE_AFT:0)
    +(stopped?FLAG_STOPPED:0)
    +(trip.done?FLAG_DONE:0)
    +(side<0?FLAG_SIDE_PORT:0)
    +(trip.borrowed?FLAG_BORROWED:0)
    +(boat.boarded?FLAG_BOARDED:0);
}

// On level water, a +1/128 pitch tag + idle timer carries a short crew
// impulse (< 0.5 deg on older viewers) without disturbing jumps or work.
function crewHitCode(boat,trip){
  const level=!trip.active&&!boat.wreck&&!boat.boarded&&!boat.air&&!boat.airPitch;
  return level&&boat.crewMotion?.code;
}

// The crew cannot plant a pole mid-jump. During free flight reuse the
// setting timer for vertical speed (0.2 m/s steps, codes 64..254 are past
// the planting animation for older viewers; 255 marks a resting/ramp hull).
function stampCode(boat,trip){
  if(!trip.active){
    if(boat.airborne&&boat.air>MIN_FLIGHT_AIR_M&&Number.isFinite(boat.vy)){
      return clamp(Math.round(VY_CENTER+VY_SCALE*boat.vy),STAMP_FLIGHT_MIN,STAMP_FLIGHT_MAX);
    }
    if(boat.air>0)return STAMP_RESTING;
  }
  return quantizeByte((trip.now-trip.plantedAt)*TIMER_HZ);
}

// Active-working section: which pole the crew is at, and whose
function writeTarget(bytes,boat,trip,target){
  const {borrowed}=trip;
  bytes.push(((target?.number||1)<<4)|(borrowed?.seat||0));
  if(borrowed)pushU16(bytes,borrowed.id);
  // Without a pole in reach, the boat's own spot keeps the point valid.
  pushPoint(bytes,target?target.bait:boat);
  const recipeIndex=Math.max(0,BAIT_RECIPES.indexOf(trip.rig.bait));
  bytes.push((target?.dropped!=null?BAIT_FLAG_DROPPED:0)+(trip.claim??0)*4+recipeIndex);
}

// Non-idle action section: the bait toss, or a net in the air or coming in
function writeCast(bytes,trip,target){
  bytes.push(
    quantizeByte(trip.elapsed*TIMER_HZ),
    quantizeByte(trip.castRadius*trip.spread*RADIUS_SCALE),
    quantizeByte(trip.sink*SINK_SCALE||0),
  );
  if(trip.phase==='bait')return;
  pushPoint(bytes,trip.landing||target.bait);
  bytes.push(
    quantizeByte(SWEEP_CENTER+(trip.sweep?.x||0)*SWEEP_SCALE),
    quantizeByte(SWEEP_CENTER+(trip.sweep?.z||0)*SWEEP_SCALE),
  );
}

// Trailing pole page: as many whole records as the remaining bytes hold.
// Returns where the next page starts, so a long line goes round in turn.
function writePolePage(bytes,poles,trip,capacity){
  const count=poles.length;
  const limit=Math.min(count,Math.floor((capacity-bytes.length)/POLE_RECORD_BYTES));
  const start=limit<count?(trip.nextPole||0)%count:0;
  bytes[PAGE_BYTE_INDEX]=count*16+start;
  for(let j=0;j<limit;j++)writePole(bytes,poles[(start+j)%count],trip.now);
  return count?(start+limit)%count:0;
}

function writePole(bytes,pole,now){
  pushPoint(bytes,pole);
  bytes.push(
    encodeBearing(pole.bait.x-pole.x,pole.bait.z-pole.z),
    // The lock bit says whether the seat in the last byte holds the pole
    // now, or has finished with it and is being acknowledged.
    (pole.glow?POLE_FLAG_GLOW:0)
      +poleMode(pole)*16
      +((pole.remaining||0)&3)*4
      +(pole.lock?POLE_FLAG_LOCKED:0)
      +(pole.casts?POLE_FLAG_CASTS:0),
    encodePoleAge(pole,now),
    (pole.rev||0)*16+(pole.lock||pole.ack||0),
  );
}

// An index into POLE_MODE_WAITS
function poleMode(pole){
  if(pole.dropped===null)return 0;
  if(pole.potency<1)return 2;
  return pole.wait===12?3:pole.wait===4?4:1;
}

// ---------------------------------------------------------------------------
// Binary work payload decoder (rig[6])
//
// The bytes come from another player's browser, so nothing in them is trusted.
// Each read step returns nothing or false on a value no real boat can send,
// and readWork then drops the whole payload. The boat itself still shows.
// ---------------------------------------------------------------------------

export function readWork(value,active){
  if(typeof value!=='string'||value[0]!==WORK_PREFIX||value.length>MAX_WORK_CHARS)return;
  let data;
  try{data=atob(value.slice(1))}catch{return}

  const bytes=new ByteReader(data);
  const header=readHeader(bytes,active);
  if(!header)return;
  const {work,start,borrowed}=header;
  if(active&&!(readTarget(bytes,work,borrowed)&&readCast(bytes,work)))return;
  if(!readPolePage(bytes,work,start))return;
  return work;
}

// Reading past the end gives NaN and leaves `left` negative. The steps can
// read straight through a cut-off payload, and readPolePage then rejects it.
class ByteReader{
  constructor(data){
    this.data=data;
    this.cursor=0;
  }
  get left(){return this.data.length-this.cursor}
  byte(){return this.data.charCodeAt(this.cursor++)}
  u16(){return this.byte()*256+this.byte()}
  // Each pole has one, so read its five bytes here instead of through byte().
  // Messages arrive too seldom for the browser to optimize those calls early.
  point(){
    const {data,cursor}=this;
    this.cursor+=5;
    const hi=data.charCodeAt(cursor)*256+data.charCodeAt(cursor+1);
    const mid=data.charCodeAt(cursor+2);
    const lo=data.charCodeAt(cursor+3)*256+data.charCodeAt(cursor+4);
    return {
      x:hi+(mid>>4)/COORD_SCALE-COORD_OFFSET_M,
      z:((mid&15)*65536+lo)/COORD_SCALE-COORD_OFFSET_M,
    };
  }
}

// Header bytes [0..9]
function readHeader(bytes,active){
  const flags=bytes.byte();
  const page=bytes.byte();
  const id=bytes.u16();
  const count=page>>4;
  const start=page&15;
  const damage=bytes.byte();
  const controls=bytes.byte();
  const wreck=damage>>4;

  const work={
    id,
    count,
    phase:PHASES[flags&FLAG_PHASE_MASK],
    ride:flags&FLAG_RIDE_AFT?'aft':'forward',
    paused:!!(flags&FLAG_STOPPED),
    boarded:!!(flags&FLAG_BOARDED),
    done:!!(flags&FLAG_DONE),
    side:flags&FLAG_SIDE_PORT?-1:1,
    wreck,
    snags:damage&15,
    steer:wreck?0:decodeHelmAxis(controls>>4),
    throttle:wreck?0:decodeHelmAxis(controls),
    wreckAge:wreck?controls*0.1:0,
    air:bytes.byte()/AIR_SCALE,
    airPitch:(bytes.byte()-PITCH_CENTER)/PITCH_SCALE,
    poles:[],
    elapsed:0,
  };
  applyStamp(work,bytes.byte(),active);
  work.picked=bytes.byte();

  if(work.picked>count||!id||count>MAX_POLES||start>=Math.max(1,count)||
    wreck>MAX_WRECK_STAGE||(!active&&(flags&INACTIVE_FORBIDDEN_FLAGS))){
    return;
  }
  return {work,start,borrowed:!!(flags&FLAG_BORROWED)};
}

// One byte carries a vertical speed, a crew impulse or the planting timer.
// See stampCode and crewHitCode for how the sender picks. While it carries
// something else, the planting animation counts as long finished.
function applyStamp(work,stamp,active){
  const inFlight=!active&&work.air>0&&stamp>=STAMP_FLIGHT_MIN&&stamp<STAMP_RESTING;
  if(inFlight)work.vy=(stamp-VY_CENTER)/VY_SCALE;

  const level=!active&&!work.wreck&&!work.boarded&&!work.air;
  if(level&&work.airPitch===1/PITCH_SCALE&&stamp>=STAMP_FLIGHT_MIN&&stamp<STAMP_CREW_HIT_MAX){
    work.crewHit=stamp;
    // The pitch was only the tag.
    work.airPitch=0;
  }
  work.since=(inFlight||work.crewHit?STAMP_RESTING:stamp)/TIMER_HZ;
}

// Active-working section. False if the target cannot be real.
function readTarget(bytes,work,borrowed){
  const target=bytes.byte();
  work.number=target>>4;
  work.owner=target&15;
  if(work.number<1||work.number>MAX_POLES||work.owner>MAX_SEATS||!!work.owner!==borrowed)return false;

  work.line=work.owner?bytes.u16():work.id;
  work.bait=bytes.point();
  if(!isValidPoint(work.bait))return false;

  const info=bytes.byte();
  work.baited=!!(info&BAIT_FLAG_DROPPED);
  work.claim=(info>>2)&15;
  work.recipe=BAIT_RECIPES[info&3];
  return !!work.recipe;
}

// Non-idle action section. False if the net lands out of reach of its bait.
function readCast(bytes,work){
  if(work.phase==='idle')return true;
  work.elapsed=bytes.byte()/TIMER_HZ;
  work.radius=bytes.byte()/RADIUS_SCALE;
  work.sink=bytes.byte()/SINK_SCALE;
  if(work.phase==='bait')return true;

  work.landing=bytes.point();
  work.sweep={
    x:(bytes.byte()-SWEEP_CENTER)/SWEEP_SCALE,
    z:(bytes.byte()-SWEEP_CENTER)/SWEEP_SCALE,
  };
  return isValidPoint(work.landing)&&distance(work.landing,work.bait)<=MAX_LANDING_FROM_BAIT_M&&!!work.sink;
}

// Trailing pole page. What is left has to be whole records, no more of them
// than the line has poles. This is also where a cut-off payload is caught.
function readPolePage(bytes,work,start){
  const {count,poles}=work;
  const records=bytes.left/POLE_RECORD_BYTES;
  if(records<0||!Number.isInteger(records)||records>count)return false;
  for(let i=0;i<records;i++){
    const pole=readPole(bytes,1+(start+i)%count);
    if(!pole)return false;
    poles.push(pole);
  }
  return true;
}

function readPole(bytes,number){
  const pos=bytes.point();
  const bearing=bytes.byte()*TAU/256;
  const meta=bytes.byte();
  const elapsed=bytes.byte()/POLE_AGE_HZ;
  const state=bytes.byte();
  const mode=(meta>>4)&7;
  const seat=state&15;
  if(!isValidPoint(pos)||mode>=POLE_MODE_WAITS.length||seat>MAX_SEATS)return;

  const locked=!!(meta&POLE_FLAG_LOCKED);
  return {
    ...pos,
    number,
    glow:!!(meta&POLE_FLAG_GLOW),
    casts:meta&POLE_FLAG_CASTS,
    remaining:(meta>>2)&3,
    bait:{x:pos.x+Math.cos(bearing)*BAIT_OFFSET_M,z:pos.z+Math.sin(bearing)*BAIT_OFFSET_M},
    lock:locked?seat:0,
    rev:state>>4,
    ack:locked?0:seat,
    age:mode?elapsed:null,
    wait:POLE_MODE_WAITS[mode],
    potency:mode===2?POLE_REDUCED_POTENCY:1,
  };
}
