import {randomSeed,clamp} from '../math.js';

// Cooler physics in decimetres at a fixed 90 Hz PBD step. The drain stays
// open so shrimp lie on packed crushed ice with no water beneath. Each shrimp
// is three spine beads (head, mid, tail) linked by distance constraints.

export const bed={x:2.91,z:1.48,top:1.68};
export const tick=1/90;
export const iceCount=132;

const GRID_W=54;
const GRID_H=28;
const PACK_STEPS=230;
const WEDGE_STEPS=60;
const SOLVER_PASSES=4;

const SPINE_STEP=.333;
const SPINE_SPAN=.647;
const TIN_SLOTS_X=[-2.35,2.35,-1.175,1.175,0,-2.36,2.36,-2.36,2.36];

// Packed ice cubes hold still until struck, shifting a few mm and staying put.
const ice={give:.05,play:.045,grip:.0008,dent:.03};
// Limp shrimp drop at full gravity, barely bounce, and stick below grip.
const weight=98,rebound=.35,grip=.0022;
// Visual-only squash spring (does not alter collision geometry).
const spring=900,damping=40,jolt=1.1,nudge=.12,near=.6;
// Roughly 1 in 6 shrimp keeps kicking with periodic tail flicks.
const lively=1/6,rest=2.5,spread=5.5,beat=.1;
// Secondary spring for trailing feelers/tails when the body decelerates.
const whip={rate:300,damping:24,carry:.62,limit:.26};
const fade=2.6;
// Collision beads are slightly slimmer than drawn bodies so soft shrimp press
// into one another; lively shrimp align nematically on top of the ice.
const girth={body:.125,tail:.102,ride:.22},nestle=90;

const chance=(quirk,n)=>{
  const x=Math.sin(quirk*78.233+n*12.9898)*43758.5453;
  return x-Math.floor(x);
};

const cellIndex=(x,z)=>
  clamp(Math.round((x/bed.x+1)*(GRID_W-1)/2),1,GRID_W-2)+
  clamp(Math.round((z/bed.z+1)*(GRID_H-1)/2),1,GRID_H-2)*GRID_W;

// ---------------------------------------------------------------------------
// Cooler layout & particle factory
// ---------------------------------------------------------------------------

// Pack snack tins from the corners inward, keeping the centre clear for pours.
// Prefer up to 9 most recent distinct packages, filling remaining slots with repeats.
export function packedTins(cans){
  const recent=cans.slice().reverse();
  const kinds=[...new Set(recent)];
  const contents=[...kinds,...recent.filter((n,i)=>recent.indexOf(n)!==i)].slice(0,9);
  return contents.map((id,i)=>({
    id,
    x:TIN_SLOTS_X[i],
    z:i<5?-.94:i<7?.005:.94,
    y:2.035+.031*Math.sin(id*3+i),
  }));
}

export const bucketX=(age,count)=>-.97+1.64*clamp((age-.21)/(count>12?2.27:1.07));

// Cubes and shrimp beads share one flat particle shape; collide() reads plain
// typed arrays because a full cooler checks millions of pairs per second.
const makeParticle=(x,y,z,r,group,vx,vy,vz)=>({
  x,y,z,r,group,vx,vy,vz,ox:x,oy:y,oz:z,
  submerged:false,hit:0,hx:0,hz:0,phi:0,spin:0,tilt:0,roll:0,aspect:1,home:null,
});

let X=new Float64Array(512),Y=X.slice(),Z=X.slice(),R=X.slice();

// ---------------------------------------------------------------------------
// Cooler 90 Hz position-based solver
// ---------------------------------------------------------------------------

