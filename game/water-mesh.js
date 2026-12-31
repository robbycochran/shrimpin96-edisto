import * as T from 'three';
import {waterRadius} from './swell.js';

const half=116,side=half*2;
const quadrant=6*half*half;
const wing=6*half*(half-1)/2;
const sector=Math.PI/4,guard=.0001;

// The grid is centered under the eye. Its X and Z spacing use the same
// odd, increasing function, so the axes and both diagonals still divide
// the displaced grid into 45° wedges. Waves only change Y.
//
// Store each quadrant as [first wing, diagonal cells, second wing]. Both
// wings need the diagonal cells, but a single draw never repeats them.
// Repeat the first half-circle in the index buffer so a view crossing
// the seam can still use one draw without uploading any new indices.
function sectors(){
  const index=new Uint16Array(6*quadrant),next=[];
  for(let q=0;q<4;q++){
    const first=q*quadrant;
    next.push(first,first+wing,first+quadrant-wing);
  }
  for(let z=-half;z<half;z++)for(let x=-half;x<half;x++){
    const q=z<0?(x<0?2:3):(x<0?1:0);
    const a=x<0?-x-1:x,b=z<0?-z-1:z;
    const delta=q%2?b-a:a-b;
    const bin=q*3+(delta>0?0:delta===0?1:2);
    // Same winding and diagonal as PlaneGeometry, written in final order.
    const i=(z+half)*(side+1)+x+half,j=i+side+1;
    const at=next[bin];
    index[at]=i;index[at+1]=j;index[at+2]=i+1;
    index[at+3]=j;index[at+4]=j+1;index[at+5]=i+1;
    next[bin]+=6;
  }
  index.copyWithin(4*quadrant,0,2*quadrant);
  return new T.BufferAttribute(index,1);
}

// Project all four corner rays onto the horizontal plane. A tilted camera
// can see wider than its horizontal FOV. Include every wedge between
// the two outside rays, including when looking across the angle seam.
function pointAtView(renderer,scene,camera,geometry){
  const view=camera.matrixWorld.elements,origin=this.matrixWorld.elements;
  const dx=-view[8],dz=-view[10];
  if(!camera.isPerspectiveCamera||origin[12]!==view[12]||origin[14]!==view[14]||
      dx*dx+dz*dz<1e-8){
    geometry.setDrawRange(0,4*quadrant);
    return;
  }
  const m=camera.projectionMatrix.elements;
  let left=0,right=0;
  for(let i=0;i<4;i++){
    const x=((i&1?1:-1)+m[8])/m[0],y=((i&2?1:-1)+m[9])/m[5];
    const rx=dx+view[0]*x+view[4]*y,rz=dz+view[2]*x+view[6]*y;
    const angle=Math.atan2(dx*rz-dz*rx,dx*rx+dz*rz);
    left=Math.min(left,angle);
    right=Math.max(right,angle);
  }
  // A vertical ray inside the viewport needs the entire surface.
  if(!(right-left<Math.PI-2*guard)){
    geometry.setDrawRange(0,4*quadrant);
    return;
  }
  const heading=Math.atan2(dz,dx);
  const low=Math.floor((heading+left-guard)/sector);
  const high=Math.floor((heading+right+guard)/sector);
  const first=(low+8)%8,last=first+high-low;
  const start=(first>>1)*quadrant+(first%2?wing:0);
  const end=((last>>1)+1)*quadrant-(last%2?0:wing);
  geometry.setDrawRange(start,end-start);
}

export function waterMesh(material){
  // Both shaders derive the surface normal and texture coordinates in
  // world space. Only the warped positions need to live on the mesh.
  const geometry=new T.BufferGeometry();
  const axis=new Float32Array(side+1);
  for(let i=0;i<=side;i++)axis[i]=waterRadius(Math.fround(i*(2/side)-1));
  const positions=new Float32Array(3*axis.length*axis.length);
  let at=0;
  for(let z=0;z<=side;z++)for(let x=0;x<=side;x++){
    positions[at]=axis[x];positions[at+2]=axis[z];
    at+=3;
  }
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setIndex(sectors());
  geometry.setDrawRange(0,4*quadrant);
  const water=new T.Mesh(geometry,material);
  water.frustumCulled=false;
  water.onBeforeRender=pointAtView;
  return water;
}
