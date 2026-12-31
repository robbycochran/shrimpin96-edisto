import * as T from 'three';
import {clamp} from '../math.js';
import {fishAnatomy} from './fish-atlas.js';
import {catchFish} from './fish-model.js';
import {batch,finish,mesh,pipe,rod} from '../shapes.js';

// One unit from snout to tail. The hook and leader are one assembly.
// The fish turns around the leader and rocks from its lip, never its center.
function terminal(){
  const group=new T.Group();
  const chrome=finish(0xc6d3db,.21,.82),bronze=finish(0xaa733a,.31,.65);
  const mono=finish(0xe2f4ed,.3,.19,{transparent:true,opacity:.72});
  rod(group,mono,[0,.072,0],[0,3,0],.0015);
  for(const y of [.046,.073]){
    mesh(group,new T.TorusGeometry(.006,.0018,7,18),chrome,0,y,0);
  }
  rod(group,bronze,[0,.05,0],[0,.069,0],.0061);
  for(const y of [.052,.065,.08,.084,.088])rod(group,chrome,[0,y,0],[0,y+.003,0],y>.072?.003:.0065);
  mesh(group,new T.SphereGeometry(.0084,16,9),finish(0xe55116,.28),0,.098,0);
  mesh(group,new T.TorusGeometry(.0046,.0015,7,16),chrome,0,.038,0).rotation.y=Math.PI/2;
  // Bright stainless circle hook. Bend back through the near side of
  // the jaw, with the shank and point joining on opposite sides.
  pipe(group,chrome,[[0,.034,0],[-.012,.017,.009],[-.02,-.006,.014],
    [-.014,-.016,.009],[0,-.014,0],[.004,-.004,-.005],[-.001,.001,-.004]],.0026,35);
  rod(group,chrome,[-.001,.001,-.004],[-.008,.003,-.003],.0025,.0002);
  batch(group);
  return group;
}

export function hangingCatch(environment){
  const scene=new T.Scene(),camera=new T.OrthographicCamera();
  camera.position.z=3;camera.near=.05;camera.far=6;
  scene.environment=environment;scene.environmentIntensity=.42;
  const light=new T.DirectionalLight(0xfff2dc,2.31);
  light.position.set(-1.6,2.36,2.65);
  // A low sun behind the fish. It comes through the fins and thin belly.
  const rim=new T.DirectionalLight(0xe4eef4,1.6);
  rim.position.set(2.6,.7,-1.46);
  scene.add(light,rim,new T.HemisphereLight(0xe0efff,0xc0a47b,1.32));

  const line=terminal(),swing=new T.Group(),flank=new T.Group();
  scene.add(line);line.add(swing);swing.add(flank);
  flank.rotation.set(0,Math.PI/2,-Math.PI/2,'ZYX');
  const cache=new Map();
  let item,model,rest=0;
  return (renderer,fish,t,quiet,lens)=>{
    if(item!==fish){
      if(model)flank.remove(model.fish);
      item=fish;
      if(!cache.has(fish.kind))cache.set(fish.kind,catchFish(fish.kind));
      const a=fishAnatomy[fish.kind],[u,top,bottom]=a.stations[0];
      const lip=(a.axis-.5*(top+bottom))/(a.end-u);
      model=cache.get(fish.kind);flank.add(model.fish);
      model.fish.position.set(0,-lip,.5);
      rest=Math.atan(2*lip);
    }
    const {width,height,cx,cy,span,zoom,x,y,turn}=lens,length=span*zoom;
    camera.left=-width/(2*length);camera.right=-camera.left;
    camera.top=height/(2*length);camera.bottom=-camera.top;
    camera.updateProjectionMatrix();
    const lift=quiet?0:(1-clamp(t*2.66))**3;
    const kick=quiet?0:.67*Math.exp(-2.1*t)+.32*Math.max(0,Math.cos(t*2.46-.55))**7;
    const drift=quiet?0:.044*Math.sin(t*2.7)+.169*Math.exp(-t*1.73)*Math.sin(5.3*t);
    line.position.set((cx+x-width/2)/length,(height/2-cy-y)/length+.5-.76*lift,0);
    line.rotation.y=turn+.095+(quiet?0:.143*Math.sin(t*1.75)+.052*Math.sin(t*3.28));
    swing.rotation.z=rest+drift+.035*kick*Math.sin(t*16);
    swing.rotation.x=quiet?0:.037*Math.sin(t*3.25)+kick*.093*Math.cos(t*12);
    // Gills open in slow gulps. The tail answers each swing a beat late.
    model.pose(t*13.8,quiet?0:.021+.31*kick,quiet?[0,0,0,1]:[
      .42*Math.max(0,Math.sin(t*2.9))**2,.11*kick*Math.sin(t*12-1.3)+.035*Math.sin(t*3.25-.9),
      .16*kick*Math.sin(t*21),1+t*1.5
    ]);
    const old=renderer.autoClear;
    try{
      renderer.autoClear=false;renderer.clearDepth();
      renderer.render(scene,camera);
    }finally{renderer.autoClear=old}
  };
}
