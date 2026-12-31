// Cast-net physics as discrete lead weights and slack cords.
// Leadline guides the net in the hand, down to the bed, and back to the boat.
// CastFlight simulates the free-body throw, bow-rail clearance, and release rehearsal.
import {waterTouch} from './shrimp.js';
import {bowRail,railRadius} from '../hull.js';
import {hulls,original} from '../boats.js';

// ---------------------------------------------------------------------------
// Shared mesh topology & rest shape
// ---------------------------------------------------------------------------

// Work in metres relative to the shared cast origin so a throw 20 km from the
// landing keeps full precision. Cords can go slack but resist extension.
const SPOKES=40;
const RINGS=7;
const TAU=2*Math.PI;
const NODE_COUNT=1+RINGS*SPOKES;
// Nodes are packed as x, y, z from the horn out, so the weighted hem comes last.
const HEM_OFFSET=3*(NODE_COUNT-SPOKES);

const nodeIndex=(ring,spoke)=>ring===0?0:3*(1+(ring-1)*SPOKES+spoke%SPOKES);
const sat=value=>Math.min(1,Math.max(0,value));

// Precomputed unit spoke directions and organic fold offsets for each mesh node:
// [cos(a), sin(a), radialWarp, verticalRipple].
const REST_SHAPE=new Float64Array(NODE_COUNT*4);
for(let ring=1;ring<=RINGS;ring++){
  for(let spoke=0;spoke<SPOKES;spoke++){
    const angle=spoke*TAU/SPOKES+.19*ring/RINGS;
    const offset=nodeIndex(ring,spoke)/3*4;
    REST_SHAPE[offset]=Math.cos(angle);
    REST_SHAPE[offset+1]=Math.sin(angle);
    REST_SHAPE[offset+2]=.042*Math.sin(angle*3+.65)+.019*Math.cos(angle*7+1.73);
    REST_SHAPE[offset+3]=.051*Math.sin(angle*5+.37)+.023*Math.cos(angle*9);
  }
}

// Enforce a maximum distance between nodes `a` and `b`, splitting the pull by `share`.
function link(p,a,b,len,share){
  const dx=p[b]-p[a];
  const dy=p[b+1]-p[a+1];
  const dz=p[b+2]-p[a+2];
  const distSq=dx*dx+dy*dy+dz*dz;
  if(distSq<=len*len)return;
  const excess=1-len/Math.sqrt(distSq);
  const moveA=excess*share;
  const moveB=excess-moveA;
  p[a]+=dx*moveA;
  p[a+1]+=dy*moveA;
  p[a+2]+=dz*moveA;
  p[b]-=dx*moveB;
  p[b+1]-=dy*moveB;
  p[b+2]-=dz*moveB;
}

// ---------------------------------------------------------------------------
// Leadline: guided net in hand, sinking, and hauling
// ---------------------------------------------------------------------------

export class Leadline{
  static spokes=SPOKES;
  static rings=RINGS;
  position=new Float32Array(NODE_COUNT*3);
  before=new Float32Array(NODE_COUNT*3);
  velocity=new Float32Array(NODE_COUNT*3);
  // Where each node would hang at rest in the current pose.
  rest=new Float64Array(NODE_COUNT*3);
  active=false;
  radius=.13;
  height=.62;
  turn=0;

  // Bilinearly upsample the mesh at 2x resolution for rendering the web and rope.
  sample(out,row,col){
    const ring=row>>1;
    const spoke=col>>1;
    const a=nodeIndex(ring,spoke);
    const b=nodeIndex(ring,spoke+1);
    const p=this.position;
    let x=p[a],y=p[a+1],z=p[a+2];
    if(col&1){
      x=(x+p[b])*.5;
      y=(y+p[b+1])*.5;
      z=(z+p[b+2])*.5;
    }
    if(row&1){
      const c=nodeIndex(ring+1,spoke);
      const d=nodeIndex(ring+1,spoke+(col&1));
      x=x*.5+(p[c]+p[d])*.25;
      y=y*.5+(p[c+1]+p[d+1])*.25;
      z=z*.5+(p[c+2]+p[d+2])*.25;
    }
    out.x=x;
    out.y=y;
    out.z=z;
    return out;
  }

