// Fair-weather clouds for Fidelity's sky. They heap up along the horizon,
// grow, drift and dissolve with the shared clock. See cloudscape.js. The dome
// is baked only when the light is refreshed, so they cost nothing on the
// frames between, and the water and paint reflect them too.
import {Vector4} from 'three/webgpu';
import {Fn,If,Loop,asin,clamp,dot,exp,float,floor,int,max,min,mix,normalize,pow,smoothstep,sqrt,uniform,uniformArray,vec2,vec3,vec4} from 'three/tsl';
import {cloudscape,heap,limit} from '../cloudscape.js';
import {fall} from './shore.js';

const slots=()=>Array.from({length:limit},()=>new Vector4());
const puffs=slots(),bodies=slots(),count=uniform(0,'int');

// Pack the sky of this moment. The shader draws the first `count` puffs.
export function gather(ms){
  let n=0;
  for(const cloud of cloudscape(ms)){
    if(n+cloud.many+2>limit)break;
    heap(cloud,(x,z,y,r)=>{
      if(r<=0)return;
      puffs[n].set(x,z,y,r);
      bodies[n++].set(cloud.base,cloud.high,cloud.far,cloud.fade);
    });
  }
  return count.value=n;
}

// Paints the clouds over `color` and returns how much of the sky behind
// each pixel they hide, so the sun and moon can stay behind them.
export function cumulus(color,{d,y,sun,warm,dark,cover,bank,noise}){
  const puff=uniformArray(puffs),about=uniformArray(bodies);
  // Small round billows. Their offset from the pixel tilts the light.
  const billow=Fn(([p,way])=>{
    const cell=floor(p),near=float(9).toVar(),off=vec2(0).toVar();
    for(let i=-1;i<2;i++)for(let j=-1;j<2;j++){
      const id=cell.add(vec2(i,j));
      const at=id.add(vec2(noise(id),noise(id.add(vec2(37,91)))).mul(.7).add(.15)).sub(p).toVar();
      const far=dot(at,at).toVar();
      If(far.lessThan(near),()=>{near.assign(far);off.assign(at.negate())});
    }
    return vec3(near.oneMinus(),off.x.mul(way.y).sub(off.y.mul(way.x)),dot(off,way));
  });
  const veil=float(0).toVar();
  const show=smoothstep(.55,.95,cover).oneMinus();
  If(y.lessThan(.5).and(d.y.greaterThan(.004)).and(show.greaterThan(0)).and(count.greaterThan(0)),()=>{
    // Bearing and height as polar coordinates, which have no seam.
    const el=asin(y).toVar(),way=normalize(d.xz).toVar(),p=way.mul(el.add(1).mul(9)).toVar();
    // Compute the 12-tap curl fBM lazily only if at least one puff is near this bearing.
    const curl=vec2(0).toVar(),hasCurl=float(0).toVar();
    const best=float(-1).toVar(),tilt=vec3(0).toVar(),face=vec2(0,1).toVar(),body=vec4(0,1,0,0).toVar(),grain=float(0).toVar();
    Loop({start:int(0),end:count,type:'int',condition:'<'},({i})=>{
      const c=puff.element(i);
      If(dot(way,c.xy).greaterThan(.9),()=>{
        If(hasCurl.equal(0),()=>{
          curl.assign(vec2(bank(p.mul(2.1)),bank(p.mul(2.1).add(vec2(31,17)))).sub(.5));
          hasCurl.assign(1);
        });
        const at=vec2(way.x.mul(c.y).sub(way.y.mul(c.x)),el.sub(c.z)).add(curl.mul(.05)).div(c.w).toVar();
        const room=dot(at,at).oneMinus().toVar(),b=about.element(i);
        const height=room.mul(c.w).sub(b.w.mul(c.w.add(.012))).toVar();
        If(height.greaterThan(best),()=>{
          best.assign(height);tilt.assign(vec3(at,sqrt(clamp(room,.03,1))));
          face.assign(c.xy);body.assign(b);grain.assign(min(1,c.w.mul(16)));
        });
      });
    });
    // The billows below lift the surface by .013 at most.
    If(best.greaterThan(-.02),()=>{
      const big=billow(p.mul(1.5).add(3).add(curl.mul(1.6)),way).toVar();
      const mid=billow(p.mul(3.9).add(11).add(curl.mul(3)),way).toVar();
      const fine=billow(p.mul(9.3).add(5).add(curl.mul(5)),way).toVar();
      const bulge=big.x.mul(.52).add(mid.x.mul(.31),fine.x.mul(.17)).sub(.62).toVar();
      best.addAssign(bulge.mul(.034,grain));
      const wisp=bank(p.mul(3.3).add(vec2(9,2))).sub(.5).toVar();
      const rise=el.sub(body.x).toVar(),wear=body.w;
      // Crisp in some places, feathered in others, ragged as it dissolves.
      const soft=smoothstep(-.05,.22,wisp).mul(.022).add(.0095,wear.mul(.03));
      const mass=smoothstep(0,1,best.add(wisp.mul(.012)).div(soft)).mul(smoothstep(-.008,.018,rise.add(curl.x.mul(.035))));
      const thin=fall(0,.035,best);
      const normal=normalize(tilt.mul(vec3(.85,.85,1)).add(vec3(big.yz.mul(.7).add(mid.yz.mul(.5),fine.yz.mul(.3)),.35)));
      const light=vec3(sun.x.mul(face.y).sub(sun.z.mul(face.x)),sun.y,dot(sun.xz,face).negate());
      // Light comes through a small cloud or a failing one, and the haze takes
      // the shaded side of the small ones. Neither hangs there as a dark scrap.
      const slight=fall(.05,.14,body.y);
      const raw=clamp(dot(normal,light).mul(.46).add(.10,clamp(rise.div(max(.01,body.y)),0,1).mul(.34),bulge.mul(.55),thin.mul(.1),max(slight,wear).mul(.24)),0,1).toVar();
      const belly=fall(0,.045,rise).mul(smoothstep(.01,.05,best),smoothstep(.05,.16,body.y));
      const lit=raw.mul(raw,raw.mul(-2).add(3)).mul(belly.mul(-.6).add(1)).toVar();
      const tops=mix(vec3(1.42,1.43,1.43),vec3(1.45,.86,.52),warm);
      const shade=mix(vec3(.50,.60,.74),vec3(.52,.36,.38),warm);
      const under=mix(vec3(.33,.41,.53),vec3(.21,.19,.26),warm);
      const rim=pow(max(0,dot(d,sun)),24).mul(thin,.7);
      const day=mix(mix(under,shade,smoothstep(0,.3,lit)),tops,smoothstep(.12,1,lit)).add(tops.mul(rim));
      const paint=mix(day,mix(vec3(.010,.014,.024),vec3(.026,.034,.052),lit),dark);
      // Miles of air lie in front of the low and distant ones.
      const air=exp(el.mul(-9)).mul(-.62).add(1).mul(body.z.mul(-.42).add(1)).add(.12);
      color.assign(mix(color,mix(color,paint,clamp(air,0,1).mul(lit.oneMinus().mul(slight,-.75).add(1))),mass.mul(show)));
      veil.assign(mass.mul(show));
    });
  });
  return veil;
}
