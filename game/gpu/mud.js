// Pluff mud the ebb has just left. A film of water mirrors the sky at the
// edge and drains off in patches higher up. Rills run down the slope,
// ripples lie along it, and a few puddles stay behind.
import * as T from 'three';
import {Fn,If,abs,cameraPosition,clamp,cross,dFdx,dFdy,dot,exp,float,floor,length,max,min,mix,normalize,positionGeometry,positionWorld,
  reflect,sign,sin,smoothstep,step,texture,varying,vec2,vec3} from 'three/tsl';
import {randomSeed} from '../math.js';
import {mudSlope} from '../channel.js';
import {SIZE} from '../shore-grid.js';
import {shoreMask} from '../sky.js';
import {tideMark} from '../tide-mark.js';
import {airLight,link} from './air.js';
import {cloud,light,rain,sun} from './field.js';
import {decodeDistance,fall} from './shore.js';

const damp=link(tideMark.wet);
export const SIDE=256;
let tile;
// Red holds rills running down the image, green fine lumps, blue a soft
// patchy film and alpha what walked here: bird tracks and crab holes.
export function flats(){
  if(tile)return tile;
  const roll=randomSeed(8821),size=SIDE*SIDE,rill=new Float32Array(size),marks=new Float32Array(size);
  const put=(map,x,y,v)=>{const i=(Math.round(y)&255)*SIDE+(Math.round(x)&255);map[i]=Math.max(map[i],v)};
  const noise=(grids,weights)=>{
    const g=grids.map(n=>({n,v:Float32Array.from({length:n*n},roll)}));
    return (x,y)=>g.reduce((sum,{n,v},o)=>{
      const u=x/SIDE*n,w=y/SIDE*n,i=Math.floor(u),j=Math.floor(w),s=t=>t*t*(3-2*t),a=s(u-i),b=s(w-j);
      const at=(a0,b0)=>v[(b0%n)*n+a0%n];
      return sum+weights[o]*((at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b);
    },0);
  };
  const film=noise([4,9,21],[.5,.32,.18]),lump=noise([23,47,96],[.45,.33,.22]);
  // Each rill gathers from nothing, wanders and widens on the way down.
  for(let k=0;k<17;k++){
    let x=roll()*SIDE,lean=0;
    const y=roll()*SIDE,long=90+roll()*150,wide=1.7+roll()*1.7,deep=.4+.6*roll();
    for(let j=0;j<long;j++){
      lean=lean*.95+(roll()-.5)*.3;x+=lean;
      const age=j/long,w=wide*(.6+.8*age),v=deep*Math.min(1,j/30)*Math.min(1,(long-j)/12);
      // Measure from the true middle. Snapping it to a texel beads the edge.
      const mid=Math.round(x);
      for(let i=-9;i<=9;i++)put(rill,mid+i,y+j,v*Math.exp(-(((mid+i-x)/w)**2)));
    }
  }
  const dab=(x,y,r,v)=>{
    const u=Math.round(x),w=Math.round(y);
    for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++)put(marks,u+i,w+j,v*Math.min(1,Math.max(0,r+.7-Math.hypot(u+i-x,w+j-y))));
  };
  const stroke=(x,y,a,from,to,v)=>{for(let r=from;r<=to;r+=.4)dab(x+Math.sin(a)*r,y-Math.cos(a)*r,.75-.45*r/to,v)};
  for(let k=0;k<3;k++){
    let x=roll()*SIDE,y=roll()*SIDE,way=roll()*6.28;
    for(let foot=0;foot<13;foot++){
      const side=foot%2?3.4:-3.4,u=x+Math.cos(way)*side,v=y+Math.sin(way)*side;
      for(const toe of [-.62,0,.62])stroke(u,v,way+toe,0,toe?6.4:8.4,.7);
      stroke(u,v,way+3.14,0,2.6,.55);
      way+=(roll()-.5)*.3;x+=Math.sin(way)*17;y-=Math.cos(way)*17;
    }
  }
  for(let k=0;k<30;k++){
    dab(roll()*SIDE,roll()*SIDE,.9+roll()*.9,1);
  }
  const data=new Uint8Array(size*4),byte=v=>Math.min(255,Math.max(0,v*255));
  for(let i=0;i<size;i++){
    const x=i%SIDE,y=Math.floor(i/SIDE);
    data.set([byte(rill[i]),byte(lump(x,y)),byte((film(x,y)-.2)/.6),byte(marks[i])],i*4);
  }
  tile=new T.DataTexture(data,SIDE,SIDE);
  Object.assign(tile,{wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,magFilter:T.LinearFilter,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:4,needsUpdate:true});
  return tile;
}

