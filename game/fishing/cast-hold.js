// The gathered net between bait and release. The tracked pose says how the
// bundle hangs once it is still. Around that shape every part of it is a
// weight on its own length of cord from the nearest grip, so it swings, lags
// and settles like the load it is when he shifts or the boat moves under him.
// Cord tension passes the swing between folds, lead line last.
import {BufferAttribute,MathUtils,Matrix4,Vector3} from 'three';
import {original} from '../boats.js';
import {Leadline,beyond,near,decks,railHeight} from './cast-flight.js';
import {bellyDepth,bellyEdge,bellyShare} from './cast-folds.js';

const spokes=Leadline.spokes,rows=Leadline.rings,wide=spokes+1,count=(rows+1)*spokes,size=3*count;
const g=9.81,rate=120,most=24;
// Share of its swing speed a hanging net loses each second to wet twine
// rubbing on itself. The lead line keeps going longest.
const rub=1.5,lead=.62;
// The tracked bundle already shows how the net trails the arms in a throw.
// Only the swing it had is added to that. The arms pull at several times its
// weight, which draws the web tight and takes that swing in line.
const taut=6,drawn=7;
// Inside of the bow rail, the seat ahead of the console and the deck, in the
// boat's own axes.
const rail=-.2,seat={x:.54,y:.9,z:-1.352},deck=.635+.045;
// The most one step can push it aside.
const slide=.014;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const smooth=(v,a,b)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v)};
// Folds differ in length and weight, so they do not all swing in step.
const odd=Float64Array.from({length:count},(_,k)=>{
  const a=(k%spokes)*2*Math.PI/spokes,v=Math.floor(k/spokes)/rows;
  return 1+v*(.13*Math.sin(5*a+.4)+.1*Math.sin(9*a+2.1+v));
});
// A cord between two parts, against its length in the resting shape.
function pair(x,r,a,b,wa,wb){
  const w=wa+wb;
  if(!w)return;
  const u=r[b]-r[a],s=r[b+1]-r[a+1],t=r[b+2]-r[a+2],dx=x[b]-x[a],dy=x[b+1]-x[a+1],dz=x[b+2]-x[a+2];
  const l=Math.sqrt(u*u+s*s+t*t),d=Math.sqrt(dx*dx+dy*dy+dz*dz)||1e-9,want=clamp(d,.82*l-.004,1.02*l+.002);
  if(want===d)return;
  const e=(d-want)/(d*w),i=e*wa,o=e*wb;
  x[a]+=dx*i;x[a+1]+=dy*i;x[a+2]+=dz*i;x[b]-=dx*o;x[b+1]-=dy*o;x[b+2]-=dz*o;
}
export class NetHold{
  active=false;
  x=new Float64Array(size);
  v=new Float64Array(size);
  was=new Float64Array(size);
  // How the bundle would hang now, one step ago, and its speed.
  rest=new Float64Array(size);
  last=new Float64Array(size);
  move=new Float64Array(size);
  goal=new Float64Array(size);
  // Offset from that shape, at the last two steps.
  off=new Float64Array(size);
  prior=new Float64Array(size);
  draw=new Float64Array(size);
  free=new Float64Array(count);
  pull=new Float64Array(count);
  grip=new Uint8Array(count);
  reach=new Float64Array(count);
  // Three grips as position and how much slack is before them.
  hands=new Float64Array(12);
  // Up to six capsules in the boat's axes: two ends and a radius.
  body=new Float64Array(42);parts=0;
  // The capsules from this one on are legs the net hangs aft of.
  legs=6;
  // Extra length to the grips while the web is changing hands.
  slack=0;
  // A broad belly under the web: how much of it counts, then the hips and
  // the chest's own axes, also in the boat's.
  belly=new Float64Array(13);
  deck=decks[original];
  dock=new Matrix4();from=new Matrix4();to=new Matrix4();
  coarse=new BufferAttribute(new Float32Array(wide*(rows+1)*3),3);
  steps=0;share=1;tick=1/rate;
  reset(){this.active=false;this.steps=0}
  hold(i,p,slack=0){
    const h=this.hands,k=4*i;h[k]=p.x;h[k+1]=p.y;h[k+2]=p.z;h[k+3]=slack;
  }
  limb(a,b,r){
    const s=this.body,k=7*this.parts++;
    s[k]=a.x;s[k+1]=a.y;s[k+2]=a.z;s[k+3]=b.x;s[k+4]=b.y;s[k+5]=b.z;s[k+6]=r;
  }
  // Take the resting shape from the full mesh, or from a coarse one.
  read(attr,step,x=0,y=0,z=0){
    const a=attr.array,across=step*spokes+1,r=this.goal;
    for(let j=0,k=0;j<=rows;j++)for(let i=0;i<spokes;i++){
      const q=3*step*i+3*step*j*across;
      r[k++]=a[q]+x;r[k++]=a[q+1]+y;r[k++]=a[q+2]+z;
    }
  }
  begin(boat){
    this.rest.set(this.goal);this.last.set(this.goal);this.x.set(this.goal);
    this.v.fill(0);this.move.fill(0);this.off.fill(0);this.prior.fill(0);
    this.to.copy(boat);this.from.copy(boat);this.steps=0;this.share=1;this.active=true;
  }
  // Each part hangs from the grip it is closest to along the web.
  weigh(){
    const {rest:r,hands:h,free,pull,grip,reach}=this;
    for(let n=0,k=0;n<count;n++,k+=3){
      let best=1e9,true2=0;
      for(let i=0;i<3;i++){
        const x=r[k]-h[4*i],y=r[k+1]-h[4*i+1],z=r[k+2]-h[4*i+2],d=Math.sqrt(x*x+y*y+z*z);
        if(d+h[4*i+3]<best){best=d+h[4*i+3];true2=d;grip[n]=i}
      }
      reach[n]=true2;free[n]=smooth(best,.035,.17);
      pull[n]=g/clamp(best,.16,1.1)*odd[n];
    }
  }
  // Move the resting shape to the goal in equal steps over dt seconds.
  // A hitch longer than a swing just carries the net along.
  follow(dt,boat,thrown=0){
    if(!this.active){this.begin(boat);this.weigh();return}
    this.from.copy(this.to);this.to.copy(boat);
    if(!(dt>0))return this.sit();
    const jump=Math.max(Math.abs(this.goal[0]-this.rest[0]),Math.abs(this.goal[2]-this.rest[2]));
    if(dt>.25||jump>1.2){
      for(let k=0;k<size;k++){this.x[k]+=this.goal[k]-this.rest[k];this.rest[k]=this.goal[k];this.v[k]-=this.move[k];this.move[k]=0}
      return;
    }
    const n=clamp(Math.ceil(dt*rate-.01),1,most),h=dt/n,{rest,last,goal}=this;
    this.weigh();last.set(rest);
    for(let s=1;s<=n;s++){
      const t=s/n;
      this.lean(t);
      for(let k=0;k<size;k++)this.was[k]=last[k]+(goal[k]-last[k])*t;
      this.step(h,thrown&&thrown-(n-s)*h);
    }
    this.share=1;
  }
  // Move on with the hands at a steady speed, with no pose to go by.
  coast(dt,pull,boat,thrown){
    for(let k=0;k<size;k+=3){this.goal[k]=this.rest[k]+pull.x*dt;this.goal[k+1]=this.rest[k+1]+pull.y*dt;this.goal[k+2]=this.rest[k+2]+pull.z*dt}
    this.follow(dt,boat,thrown);
  }
  // The boat moved with the clock stopped. The net goes with it.
  sit(){
    for(let k=0;k<size;k++){this.x[k]+=this.goal[k]-this.rest[k];this.rest[k]=this.goal[k]}
  }
  lean(t){
    const a=this.from.elements,b=this.to.elements,m=this.dock.elements;
    for(let k=0;k<16;k++)m[k]=a[k]+(b[k]-a[k])*t;
  }
  // Carry the net to a moment of the throw. Asks for the shape at each step.
  // Between two frames the boat is taken along in a straight line.
  reachFor(t,since,boat,shape){
    if(t*rate<this.steps-1)this.reset();
    if(!this.steps){
      const first=Math.floor(Math.max(0,since)*rate);
      shape(first/rate);
      if(this.active)this.sit();else{this.begin(boat);this.weigh()}
      this.steps=first;
    }
    this.from.copy(this.to);this.to.copy(boat);
    const want=Math.max(1,Math.ceil(t*rate-1e-6));
    while(this.steps<want){
      const at=(this.steps+1)/rate;
      shape(at);this.lean(clamp((at-since)/Math.max(1e-6,t-since),0,1));
      this.drive(this.steps+1);
    }
    this.share=clamp(t*rate-this.steps+1,0,1);
  }
  arms(thrown){return smooth(thrown,0,.06)}
  // One step of the throw, with the shape for that moment in goal. These
  // fall on the same instants at every frame rate.
  drive(k){
    this.weigh();this.was.set(this.goal);
    this.step(1/rate,k/rate);this.steps=k;
  }
  // On entry was holds the resting shape at the end of the step.
  step(h,thrown){
    const carry=this.arms(thrown);
    const {x,v,was,rest,move,free,pull,off,prior}=this;
    this.tick=h;
    prior.set(off);
    for(let n=0,k=0;n<count;n++){
      const f=free[n],w=pull[n]*(1+taut*carry),c=(n>=count-spokes?lead:rub)+drawn*carry;
      for(let a=0;a<3;a++,k++){
        const go=(was[k]-rest[k])/h,to=was[k];
        if(f){
          v[k]+=(thrown?go-move[k]:0)-h*w*(a===1?2.6:1)*(x[k]-rest[k]);
          v[k]+=(go-v[k])*Math.min(1,h*c);
        }else v[k]=go;
        const old=x[k];
        x[k]=f?old+v[k]*h:to;
        rest[k]=to;move[k]=go;was[k]=old;
        if(f<1)x[k]=to+(x[k]-to)*f;
      }
    }
    this.tie();this.tie();
    this.fend(carry);
    for(let k=0;k<size;k++){v[k]=(x[k]-was[k])/h;off[k]=x[k]-rest[k]}
  }
  // Cords neither stretch nor let a bunch fall flat. Their lengths are those
  // of the gathered shape, which holds the slack.
  tie(){
    const {x,rest:r,free,hands:h,grip,reach,slack}=this,rim=count-spokes;
    for(let n=0,k=0;n<count;n++,k+=3){
      if(!free[n])continue;
      const q=4*grip[n],dx=x[k]-h[q],dy=x[k+1]-h[q+1],dz=x[k+2]-h[q+2];
      const l=1.01*reach[n]+.003+slack,d2=dx*dx+dy*dy+dz*dz;
      if(d2>l*l){const d=Math.sqrt(d2),e=Math.max(l/d,1-slide/d);x[k]=h[q]+dx*e;x[k+1]=h[q+1]+dy*e;x[k+2]=h[q+2]+dz*e}
    }
    for(let n=0;n<rim;n++)pair(x,r,3*n,3*(n+spokes),free[n],free[n+spokes]);
    for(let j=0;j<=rows;j++)for(let i=0;i<spokes;i++){
      const n=j*spokes+i,m=j*spokes+(i+1)%spokes;pair(x,r,3*n,3*m,free[n],free[m]);
    }
  }
  // Keep out of him, the deck, the seat and the rail. Where the tracked web
  // already rests against one of them it may lie as deep, and no deeper.
  fend(carry){
    const {x,rest:r,free,body,belly:girth}=this,m=this.dock.elements;
    for(let n=0,k=0;n<count;n++,k+=3){
      if(!free[n])continue;
      let u=x[k]-m[12],s=x[k+1]-m[13],t=x[k+2]-m[14];
      let a=m[0]*u+m[1]*s+m[2]*t,b=m[4]*u+m[5]*s+m[6]*t,c=m[8]*u+m[9]*s+m[10]*t;
      u=r[k]-m[12];s=r[k+1]-m[13];t=r[k+2]-m[14];
      const p=m[0]*u+m[1]*s+m[2]*t,q=m[4]*u+m[5]*s+m[6]*t,w=m[8]*u+m[9]*s+m[10]*t;
      const a0=a,b0=b,c0=c;
      for(let i=0;i<this.parts;i++){
        const leg=i>=this.legs&&!carry,e=7*i,R=body[e+6],gx=body[e+3]-body[e],gy=body[e+4]-body[e+1],gz=body[e+5]-body[e+2],gg=gx*gx+gy*gy+gz*gz||1;
        let f=clamp(((a-body[e])*gx+(b-body[e+1])*gy+(c-body[e+2])*gz)/gg,0,1);
        let dx=a-body[e]-f*gx,dy=b-body[e+1]-f*gy,dz=c-body[e+2]-f*gz,d=dx*dx+dy*dy+dz*dz;
        if(leg){
          // The tracked web swings through his rear leg. Drape it over the
          // aft side instead, wide enough that no fold has to jump round.
          const over=R-3.9*(dx*dx+dy*dy)-dz;
          if(over>0&&dz>-.4)c+=over;
          continue;
        }
        if(d>=R*R)continue;
        f=clamp(((p-body[e])*gx+(q-body[e+1])*gy+(w-body[e+2])*gz)/gg,0,1);
        const ox=p-body[e]-f*gx,oy=q-body[e+1]-f*gy,oz=w-body[e+2]-f*gz,o=Math.sqrt(ox*ox+oy*oy+oz*oz),lim=Math.min(R,o);
        d=Math.sqrt(d);
        if(d>=lim)continue;
        // Swung right through him. Lay it back on the side it came from.
        if(dx*ox+dy*oy+dz*oz<0||d<1e-6){dx=ox;dy=oy;dz=oz;d=o||1;a=body[e]+f*gx;b=body[e+1]+f*gy;c=body[e+2]+f*gz;a+=dx*lim/d;b+=dy*lim/d;c+=dz*lim/d;continue}
        const z=lim/d-1;a+=dx*z;b+=dy*z;c+=dz*z;
      }
      if(girth[0]){
        const dx=a-girth[1],dy=b-girth[2],dz=c-girth[3];
        const y=dx*girth[7]+dy*girth[8]+dz*girth[9],o=(dx*girth[4]+dy*girth[5]+dz*girth[6])/.309;
        if(y>-.05&&y<.62&&o*o<1){
          const raise=.018+bellyDepth(y,o)-dx*girth[10]-dy*girth[11]-dz*girth[12];
          if(raise>0){const e=raise*girth[0]*bellyEdge(y);a+=e*girth[10];b+=e*girth[11];c+=e*girth[12]}
        }
      }
      if(!carry){
        if(b<seat.y&&Math.abs(a)<seat.x)c=Math.min(c,seat.z);
        if(b<railHeight(this.deck,c)+.1&&beyond(this.deck,Math.abs(a),c,9)>rail){
          const e=near,gap=beyond(this.deck,Math.abs(a),c,9)-Math.max(rail,beyond(this.deck,Math.abs(p),w,9));
          if(gap>0){a-=gap*e[0]*Math.sign(a);c-=gap*e[1]}
        }
      }
      b=Math.max(b,Math.min(q,deck));
      if(a===a0&&b===b0&&c===c0)continue;
      a-=a0;b-=b0;c-=c0;
      // It slides off whatever it met. Nothing kicks it away.
      const shift=Math.sqrt(a*a+b*b+c*c);
      if(shift>slide){const e=slide/shift;a*=e;b*=e;c*=e}
      x[k]+=m[0]*a+m[4]*b+m[8]*c;x[k+1]+=m[1]*a+m[5]*b+m[9]*c;x[k+2]+=m[2]*a+m[6]*b+m[10]*c;
    }
  }
  // Add the swing to the drawn mesh, a share of the way between two steps.
  // Rows and columns of the drawn mesh are twice as close as the cords.
  sway(attr,scale=1){
    const {off,prior,draw,share}=this;
    for(let k=0;k<size;k++)draw[k]=scale*(prior[k]+(off[k]-prior[k])*share);
    this.spread(attr);
  }
  // Or add the speed of the swing.
  rush(attr){
    const {off,prior,draw,tick}=this;
    for(let k=0;k<size;k++)draw[k]=(off[k]-prior[k])/tick;
    this.spread(attr);
  }
  // Or the whole speed of the bundle, the hands' own included.
  pace(attr){this.draw.set(this.v);this.spread(attr)}
  spread(attr){
    const p=attr.array,d=this.draw;
    for(let j=0,k=0;j<=2*rows;j++)for(let i=0;i<=2*spokes;i++){
      const u=(i>>1)%spokes,row=(j>>1)*spokes,a=3*(row+u),b=i&1?3*(row+(u+1)%spokes):a,down=j&1?3*spokes:0;
      for(let c=0;c<3;c++,k++)p[k]+=.25*(d[a+c]+d[b+c]+d[a+down+c]+d[b+down+c]);
    }
  }
}

