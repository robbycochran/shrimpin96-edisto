import {InstancedMesh,Matrix4} from 'three';

const offset=new Matrix4();
export const spacing=.612;

// Each part gets one draw across the transom. Leave the propeller, decals
// and shadow flags independent. Three clones instance buffers per boat.
export function motorRows(pivot){
  for(const part of [...pivot.children]){
    const row=new InstancedMesh(part.geometry,part.material,4);
    row.name=part.name;
    Object.assign(row.userData,part.userData);
    row.position.copy(part.position);
    row.quaternion.copy(part.quaternion);
    row.scale.copy(part.scale);
    row.castShadow=part.castShadow;
    row.receiveShadow=part.receiveShadow;
    row.count=1;
    pivot.remove(part);
    pivot.add(row);
  }
  return pivot;
}

// Trim and steering rotate each motor about its own bracket. Translate
// along the transom *before* these rotations, never along a tilted shaft.
// The first inverse column is the transom X axis in each part's space.
export function alignMotors(pivot,count=pivot.children[0].count){
  if(count===1&&pivot.children[0].count===1)return;
  pivot.scale.x=count===1?1:.845;
  pivot.updateMatrix();
  for(const row of pivot.children){
    row.updateMatrix();
    const {elements}=offset.multiplyMatrices(pivot.matrix,row.matrix).invert();
    const [x,y,z]=elements;
    const first=(1-count)*spacing/2;
    const a=row.instanceMatrix.array;
    if(count===row.count&&a[12]===Math.fround(first*x)&&
       a[13]===Math.fround(first*y)&&a[14]===Math.fround(first*z))continue;
    row.count=count;
    for(let i=0;i<count;i++){
      const step=first+i*spacing;
      row.setMatrixAt(i,offset.makeTranslation(step*x,step*y,step*z));
    }
    row.instanceMatrix.needsUpdate=true;
    row.computeBoundingSphere();
  }
}

// Rotate around the pin at the transom, including when the lower unit
// kicks up to clear the planks on a jump.
export function trimMotor(engine,tilt,turn){
  engine.rotation.set(tilt,turn,0,'XYZ');
  engine.position.y=.434*(1-Math.cos(tilt));
  engine.position.z=2.933-.434*Math.sin(tilt);
  alignMotors(engine);
}
