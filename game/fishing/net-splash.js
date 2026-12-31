// What a net does to the water, read only from where its leads are. Nothing
// here knows which solver moved them. Each lead that breaks the surface makes
// its own crown, droplets, dent and foam at the spot and moment it crossed.
import * as T from 'three';
import {finish} from '../finishes.js';
import {air} from '../air.js';
import {clamp,mix,randomSeed} from '../math.js';
import {MAIN_DETAIL} from '../mirror.js';
import {Leadline} from './cast-flight.js';
import {netRipples} from './net-ripples.js';

const leads=Leadline.spokes,g=9.81;
const most=460,stride=13,waiting=192;
// Faster than any lead can go. A net that moved this far was not watched.
const lost=16,gap=.25;
const tile=64,tiles=4;

// Three torn bursts of white water and one string of beads, from the base up.
let art;
function sprayArt(){
  if(art)return art;
  const random=randomSeed(917),data=new Uint8Array(4*tile*tile*tiles).fill(255);
  const grain=Array.from({length:4096},random);
  const value=(x,y)=>{
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v);
    const at=(p,q)=>grain[((p&63)+64*(q&63))];
    return mix(mix(at(i,j),at(i+1,j),a),mix(at(i,j+1),at(i+1,j+1),a),b);
  };
  const beads=Array.from({length:3},()=>Array.from({length:26},()=>{
    const v=.3+.66*random();
    return {u:.5+(random()-.5)*(.35+.5*v),v,r:.009+.016*random()};
  }));
  for(let s=0;s<tiles;s++)for(let j=0;j<tile;j++)for(let i=0;i<tile;i++){
    const u=(i+.5)/tile,v=(j+.5)/tile,x=2*u-1;
    let a=0;
    if(s===3){
      for(let k=0;k<3;k++)a=Math.max(a,1.4-Math.hypot((u-.5-.09*(k-1)*(k%2?1:-1))/(.2-.05*k),(v-.24-.27*k)/(.21-.05*k)));
    }else{
      // Water leaves in jets, so the holes in it run up and outward.
      const fan=x/(.62+.5*v)*3.4+17*s;
      const torn=.56*value(fan*1.5,v*2.3-3*s)+.29*value(fan*3.7+9,v*5.5)+.15*value(fan*8+31,v*13);
      const body=1.12*(1-(x/(.72+.2*v))**2)-.98*v;
      a=2.7*(torn-.62+.5*body)*clamp((1-v)*4,0,1);
      for(const d of beads[s])a=Math.max(a,1.5*(1-Math.hypot(u-d.u,(v-d.v)*.8)/(1.7*d.r)));
    }
    data[4*(j*tile*tiles+s*tile+i)+3]=255*clamp(a,0,1)*clamp(Math.min(v*14,(1-v)*14),0,1)*clamp(Math.min(u,1-u)*12,0,1);
  }
  art=new T.DataTexture(data,tile*tiles,tile,T.RGBAFormat);
  art.magFilter=T.LinearFilter;art.minFilter=T.LinearMipmapLinearFilter;
  art.generateMipmaps=true;art.needsUpdate=true;
  return art;
}
let paint;
const water=()=>paint??=finish(0xf4fafb,.7,0,{map:sprayArt(),transparent:true,depthWrite:false,vertexColors:true,
  emissive:0xd2d9b8,emissiveIntensity:0});

function send(a,size){a.clearUpdateRanges();a.addUpdateRange(0,size);a.needsUpdate=true}