  // Follow the hand to a new opening, height and heading. The first call lays
  // the net out at rest. Later ones ease there in short substeps, because the
  // cords go unstable over a whole slow frame.
  step(dt,radius,height,tilt,turn,water,depth,flowX,flowZ,haul){
    const fresh=!this.active;
    if(!fresh&&dt<=0)return;
    const steps=fresh?1:Math.min(9,Math.ceil(dt*90));
    const h=fresh?0:Math.min(dt,.1)/steps;
    // Turn the short way round.
    const spin=fresh?0:Math.atan2(Math.sin(turn-this.turn),Math.cos(turn-this.turn));
    const p=this.position;
    const before=this.before;
    const bed=water-depth;

    for(let s=1;s<=steps;s++){
      const t=s/steps;
      const r=fresh?radius:this.radius+(radius-this.radius)*t;
      const l=fresh?height:this.height+(height-this.height)*t;
      const heading=turn-spin*(1-t);
      const pose={r,l,co:Math.cos(heading),si:Math.sin(heading),tilt,haul,water,bed,flowX,flowZ,
        loose:sat(1-(r-.1)/.85),wet:sat((water+.13)*3)};
      if(!fresh)before.set(p);
      this.drape(pose);
      if(fresh){
        this.settle(bed);
        continue;
      }
      this.pull(pose,h);
      this.tie(pose,h);
    }
    this.active=true;
    this.turn=turn;
    this.radius=radius;
    this.height=height;
  }

  // Move the horn with the hand and work out where every other node would
  // hang at rest below it.
  drape({r,l,co,si,tilt,haul,flowX,flowZ,loose,wet}){
    const p=this.position;
    const rest=this.rest;
    // The retrieval line runs through the horn; its brails close the weighted
    // hem first, leaving a slight belly for the catch in the lower third.
    p[0]=-.13*flowX*wet;
    p[1]=l;
    p[2]=-.13*flowZ*wet;

    for(let ring=1;ring<=RINGS;ring++){
      const frac=ring/RINGS;
      const hemWeight=ring===RINGS?1:frac**4;
      const belly=Math.sin(frac*Math.PI)*(.084*loose+.092*haul);
      const span=r*frac+belly-.054*loose*hemWeight;
      const droop=.058*Math.sin(frac*Math.PI)*Math.min(1,r);
      for(let spoke=0;spoke<SPOKES;spoke++){
        const k=nodeIndex(ring,spoke);
        const m=k/3*4;
        const dx=co*REST_SHAPE[m]-si*REST_SHAPE[m+1];
        const dz=co*REST_SHAPE[m+1]+si*REST_SHAPE[m];
        const side=span*(1+REST_SHAPE[m+2]*frac);
        rest[k]=dx*side+wet*flowX*(frac-.36)*.17;
        rest[k+1]=l*(1-frac)-droop+frac*(REST_SHAPE[m+3]+r*tilt*dx)+haul*.095*hemWeight;
        rest[k+2]=dz*side+wet*flowZ*(frac-.36)*.17;
      }
    }
  }

  // Start a new net at rest, but not under the seabed.
  settle(bed){
    const p=this.position;
    const rest=this.rest;
    for(let k=3;k<p.length;k+=3){
      p[k]=rest[k];
      p[k+1]=Math.max(bed,rest[k+1]);
      p[k+2]=rest[k+2];
    }
    this.velocity.fill(0);
  }

  // Spring each node toward its rest point. Drag goes in the divisor so a long
  // substep can't overshoot. The webbing drags more in water than the leads
  // do, so the weighted hem dives ahead of the cloth.
  pull({water,flowX,flowZ,haul,loose},h){
    const p=this.position;
    const vel=this.velocity;
    const rest=this.rest;
    for(let k=3;k<p.length;k+=3){
      const isEdge=k>=HEM_OFFSET;
      const immersed=sat((water-p[k+1]+.035)*10);
      const drag=1/(1+h*(isEdge?14+immersed*7:17+immersed*17));
      const stiffness=isEdge?199+haul*112:166+loose*40;
      const gravity=(isEdge?9.81:5.2)-immersed*(isEdge?2.4:6.8);
      vel[k]=(vel[k]+h*((rest[k]-p[k])*stiffness+immersed*flowX*3))*drag;
      vel[k+1]=(vel[k+1]+h*((rest[k+1]-p[k+1])*stiffness-gravity))*drag;
      vel[k+2]=(vel[k+2]+h*((rest[k+2]-p[k+2])*stiffness+immersed*flowZ*3))*drag;
      p[k]+=h*vel[k];
      p[k+1]+=h*vel[k+1];
      p[k+2]+=h*vel[k+2];
    }
  }

