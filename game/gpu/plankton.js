// A passing hull, a fish or a cast can light a patch of plankton.
// Wind, whitecaps and the depth of a shoal alone leave it dark.
import {If,abs,dot,float,floor,fract,length,max,min,sin,smoothstep,vec3} from 'three/tsl';
import {rest} from '../fishing/net-ripples.js';
import {fall} from './shore.js';

// Single cells flash on their own just outside the foam. Each stays put in
// the water and takes about a second to come and go.
function sparks(p,t,cells){
  const q=p.mul(cells),h=fract(floor(q).xyx.mul(vec3(.1031,.103,.0973)));
  const more=h.add(dot(h,h.yzx.add(33.33)));
  const hash=fract(more.xxy.add(more.yzz).mul(more.zyx));
  const r=length(fract(q).sub(.5,hash.xy.sub(.5).mul(.56)));
  const blink=sin(t.mul(hash.x.mul(1.7).add(2.1)).add(hash.y.mul(6.283))).mul(.5).add(.5);
  return fall(.02,.12,r).mul(smoothstep(.62,.95,hash.z),blink.mul(blink));
}

export function plankton(){
  const push=float(0).toVar();
  return {
    push,
    // The same sample already supplies the foam off a net's leads. The
    // fourth channel is the signed impulse on impact or as the net rises.
    net(sample,weight){push.assign(abs(sample.a.sub(rest)).mul(weight,1.5))},
    light({night,t},p,dist,wind,wake,{foam,eddy,grain},color){
      If(night.greaterThan(.01),()=>{
        // Tide noise is anchored to the water and drifts with the current.
        const patch=smoothstep(.5,.86,wind.tide.b);
        // The transom keeps a small rim of foam even at rest. Reject that
        // floor while the trail behind it finishes fading on its own.
        const contact=max(0,wake.contact.sub(.06));
        const stir=min(1,wake.prop.mul(.85).add(wake.line.mul(.5),contact.mul(.55),push)).toVar();
        // Most of the light comes up through the water. It is smooth, strongest
        // in fresh churn, and runs under and between the foam.
        const swell=wind.c.b.mul(.45).add(eddy.mul(.35),wind.a.b.mul(.35)).sub(.1);
        const bleed=stir.mul(smoothstep(.12,.72,swell).mul(.75).add(.25));
        // The foam picks it up unevenly. Only the freshest folds burn pale.
        const lift=foam.mul(stir,smoothstep(.25,.78,swell.mul(.7).add(grain.mul(.3))));
        const core=lift.mul(stir,lift);
        // Gray foam underneath would wash the color out.
        color.mulAssign(foam.mul(stir,patch,night,.55).oneMinus());
        color.addAssign(vec3(.002,.056,.158).mul(bleed).add(vec3(.008,.085,.23).mul(lift),vec3(.06,.42,.72).mul(core))
          .mul(night,patch));
        If(dist.lessThan(24),()=>{
          const near=fall(9,24,dist),fleck=sparks(p,t,5.3).add(sparks(p.yx,t,8.9).mul(.7));
          color.addAssign(vec3(.06,.32,.60).mul(night,patch,near,fleck,smoothstep(.04,.4,stir)));
        });
      });
    }
  };
}