// The far creeks are 10 km from the origin, where a pixel of mud is finer
// than a float can count. Measure from a corner near the camera. Every
// scale below is a multiple of 1/64, so the corner moves unseen.
const PAGE=64;
const local=varying(positionGeometry.xz.sub(floor(cameraPosition.xz.div(PAGE)).mul(PAGE)));
const read=(scale,u=0,v=0)=>texture(flats(),local.mul(scale).add(vec2(u,v)));

// Rills need a direction, and a bank turns. Read the tile along the nearest
// axis and the nearest diagonal and crossfade, so nothing slides.
function rills(down,bend){
  const size=abs(down).toVar(),way=sign(down).toVar(),lean=min(size.x,size.y).div(max(size.x,size.y)).toVar();
  const at=v=>texture(flats(),vec2(dot(local,vec2(v.y,v.x.negate())).add(bend),dot(local,v))).r;
  // Close to the angle as a share of 45 degrees, without the arctangent.
  const f=smoothstep(.38,.62,lean.mul(float(1.273).sub(lean.mul(.273)))).toVar(),cut=float(0).toVar();
  // Two headings in five need only one of them.
  If(f.lessThan(1),()=>{cut.assign(at(way.mul(step(size.yx,size),.375)).mul(f.oneMinus()))});
  If(f.greaterThan(0),()=>{cut.addAssign(at(way.mul(.25)).mul(f))});
  return cut;
}

// The ground is flat 4 m triangles, and each would tip the mirror its own
// way. Take the slope from the shore map instead. It turns so slowly that the
// corners of the triangles are enough. The sky low over the mud is as smooth,
// and overhead it is one color. Skip the corners well above or below any mud.
const nearby=shade=>varying(Fn(()=>{
  const out=vec3(0).toVar();
  If(positionGeometry.y.lessThan(1.6).and(positionWorld.y.greaterThan(-1.2)),()=>{out.assign(shade())});
  return out;
})());
const lean=nearby(()=>vec3(slope(positionGeometry.xz),0)).xy,overhead=nearby(()=>mix(vec3(.13,.23,.42),airLight(vec3(0,1,0)).mul(.5),cloud.mul(.7).add(.16)));
const horizon=nearby(()=>{const ray=positionWorld.sub(cameraPosition);return airLight(normalize(vec3(ray.x,length(ray.xz).mul(.025),ray.z)))});
// Relief as in air.js, from the derivatives the mud already has.
function lumpy(normal,dx,dy,height){
  const u=cross(dy,normal),v=cross(normal,dx),det=dot(dx,u);
  const gradient=u.mul(dFdx(height)).add(v.mul(dFdy(height)));
  return normalize(normal.mul(max(abs(det),1e-10)).sub(gradient.mul(sign(det))));
}
function slope(p){
  const map=texture(shoreMask.value),d=(u,v)=>decodeDistance(map.sample(p.add(vec2(u,v)).div(SIZE).add(.5)).level(0).r);
  return normalize(vec2(d(8,0).sub(d(-8,0)),d(0,8).sub(d(0,-8))).add(1e-4));
}