// Where the thrower is, for the net that hangs against him. A few capsules in
// the boat's axes, taken from the pose that is being drawn or replayed.
const {smoothstep:S}=MathUtils;
const V=(...p)=>new Vector3(...p);
// Half the depth of each chest, and slack that puts a grip out of play.
const chest={earl:.235,biscuit:.19},far=9;
export function holdBody(actor,boat,net){
  const jacket=actor?.getObjectByName('Angler torso'),knees=actor?.getObjectByName('Working knees'),inverse=new Matrix4(),local=new Matrix4();
  const fists=['Port grip','Starboard grip'].map(name=>jacket?.getObjectByName(name));
  const a=V(),b=V(),p=V(),none=V();
  const axes=[V(1,0,0),V(0,1,0),V(0,0,-1)];
  // The rig faces aft from the step at the bow.
  const aboard=(out,v)=>out.set(-v.x,v.y+.635,-2.39-v.z);
  const bone=(u,v,r)=>net.limb(aboard(a,u),aboard(b,v),r);
  const spine=(st,out,y)=>out.set(0,y,0).applyQuaternion(st.turn).add(st.hip);
  return (cue,hand)=>{
    const st=cue?.balance,on=cue?cue.blend:0;
    net.parts=net.belly[0]=0;net.legs=6;
    // The web changes hands as he steps up. Its length settles after that.
    net.slack=on>0&&on<1?.5*(1-on):0;
    if(on<1)net.hold(0,p.copy(hand));
    else net.hold(0,p.copy(st.anchor).applyMatrix4(cue.world()));
    if(cue){
      // The lower hand slides off the web as the arm comes through.
      net.hold(1,p.copy(st.lead).applyMatrix4(cue.world()),1.5*(1-on*(1-S(st.frame,57,75))));
      net.hold(2,p.copy(st.lip).applyMatrix4(cue.world()),1.5*(1-on*st.pinch));
    }else{net.hold(1,none,far);net.hold(2,none,far)}
    if(!jacket)return;
    if(on===1){
      const thick=chest[actor.userData.outfit]||.165;
      net.limb(aboard(a,spine(st,p,.1)),aboard(b,spine(st,p,.47)),thick);
      if(st.broad){
        // The same shirt that the resting folds are laid over.
        net.belly[0]=bellyShare(st);
        aboard(a,st.hip).toArray(net.belly,1);
        for(const [i,axis] of axes.entries()){
          p.copy(axis).applyQuaternion(st.turn);
          a.set(-p.x,p.y,-p.z).toArray(net.belly,4+3*i);
        }
      }
      for(const leg of [st.front,st.rear]){
        // The front one is well clear until he throws.
        if(leg===st.rear)net.legs=net.parts;
        bone(leg.hip,leg.knee,.115);bone(leg.knee,leg.ankle,.1);
      }
      return;
    }
    jacket.updateWorldMatrix(true,false);
    inverse.copy(boat.matrixWorld).invert();
    local.multiplyMatrices(inverse,jacket.matrixWorld);
    net.limb(a.set(0,.08,0).applyMatrix4(local),b.set(0,.47,0).applyMatrix4(local),chest[actor.userData.outfit]||.165);
    local.multiplyMatrices(inverse,actor.matrixWorld);
    // He steps through the web on his way up to the bow. It gives way there.
    const bend=knees?.morphTargetInfluences?.[0]||0;
    if(!on)for(const s of [-1,1]){
      b.set(.168*s,.445-.052*bend,.112*s-.06-.184*bend).applyMatrix4(local);
      net.limb(a.set(.105*s,.84-.183*bend,0).applyMatrix4(local),b,.135);
      net.limb(a.set(.184*s,.12,.112*s).applyMatrix4(local),b,.11);
    }
    if(cue)return;
    // The other fist holds the coil, off the net.
    for(const fist of fists){
      fist.getWorldPosition(p);
      if(p.distanceToSquared(hand)>.01)net.limb(p.applyMatrix4(inverse),p,.075);
    }
  };
}
