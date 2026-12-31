// Foam that outlives its wave. A breaker leaves a white carpet behind it.
// The wash carries the carpet up the sand and back while it opens into lace,
// and the last of it dries on the beach before the next wave arrives.
// The surf in waves.js repeats, so the time since the last crest passed a
// place can be worked out on the spot. That needs no history and no extra
// pass, and a camera cut or a pause keeps the same beach.
import {cos,dot,exp,fract,mix,sin,smoothstep,texture,vec2,vec3} from 'three/tsl';
import {frothTexture} from '../froth.js';
import {breaker} from './waves.js';
import {fall} from './shore.js';

const beat=1.98,turn=Math.PI*2;
// The first train of waves in breaker(), without its height.
const phase=(p,t,d)=>d.mul(.401).add(t.mul(beat),sin(dot(p,vec2(.078,-.047)).add(t.mul(.44))).mul(.76),
  sin(p.y.mul(.105).add(t.mul(.272))).mul(.24));
const since=(q,peak)=>fract(q.sub(peak).div(turn)).mul(turn/beat);

export const swash={
  // On the water: how much foam is left here, and how far the wash has
  // carried it from where it formed.
  left(p,t,depth,coast,slope){
    const q=phase(p,t,depth),age=since(q,2.142);
    const old=exp(age.mul(-.55)).mul(.6,fall(2.5,11,depth),smoothstep(-1.5,.6,depth),coast);
    return {old,carry:slope.mul(cos(q),fall(4,18,depth),coast,1.1)};
  },
  // On the sand: what the last wave to reach this height left behind.
  stranded(base,{p,b,c},{t,edge,y,storm,area,light}){
    const age=since(phase(p,t,edge),Math.PI/2).toVar();
    const over=breaker(p,t.sub(age),edge,storm,area).x.sub(y);
    const reached=smoothstep(-.012,.03,over);
    // Bend the bubbles so their rows don't show, and leave them in patches.
    const bent=p.add(vec2(b,c).sub(.5).mul(3.4)),films=frothTexture();
    const web=texture(films,bent.mul(vec2(.2,.155))).g.oneMinus().mul(.62).add(texture(films,bent.yx.mul(.41)).a.oneMinus().mul(.38));
    const left=exp(age.mul(-.7)).mul(.9),bare=left.mul(.62).add(b.sub(.5).mul(1.25),c.sub(.5).mul(.4)).oneMinus();
    // The wave drops a wavering line of froth where it stops and turns back.
    const line=fall(.004,.03,over.sub(.012).add(c.sub(.5).mul(.02)).abs()).mul(smoothstep(.3,.6,b.mul(.5).add(c.mul(.5))));
    const cover=smoothstep(bare,bare.add(.34),web).max(line.mul(web,.9)).mul(reached,area,smoothstep(.1,.32,left));
    base.assign(mix(base,vec3(.8,.83,.84).mul(c.mul(.3).add(.75),light),cover.mul(.7)));
  }
};
