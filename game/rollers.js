import {clamp} from './math.js';

// Vessel wakes are modelled as moving, overlapping wave packets emitted at
// fixed distance intervals along each track. Once a hull turns or stops,
// its packets keep spreading laterally, shoal or die on dry banks, and
// reflect off mapped granite groins. Both hull physics and the GPU water
// height atlas evaluate the exact same packet list.
export const rollerField = {step:3.2,span:154,maxCount:1152};

const {step,maxCount} = rollerField;
const PACKET_LIFE = 21;
const SKIFF_HALF = 2.62;
const SELF_CLEAR_AGE = 1.2;
const ATLAS_REACH = 82;
const NEAR_REACH = 25;
const RAY_STEP = .16;
const SHALLOW_DEPTH = .45;

const smoothstep = x => (x = clamp(x),x*x*(3-2*x));
const gaussian = x => Math.exp(-x*x);

// Find the first mapped granite groin face a lateral wake ray can strike
// within its lifetime. Piers on open pilings are treated as open water.
function castWakeRay(packet,side,groins){
  const dx = packet.cs*side, dz = packet.sn*side;
  const reach = packet.side+PACKET_LIFE*packet.spread;
  let at = Infinity, face;
  if(groins)for(const groin of groins){
    const x = packet.x-groin.x, z = packet.z-groin.z;
    const bound = reach+Math.max(groin.span,17)+groin.radius;
    if(Math.abs(x)>bound||Math.abs(z)>bound)continue;
    const offset = x*groin.dz-z*groin.dx;
    const across = dx*groin.dz-dz*groin.dx;
    if(Math.abs(offset)<=groin.radius||offset*across>=0)continue;
    const hit = (Math.sign(offset)*groin.radius-offset)/across;
    if(hit>=at||hit>reach)continue;
    const along = -(x+dx*hit)*groin.dx-(z+dz*hit)*groin.dz;
    if(along<-17||along>groin.span)continue;
    at = hit;
    face = groin;
  }
  return {x:packet.x,z:packet.z,dx,dz,next:0,gain:1,at,face};
}

// March a lateral wake ray in 16 cm depth probes up to `travel`.
// A dry crossing extinguishes the ray permanently; shallow water damps it.
function stepRayDepth(ray,travel,field){
  while(ray.next<=travel){
    if(!field.budget)return false;
    field.budget--;
    const depth = field.depthAt(ray.x+ray.dx*ray.next,ray.z+ray.dz*ray.next);
    if(depth<=0){
      ray.gain = 0;
      return false;
    }
    if(depth<SHALLOW_DEPTH)ray.gain *= .95+.05*smoothstep(depth/SHALLOW_DEPTH);
    ray.next += RAY_STEP;
  }
  return true;
}

// Mirror a wake ray about its struck groin face. Shifting the virtual origin
// preserves the continuous `travel` coordinate past the reflection point.
function reflectOffGroin(ray){
  const g = ray.face;
  const normal = ray.dx*g.dz-ray.dz*g.dx;
  ray.x += 2*normal*g.dz*ray.at;
  ray.z -= 2*normal*g.dx*ray.at;
  ray.dx -= 2*normal*g.dz;
  ray.dz += 2*normal*g.dx;
  ray.gain *= .28*Math.abs(normal);
  ray.face = null;
}

// Lazily allocate and advance one side (-1 port, +1 starboard) of a wake packet.
function traceSide(field,packet,side,travel){
  const ray = side<0
    ? (packet.left ??= castWakeRay(packet,side,field.groins))
    : (packet.right ??= castWakeRay(packet,side,field.groins));
  if(!ray.gain)return;
  if(ray.face&&travel>=ray.at){
    if(!stepRayDepth(ray,ray.at,field))return;
    reflectOffGroin(ray);
  }
  if(stepRayDepth(ray,travel,field))return ray;
}

/**
 * Tracks spreading wake crests emitted by the player boat, fleet peers,
 * working trawlers, patrol and rescue craft.
 */
export class Rollers{
  /**
   * @param {((x: number, z: number) => number) | null} [depthAt]
   * @param {Array<{x: number, z: number, dx: number, dz: number, span: number, radius: number}> | null} [groins]
   */
  constructor(depthAt=null,groins=null){
    this.depthAt = depthAt;
    this.groins = groins;
    this.budget = 0;
    this.distant = [];
    this.cursor = 0;
    this.paths = new Map();
    this.visible = [];
    this.near = [];
    this.pool = [];
    this.last = -1;
  }

  reset(){
    this.paths.clear();
    this.visible.length = this.near.length = 0;
    this.last = -1;
    this.distant.length = this.cursor = 0;
  }

  // Append distance-spaced wake packets along vessel `v`'s track.
  // Teleports, airborne flights and long pauses break continuity cleanly.
  record(v,t,id){
    const speed = v.velocity??v.speed;
    const active = speed>1&&!v.airborne&&!(v.air>.21);
    let track = this.paths.get(id);
    if(!track){
      track = {points:[],x:v.x,z:v.z,at:t,active};
      this.paths.set(id,track);
    }
    const dx = v.x-track.x, dz = v.z-track.z;
    const length = Math.hypot(dx,dz);
    if(!active||!track.active||length>Math.max(15,step+speed*(t-track.at)*1.68)||t-track.at>3.4){
      track.x = v.x;
      track.z = v.z;
      track.at = t;
    }else if(length>=step){
      const sn = dx/length, cs = -dz/length;
      const half = v.half||SKIFF_HALF;
      const working = half>5;
      const rate = clamp(working?speed*.32:speed*.091);
      const strength = rate*(working?.83:.67)+.074*clamp((speed-12)*.08);
      const width = working?1.49:1.07;
      const side = v.radius||(half>5?2.3:1.09);
      const spread = working?1.53:clamp(.271*speed,1.17,3.17);
      for(let at = step;at<=length;at+=step){
        track.points.push({
          x:track.x+(at-half)*sn,
          z:track.z-(at-half)*cs,
          at:track.at+(t-track.at)*(at/length),
          sn,cs,strength,width,side,spread,left:null,right:null
        });
      }
      const left = length%step;
      track.x = v.x-left*sn;
      track.z = v.z+left*cs;
      track.at = t-left/speed;
    }
    track.active = active;
    track.seen = t;
  }