// Only bare mud between the grass and the water. The rest keeps the shading
// it had.
export function exposedMud({h,level,dune,b,c,d},base,plain,eye,bare,silt){
  const amount=bare.toVar();
  const down=vec2(1,0).toVar(),normal=vec3(0,1,0).toVar(),facing=plain.toVar(),film=float(0).toVar(),pool=float(0).toVar();
  const place=vec3(local.x,level,local.y),dx=dFdx(place).toVar(),dy=dFdy(place).toVar();
  const pixel=max(length(dx.xz),length(dy.xz)).toVar();
  If(amount.greaterThan(.004),()=>{
    down.assign(normalize(lean.add(1e-5)));
    normal.assign(normalize(vec3(down.x.mul(mudSlope*.7),1,down.y.mul(mudSlope*.7))));
    const wide=read(5/64,.3,.7).b.toVar(),near=read(18/64).toVar();
    // Relief is read from pairs of pixels. Let go of it while a lump still
    // covers a few, or its edges turn to beads.
    const fine=fall(.003,.015,pixel).toVar(),edge=smoothstep(.004,.07,level).toVar();
    const over=level.add(wide.sub(.5).mul(.2),near.b.sub(.5).mul(.12),b.sub(.5).mul(.02)).toVar();
    const fresh=fall(damp.mul(.6).add(.06),damp.add(.24),over).toVar();
    // From farther off the rills are too thin to see.
    const cut=float(0).toVar(),clear=fall(.02,.05,pixel).mul(edge,smoothstep(.2,.6,wide.add(.15))).toVar();
    If(clear.greaterThan(0),()=>{cut.assign(rills(down,near.b.sub(.5).mul(.11)).mul(clear))});
    // Puddles sit in the hollows, shrink the longer they have drained and
    // close up before the creek, which would otherwise wear a pale hem.
    const hollow=near.b.mul(.14).add(wide.mul(.8),c.mul(.06)).toVar(),brim=mix(.56,.5,fall(0,damp.add(.3),level)).add(fall(.05,.24,level).mul(.5)).toVar();
    pool.assign(smoothstep(brim,brim.add(.03),hollow).mul(edge,fall(.7,1.2,level)));
    // Pluff mud never drains: between the pools it stays slick.
    const slick=fall(.5,1.4,over).mul(mix(.45,.8,near.b));
    film.assign(clamp(max(max(fresh.mul(mix(.55,1,near.b)),slick),max(smoothstep(brim.sub(.14),brim.add(.02),hollow).mul(fall(.7,1.2,level)),cut.mul(.7,fall(.1,.5,level)))),0,1));
    // Tracks, ripples and lumps show only up close, so work them out only there.
    const height=float(0).toVar(),tread=float(0).toVar();
    If(fine.greaterThan(0),()=>{
      const ripple=sin(h.mul(390).add(wide.mul(23),near.b.mul(9))).mul(smoothstep(.5,.72,near.b.oneMinus().mul(.6).add(wide.mul(.5))));
      const walked=smoothstep(.5,.62,b).mul(edge).toVar();
      If(walked.greaterThan(0),()=>{tread.assign(read(.5,.17,.55).a.mul(walked,pool.oneMinus(),fine))});
      height.assign(near.g.mul(.009).sub(cut.mul(.013,fall(.002,.01,pixel)),tread.mul(.012)).add(ripple.mul(.0019)).mul(fine,edge,pool.oneMinus()));
    });
    const flat=mix(normal,vec3(0,1,0),pool);
    facing.assign(normalize(mix(normal,lumpy(flat,dx,dy,height),amount)));
    // Pluff mud is gray-brown. Wet it is nearly black, it greys as it
    // dries and pales on the lumps. Low on the bank it never dries between
    // tides, so it stays dark there whatever the tide last did.
    const soaked=vec3(.031,.029,.026).mul(c.mul(.3).add(d.mul(.2),.75));
    const dried=vec3(.098,.093,.083).mul(near.g.mul(.5).add(c.mul(.35),.42));
    const mud=mix(dried,soaked,clamp(film.mul(.75).add(fall(.05,1.3,over).mul(.7),pool.mul(.2)),0,1));
    base.assign(mix(base,mix(silt.mul(.6),mud,.86).mul(cut.mul(.4).add(tread.mul(.72)).oneMinus()),amount));
  });
  return {
    facing,amount,
    // Mirror the sky, or the reeds up the bank when the ray runs that way.
    shine(direct){
      If(amount.mul(film).greaterThan(.004),()=>{
        // A film smooths the lumps, and lies level only in a puddle.
        const calm=normalize(mix(facing,mix(normal,vec3(0,1,0),pool),max(film.mul(.6),pool))).toVar();
        const ray=reflect(eye.negate(),calm).toVar();ray.y.assign(max(.02,ray.y));
        const cosine=clamp(dot(eye,calm),0,1),fresnel=cosine.oneMinus().pow2().pow2().mul(cosine.oneMinus()).mul(.75).add(.02,pool.mul(.34));
        const flat=max(.05,length(ray.xz)),inland=dot(ray.xz,down).negate().div(flat);
        const reeds=float(1.25).sub(level).div(max(.8,dune.x.negate().add(1.6))).mul(smoothstep(-.1,.45,inland));
        const high=ray.y.div(flat),// A level pool seen from a boat would mirror nothing but reeds. Real
        // reeds are a ragged, see-through line, so sky shows between and over them.
        stand=fall(reeds.mul(.7),reeds.mul(1.15).add(.03,pool.mul(.3)),high.add(b.sub(.5).mul(.12),d.sub(.5).mul(pool,.06))).mul(mix(1,.6,pool));
        const open=mix(horizon,overhead,smoothstep(.02,.75,ray.y));
        const seen=mix(open,vec3(.105,.082,.034).mul(light.mul(direct,.6).add(vec3(.24,.29,.36))),stand);
        const gloss=film.mul(mix(.72,.85,pool),amount,rain.mul(.35).oneMinus()).toVar();
        base.assign(mix(base,seen,fresnel.mul(gloss)));
        // The sun's glint is a small spot. Away from it there is nothing to add.
        const toward=dot(ray,sun).toVar();
        If(toward.greaterThan(.6),()=>{
          const width=mix(.012,.0022,film).add(min(.03,pixel.mul(.12)));
          const spark=exp(toward.oneMinus().negate().div(width)).mul(float(.0022).div(width));
          base.addAssign(light.mul(spark,direct,gloss,stand.oneMinus(),2.2));
        });
      });
    }
  };
}