  // Shorten stretched cords and keep the net off the seabed. Each cord fixed
  // disturbs its neighbours, so go over them three times. The middle pass runs
  // from hem to horn, so neither end always gets the last word. Taking the
  // speed here too keeps this loop fast. Split smaller, V8 stops inlining link().
  tie({r,l,loose,haul,bed},h){
    const p=this.position;
    const before=this.before;
    const vel=this.velocity;
    const radialLen=Math.hypot(r,l)/RINGS*1.08+.019;
    for(let pass=0;pass<3;pass++){
      for(let row=1;row<=RINGS;row++){
        const ring=pass===1?RINGS-row+1:row;
        const ringLen=TAU/SPOKES*(r*ring/RINGS+.24*loose+.14*haul)*1.09+.014;
        for(let spoke=0;spoke<SPOKES;spoke++){
          const k=nodeIndex(ring,spoke);
          // The hand holds the horn still, and the heavy hem gives less.
          link(p,nodeIndex(ring-1,spoke),k,radialLen,ring===1?0:ring===RINGS?.69:.5);
          link(p,k,nodeIndex(ring,spoke+1),ringLen,.5);
          p[k+1]=Math.max(bed,p[k+1]);
        }
      }
    }
    // Take the speed from where the cords let each node go.
    for(let k=3;k<p.length;k++)vel[k]=Math.max(-9,Math.min(9,(p[k]-before[k])/h));
  }
}

// ---------------------------------------------------------------------------
// Bow-rail deck collision geometry & unilateral cord constraint
// ---------------------------------------------------------------------------

// Free-body flight constants. Once released, only gravity, aerodynamic drag,
// unilateral cord tension, and bow-rail clearance act on the net. Before a
// throw, the same solver rehearses the flight and adjusts the initial impulse.
const GRAVITY=9.81;
const COORD_COUNT=3*NODE_COUNT;
export const CONTACT=waterTouch('net');

// Hands drive the bundle for HAND_DRIVE_SEC; afterwards the net flies free.
const HAND_DRIVE_SEC=.075;
const SOLVE_HZ=120;
const CONSTRAINT_PASSES=2;

// Rehearsal schedule: one coarse sketch pass, then up to MAX_REHEARSALS fine
// passes at SOLVE_HZ, stopping early once error falls within GOOD_FIT_RATIO.
const SKETCH_HZ=SOLVE_HZ/3;
const MAX_REHEARSALS=2;
const GOOD_FIT_RATIO=.55;
const TOLERANCE={center:.15,height:.15,open:.08};

// Polygonal hem sag caps the effective open radius slightly below full cord length.
const MAX_OPEN_RATIO=.985;
// Fraction of lead outward velocity shared with the web, and web launch lift (in net radii).
const WEB_SPREAD_SHARE=.8;
const WEB_LIFT_RADII=.35;
// Aerodynamic drag brings leads down sooner than a vacuum parabola; reserve rail margin.
const EARLY_RAIL_FACTOR=.9;
const RAIL_BERTH=.08;
// Squared distance from the boat's origin (m²) past which no rail can touch the net.
const HULL_REACH_SQ=10.6;
// Maximum gentle outward deflection acceleration applied to leads descending over the deck (m/s²).
const MAX_RAIL_NUDGE=30;

const clamp=(value,lo,hi)=>Math.min(hi,Math.max(lo,value));
const smooth=(value,lo,hi)=>{
  const t=clamp((value-lo)/(hi-lo),0,1);
  return t*t*(3-2*t);
};

// Fraction of total mesh area carried by one node on each ring.
const RING_AREA=new Float64Array(RINGS+1);
for(let ring=1;ring<=RINGS;ring++)RING_AREA[ring]=2*ring/(RINGS*(RINGS+1)*SPOKES);

// Seen from above, the bow rails enclose a convex deck polygon. Keep nodes
// outside its edges or above its crest with margin for chords cutting corners.
const margin=railRadius+.062;
function deckOf(id){
  const rail=bowRail(1,id);
  // Continuous rims meet at the stem; split rails turn down into the deck.
  const tube=rail.at(-1)[0]?rail.slice(0,-3):rail;
  const outline=tube.map(pt=>[pt[0],pt[2]]);
  const edges=outline.slice(1).map(([x,z],i)=>{
    const [ax,az]=outline[i];
    const len=Math.hypot(x-ax,z-az);
    const nx=(az-z)/len;
    const nz=(x-ax)/len;
    return [nx,nz,nx*ax+nz*az+margin];
  });
  edges.push([0,-1,margin-Math.min(...rail.map(pt=>pt[2]))]);
  return {tube,edges,crest:Math.max(...rail.map(pt=>pt[1]))+railRadius+.045};
}

// Interpolate bow-rail height at longitudinal station `z` along the boat.
export function railHeight({tube},z){
  let i=1;
  while(i<tube.length-1&&z<tube[i][2])i++;
  const a=tube[i-1];
  const b=tube[i];
  return a[1]+(b[1]-a[1])*clamp((z-a[2])/(b[2]-a[2]),0,1);
}

export const decks=Object.fromEntries(hulls.map(id=>[id,deckOf(id)]));

// Live ESM binding updated by `beyond()` with the closest deck edge normal.
let near=decks[original].edges[0];