  // Advance all active tracks, populate `visible` (GPU atlas) and `near`
  // (hull physics) crest lists, and spend remaining depth budget on offscreen rays.
  update(boat,traffic,t){
    if(t<this.last-.01||t-this.last>PACKET_LIFE)this.reset();
    this.last = t;
    this.record(boat,t,boat);
    for(const v of traffic.fleet)this.record(v,t,v);
    for(const v of traffic.peers.values())this.record(v,t,v);
    if(traffic.patrol?.active)this.record(traffic.patrol,t,traffic.patrol);
    if(traffic.rescue?.active)this.record(traffic.rescue,t,traffic.rescue);

    const {visible,near,distant} = this;
    visible.length = near.length = distant.length = 0;
    // Cap per-frame ray probes so catch-up after a pause never stalls a frame.
    this.budget = maxCount*4;
    let echoes = 0;

    for(const [source,path] of this.paths){
      if(t-path.seen>PACKET_LIFE){
        this.paths.delete(source);
        continue;
      }
      const points = path.points;
      while(points.length&&t-points[0].at>PACKET_LIFE)points.shift();

      for(let i = points.length-1;i>=0;i--){
        const p = points[i], age = t-p.at;
        if(age<.04)continue;
        let height = p.strength*smoothstep(age/.74)*(1-smoothstep((age-4)/17))/(1+.048*age);
        // Prevent a fresh stern packet from lifting the hull that just emitted it
        // until it separates by one packet spacing or clears `SELF_CLEAR_AGE`.
        if(source===boat&&age<SELF_CLEAR_AGE){
          const along = (boat.x-p.x)*p.sn-(boat.z-p.z)*p.cs;
          const clear = smoothstep((along-(boat.half||SKIFF_HALF))/step);
          height *= clear+(1-clear)*smoothstep((age-.74)/(SELF_CLEAR_AGE-.74));
        }
        const travel = p.side+age*p.spread;
        // Skip crests outside the local atlas reach; queue them for background ray tracing.
        if(height<.004||visible.length===maxCount||
            Math.abs(p.x-boat.x)>ATLAS_REACH+travel||Math.abs(p.z-boat.z)>ATLAS_REACH+travel){
          if(this.depthAt)distant.push(p);
          continue;
        }
        for(let side = -1;side<=1;side+=2){
          const r = this.depthAt&&traceSide(this,p,side,travel);
          if(this.depthAt&&!r)continue;
          const echo = r&&travel>=r.at;
          const x = echo?r.x+r.dx*travel:p.x+p.cs*side*travel;
          const z = echo?r.z+r.dz*travel:p.z+p.sn*side*travel;
          const dist = Math.max(Math.abs(x-boat.x),Math.abs(z-boat.z));
          if(dist>ATLAS_REACH||visible.length+(echo?echoes:0)>=maxCount)continue;
          // Reflections pack from the back of the pool so direct crests keep priority
          // until surviving reflections are appended below.
          const crest = this.pool[echo?maxCount-1-echoes++:visible.length] ??= {};
          crest.x = x;
          crest.z = z;
          crest.s = echo?r.dz*side:p.sn;
          crest.c = echo?r.dx*side:p.cs;
          crest.side = side;
          crest.height = height*(r?.gain??1)*(1-smoothstep((dist-58)/24));
          crest.width = p.width+.049*age;
          crest.own = source===boat;
          crest.age = age;
          if(echo)continue;
          visible.push(crest);
          if(dist<NEAR_REACH&&(!crest.own||age>SELF_CLEAR_AGE))near.push(crest);
        }
      }
    }

    for(let i = 0;i<echoes&&visible.length<maxCount;i++){
      const crest = this.pool[maxCount-1-i];
      visible.push(crest);
      if(Math.max(Math.abs(crest.x-boat.x),Math.abs(crest.z-boat.z))<NEAR_REACH&&(!crest.own||crest.age>SELF_CLEAR_AGE))near.push(crest);
    }

    // Round-robin any remaining depth budget across offscreen packets so a ray
    // resumes at its first unchecked distance when it re-enters view.
    for(let i = 0;i<distant.length&&this.budget;i++){
      if(this.cursor>=distant.length)this.cursor = 0;
      const p = distant[this.cursor++];
      const travel = p.side+(t-p.at)*p.spread;
      traceSide(this,p,-1,travel);
      traceSide(this,p,1,travel);
    }
  }

  // Evaluate combined wake surface elevation (metres) from nearby crests.
  height(x,z){
    let sum = 0;
    for(const crest of this.near){
      const dx = x-crest.x, dz = z-crest.z;
      const u = (dx*crest.s-dz*crest.c)/step;
      if(Math.abs(u)>1)continue;
      const v = (dx*crest.c+dz*crest.s)*crest.side/crest.width;
      if(v<-3.7||v>2.3)continue;
      sum += smoothstep(1-Math.abs(u))*crest.height*(gaussian(v)-.335*gaussian(v+1.64)+.137*gaussian(v+3.16));
    }
    return clamp(sum,-.62,1.15);
  }
}
