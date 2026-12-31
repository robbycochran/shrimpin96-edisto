// Get a model that arrives during play ready without holding up a frame. Each
// part draws one empty triangle in the real scene, so every view asks for the
// shader it will really use: the helm, the water's mirror and the shadow. The
// shaders link in the background and the part draws again once they're in.
// That covers its textures too. Show the model after.
import {layout,representative,submitPrimitive} from './warm.js';
import {linkBehind,urgencyOf} from './gather.js';
import {drawView} from './surfaces.js';

const frame=()=>new Promise(done=>requestAnimationFrame(done));
/** The next frame that draws this object. A paused view may never draw it. */
const drawn=o=>Promise.race([new Promise(done=>{o.onAfterRender=done}),new Promise(done=>setTimeout(done,400))]);

// Most parts of a new model look like one that is already in. A picture of its
// own still has to reach the card.
const met=new WeakMap();
const likeness=({castShadow,material:{map,emissiveMap}},view)=>[view,castShadow,map?.id,emissiveMap?.id].join('|');

export async function introduce(renderer,scene,materialFor,parts,repaint){
  let known=met.get(renderer);
  if(!known)met.set(renderer,known=new Set());
  for(const part of parts){
    // A shore row draws from a packed copy of itself, with a shader of its own.
    const view=drawView(part,part.material),key=likeness(part,layout(view));
    if(known.has(key))continue;
    const sample=representative(view,materialFor),rows=[];
    if(!sample)continue;
    sample.castShadow=part.castShadow;
    sample.userData.urgent=urgencyOf(part);
    submitPrimitive(sample,rows);
    let waiting=linkBehind(renderer.backend,sample);
    scene.add(sample);
    // Ends with a draw that had every shader. The mirror can sit out a frame
    // and ask for its own later.
    for(let tries=0;tries<4;tries++){
      const seen=drawn(sample);
      // A still page draws only when asked.
      repaint?.();
      await seen;
      await frame();
      if(!waiting.length&&tries)break;
      const jobs=waiting;
      waiting=linkBehind(renderer.backend,sample);
      await Promise.all(jobs);
    }
    sample.removeFromParent();
    // Three still holds these buffers until the frame is over.
    await frame();
    for(const row of rows)row.dispose();
    known.add(key);
  }
}
