import {Box3,Frustum,Matrix4} from 'three';

// Only the four side planes are common to the lens and the water camera.
// Mirroring the eye and up vector flips screen X. For a centered lens
// reflecting the lot across y=0 therefore covers both views, even when
// the oblique waterline changes near and far clipping.
export function waterfrontView(){
  const matrix=new Matrix4(),frustum=new Frustum();
  return camera=>{
    // Smooth motion nudges the lens by less than a pixel, well inside the
    // margin below. The showroom moves it much further.
    if(!camera||Math.abs(camera.projectionMatrix.elements[8])>.01)return null;
    camera.updateMatrixWorld();
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    return frustum.setFromProjectionMatrix(matrix,camera.coordinateSystem);
  };
}

function inView(view,{min,max},height){
  // The reflected box spans [-high,-low]. Test the two intervals
  // independently so a camera looking between them can drop the lot.
  const low=min.y+height,high=max.y+height;
  let main=true,mirror=true;
  for(let i=0;i<4;i++){
    const {normal:{x,y,z},constant}=view.planes[i];
    // Leave a small margin for float quantization far from the origin.
    const side=x*(x<0?min.x:max.x)+z*(z<0?min.z:max.z)+constant+.125;
    if(side+y*(y<0?low:high)<0)main=false;
    if(side-y*(y<0?high:low)<0)mirror=false;
    if(!main&&!mirror)return false;
  }
  return true;
}

// Lots share transforms across their finishes. Test the complete building
// once and only repack the visible prefix when its membership changes.
// A row inside a turned group passes that group's fixed place on the chart.
export function waterfrontRow(items,place){
  const local=new Box3();
  for(const {geometry} of items){
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    local.union(geometry.boundingBox);
  }
  const nearby=[];
  let dirty=true;
  function reset(){nearby.length=0;dirty=true}
  function add(lot){
    lot.box??=new Box3();
    lot.box.copy(local).applyMatrix4(lot.m);
    if(place)lot.box.applyMatrix4(place);
    nearby.push(lot);
  }
  function show(view){
    if(!dirty&&!nearby.length)return false;
    const height=items[0].position.y;
    for(const lot of nearby){
      const visible=!view||inView(view,lot.box,height);
      if(visible!==lot.visible){lot.visible=visible;dirty=true}
    }
    if(!dirty)return false;
    dirty=false;
    let n=0;
    for(const lot of nearby)if(lot.visible){
      for(const item of items)item.setMatrixAt(n,lot.m);
      n++;
    }
    for(const item of items){
      item.count=n;
      item.visible=n>0;
      if(!n)continue;
      item.instanceMatrix.needsUpdate=true;
      item.computeBoundingSphere();
    }
    return true;
  }
  return {reset,add,show};
}
