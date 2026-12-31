import * as T from 'three';
import {setting} from './governor.js';

// The chase view on a phone uses a small, single-sample drawing buffer.
// Keep the original pixel budget when Auto steps down. Large tablets
// don't need another screen-sized texture just for the final pass.
export function screenBudget(width,height,dpr,mobile,quality,ratio,boost=0){
  const area=width*height;
  const refine=mobile&&ratio>.94;
  let limit=mobile?1.36:1.65;
  if(refine&&area<=450000)limit=quality==='high'?1.8:setting('pixels');
  let density=Math.min(dpr,limit,Math.sqrt(3024000/area))*ratio;
  // Fidelity starts at the sharpest image this screen can show.
  if(quality==='fidelity')density=nativeDensity(width,height,dpr)*ratio;
  // Without its native look it keeps every effect and draws fewer pixels.
  if(quality==='lean')density=Math.min(nativeDensity(width,height,dpr),setting('leanPixels'))*ratio;
  if(quality==='auto'&&boost>0){
    const plan=resolutionPlan(width,height,dpr,mobile);
    density=plan[Math.min(boost,plan.length-1)];
  }
  return {density,smooth:refine&&area*density*density<=1400000};
}

// Never render beyond the physical viewport or 4K area.
const nativeDensity=(width,height,dpr)=>Math.min(dpr,Math.sqrt(8294400/(width*height)));

// Performance starts at its established budget, then earns additional pixels
// in bounded steps.
// Retain the previous phone High tier as the first refinement when available.
export function resolutionPlan(width,height,dpr,mobile){
  const base=screenBudget(width,height,dpr,mobile,'auto',1).density;
  const native=nativeDensity(width,height,dpr);
  const levels=[base];
  const high=screenBudget(width,height,dpr,mobile,'high',1).density;
  if(mobile&&high>base)levels.push(Math.min(native,high));
  while(levels.at(-1)<native-1e-6){
    const next=levels.at(-1)*1.2;
    levels.push(next>=native/1.05||levels.length>=6?native:next);
  }
  return levels;
}

// Use subpixel coverage where the framebuffer supports it. On a phone,
// blend just the fringe over the already drawn shore. Keep depth writes
// for occlusion through a dense stand and for the water reflection.
export const plantEdges=msaa=>({
  alphaToCoverage:msaa,blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
  blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor
});
