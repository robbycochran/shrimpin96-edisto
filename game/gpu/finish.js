// Fidelity's last steps on the finished picture, in the order light takes them:
// shade where things touch, the mist in front of it, then the lens. Smooth
// motion sits between the mist and the lens, so it steadies all three.
import {texture} from 'three/tsl';
import {contact} from './contact.js';
import {glare,meter} from './lens.js';
import {steady} from './steady.js';

export const finish=({film,ground,still,flats,filters=[]})=>(color,depth,mist)=>{
  const shade=ground?contact(depth,flats):null;
  const light=(c,st)=>mist(shade?shade.shade(c,st):c,st);
  const hold=still?steady(color,depth,light):null;
  const lens=film?glare(hold?hold.picture:color):null;
  // Sample the settled frame when motion smoothing is on. Sampling show()
  // at every tap would repeat its sharpening and motion blur for each one.
  const focus=filters.map(make=>make(hold?.picture??texture(color),depth));
  let seen;
  return {
    light,
    show:hold?.show,
    resize(w,h){for(const f of focus)f.resize(w,h);shade?.resize(w,h);hold?.resize(w,h);lens?.resize(w,h)},
    aim(camera){for(const f of focus)f.aim?.(camera);hold?.aim(camera)},
    straighten(camera){hold?.straighten(camera)},
    render(renderer,camera,density){
      const now=performance.now(),dt=seen===undefined?0:Math.min(1,Math.max(0,(now-seen)/1000));
      seen=now;
      if(film)meter(renderer,camera,dt);
      shade?.render(renderer,camera,density);
      hold?.render(renderer,camera,dt);
      lens?.render(renderer);
    },
    add(c,st){
      for(const f of focus)c=f.filter(c,st);
      return lens?lens.add(c,st):c;
    },
    dispose(){shade?.dispose();hold?.dispose();lens?.dispose()}
  };
};