// Signed distance outside the convex deck (negative inside). Updates `near`
// with the closest edge and short-circuits once an edge exceeds `enough`.
function beyond({edges},across,along,enough){
  let gap=-9;
  for(const edge of edges){
    const dist=edge[0]*across+edge[1]*along-edge[2];
    if(dist>enough)return dist;
    if(dist>gap){
      gap=dist;
      near=edge;
    }
  }
  return gap;
}

// Unilateral distance constraint: slacks freely, resists stretch weighted by inverse mass.
function cord(p,a,b,length,invMassA,invMassB){
  const dx=p[b]-p[a];
  const dy=p[b+1]-p[a+1];
  const dz=p[b+2]-p[a+2];
  const distSq=dx*dx+dy*dy+dz*dz;
  if(distSq<=length*length)return;
  const scale=(1-length/Math.sqrt(distSq))/(invMassA+invMassB);
  const moveA=scale*invMassA;
  const moveB=scale*invMassB;
  p[a]+=dx*moveA;
  p[a+1]+=dy*moveA;
  p[a+2]+=dz*moveA;
  p[b]-=dx*moveB;
  p[b+1]-=dy*moveB;
  p[b+2]-=dz*moveB;
}

// Shared with net-haul.js and cast-hold.js so hauling clears the same rail.
export {beyond,cord,margin,near};

// ---------------------------------------------------------------------------
// CastFlight: free-body throw, rail clearance, and release rehearsal
// ---------------------------------------------------------------------------

export class CastFlight{
  position=new Float32Array(COORD_COUNT);
  sample=Leadline.prototype.sample;
  active=false;
  // Cord radius from horn to hem (m), and lead mass per metre of hem (kg/m).
  net=2.09;
  lead=4.08/(TAU*2.09);

  // Simulation state buffers (double precision for deterministic rehearsals).
  p=new Float64Array(COORD_COUNT);
  was=new Float64Array(COORD_COUNT);
  v=new Float64Array(COORD_COUNT);
  p0=new Float64Array(COORD_COUNT);
  v0=new Float64Array(COORD_COUNT);
  kick=new Float64Array(COORD_COUNT);
  best=new Float64Array(COORD_COUNT);
  mark=new Float64Array(SPOKES*3);
  lower=new Float64Array(SPOKES);
  room=new Float64Array(SPOKES);
  weight=new Float64Array(RINGS+1);
  air=new Float64Array(RINGS+1);

  // Boat world matrix at capture (`dock`) and extrapolated to the current substep (`boat`).
  dock=new Float64Array(16);
  boat=new Float64Array(16);
  hull=false;
  at=0;
  deck=decks[original];
  // Boat translational velocity over water and yaw rate (rad/s).
  drift={x:0,z:0,turn:0};
  // Tracks which nodes have cleared outboard of the bow rail before rail blocking activates.
  outside=new Uint8Array(NODE_COUNT);
  found={x:0,y:0,z:0,open:0};

  // Configure per-ring inverse masses and quadratic air-drag ratios for a throw
  // whose initial bundle state is already loaded into `p0` and `v0`.
  load(net,start){
    this.net=net;
    this.start=start;
    this.steps=0;
    const leadPerSpoke=this.lead*TAU*net/SPOKES;
    const webMass=.4*(net/2.09)**2;
    // Knotted horn plus ~1 m of wet handline.
    this.weight[0]=1/.06;
    this.air[0]=.6;
    for(let ring=1;ring<=RINGS;ring++){
      const clothMass=webMass*RING_AREA[ring];
      const mass=ring===RINGS?clothMass+leadPerSpoke:clothMass;
      this.weight[ring]=1/mass;
      // Twine covers ~1/15 of the mesh area; lead line adds its own ~1 cm cross-section.
      const dragArea=.25*(net/2.09)**2*RING_AREA[ring]+(ring===RINGS?.006*TAU*net/SPOKES:0);
      this.air[ring]=dragArea/mass;
    }
  }

  rewind(){
    this.p.set(this.p0);
    this.was.set(this.p0);
    this.v.set(this.v0);
    this.outside.fill(0);
    this.steps=0;
  }

  // Advance one fixed physics substep at `hz`. Forces move the nodes first,
  // then the cords and rail correct them, and the speed comes from the result.
  step(hz=SOLVE_HZ){
    const {p,was,v,kick,net}=this;
    const h=1/hz;
    // The hands may let go partway through a substep.
    const push=clamp(HAND_DRIVE_SEC*hz-this.steps,0,1)*h;
    // Bundled twine shelters itself from airflow; drag ramps up as the net opens.
    const fill=.1+.9*Math.min(1,(this.measure().open/net)**2);
    was.set(p);

    if(this.hull){
      this.sail(this.start+(this.steps+1)*h);
      if(this.steps>=HAND_DRIVE_SEC*hz)this.shy(h);
    }
    if(push){
      for(let k=0;k<COORD_COUNT;k++)v[k]+=push*kick[k];
    }
    this.coast(h,fill);
    this.tie(hz);
    this.steps++;
  }

