import {inks} from '../plot-ink.js';
import {Fn,If,abs,dFdx,dot,float,floor,fract,fwidth,length,log,max,min,mix,pow,positionGeometry,
  smoothstep,texture,uniform,varying,vec2,vec3,vec4} from 'three/tsl';
import {RES,SIZE} from '../shore-grid.js';
import {depthSpan} from '../tide.js';
import {bankDistance,beach,fall} from './shore.js';
import {link} from './air.js';
import {nodePass} from './material.js';

function hash(p){
  const q=fract(p.xyx.mul(vec3(.103,.097,.149))).toVar();
  q.addAssign(dot(q,q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
}
function noise(p){
  const t=fract(p),i=floor(p);
  const f=t.mul(t,float(3).sub(t.mul(2)));
  return mix(mix(hash(i),hash(i.add(vec2(1,0))),f.x),
    mix(hash(i.add(vec2(0,1))),hash(i.add(1)),f.x),f.y);
}

// Each byte carries two four-bit habitat classes. Sample at texel centers
// in the original survey's north-to-south order on either backend.
function habitat(classes,key,res=RES){
  const ij=key.clamp(0,res-1),pair=ij.x.mul(.5);
  const uv=vec2(floor(pair),ij.y).add(.5).div(vec2(res/2,res));
  const byte=floor(texture(classes,uv).level(0).r.mul(255).add(.5));
  const pick=fract(pair).greaterThan(0).select(floor(byte.div(16)),byte);
  const band=pick.mod(8);
  return band.equal(3).select(vec3(...inks[0]),
    band.equal(4).select(vec3(...inks[1]),
      band.equal(5).select(vec3(...inks[2]),
        band.equal(2).select(vec3(...inks[3]),vec3(...inks[4])))));
}

export function chartSurface(u){
  const res=u.res??RES,size=u.size??SIZE;
  const chart=uniform(u.chart.value),alpha=link(u.alpha),tide=link(u.tide);
  const classes=u.classes.value,depthMap=u.shoreMask.value;
  const p=varying(chart.xy.add(positionGeometry.xy.mul(chart.zw)));
  const mat=nodePass({transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
  mat.vertexNode=vec4(positionGeometry.xy,0,1);
  mat.fragmentNode=Fn(()=>{
    const uv=p.div(size).add(.5),pixel=length(dFdx(p)),aa=max(.18,pixel.mul(.94));
    const fine=fall(4,18,pixel);
    const a=noise(p.mul(.032)),b=noise(p.mul(.096)),c=noise(p.mul(.352));
    const mottle=dot(vec3(a,b,c).sub(.5),vec3(.66,.45,.35));
    const bed=texture(depthMap,uv).rg;
    const sand=beach(p),d=bankDistance(p,bed,tide,sand);
    const e=vec2(1.37/res,0);
    const adjacent=delta=>texture(depthMap,uv.add(delta)).g;
    const around=adjacent(e).add(adjacent(e.negate()),adjacent(e.yx),adjacent(e.yx.negate()));
    const g=mix(bed.g,around.mul(.25),smoothstep(25,59,d).mul(.6));
    const depth=max(.1,tide.add(g.mul(g,depthSpan)).sub(1));
    const sound=depth.div(1.524),width=fwidth(sound).clamp(.005,.41);
    const contour=fall(0,width.mul(1.3),abs(fract(sound.add(.5)).sub(.5))).mul(smoothstep(.008,.051,width));
    const sea=mix(vec3(...inks[5]),vec3(...inks[6]),min(depth.mul(.41),1)).toVar();
    sea.assign(mix(sea,vec3(...inks[7]),smoothstep(2,9,depth)));
    sea.assign(mix(sea,vec3(...inks[8]),smoothstep(9,17,depth)));
    sea.mulAssign(contour.mul(.135,fine).oneMinus());
    sea.addAssign(vec3(...inks[9]).mul(fine,mottle));
    sea.addAssign(vec3(...inks[10]).mul(fall(0,a.mul(4).add(12),d)));
    If(d.lessThan(aa.mul(1.2)),()=>{
      const shift=vec2(a,b).sub(.5).mul(.854).add(vec2(c,a).sub(.5).mul(.24));
      const cell=uv.mul(res).sub(.5).add(shift.mul(fine));
      const key=floor(cell),f=fract(cell);
      const cover=(x,y)=>habitat(classes,key.add(vec2(x,y)),res);
      const dry=mix(mix(cover(0,0),cover(1,0),f.x),mix(cover(0,1),cover(1,1),f.x),f.y);
      const bank=smoothstep(mix(-5,-24,sand).sub(a.mul(5)),-1,d);
      const shelf=mix(vec3(...inks[11]),vec3(...inks[12]),sand);
      const land=mix(dry,shelf,bank).add(mottle.mul(mix(.009,.018,fine)));
      sea.assign(mix(land,sea,smoothstep(aa.negate(),aa,d)));
    });
    const margin=float(size/2).sub(max(abs(p.x),abs(p.y)));
    const color=mix(vec3(...inks[13]),sea,smoothstep(aa.negate(),aa,margin));
    const unit=pow(10,floor(log(max(1,pixel.mul(295))).div(Math.log(10))));
    const dist=abs(fract(p.div(unit).add(.5)).sub(.5)).mul(unit);
    const grid=fall(0,pixel.mul(1.21),min(dist.x,dist.y));
    const fade=smoothstep(0,pixel.mul(2),margin).mul(.56).oneMinus();
    return vec4(color.add(vec3(...inks[14]).mul(grid,fade)),alpha);
  })();
  return mat;
}