export class Cooler {
  constructor(count,seed=96){
    this.parts=[];
    this.shrimp=[];
    this.ice=[];
    this.tins=[];
    this.height=new Float32Array(GRID_W*GRID_H);
    this.rate=new Float32Array(GRID_W*GRID_H);
    this.age=0;
    this.released=0;
    this.calm=false;

    const rand=randomSeed(seed);
    for(let i=0;i<iceCount;i++){
      const x=(i%16-7.5)*.346+(rand()-.5)*.24;
      const z=(Math.floor(i/16)%8-3.5)*.34+(rand()-.5)*.24;
      const cube=makeParticle(x,bed.top+rand()*.24,z,.145+rand()*.061,null,0,0,0);
      cube.spin=rand()*6.28;
      cube.tilt=(rand()-.5)*1.9;
      cube.roll=(rand()-.5)*1.9;
      cube.aspect=.69+rand()*.52;
      cube.vx=(rand()-.5)*1.25;
      cube.vz=(rand()-.5)*1.25;
      this.parts.push(cube);
      this.ice.push(cube);
    }

    // Settle the ice bed before the cooler is shown, then lock each cube's home.
    this.packing=true;
    for(let i=0;i<PACK_STEPS;i++)this.step();
    this.packing=false;
    this.freeze();
    this.pour(count,seed);
  }

  freeze(){
    for(const cube of this.ice){
      cube.home=[cube.x,cube.y,cube.z];
      cube.vx=cube.vy=cube.vz=0;
    }
    this.wedged=this.tins;
  }

  // Displace ice cubes around newly added snack tins in one upfront pass.
  wedge(){
    for(let i=0;i<WEDGE_STEPS;i++){
      this.collide(this.ice,true);
      for(const cube of this.ice)this.confine(cube);
    }
    this.freeze();
  }

  // Queue a new batch of shrimp with monotonically increasing release times
  // so `this.released` stays an exact prefix count into `this.shrimp`.
  pour(count,seed){
    this.age=0;
    this.incoming=count;
    this.firstLanding=0;
    for(const p of this.parts)p.hit=0;
    const rand=randomSeed(seed+193),mood=randomSeed(seed+577);
    for(let i=0;i<count;i++){
      const way=2*rand();
      const angle=Math.PI*Math.floor(way)+1.2*(way%1-.5);
      const scale=.78+.35*rand();
      const release=.47+i*(1.86/Math.max(12,count));
      const quirk=mood(),kicks=mood()<lively;
      this.shrimp.push({
        angle,scale,release,landed:false,
        quirk,kicks,turns:0,flicks:0,wait:.8+spread*mood(),flick:0,flickV:0,
        x:bucketX(release,count)+(rand()-.5)*1.15,z:-.22+(rand()-.5)*1.1,
        dx:(rand()-.5)*6.5+.75,dz:(rand()-.5)*3.6,
        roll:(rand()-.5)*2.7,spin:2*rand()-1,squash:0,squashV:0,alive:1,phase:0,
        drag:[0,0,0],dragV:[0,0,0],last:null,points:[],
      });
    }
  }

  // Finish any in-progress pour before reusing the bed for another load.
  settle(){
    if(!this.incoming)return;
    const done=this.shrimp.at(-1).release+.65;
    while(this.age<done)this.step();
    this.incoming=0;
  }

  copy(){
    // structuredClone preserves shared bead/group references in the solver.
    return Object.assign(Object.create(Cooler.prototype),structuredClone(this));
  }

  // --- Landing, secondary motion & nematic alignment -----------------------

  // Settled shrimp keep `landed` across pours; only a fresh arrival sets firstLanding.
  land(group){
    if(group.landed)return;
    group.landed=true;
    this.firstLanding||=this.age;
    const mid=group.points[1],speed=Math.abs(mid.vy);
    group.squashV=jolt*speed;
    for(const other of this.shrimp){
      if(other===group||!other.landed)continue;
      const q=other.points[1],d=Math.hypot(mid.x-q.x,mid.z-q.z)/near;
      if(d<1)other.squashV+=nudge*speed*(1-d);
    }
  }

