// The water a cast net has just touched. Forty leads each push their own
// dent and leave their own foam, so the rings start on the real hem, cross
// inside it and fade. One small patch of water is solved here and handed to
// every renderer as a single texture, with the slopes already worked out.
import * as T from 'three';

export const side=128,cell=.07,reach=side*cell/2;
// Red and green are slopes, blue is foam and alpha is the fresh push. All but
// the foam sit either side of rest in a byte. The shaders multiply back.
export const steep=.62,rest=128/255;
// One step at 60 Hz. Waves this short run at walking pace on any depth.
const step=1/60,speed=1.42,pull=(speed*step/cell)**2,soft=.976;
const quiet=5.2,fadeOut=1.6,edge=9;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

export class NetRipples{
  constructor(){
    const size=side*side;
    this.h=new Float32Array(size);this.last=new Float32Array(size);
    this.foam=new Float32Array(size);this.push=new Float32Array(size);
    this.pixels=new Uint8Array(4*size);
    this.texture=new T.DataTexture(this.pixels,side,side,T.RGBAFormat);
    this.texture.magFilter=this.texture.minFilter=T.LinearFilter;
    this.texture.name='Net ripples';
    // Centre, one over the width, and how much of it shows.
    this.patch=new T.Vector4(0,0,1/(side*cell),0);
    this.uniforms={netRipple:{value:this.texture},netPatch:{value:this.patch}};
    // Waves die into the last few cells instead of bouncing off the edge.
    this.shore=new Float32Array(size);
    for(let j=0,n=0;j<side;j++)for(let i=0;i<side;i++,n++){
      const d=Math.min(i,j,side-1-i,side-1-j);
      this.shore[n]=d<1?0:1-.2*(1-Math.min(1,d/edge))**2;
    }
    this.owner=null;this.x=this.z=0;
    this.clear();
  }
  clear(){
    this.h.fill(0);this.last.fill(0);this.foam.fill(0);this.push.fill(0);
    for(let i=0;i<this.pixels.length;i+=4){this.pixels[i]=this.pixels[i+1]=this.pixels[i+3]=128;this.pixels[i+2]=0}
    this.texture.needsUpdate=true;
    this.age=Infinity;this.debt=0;this.patch.w=0;this.owner=null;this.dirty=false;
  }
  // The player's own net always gets the water. A neighbour borrows it while
  // nobody else is using it.
  claim(owner,x,z,first=false){
    if(this.owner!==owner){
      if(this.owner&&!first&&this.age<quiet)return false;
      this.clear();this.owner=owner;this.x=x;this.z=z;
    }
    return true;
  }
  // Keep the net well inside. Older rings stay where they are on the water.
  follow(x,z){
    const dx=Math.round((x-this.x)/cell),dz=Math.round((z-this.z)/cell);
    if(Math.max(Math.abs(dx),Math.abs(dz))<20)return;
    this.x+=dx*cell;this.z+=dz*cell;
    for(const a of [this.h,this.last,this.foam,this.push])shift(a,dx,dz);
    this.dirty=true;
  }
  // Press the surface down in a soft dent and leave some foam in it. The
  // water it displaces stands up round it, so no pit is left behind.
  dent(x,z,radius,depth,foam=0,push=0){
    const u=(x-this.x)/cell+side/2-.5,v=(z-this.z)/cell+side/2-.5;
    const r=Math.max(1,radius/cell),far=Math.ceil(2.5*r);
    const i0=Math.max(1,Math.floor(u-far)),i1=Math.min(side-2,Math.ceil(u+far));
    const j0=Math.max(1,Math.floor(v-far)),j1=Math.min(side-2,Math.ceil(v+far));
    if(i1<i0||j1<j0)return;
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const n=j*side+i,d=((i-u)**2+(j-v)**2)/(r*r);
      if(d>6)continue;
      const w=Math.exp(-d);
      // Strikes on top of each other do not dig a pit.
      const fall=depth*w*(1-d)*clamp(1-Math.abs(this.h[n])*5,0,1);
      this.h[n]-=fall;this.last[n]-=.45*fall;
      // Overlapping strikes thicken the foam without painting it solid.
      this.foam[n]+=(1-Math.min(1,.8*this.foam[n]))*foam*w;
      this.push[n]=clamp(this.push[n]+push*w*(1-d),-1,1);
    }
    this.age=0;this.dirty=true;
  }
  // Called once for each drawn frame. The patch floats down with the tide.
  step(dt,driftX=0,driftZ=0){
    if(!(this.age<quiet)){
      if(this.owner)this.clear();
      return;
    }
    dt=Math.max(0,dt);
    this.age+=dt;this.x+=driftX*dt;this.z+=driftZ*dt;
    this.debt=Math.min(.1,this.debt+dt);
    for(;this.debt>=step-1e-6;this.debt-=step)this.solve();
    this.patch.set(this.x,this.z,1/(side*cell),clamp((quiet-this.age)/fadeOut,0,1));
    if(this.dirty)this.pack();
  }
  solve(){
    const {h,last,foam,push,shore}=this;
    for(let j=1;j<side-1;j++){
      for(let n=j*side+1,end=n+side-2;n<end;n++){
        const a=h[n];
        // Nine points keep a ring round. Five would draw a diamond.
        const lap=(4*(h[n-1]+h[n+1]+h[n-side]+h[n+side])+h[n-side-1]+h[n-side+1]+h[n+side-1]+h[n+side+1]-20*a)/6;
        const next=(a+soft*(a-last[n])+pull*lap)*shore[n];
        // Older heights are done with here. Write over them, then swap.
        last[n]=next;
        push[n]*=.72;
        const f=foam[n];
        // Bubbles burst at a steady rate, so thin foam opens into holes first,
        // while thick foam creeps outward.
        if(f>0)foam[n]=Math.max(0,f*.9915-.0014+.02*(foam[n-1]+foam[n+1]+foam[n-side]+foam[n+side]-4*f));
      }
    }
    this.h=last;this.last=h;this.dirty=true;
  }
  pack(){
    const {h,foam,push,pixels}=this,scale=127/(steep*2*cell);
    for(let j=1;j<side-1;j++)for(let n=j*side+1,end=n+side-2,q=4*n;n<end;n++,q+=4){
      pixels[q]=clamp(128.5+(h[n+1]-h[n-1])*scale,1,255);
      pixels[q+1]=clamp(128.5+(h[n+side]-h[n-side])*scale,1,255);
      pixels[q+2]=Math.min(255,255*foam[n]);pixels[q+3]=128.5+127*push[n];
    }
    this.texture.needsUpdate=true;this.dirty=false;
  }
}

function shift(a,dx,dz){
  // Walk away from the direction of travel so nothing is read after it moved.
  const down=dz*side+dx>0;
  for(let k=0;k<a.length;k++){
    const n=down?k:a.length-1-k,i=n%side+dx,j=Math.floor(n/side)+dz;
    a[n]=i<0||j<0||i>=side||j>=side?0:a[j*side+i];
  }
}

// One patch serves the whole game, like the shared sky and tide.
export const netRipples=new NetRipples();