export class NetSplash{
  constructor(scene,local=false,ripples=netRipples){
    this.local=local;this.ripples=ripples;
    this.random=randomSeed(4417);
    this.at=new Float64Array(3*leads);this.fall=new Float32Array(leads);
    this.under=new Uint8Array(leads);this.wet=new Float32Array(leads);this.since=new Float32Array(leads).fill(9);
    this.seen=false;this.entries=0;this.exits=0;this.fold=0;this.room=1;
    // Position, velocity, age, life, half width, length, sprite, surface, spin.
    this.drops=new Float32Array(most*stride);this.count=0;
    // The web follows its leads down. Its slaps wait here for their turn.
    this.taps=new Float32Array(waiting*4);this.pending=0;
    this.primed=false;
    this.origin=new T.Vector3();this.eye=new T.Vector3(0,1e3,0);
    const geo=new T.BufferGeometry(),index=new Uint16Array(6*most);
    for(let i=0;i<most;i++)for(let k=0;k<6;k++)index[6*i+k]=4*i+[0,1,2,0,2,3][k];
    const stream=(name,array,size,normal)=>{
      const a=new T.BufferAttribute(array,size,normal);
      geo.setAttribute(name,a);return a;
    };
    this.position=stream('position',new Float32Array(12*most),3);
    this.uv=stream('uv',new Float32Array(8*most),2);
    this.color=stream('color',new Uint8Array(16*most).fill(255),4,true);
    this.normal=stream('normal',new Float32Array(12*most),3);
    geo.setIndex(new T.BufferAttribute(index,1));
    geo.boundingSphere=new T.Sphere(new T.Vector3(),6);
    const mesh=this.mesh=new T.Mesh(geo,water());
    mesh.name='Net spray';mesh.userData.early=true;mesh.frustumCulled=false;mesh.visible=false;
    mesh.layers.set(MAIN_DETAIL);
    // The sprites turn to where the camera was on the last frame.
    mesh.onBeforeRender=(renderer,world,camera)=>{this.eye.setFromMatrixPosition(camera.matrixWorld);this.primed=true};
    scene.add(mesh);
  }
  // The net was put away. The next sight of it starts fresh.
  lose(){this.seen=false}
  // The net is in hand over the deck. If loading never got to the spray, draw
  // one empty sprite now, so its program is not built as the net lands.
  ready(){
    this.seen=false;
    if(this.primed||this.count)return;
    this.mesh.geometry.setDrawRange(0,6);this.mesh.visible=true;
  }
  // points holds the leads in world space, one every pitch numbers from first.
  // sea is the height of the water, or a function of x and z. aboard(x,z)
  // tells where the net would drip on the deck instead.
  feed(points,first,pitch,sea,dt,aboard){
    const {at,under,ripples}=this;
    if(!(dt>0)&&this.seen)return;
    const fresh=!this.seen||dt>gap,level=typeof sea==='function';
    const flying=this.count;
    let cx=0,cz=0;
    for(let i=0,k=first;i<leads;i++,k+=pitch){cx+=points[k];cz+=points[k+2]}
    cx/=leads;cz/=leads;
    let wide=0;
    for(let i=0,k=first;i<leads;i++,k+=pitch)wide+=Math.hypot(points[k]-cx,points[k+2]-cz)/leads;
    // Bunched leads share one splash instead of stacking forty.
    this.room=clamp(.42+.4*wide,0,1);
    if(ripples.owner===this)ripples.follow(cx,cz);
    for(let i=0,k=first;i<leads;i++,k+=pitch){
      const n=3*i,x=points[k],z=points[k+2],top=level?sea(x,z):sea,y=points[k+1]-top;
      const vx=(x-at[n])/dt,vy=(y-at[n+1])/dt,vz=(z-at[n+2])/dt,was=at[n+1];
      at[n]=x;at[n+1]=y;at[n+2]=z;
      this.since[i]+=dt;
      if(fresh||Math.hypot(vx,vy,vz)>lost){under[i]=y<0?1:0;this.fall[i]=0;this.wet[i]=0;continue}
      // Water stops a lead within the frame it lands in. Judge the blow by the
      // faster of this frame and the last.
      const pace=Math.max(.8*-vy+.3*Math.hypot(vx,vz),this.fall[i]);
      this.fall[i]=Math.max(0,.8*-vy+.3*Math.hypot(vx,vz));
      if(!under[i]&&y<=0){
        under[i]=1;this.wet[i]=0;
        const late=dt*clamp(y/(y-was||-1),0,1);
        this.enter(i,x-vx*late,z-vz*late,top,clamp(pace/4.6),vx,vz,cx,cz,late,this.wets(cx,cz));
      }else if(under[i]&&y>.02){
        under[i]=0;this.wet[i]=1.7;this.exits++;
        this.leave(i,x,z,top,vx,vy,vz,this.wets(cx,cz));
      }else if(under[i]&&y>-.13&&Math.hypot(vx,vz)>.35&&this.random()<dt*9){
        // Drawn along just under the surface, a lead still wrinkles it.
        if(this.wets(cx,cz))ripples.dent(x,z,.1,.008,.2);
      }
      if(this.wet[i]>0){
        this.wet[i]-=dt;
        if(this.random()<dt*9*this.room*this.wet[i]**2&&!aboard?.(x,z))
          this.throwDrop(x,top+y,z,.35*vx+.24*(this.random()-.5),.35*vy,.35*vz+.24*(this.random()-.5),.003+.004*this.random(),top,0);
      }
    }
    this.seen=true;
    if(this.count!==flying)this.draw();
  }
  wets(x,z){return this.ripples.claim(this,x,z,this.local)}
  enter(i,x,z,top,blow,vx,vz,cx,cz,late,wet){
    const r=this.random,{at,since,under,ripples}=this;
    this.entries++;
    // A lead bobbing at the surface does not splash every time.
    // The hem comes down in folds. Neighbours share a heavy or a light spot.
    if(this.entries%leads===1)this.fold=6.3*r();
    const lump=clamp(.56+.62*Math.sin(.63*i+this.fold)*Math.sin(.27*i+1.7*this.fold)+.6*(r()-.5),.1,1.25);
    const s=(.34+.66*blow)*clamp(since[i]*2.2)*lump*this.room;
    since[i]=late;
    let ox=x-cx,oz=z-cz;
    const far=Math.hypot(ox,oz)||1;
    ox/=far;oz/=far;
    if(wet){
      // One dent for the wave, wider than the foam that lands round it.
      ripples.dent(x,z,.25,.13*s,0,.9*s);
      ripples.dent(x,z,.13,0,(.7+.8*r())*s);
      for(let k=0;k<3;k++){
        const out=.62*(r()-.42),along=.34*(r()-.5);
        ripples.dent(x+out*ox-along*oz,z+out*oz+along*ox,.06+.13*r(),0,1.15*r()*s);
      }
      // The cord between two leads slaps down with the second of them.
      for(let k=1;k<leads;k+=leads-2){
        const o=(i+k)%leads;
        if(!under[o]||since[o]>.2)continue;
        const px=(x+at[3*o])/2,pz=(z+at[3*o+2])/2;
        if(Math.hypot(at[3*o]-x,at[3*o+2]-z)>.75)continue;
        ripples.dent(px+.1*(r()-.5),pz+.1*(r()-.5),.1,.03*s,(.2+.9*r())*s,.7*s);
      }
      // The web comes down behind its leads in fainter patches.
      for(let k=0;k<3;k++){
        const f=.16+.74*Math.sqrt(r());
        this.tap(mix(cx,x,f)+.2*(r()-.5),mix(cz,z,f)+.2*(r()-.5),.025+.17*(1-f)+.06*r(),.5*s*(.4+1.2*r()));
      }
    }
    // One burst off the lead and often a second off the cord beside it.
    for(let k=0;k<2;k++){
      if(k&&r()>.3+.6*s)break;
      const slide=k?.2*(r()-.5)+.12:.24*(r()-.5),size=(k?.55:.8)+.65*r()*r();
      const px=x+.03*ox-slide*oz,pz=z+.03*oz+slide*ox,skew=.5*(r()-.5);
      this.spray(px,top,pz,.34*ox-skew*oz+.05*vx,0,.34*oz+skew*ox+.05*vz,.34+.3*s*(.7+.6*r()),
        (.12+.12*s)*size,(.17+.56*s)*size,Math.floor(3*r()),top,late-k*.05*r());
    }
    const n=Math.round(1+9*s*(.5+r()));
    for(let k=0;k<n;k++){
      const out=.15+1.25*r(),across=.85*(r()-.5),lift=(1.1+2.35*r())*(.55+.55*s);
      this.throwDrop(x,top+.03,z,ox*out-oz*across+.09*vx,lift,oz*out+ox*across+.09*vz,.014+.026*r()*r(),top,late);
    }
  }
  leave(i,x,z,top,vx,vy,vz,wet){
    const r=this.random;
    if(wet){
      // A pursed hem comes out through one hole. Share the foam between leads.
      this.ripples.dent(x,z,.2,-.03,.1*r()*this.room,.25);
      this.ripples.dent(x+.5*(r()-.5),z+.5*(r()-.5),.05+.06*r(),.012,.3*r()*this.room);
    }
    if(r()<.7*this.room)this.spray(x,top,z,.1*vx,0,.1*vz,.36,.11+.07*r(),.14+.2*r(),Math.floor(3*r()),top,0);
    for(let k=0;k<3;k++)this.throwDrop(x,top+.03,z,.12*vx+1.3*(r()-.5),.4+.3*Math.max(0,vy)+1.3*r(),.12*vz+1.3*(r()-.5),.006+.013*r()*r(),top,0);
  }
  tap(x,z,delay,strength){
    if(this.pending===waiting)return;
    const t=this.taps,k=4*this.pending++;
    t[k]=x;t[k+1]=z;t[k+2]=delay;t[k+3]=strength;
  }
  throwDrop(x,y,z,vx,vy,vz,size,top,age){
    this.spray(x,y,z,vx,vy,vz,2.2,size,0,3,top,age);
  }
  spray(x,y,z,vx,vy,vz,life,size,high,sprite,top,age){
    if(this.count===most)return;
    if(!this.count)this.origin.set(x,top,z);
    const o=this.origin,d=this.drops,k=stride*this.count++;
    d[k]=x-o.x;d[k+1]=y-o.y;d[k+2]=z-o.z;d[k+3]=vx;d[k+4]=vy;d[k+5]=vz;
    // Born part way through this frame, so any frame rate shows one splash.
    d[k+6]=age;d[k+7]=life;d[k+8]=size;d[k+9]=high;d[k+10]=sprite;d[k+11]=top-o.y;d[k+12]=this.random();
    if(high===0&&age>0){
      d[k]+=vx*age;d[k+1]+=vy*age-g*age*age/2;d[k+2]+=vz*age;
    }
  }
  // Move what is in the air. Call once a frame before feed, also while the
  // net is away.
  step(dt){
    if(!this.count)this.mesh.visible=false;
    if(!(dt>0)||!this.count&&!this.pending)return;
    const {taps,drops:d,ripples}=this,o=this.origin,mine=ripples.owner===this;
    for(let k=0;k<this.pending;k++){
      const q=4*k;
      if((taps[q+2]-=dt)>0)continue;
      if(mine)ripples.dent(taps[q],taps[q+1],.12,.06*taps[q+3],taps[q+3],.3*taps[q+3]);
      this.pending--;taps.copyWithin(q,4*this.pending,4*this.pending+4);k--;
    }
    for(let i=0;i<this.count;i++){
      const k=stride*i,age=d[k+6]+=dt;
      let done=age>=d[k+7];
      if(d[k+9]===0){
        d[k]+=d[k+3]*dt;d[k+1]+=d[k+4]*dt-g*dt*dt/2;d[k+2]+=d[k+5]*dt;d[k+4]-=g*dt;
        if(d[k+1]<d[k+11]&&d[k+4]<0){
          done=true;
          // It falls back with a ring of its own.
          if(mine)ripples.dent(d[k]+o.x,d[k+2]+o.z,.075,Math.min(.016,.8*d[k+8]),d[k+12]*clamp(24*(d[k+8]-.011),.05,.6));
        }
      }else{d[k]+=d[k+3]*dt;d[k+2]+=d[k+5]*dt}
      if(done){this.count--;d.copyWithin(k,stride*this.count,stride*(this.count+1));i--}
    }
    this.draw();
  }
  // Rebuild the sprites, facing the eye. Only live ones are written.
  draw(){
    const {mesh,drops:d,count,origin:o,eye}=this;
    mesh.visible=count>0;
    if(!count)return;
    mesh.position.copy(o);
    // The lamp's pool on the water is painted, not lit. Match it at night.
    mesh.material.emissiveIntensity=.36*air.night.value;
    const p=this.position.array,nm=this.normal.array,t=this.uv.array,c=this.color.array;
    const ex=eye.x-o.x,ey=eye.y-o.y,ez=eye.z-o.z;
    for(let i=0;i<count;i++){
      const k=stride*i,x=d[k],y=d[k+1],z=d[k+2],crown=d[k+9]>0,age=Math.max(0,d[k+6]);
      let ax,ay,az,wide=d[k+8],long,alpha;
      if(crown){
        const q=age/d[k+7],pull=Math.hypot(d[k+3],d[k+5])||1;
        // Up in a tenth of a second, then it opens, leans out and drops.
        long=d[k+9]*Math.sin(Math.PI*q**.62);wide*=.7+.95*q;
        const lean=.12+.3*q;
        ax=lean*d[k+3]/pull;az=lean*d[k+5]/pull;ay=1;
        alpha=d[k+6]<0?0:.96*(1-q**2.6);
      }else{
        ax=d[k+3];ay=d[k+4];az=d[k+5];
        const v=Math.hypot(ax,ay,az);
        long=2.2*wide+.016*v;alpha=(wide<.01?.7:.92)*Math.min(1,(d[k+1]-d[k+11])*14+.35);
      }
      const l=long/(Math.hypot(ax,ay,az)||1);
      ax*=l;ay*=l;az*=l;
      // Across both its own axis and the line of sight.
      const lx=ex-x,ly=ey-y,lz=ez-z;
      let sx=ay*lz-az*ly,sy=az*lx-ax*lz,sz=ax*ly-ay*lx;
      const w=wide/(Math.hypot(sx,sy,sz)||1);
      sx*=w;sy*=w;sz*=w;
      // A crown stands on the water. A drop is centred on its path.
      const b=crown?.06:.5,h=1-b,u=d[k+10]/tiles,flip=d[k+12]<.5?0:1/tiles;
      const q=12*i,m=8*i;
      p[q]=x-b*ax-sx;p[q+1]=y-b*ay-sy;p[q+2]=z-b*az-sz;
      p[q+3]=x-b*ax+sx;p[q+4]=y-b*ay+sy;p[q+5]=z-b*az+sz;
      p[q+6]=x+h*ax+sx;p[q+7]=y+h*ay+sy;p[q+8]=z+h*az+sz;
      p[q+9]=x+h*ax-sx;p[q+10]=y+h*ay-sy;p[q+11]=z+h*az-sz;
      t[m]=t[m+6]=u+flip;t[m+2]=t[m+4]=u+1/tiles-flip;t[m+1]=t[m+3]=0;t[m+5]=t[m+7]=1;
      // Light it from above, like the foam it falls back into.
      const near=.24/(Math.hypot(lx,lz)||1);
      for(let v=q;v<q+12;v+=3){nm[v]=lx*near;nm[v+1]=.97;nm[v+2]=lz*near}
      const a=255*clamp(alpha,0,1);
      c[16*i+3]=c[16*i+7]=c[16*i+11]=c[16*i+15]=a;
    }
    send(this.position,12*count);send(this.normal,12*count);send(this.uv,8*count);send(this.color,16*count);
    mesh.geometry.setDrawRange(0,6*count);
  }
}
