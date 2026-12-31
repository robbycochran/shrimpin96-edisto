// A soft shrimp for a crowded pile. One cached body bends in the vertex
// stage, so each animal has its own curl with no extra mesh or draw. The
// shadow pass runs the same node and keeps every shadow under its owner.
import {Fn,attribute,cos,float,length,mat4,max,min,normalLocal,positionLocal,sin,smoothstep,
  transformNormal,varyingProperty,vec2,vec3,vec4} from 'three/tsl';

// How much the shell is stretched thin (above zero) or bunched up.
export const strain=varyingProperty('float','vStrain');
// Behind this joint the abdomen flexes. The carapace ahead of it is rigid.
const neck=vec2(-.205,.039);

export const placeLimber=Fn(()=>{
  const pose=attribute('flex0','vec4'),pull=attribute('flex1','vec4');
  const curl=pose.x,side=pose.y,phase=pose.z,life=pose.w;
  const p=positionLocal.toVar(),n=normalLocal.toVar(),rest=positionLocal.toVar();
  const spine=rest.x.add(.026).pow2().mul(-.724).add(.062);
  // Legs, paddles and feelers hang clear of the body. The shell stays under .1.
  const limb=smoothstep(.09,.38,length(vec2(rest.y.sub(spine),rest.z))).toVar();
  const back=max(rest.x.sub(neck.x),0).toVar();

  // Bend the abdomen around an arc, then share the turn with the head so
  // the animal stays centered on its three collision beads.
  const bent=max(curl.abs(),.02).mul(curl.lessThan(0).select(-1,1)).toVar();
  const a=bent.mul(back).toVar(),radius=float(1).div(bent).add(p.y.sub(neck.y));
  const x=min(rest.x.sub(neck.x),0).add(radius.mul(sin(a))),y=radius.mul(cos(a)).sub(float(1).div(bent));
  const turned=vec2(n.x.mul(cos(a)).add(n.y.mul(sin(a))),n.y.mul(cos(a)).sub(n.x.mul(sin(a)))).toVar();
  const h=bent.mul(.25),c=cos(h),s=sin(h);
  const q=vec2(x,y).toVar();
  p.x.assign(q.x.mul(c).sub(q.y.mul(s)).add(neck.x));
  p.y.assign(q.x.mul(s).add(q.y.mul(c)).add(neck.y));
  n.x.assign(turned.x.mul(c).sub(turned.y.mul(s)));
  n.y.assign(turned.x.mul(s).add(turned.y.mul(c)));
  p.z.addAssign(side.mul(back.mul(back).mul(.5).sub(rest.x.sub(neck.x).mul(.24))));

  // Loose ends arrive late. The middle is where the weight is.
  // They swing across the body and hardly stretch along it.
  const swing=pull.xyz.mul(vec3(.12,1,1)).toVar(),span=rest.x.clamp(-.5,.56).toVar();
  p.addAssign(swing.mul(span.mul(span).mul(1.3).add(limb.mul(.4))));
  const lean=swing.mul(span.mul(2.6)).add(vec3(0,0,side.mul(back.sub(.24))));
  n.x.subAssign(lean.y.mul(n.y).add(lean.z.mul(n.z)));

  // A landing sends one swell through the meat. Paddles beat from the tail
  // forward and the feelers search around more slowly.
  const swell=pull.w.mul(sin(rest.x.mul(15).add(phase.mul(.5)))).toVar();
  p.addAssign(n.mul(swell.mul(.05).mul(limb.oneMinus())));
  const beat=sin(phase.add(rest.x.mul(19))),search=sin(phase.mul(.31).add(rest.x.mul(4)));
  p.addAssign(vec3(beat.mul(.04),beat.mul(.016),search.mul(.035).mul(rest.z.sign())).mul(limb).mul(life));

  strain.assign(bent.mul(rest.y.sub(spine)).mul(3).sub(side.mul(rest.z).mul(3)).add(swell)
    .mul(smoothstep(0,.12,back)).clamp(-.6,.8));
  const frame=mat4(attribute('axis0','vec4'),attribute('axis1','vec4'),attribute('axis2','vec4'),attribute('axis3','vec4'));
  normalLocal.assign(transformNormal(n.normalize(),frame));
  return frame.mul(vec4(p,1)).xyz;
})();