  // Integrate gravity and quadratic air drag. The leads are always in the
  // open air, so only the web gets the shelter in `fill`.
  coast(h,fill){
    const {p,v,air}=this;
    for(let ring=0,k=0;ring<=RINGS;ring++){
      const drag=h*air[ring]*(ring<RINGS?fill:1);
      const count=ring?SPOKES:1;
      for(let i=0;i<count;i++,k+=3){
        const vx=v[k];
        const vy=v[k+1]-h*GRAVITY;
        const vz=v[k+2];
        const slow=h/(1+drag*Math.sqrt(vx*vx+vy*vy+vz*vz));
        p[k]+=vx*slow;
        p[k+1]+=vy*slow;
        p[k+2]+=vz*slow;
      }
    }
  }

  // Solve radial and circumferential cord constraints (alternating ring sweep),
  // then the rail, and take the speed from where they leave each node. Split
  // smaller, V8 stops inlining cord() and every throw takes longer to aim.
  tie(hz){
    const {p,was,v,weight,net}=this;
    const down=net/RINGS;
    const around=TAU*net/(RINGS*SPOKES);
    for(let pass=0;pass<CONSTRAINT_PASSES;pass++){
      // Direct horn-to-hem pass keeps taut spokes from lagging by one ring per pass.
      for(let k=HEM_OFFSET;k<COORD_COUNT;k+=3)cord(p,0,k,net,weight[0],weight[RINGS]);
      for(let row=1;row<=RINGS;row++){
        const ring=pass&1?RINGS+1-row:row;
        const start=3*(1+(ring-1)*SPOKES);
        const end=start+3*(SPOKES-1);
        const wa=weight[ring-1];
        const wb=weight[ring];
        const loop=around*ring;
        for(let k=start;k<=end;k+=3){
          cord(p,ring===1?0:k-3*SPOKES,k,down,wa,wb);
          cord(p,k,k===end?start:k+3,loop,1,1);
        }
      }
    }
    if(this.hull)this.fend();
    for(let k=0;k<COORD_COUNT;k++)v[k]=(p[k]-was[k])*hz;
  }

  // Keep outboard nodes and hem cord midpoints from re-entering the bow deck.
  fend(){
    const {p,boat:m,outside}=this;
    const upX=m[4],upY=m[5],upZ=m[6];
    // Reject nodes already above the rail crest or well outside the hull radius.
    for(let k=0,q=0;k<COORD_COUNT;k+=3,q++){
      const x=p[k]-m[12];
      const y=p[k+1]-m[13];
      const z=p[k+2]-m[14];
      if(upX*x+upY*y+upZ*z>=this.deck.crest||x*x+z*z>HULL_REACH_SQ)outside[q]=1;
      else this.block(k,k,q,q);
    }
    for(let k=HEM_OFFSET,l=COORD_COUNT-3;k<COORD_COUNT;l=k,k+=3){
      const x=(p[k]+p[l])*.5-m[12];
      const y=(p[k+1]+p[l+1])*.5-m[13];
      const z=(p[k+2]+p[l+2])*.5-m[14];
      if(upX*x+upY*y+upZ*z<this.deck.crest&&x*x+z*z<HULL_REACH_SQ)this.block(k,l,k/3,l/3);
    }
  }

  // Push a single node (`k === l`) or hem segment midpoint back over or outside the rail.
  block(k,l,q,r){
    const {p,boat:m,outside}=this;
    const x=(p[k]+p[l])*.5-m[12];
    const y=(p[k+1]+p[l+1])*.5-m[13];
    const z=(p[k+2]+p[l+2])*.5-m[14];
    const across=m[0]*x+m[1]*y+m[2]*z;
    const above=m[4]*x+m[5]*y+m[6]*z;
    const along=m[8]*x+m[9]*y+m[10]*z;
    const isNode=k===l;
    const gap=beyond(this.deck,Math.abs(across),along,0);
    if(gap>=0){
      if(isNode)outside[q]=1;
      return;
    }
    if(!outside[q]||!outside[r])return;
    let pushAcross=0,pushUp=0,pushAlong=0;
    if(this.deck.crest-above<-gap)pushUp=this.deck.crest-above;
    else{
      pushAcross=-gap*near[0]*(across<0?-1:1);
      pushAlong=-gap*near[1];
    }
    const dx=m[0]*pushAcross+m[4]*pushUp+m[8]*pushAlong;
    const dy=m[1]*pushAcross+m[5]*pushUp+m[9]*pushAlong;
    const dz=m[2]*pushAcross+m[6]*pushUp+m[10]*pushAlong;
    p[k]+=dx;
    p[k+1]+=dy;
    p[k+2]+=dz;
    if(!isNode){
      p[l]+=dx;
      p[l+1]+=dy;
      p[l+2]+=dz;
    }
  }

