import {If,clamp,cos,dot,float,max,min,mix,sin,smoothstep,step,vec2,vec3,vec4} from 'three/tsl';
import {modes} from '../swell.js';
import {UNIT} from '../channel.js';
import {fall} from './shore.js';

// Three short waves in every reach. The mesh and polished paint share them.
export const swellPhase=(p,t)=>vec3(dot(p,vec2(.7,1.61)),dot(p,vec2(-1.3,2.43)),dot(p,vec2(3.9,.7)))
  .add(vec3(1.8,-2.14,2.73).mul(t));
export const phaseSlope=phase=>vec2(dot(cos(phase),vec3(.0196,-.0208,.0312)),dot(cos(phase),vec3(.0451,.0389,.0056)));
export const swellSlope=(p,t)=>phaseSlope(swellPhase(p,t).toVar());

export function offshore(p){
  const q=p.div(UNIT),limit=max(0,q.x.sub(2460)).mul(.66).add(1388);
  return smoothstep(417,1214,q.y.add(clamp(q.x.mul(.8),0,limit)));
}

// Height, slope normal to a sandy bank and whitewater energy. Use
// the same two shore-running phases as surfAt on the hull.
export function breaker(p,t,d,weather,coast){
  const surf=vec3(0).toVar();
  If(d.lessThan(65).and(d.greaterThan(-5),coast.greaterThan(.001)),()=>{
    const run=smoothstep(0,7,d).mul(fall(23,65,d));
    const q=d.mul(.401).add(t.mul(1.98),sin(dot(p,vec2(.078,-.047)).add(t.mul(.44))).mul(.76),
      sin(p.y.mul(.105).add(t.mul(.272))).mul(.24));
    const group=sin(dot(p,vec2(.028,-.013)).add(t.mul(.438),d.mul(.076))).mul(.21)
      .add(.84,sin(p.y.mul(.078).sub(t.mul(.274))).mul(.14));
    const s=sin(q),c=cos(q);
    const other=d.mul(.516).add(t.mul(2.35),p.y.mul(.088)).sub(p.x.mul(.143));
    const base=coast.mul(mix(.78,1,step(0,p.x)),weather.mul(.15).add(.246),group);
    const amp=base.mul(run);
    const wash=base.mul(.63,smoothstep(-5,-2,d),fall(0,6,d));
    const h=amp.mul(s.add(s.mul(s,2).sub(1).mul(.215),sin(other).mul(.26)).sub(s.mul(c,.28)))
      .add(wash.mul(s.mul(.68).add(.31,sin(other).mul(.17))));
    const slope=amp.mul(c.add(s.mul(c,.86)).sub(c.mul(c).sub(s.mul(s)).mul(.28)).mul(.401).add(cos(other).mul(.13416)))
      .add(wash.mul(c.mul(.27268).add(cos(other).mul(.08772))));
    const white=s.mul(.84).sub(c.mul(.54)).add(sin(other).mul(.154)).mul(group.mul(.69).add(.43,weather.mul(.12)));
    surf.assign(vec3(h,slope,white));
  });
  return surf;
}

// Evaluate the game's ten waves at world coordinates. Each term
// includes its second-order crest, analytic slope and compression.
export function seaTrain(p,t,d,storm,depth,coast){
  const open=offshore(p);
  const swell=open.mul(smoothstep(0,65,d),storm.mul(.18).add(1));
  const wind=storm.mul(open.mul(.51).add(.49),smoothstep(0,58,d));
  const ratio=swell.mul(2.28).add(wind.mul(1.46)).div(max(.1,depth));
  const factor=min(smoothstep(.21,.68,ratio).mul(.16).add(1),float(.78).div(max(.001,ratio)));
  const sea=vec4(0).toVar();
  function train(scale,windDriven){
    If(scale.greaterThan(0),()=>{
      for(const mode of modes){
        if(mode.wind!==windDriven)continue;
        const v=vec2(mode.x,mode.z);
        const mass=scale.mul(mode.a),steep=mass.mul(mode.k);
        const q=dot(v,p).add(t.mul(mode.omega));
        const s=sin(q),c=cos(q);
        const y=s.sub(steep.mul(.5,s.mul(s,2).oneMinus())),slope=v.mul(c,steep.mul(2,s).add(1));
        sea.addAssign(vec4(vec3(y,slope).mul(mass),s.mul(steep)));
      }
    });
  }
  train(swell.mul(factor),false);
  train(wind.mul(min(1,factor)),true);
  const lift=breaker(p,t,d,storm,coast);
  return vec4(sea.x.add(lift.x),sea.yz,sea.w.mul(smoothstep(.5,1.32,ratio).mul(1.73).add(1)));
}
