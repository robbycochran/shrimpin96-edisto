// Lacy foam for Fidelity. In drone footage a wake breaks into white threads
// around dark holes a foot or two wide, and the holes open as the foam ages.
// The bubble texture already stores distance from each cell's middle. Turn it
// inside out, so that less churn leaves thinner threads.
import {mix,smoothstep,vec2,vec3} from 'three/tsl';
import {rotate} from './ripples.js';

export const lace={
  // Mud and air between the threads, not a pool's green.
  wash:mix(vec3(.052,.062,.046),vec3(.112,.084,.045),.4),
  reads(films,stretch,eddies){
    const bent=stretch.add(eddies.rg.sub(.5).mul(.9));
    return [films.sample(bent.mul(vec2(.081,.122))),films.sample(rotate(bent).mul(vec2(.118,.092)))];
  },
  foam(wide,fine,churn,{jitter},eddies){
    const web=wide.g.oneMinus().mul(.7).add(fine.a.oneMinus().mul(.3));
    // Full churn is still white. Below that only the threads stay.
    const bare=churn.mul(.64).add(eddies.b.sub(.5).mul(.85),jitter.mul(.14)).oneMinus();
    const cover=smoothstep(bare.sub(.06),bare.add(.26),web).mul(smoothstep(.05,.3,churn));
    return {cover,body:mix(.42,1.1,web),veil:churn.mul(churn,.07)};
  }
};