  twitch(g){
    g.wait-=tick;
    if(g.wait>0)return;
    if(!g.flicks)g.flicks=2+Math.round(chance(g.quirk,++g.turns));
    const [head,mid,tail]=g.points;
    const side=(g.flicks%2?-1:1)*(g.quirk<.5?-1:1);
    const x=tail.x-head.x,z=tail.z-head.z,len=Math.hypot(x,z)||1;
    tail.vx-=1.5*side*z/len;tail.vz+=1.5*side*x/len;tail.vy+=2.4;
    head.vx-=.5*x/len;head.vz-=.5*z/len;
    mid.vy+=.8;
    g.flickV+=17*side;g.squashV+=5;
    g.wait=--g.flicks?beat:rest+spread*chance(g.quirk,g.turns+.5);
  }

  trail(g){
    const mid=g.points[1],now=[mid.vx,mid.vy,mid.vz],was=g.last||now;
    for(let i=0;i<3;i++){
      g.dragV[i]+=whip.carry*(was[i]-now[i])-(whip.rate*g.drag[i]+whip.damping*g.dragV[i])*tick;
      g.drag[i]=clamp(g.drag[i]+g.dragV[i]*tick,-whip.limit,whip.limit);
    }
    g.last=now;
    const least=g.kicks?.3:0;
    if(g.landed){
      g.alive=Math.max(this.calm?0:least+Math.min(.7,Math.abs(g.flick)*4),g.alive-tick/fade);
    }
    g.phase+=(5+17*g.alive)*tick;
  }

  // Nematic alignment: sin(2*theta) torque rolls slippery neighbouring bodies
  // parallel to one another regardless of head-to-tail orientation.
  align(g){
    const loose=nestle*clamp((g.alive-.3)/.4);
    if(!loose)return;
    const [a,b,c]=g.points,x=c.x-a.x,z=c.z-a.z,own=x*x+z*z||1;
    let turn=0,total=0;
    for(const other of this.shrimp){
      if(other===g||!other.landed)continue;
      const [e,m,q]=other.points,d=((m.x-b.x)**2+(m.z-b.z)**2)/.42;
      if(d>=1)continue;
      const u=q.x-e.x,v=q.z-e.z,w=(1-d)/Math.sqrt(own*(u*u+v*v||1));
      turn+=2*(x*v-z*u)*(x*u+z*v)*w*w/(1-d);
      total+=1-d;
    }
    if(!total)return;
    const push=loose*turn/total*tick/Math.sqrt(own);
    c.vx-=push*z;c.vz+=push*x;a.vx+=push*z;a.vz-=push*x;
  }

  wobble(){
    for(const g of this.shrimp){
      if(g.points.length)this.trail(g);
      if(!g.landed)continue;
      this.align(g);
      if(g.kicks&&!this.calm)this.twitch(g);
      g.flickV-=(2400*g.flick+20*g.flickV)*tick;
      g.flick+=g.flickV*tick;
      g.squashV-=(spring*g.squash+damping*g.squashV)*tick;
      g.squash=clamp(g.squash+g.squashV*tick,-.28,.42);
    }
  }

  // --- Crushed-ice dent field ----------------------------------------------

  pulse(x,z,energy){
    const k=cellIndex(x,z);
    this.rate[k]-=energy;
    // Conserve volume by pushing displaced crushed ice into four neighbours.
    for(const offset of [-1,1,-GRID_W,GRID_W])this.rate[k+offset]+=energy*.25;
  }

  pack(){
    const h=this.height,v=this.rate;
    for(let k=0;k<v.length;k++){
      h[k]=clamp(h[k]+v[k]*tick,-ice.dent,ice.dent);
      v[k]*=.72;
      if(Math.abs(v[k])<1e-5)v[k]=0;
    }
  }

  sample(u,v){
    return this.height[Math.round(u*(GRID_W-1))+Math.round(v*(GRID_H-1))*GRID_W];
  }

  // --- Pairwise collisions & confinement -----------------------------------