  // Snapshot the boat world matrix relative to the cast origin at phase time `time`.
  moor(world,x,z,time){
    this.dock.set(world.elements);
    this.dock[12]-=x;
    this.dock[14]-=z;
    this.at=time;
    this.hull=true;
  }

  // Extrapolate the captured boat transform along its constant drift and yaw rate.
  sail(time){
    const {dock,boat,drift}=this;
    const dt=time-this.at;
    const c=Math.cos(drift.turn*dt);
    const s=Math.sin(drift.turn*dt);
    boat.set(dock);
    for(let k=0;k<12;k+=4){
      boat[k]=c*dock[k]+s*dock[k+2];
      boat[k+2]=c*dock[k+2]-s*dock[k];
    }
    boat[12]+=drift.x*dt;
    boat[14]+=drift.z*dt;
  }

  // Predictive rail avoidance: gently nudge leads that would descend onto the
  // deck after the boat turns, accelerates, or rolls post-release.
  shy(h){
    const {p,v,boat:m,drift}=this;
    for(let k=HEM_OFFSET;k<COORD_COUNT;k+=3){
      const x=p[k]-m[12];
      const y=p[k+1]-m[13];
      const z=p[k+2]-m[14];
      const high=m[4]*x+m[5]*y+m[6]*z-this.deck.crest;
      const rise=v[k+1];
      // Skip leads still climbing out of the boat or already below rail level.
      if(high<-.03)continue;
      const timeToRail=(rise+Math.sqrt(rise*rise+2*GRAVITY*Math.max(0,high)))/GRAVITY;
      const relX=x+(v[k]-drift.x-drift.turn*z)*timeToRail;
      const relZ=z+(v[k+2]-drift.z+drift.turn*x)*timeToRail;
      if(relX*relX+relZ*relZ>HULL_REACH_SQ)continue;
      const drop=y+(rise-.5*GRAVITY*timeToRail)*timeToRail;
      const across=m[0]*relX+m[1]*drop+m[2]*relZ;
      const along=m[8]*relX+m[9]*drop+m[10]*relZ;
      const gap=RAIL_BERTH-beyond(this.deck,Math.abs(across),along,RAIL_BERTH);
      if(gap<=0)continue;
      const push=Math.min(gap/Math.max(timeToRail,h),MAX_RAIL_NUDGE*h);
      const pushAcross=near[0]*(across<0?-push:push);
      const pushAlong=near[1]*push;
      v[k]+=m[0]*pushAcross+m[8]*pushAlong;
      v[k+2]+=m[2]*pushAcross+m[10]*pushAlong;
    }
  }

  // Compute hem centroid and effective open radius (sqrt(area / pi)) from `this.p`.
  measure(){
    const p=this.p;
    const out=this.found;
    let x=0,y=0,z=0,area=0;
    for(let k=HEM_OFFSET;k<COORD_COUNT;k+=3){
      x+=p[k];
      y+=p[k+1];
      z+=p[k+2];
    }
    out.x=x/=SPOKES;
    out.y=y/SPOKES;
    out.z=z/=SPOKES;
    for(let k=HEM_OFFSET,prev=COORD_COUNT-3;k<COORD_COUNT;prev=k,k+=3){
      area+=(p[prev]-x)*(p[k+2]-z)-(p[k]-x)*(p[prev+2]-z);
    }
    out.open=Math.sqrt(Math.max(0,area)/TAU);
    return out;
  }

  // Measure angular rotation of the hem relative to Leadline's resting spoke order.
  phase(){
    const {p}=this;
    const center=this.measure();
    let cosSum=0,sinSum=0;
    for(let i=0,k=HEM_OFFSET;i<SPOKES;i++,k+=3){
      const angle=i*TAU/SPOKES+.19;
      const x=p[k]-center.x;
      const z=p[k+2]-center.z;
      cosSum+=x*Math.cos(angle)+z*Math.sin(angle);
      sinSum+=z*Math.cos(angle)-x*Math.sin(angle);
    }
    return Math.atan2(sinSum,cosSum);
  }

