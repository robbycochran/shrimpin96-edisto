import * as T from 'three';
import {RES,SIZE} from './shore-grid.js';
import {shoreMask} from './sky.js';
import {MAIN_DETAIL} from './mirror.js';

// Full-screen depth plot. Reuse the solver's 13 m field and the packed
// satellite classes. Resolve the wet contour at screen resolution, even
// while pinching or panning hundreds of metres away from the live camera.
export function plotter(basin,port){
  const res=basin.res??RES,size=basin.size??SIZE;
  const classes=new T.DataTexture(basin.cover.packed,res/2,res,T.RedFormat);
  classes.magFilter=classes.minFilter=T.NearestFilter;classes.needsUpdate=true;
  const uniforms={classes:{value:classes},shoreMask,
    chart:{value:new T.Vector4()},alpha:{value:1},tide:{value:0},res,size};
  const surface=new T.Mesh(new T.PlaneGeometry(2,2),port.chartSurface(uniforms));
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,1),scene=new T.Scene();
  surface.frustumCulled=false;
  // While its shader is on the way gather.js leaves the chart out and says so here.
  const missing=surface.userData.missing=[false,false];
  camera.layers.enable(MAIN_DETAIL);
  scene.add(surface);
  function draw(renderer,x,z,zoom,blend,level){
    if(!blend)return;
    // Set again in this draw if it is still true. New graphics start without.
    missing.fill(false);
    uniforms.alpha.value=blend;uniforms.tide.value=level;
    uniforms.chart.value.set(x,z,innerWidth/(2*zoom),-innerHeight/(2*zoom));
    const clear=renderer.autoClear;
    // Its shader goes ahead of scenery's, and ahead of the boat's once the chart
    // hides the boat. Only while it's drawn, so a hidden chart never goes first.
    surface.userData.next=true;surface.userData.covers=blend===1;
    try{
      renderer.autoClear=blend===1;
      port.drawDisplay(renderer,scene,camera);
    }finally{
      renderer.autoClear=clear;
      surface.userData.next=surface.userData.covers=false;
    }
  }
  Object.defineProperty(draw,'unready',{get:()=>missing.some(Boolean)});
  draw.prepare=stage=>stage(surface,scene,camera,'display');
  return draw;
}