  collide(parts=this.parts,loose=this.packing){
    const n=parts.length,cubes=loose?0:this.ice.length;
    if(n>X.length)[X,Y,Z,R]=[X,Y,Z,R].map(()=>new Float64Array(n*2));
    for(let i=0;i<n;i++){const p=parts[i];X[i]=p.x;Y[i]=p.y;Z[i]=p.z;R[i]=p.r}
    // Ice cubes sit at indices [0, cubes); frozen cubes never push each other.
    for(let i=cubes;i<n;i++)for(let j=0;j<i;j++){
      const r=R[i]+R[j],x=X[i]-X[j];
      if(x>=r||x<=-r)continue;
      const z=Z[i]-Z[j];
      if(z>=r||z<=-r)continue;
      const y=Y[i]-Y[j],dist=x*x+y*y+z*z;
      if(dist<r*r)this.push(i,j,x,y,z,.5*(r/Math.sqrt(Math.max(.000001,dist))-1));
    }
    for(let i=0;i<n;i++){const p=parts[i];p.x=X[i];p.y=Y[i];p.z=Z[i]}
  }

  push(i,j,x,y,z,t){
    const a=this.parts[i],b=this.parts[j];
    if(a.group&&a.group===b.group)return;
    const give=a.group&&!b.group?2*t*ice.give:t,back=2*t-give;
    X[i]+=back*x;Y[i]+=back*y;Z[i]+=back*z;
    X[j]-=give*x;Y[j]-=give*y;Z[j]-=give*z;
    // Two shrimp brushing in midair have not landed.
    if(a.group&&!a.group.landed&&(!b.group||b.group.landed))this.land(a.group);
    if(b.group&&!b.group.landed&&(!a.group||a.group.landed))this.land(b.group);
    if(a.group&&!b.group&&a.vy<-5&&!a.hit){
      this.pulse(X[j],Z[j],3);
      a.hit=this.age;a.hx=X[i];a.hz=Z[i];a.phi=i*2.4;
    }
  }

  confine(p){
    if(p.y<2.7){
      for(const can of this.tins){
        const dx=p.x-can.x,dz=p.z-can.z,dy=p.y-can.y;
        if(Math.abs(dx)>.68||Math.abs(dz)>.75)continue;
        const len=Math.hypot(dx,dz*.84,dy*.89),r=.382+p.r;
        if(len>=r)continue;
        if(p.group)this.land(p.group);
        const shift=(r-len)/Math.max(.001,len);
        p.x+=shift*dx;p.y+=shift*dy;p.z+=shift*dz;
      }
    }
    p.x=clamp(p.x,p.r-bed.x,bed.x-p.r);
    p.z=clamp(p.z,p.r-bed.z,bed.z-p.r);
    p.y=Math.max(p.y,bed.top-(p.group?.008:.14));
  }

  // Clamp frozen ice cubes to a small play radius around their home position.
  hold(p){
    const [x,y,z]=p.home,far=Math.hypot(p.x-x,p.y-y,p.z-z)/ice.play;
    if(Math.hypot(p.x-p.ox,p.y-p.oy,p.z-p.oz)<ice.grip){p.x=p.ox;p.y=p.oy;p.z=p.oz}
    else if(far>1){p.x=x+(p.x-x)/far;p.y=y+(p.y-y)/far;p.z=z+(p.z-z)/far}
  }

  // --- Simulation step -----------------------------------------------------

  step(){
    this.age+=tick;
    if(this.tins!==this.wedged&&!this.packing)this.wedge();
    this._releaseDue();
    this.pack();
    this.wobble();
    this._integrate();
    this._solveConstraints();
    this._updateVelocities();
  }

  _releaseDue(){
    for(const g of this.shrimp){
      if(this.age<g.release||g.points.length)continue;
      this.released++;
      for(const j of [-1,0,1]){
        const t=SPINE_STEP*g.scale*j;
        const p=makeParticle(
          g.x+t*Math.cos(g.angle),
          4.75+t*Math.sin(g.roll),
          g.z+t*Math.sin(g.angle),
          (j===1?girth.tail:girth.body)*g.scale,
          g,g.dx-j*g.spin*.32,-1.8,g.dz
        );
        g.points.push(p);
        this.parts.push(p);
      }
    }
  }

