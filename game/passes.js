// Multipass draws may start inside another target. Keep the incoming
// cube face and mip as well as the texture. Work functions are stable
// across frames, including the fluid pass which binds multiple targets.
export function withTargets(renderer,work,a,b,c){
  const parent=renderer.getRenderTarget();
  const face=parent?renderer.getActiveCubeFace():0;
  const level=parent?renderer.getActiveMipmapLevel():0;
  try{return work(renderer,a,b,c)}
  finally{renderer.setRenderTarget(parent,face,level)}
}
function render(renderer,target,scene,camera){
  renderer.setRenderTarget(target);
  renderer.render(scene,camera);
}
export function drawInto(renderer,target,scene,camera,transparent=false){
  if(!transparent)return withTargets(renderer,render,target,scene,camera);
  const alpha=renderer.getClearAlpha();
  try{
    renderer.setClearAlpha(0);
    withTargets(renderer,render,target,scene,camera);
  }finally{renderer.setClearAlpha(alpha)}
}

// Ice inspection and the title own their entire frame. On an ordinary
// outing draw the moving fields first, then the scene and finally the
// overlays. A wildlife photo sees the filtered world before any overlay.
export function worldPasses({renderer,scene,camera,water,edges,lensKit,rodView,snacks,atlas,reduceMotion}){
  return function draw(frame,overhead,hidePickup){
    const reflected=water.update(renderer,camera,frame);
    if(!frame.opaque){
      // The mirror draws after the last lamp, spray and boat changes.
      // Share that world transform walk with the main and shadow cameras.
      // On held reflections we still need this frame's transforms once.
      const auto=scene.matrixWorldAutoUpdate;
      if(auto){
        if(!reflected)scene.updateMatrixWorld();
        scene.matrixWorldAutoUpdate=false;
      }
      try{
        // Every 3D overlay needs a linear background until it is composited.
        if(!overhead&&edges?.render)edges.render(scene,camera,rodView.active||snacks.active);
        else{
          renderer.render(scene,camera);
          if(!overhead)edges?.draw();
        }
      }finally{if(auto)scene.matrixWorldAutoUpdate=true}
    }
    if(lensKit.active)lensKit.capture();
    if(rodView.active)rodView.draw(renderer,reduceMotion.matches);
    snacks.draw(renderer,frame.dt,scene.environment,lensKit.active||rodView.active||overhead||hidePickup);
    if(overhead)atlas.render(renderer);
  };
}