  // Choose the hand release impulse: seed with an analytic drag compensation,
  // then rehearse the full flight and iteratively correct landing & spread error.
  aim(x,y,z,open,side,time,earned=open){
    const {found,best,lower}=this;
    const fly=time-this.start;
    this.rewind();
    this.measure();
    this.shape(open,earned,this.phase()+side*.8);
    if(this.hull){
      for(let i=0;i<2;i++)this.clear(x,y,z,open,fly);
    }

    const target=this.firstGuess(x,y,z,open,fly);
    let bestScore=Infinity;
    lower.fill(0);
    for(let trial=0;;trial++){
      this.rehearse(target,fly,trial?SOLVE_HZ:SKETCH_HZ);
      const dx=x-found.x;
      const dy=y-found.y;
      const dz=z-found.z;
      // The coarse sketch only improves the guess. It is never thrown.
      if(trial){
        const miss=Math.max(
          Math.hypot(dx,dz)/TOLERANCE.center,
          Math.abs(dy)/TOLERANCE.height,
          Math.abs(1-found.open/open)/TOLERANCE.open,
        );
        if(miss<bestScore){
          bestScore=miss;
          best.set(this.kick);
        }
        if(miss<GOOD_FIT_RATIO||trial===MAX_REHEARSALS)break;
      }
      this.correct(target,dx,dy,dz,open);
    }
    this.kick.set(best);
    this.rewind();
    this.active=true;
  }

  // First guess at where to aim so that drag brings the net down on the mark.
  // A good guess for range and spread saves rehearsals.
  firstGuess(x,y,z,open,fly){
    const {found}=this;
    const far=Math.hypot(x-found.x,z-found.z)||1;
    const speed=far/fly;
    const fill=open/this.net;
    const lost=.013*(1+fill)*speed;
    return {
      x:x+lost*(x-found.x),
      y:y+.05-.03*speed,
      z:z+lost*(z-found.z),
      gain:1+.05*speed*fill,
    };
  }

  // Fly the whole throw once and measure how it lands.
  rehearse(target,fly,hz){
    const count=Math.round(fly*hz);
    this.release(target,fly);
    while(this.steps<count)this.step(hz);
    this.measure();
  }

  // Move the aim by the last miss. The net falls a little short of any
  // sideways change, so ask for more than the miss.
  correct(target,dx,dy,dz,open){
    const {found,lower,mark}=this;
    const more=Math.min(open,MAX_OPEN_RATIO*this.net)/Math.max(.1,found.open);
    target.x+=1.15*dx;
    target.y+=dy;
    target.z+=1.15*dz;
    // Lower leads that the web holds up so the hem lands flat on the water.
    for(let i=0,k=HEM_OFFSET+1;i<SPOKES;i++,k+=3){
      lower[i]+=clamp(this.p[k]-found.y-mark[3*i+1],-.3,.3);
    }
    target.gain=clamp(target.gain*more,.3,2.6);
  }

  // Generate target landing outline for each hem lead. A full throw is round;
  // an under-opened throw keeps lobes and bunching using the same cord length.
  shape(open,earned,turn){
    const {mark}=this;
    const loose=1-smooth(earned/this.net,.55,1);
    const slack=1-smooth(open/this.net,.55,1);
    const lobe=.018+.26*loose;
    const bunch=.01+.15*slack;
    const wave=Math.min(1,3-3*earned/this.net);
    for(let i=0,k=0;i<SPOKES;i++,k+=3){
      const a=i*TAU/SPOKES+.19;
      const r=1+lobe*(Math.sin(2*a+.7)+.55*Math.sin(3*a+2.1))+.1*wave*Math.sin(7*a);
      const b=turn+a+bunch*(Math.sin(5*a+1.3)+.5*Math.sin(3*a));
      mark[k]=r*Math.cos(b);
      mark[k+2]=r*Math.sin(b);
      mark[k+1]=.05*Math.sin(2*a+.4)+.09*loose*Math.sin(3*a+.4)+.05*wave*Math.sin(8*a);
    }
    this.level(open);
  }

  // Recenter landing marks on the origin and scale to enclose `pi * open^2`.
  level(open){
    const {mark}=this;
    let cx=0,cz=0,area=0;
    for(let k=0;k<3*SPOKES;k+=3){
      cx+=mark[k]/SPOKES;
      cz+=mark[k+2]/SPOKES;
    }
    for(let k=0,prev=3*(SPOKES-1);k<3*SPOKES;prev=k,k+=3){
      area+=(mark[prev]-cx)*(mark[k+2]-cz)-(mark[k]-cx)*(mark[prev+2]-cz);
    }
    const scale=open*Math.sqrt(TAU/Math.max(.1,area));
    for(let k=0;k<3*SPOKES;k+=3){
      mark[k]=(mark[k]-cx)*scale;
      mark[k+2]=(mark[k+2]-cz)*scale;
    }
  }