  _integrate(){
    const h=this.height;
    for(const p of this.parts){
      p.ox=p.x;p.oy=p.y;p.oz=p.z;
      const surface=bed.top+h[cellIndex(p.x,p.z)];
      if(p.group){
        p.vy-=weight*tick;
        if(p.y<surface+.25&&!p.submerged){
          this.land(p.group);
          p.submerged=true;
          this.pulse(p.x,p.z,Math.min(5,Math.abs(p.vy)*.38));
        }
        if(p.y<surface+girth.ride){
          p.vy+=(weight+(surface+girth.ride-p.y)*260)*tick;
          p.vy*=.73;
        }
      }else if(!this.packing){
        continue;
      }else{
        p.vy+=(surface-p.y)*183*tick;
        p.vy*=.74;
        p.spin+=p.vx*tick;
        p.roll+=p.vz*tick;
      }
      const drag=p.y>2.3?.997:p.group?.86:.8;
      p.vx*=drag;p.vz*=drag;
      p.x+=p.vx*tick;p.y+=p.vy*tick;p.z+=p.vz*tick;
    }
  }

  _solveConstraints(){
    for(let pass=0;pass<SOLVER_PASSES;pass++){
      this.collide();
      for(let i=0;i<this.released;i++){
        const g=this.shrimp[i],[a,b,c]=g.points;
        constrain(a,b,SPINE_STEP*g.scale);
        constrain(b,c,SPINE_STEP*g.scale);
        constrain(a,c,SPINE_SPAN*g.scale);
      }
      for(const p of this.parts)this.confine(p);
    }
  }

  _updateVelocities(){
    for(const p of this.parts){
      if(!p.group&&!this.packing){this.hold(p);continue}
      if(p.group?.landed){
        const limp=!p.group.flicks&&p.group.alive<.45;
        if(limp&&Math.hypot(p.x-p.ox,p.y-p.oy,p.z-p.oz)<grip){p.x=p.ox;p.y=p.oy;p.z=p.oz}
      }
      p.vx=clamp((p.x-p.ox)/tick,-6,6);
      p.vy=clamp((p.y-p.oy)/tick,-17,p.group?.landed&&!p.group.flicks?rebound:4);
      p.vz=clamp((p.z-p.oz)/tick,-6,6);
    }
  }
}

function constrain(a,b,len){
  const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;
  const t=.5*(len/Math.sqrt(x*x+y*y+z*z+.000001)-1);
  a.x+=t*x;a.y+=t*y;a.z+=t*z;
  b.x-=t*x;b.y-=t*y;b.z-=t*z;
}

// ---------------------------------------------------------------------------
// Haul history & non-destructive pour replay
// ---------------------------------------------------------------------------

// Preserve the settled ice bed between hauls; replaying restores the snapshot
// taken right before the latest pour without duplicating catches.
export class IceLog {
  load(haul,animate=false){
    if(!haul){
      this.last=null;
      // Every filmed pour starts with the same seeded bed. Settle it once
      // under the cover, then give each pour its own cubes and ripples.
      if(!this.empty)this.empty=new Cooler(0);
      this.sim=this.empty.copy();
      this.start=null;
      return;
    }
    if(haul!==this.last){
      if(!this.sim||this.sim.shrimp.length!==haul.before||!haul.before){
        this.sim=new Cooler(haul.before);
      }
      this.sim.settle();
      this.last=haul;
      this.start=this.sim.copy();
      this.replay();
    }
    if(!animate)this.sim.settle();
  }

  replay(){
    this.sim=this.start.copy();
    this.sim.pour(this.last.stored,96+this.last.number*71);
  }
}
