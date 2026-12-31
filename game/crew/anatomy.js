import {surface,v3} from '../shapes.js';

// A continuous sweep for bent fingers and clothed limbs. Transport the
// width axis along the bend. Each ring stores x, y, z and two radii.
export function contour(parent,material,path,segments=12,width=[1,0,0],drape){
  const centers=path.map(([x,y,z])=>v3(x,y,z));
  const tangent=v3(),across=v3(...width),depth=v3(),point=v3();
  const rows=path.map(([,,,a,b=a],j)=>{
    tangent.subVectors(centers[Math.min(j+1,path.length-1)],centers[Math.max(0,j-1)]).normalize();
    if(Math.abs(tangent.dot(across))>.999){
      if(Math.abs(tangent.y)<.9)across.set(0,1,0);else across.set(1,0,0);
    }
    depth.crossVectors(tangent,across).normalize();
    across.crossVectors(depth,tangent);
    return Array.from({length:segments+1},(_,i)=>{
      const t=i*Math.PI*2/segments;
      point.copy(centers[j]).addScaledVector(across,a*Math.cos(t)).addScaledVector(depth,b*Math.sin(t));
      drape?.(point,j,t);
      return point.toArray();
    });
  });
  const shape=surface(parent,material,rows);
  const normals=shape.geometry.attributes.normal,edge=v3(),other=v3();
  // The UV seam must not split the silhouette into two lit edges.
  for(let j=0;j<rows.length;j++){
    const i=j*(segments+1);
    edge.fromBufferAttribute(normals,i).add(other.fromBufferAttribute(normals,i+segments)).normalize();
    normals.setXYZ(i,edge.x,edge.y,edge.z);
    normals.setXYZ(i+segments,edge.x,edge.y,edge.z);
  }
  return shape;
}

// Local X follows the rim or the long side of the throttle knob. Y points
// away from the hub. The grip origin stays at the center of the hardware.
// Set the final uniform hand scale before clasp so the rim fits in hand space.
export function clasp(hand,skin,wheel,sign=wheel?1:-1,rim=.178){
  const h=wheel?.015:.028,d=wheel?.015:.034;
  // Take the wrist from a straight grip into the plane of the rim.
  // The inner fingertips sit lower than the palm as the wheel curves.
  const radius=rim/hand.scale.x;
  function fit(path,segments,width){
    if(wheel)for(const p of path)p[1]+=Math.sqrt(radius*radius-p[0]*p[0])-radius;
    contour(hand,skin,path,segments,width);
  }
  fit([
    // Keep the last moving ring of the forearm under the heel of the palm.
    [-sign*.005,.007,d+.068,.016,.016],
    [-sign*.004,.009,d+.05,.035,.033],
    [0,.013,d+.03,.043,.029],
    [0,h+.002,d+.012,.046,.021],
    [0,h+.013,d*.4,.042,.012],
    [0,h+.008,.002,.035,.008]
  ],14);
  for(let i=0;i<4;i++){
    const x=sign*(i-1.48)*.021;
    const r=[.0088,.0101,.0107,.01][i];
    const length=[.91,.975,1,.965][i];
    const y=h+.009-(i===0?.002:0);
    const reach=[.2,.06,0,.11][i];
    fit([
      [x*.89,y-.008,d+.024,r*1.17],
      [x,y,d*(.62+reach),r*1.2],
      [x,y+.001,-d*(.2-reach),r*.95,r],
      [x*1.04,y-.002,-d*(.84-reach*.4),r*1.06,r*1.09],
      [x*1.02,h*.39,-d-.009,r*.96],
      [x*.98,-.006*length,-d-.009,r],
      // The throttle knob is deeper. Keep the underside of the
      // middle joint around its roundover on the way to the palm.
      ...(wheel?[]:[[x*.967,-.02*length,-d-.006,r*.94]]),
      [x*.95,-(h+.008)*length,-d*.8,r*.84],
      [x*.91,-(h+.012)*length,-d*(i===0?.6:.29),r*.69],
      [x*.89,-(h+.012)*length,-d*(i===0?.52:.19),.001]
    ],9);
  }
  // Sweep around the outside of the rim before folding the thumb back.
  fit([
    [sign*.013,.004,d+.04,.017],
    [sign*.029,.003,d+.023,.021],
    [sign*.045,-.004,d+.014,.016],
    [sign*.047,-h-.002,wheel?.022:.034,.013],
    [sign*.044,-h-.011,wheel?.009:.013,.012],
    [sign*.032,-h-.01,-.004,.012],
    [sign*.019,-h-.01,-d*.69,.01],
    [sign*.015,-h-.01,-d*.69,.001]
  ],10,[0,1,0]);
}