  // Trim landing marks for leads whose downward path passes over the drifting deck.
  clear(x,y,z,open,fly){
    const {p0,mark,room,boat:m}=this;
    for(let i=0,k=HEM_OFFSET;i<SPOKES;i++,k+=3){
      const high=p0[k+1]-this.dock[13]-this.deck.crest;
      const rise=(y-p0[k+1])/fly+GRAVITY*fly/2;
      const frac=EARLY_RAIL_FACTOR*(rise+Math.sqrt(Math.max(0,rise*rise+2*GRAVITY*high)))/(GRAVITY*fly);
      this.sail(this.start+frac*fly);
      for(room[i]=1;room[i]>.3;room[i]*=.92){
        const u=p0[k]+(x+room[i]*mark[3*i]-p0[k])*frac-m[12];
        const w=p0[k+2]+(z+room[i]*mark[3*i+2]-p0[k+2])*frac-m[14];
        if(beyond(this.deck,Math.abs(m[0]*u+m[2]*w),m[8]*u+m[10]*w,RAIL_BERTH)>RAIL_BERTH)break;
      }
    }
    this.tuck();
    this.level(open);
  }

  // Smooth inward rail-clearance trims across neighboring spokes to avoid sharp notches.
  tuck(){
    const {mark,room}=this;
    const step=.05;
    for(let i=0;i<2*SPOKES;i++){
      const a=i%SPOKES,b=(i+1)%SPOKES;
      room[b]=Math.min(room[b],room[a]+step);
    }
    for(let i=2*SPOKES;i>0;i--){
      const a=i%SPOKES,b=(i-1)%SPOKES;
      room[b]=Math.min(room[b],room[a]+step);
    }
    for(let i=0;i<SPOKES;i++){
      mark[3*i]*=room[i];
      mark[3*i+2]*=room[i];
    }
  }

  // Compute the per-node hand acceleration (`this.kick`) during `HAND_DRIVE_SEC`
  // for a given ballistic landing target and flight duration.
  release(aim,fly){
    // The push is spread over the hand drive, so on average it acts from the middle.
    const span=fly-HAND_DRIVE_SEC*.5;
    this.launchWeb(this.launchHem(aim,fly,span),span);
    this.rewind();
  }

  // Send each lead on its own arc to its landing mark. Returns their mean velocity.
  launchHem(aim,fly,span){
    const {p0,v0,kick,mark,lower}=this;
    const {gain}=aim;
    let x=0,y=0,z=0;
    for(let i=0,k=HEM_OFFSET;i<SPOKES;i++,k+=3){
      const m=3*i;
      kick[k]=(aim.x+gain*mark[m]-p0[k]-v0[k]*fly)/span/HAND_DRIVE_SEC;
      kick[k+1]=(aim.y+mark[m+1]-lower[i]-p0[k+1]-v0[k+1]*fly+.5*GRAVITY*fly*fly)/span/HAND_DRIVE_SEC;
      kick[k+2]=(aim.z+gain*mark[m+2]-p0[k+2]-v0[k+2]*fly)/span/HAND_DRIVE_SEC;
      x+=v0[k]+kick[k]*HAND_DRIVE_SEC;
      y+=v0[k+1]+kick[k+1]*HAND_DRIVE_SEC;
      z+=v0[k+2]+kick[k+2]*HAND_DRIVE_SEC;
    }
    return {x:x/SPOKES,y:y/SPOKES,z:z/SPOKES};
  }

  // Launch the web with the hem's mean velocity, fanning outward in a trailing
  // cone slightly above the leads; the horn stays closest to the hand.
  launchWeb(mean,span){
    const {v0,kick}=this;
    for(let ring=0,k=0;ring<RINGS;ring++){
      const frac=ring/RINGS;
      const carry=.85+.15*frac;
      const liftScale=(1-frac)/span;
      const fan=WEB_SPREAD_SHARE*frac;
      const count=ring?SPOKES:1;
      for(let i=0;i<count;i++,k+=3){
        const m=HEM_OFFSET+3*i;
        const out=ring?fan:0;
        const wide=v0[m]+kick[m]*HAND_DRIVE_SEC-mean.x;
        const deep=v0[m+2]+kick[m+2]*HAND_DRIVE_SEC-mean.z;
        kick[k]=(mean.x*carry+out*wide-v0[k])/HAND_DRIVE_SEC;
        kick[k+1]=(mean.y+WEB_LIFT_RADII*this.net*liftScale-v0[k+1])/HAND_DRIVE_SEC;
        kick[k+2]=(mean.z*carry+out*deep-v0[k+2])/HAND_DRIVE_SEC;
      }
    }
  }

  // Advance the fixed-rate flight to time `t` and linearly interpolate `position`
  // between the two bracketing substeps for smooth playback at any frame rate.
  fly(t){
    const at=(t-this.start)*SOLVE_HZ;
    const want=Math.ceil(at-1e-6);
    while(this.steps<want)this.step();
    const frac=clamp(at-this.steps+1,0,1);
    const {p,was,position}=this;
    for(let k=0;k<COORD_COUNT;k++)position[k]=was[k]+(p[k]-was[k])*frac;
  }
}
