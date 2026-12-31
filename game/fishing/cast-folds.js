// A gathered cast net has two dense bunches and loose web between them.
// Parameterize the SAME surface by perimeter and depth. The hands let go of
// the whole bundle at once and the free flight opens it. The weighted edge
// peels away first only where a pose past that point is drawn on its own.
import {CylinderGeometry,InstancedMesh,Matrix4,MathUtils,MeshStandardMaterial,Object3D,Vector3} from 'three';
import {uploadRange} from '../placement.js';
const {lerp,smoothstep:S}=MathUtils;
const tau=2*Math.PI;
const tables=new Map();
function pattern(cols){
  if(tables.has(cols))return tables.get(cols);
  const bands=[];
  for(let i=0;i<cols;i++){
    const a=i*tau/cols,h=(1-Math.cos(a))*.5,t=S(h,.23,.81);
    // More of the circumference is bunched at the long end. The near
    // fold hangs from the bight. The return fold meets the pinched edge.
    const ridge=Math.sin(11*a+.34)+.42*Math.sin(17*a);
    const arc=4*t*(1-t);
    bands.push({t,arc,peak:S(h,.28,.5)*(1-S(h,.5,.74))*(i>cols/2?1:0),
      ridge,x:Math.sin(2*a)*.088+.012*ridge,z:.065*Math.sin(a)+.018*Math.cos(12*a),
      flank:Math.cos(3*a+.37),scallop:.019*Math.sin(21*a)+.009*Math.sin(9*a)});
  }
  bands.push(bands[0]);
  tables.set(cols,bands);
  return bands;
}
// How far a broad shirt stands out in front of the hips, by height and by
// share of its half width, and how that eases off at the belt and collar.
export const bellyDepth=(y,u)=>Math.min(.421,.625-.81*y)*Math.sqrt(1-u*u);
export const bellyEdge=y=>S(y,-.05,.073)*(1-S(y,.54,.62));
export const bellyShare=st=>st.broad?1-S(st.frame,106,119):0;
const point=new Vector3(),start=new Vector3(),end=new Vector3();
const front=new Vector3(),out=new Vector3(),vertical=new Vector3(),offset=new Vector3();
export function gatherWeb(st,positions,rows,cols,world,amount=1){
  const {anchor,lead,lip,side,long,short,frame,lag}=st;
  const lanes=pattern(cols),open=1-st.fold;
  const cast=S(frame,48,106),off=S(frame,61,97),arcHeight=1-S(frame,51,129);
  const reach=S(frame,56,119);
  const dir=-side;
  const wrap=bellyShare(st);
  if(wrap){
    front.set(0,0,-1).applyQuaternion(st.turn);
    out.set(1,0,0).applyQuaternion(st.turn);
    vertical.set(0,1,0).applyQuaternion(st.turn);
  }
  for(let i=0;i<=cols;i++){
    const {t,peak,arc,ridge,x,z,scallop,flank}=lanes[i];
    const pinch=st.pinch*peak;
    start.lerpVectors(anchor,lead,t*(1-.86*off));
    start.y-=arc*(.171+.021*ridge)*(1-off);
    start.z-=arc*.096*(1-off);
    start.lerp(lip,pinch);
    // The short bundle clears the turn first. Long and short ends were
    // tracked separately and carry their own inertia through the cast.
    end.lerpVectors(long,short,t);
    end.y-=arc*(.113+.107*flank)*arcHeight;
    end.y=Math.max(.059,end.y+scallop+.019*ridge*arc);
    end.z+=arc*(.048*flank-.047+.096*cast);
    end.x+=dir*arc*(.065*flank+.061*lag);
    for(let r=0;r<=rows;r++){
      const v=r/rows,k=r*(cols+1)+i;
      const slack=4*v*(1-v),bunch=(.23+.8*v*v+.18*slack)*(1-pinch*(1-v));
      const mix=amount*(1-S(open,.22*(1-v),1-.27*v));
      if(mix<=0)continue;
      point.lerpVectors(start,end,v);
      point.x+=dir*(x*bunch*(1-.36*reach)+(.085*lag+.017*ridge)*slack);
      point.y+=.016*slack*ridge-.054*arc*cast*slack;
      point.z+=z*bunch-slack*((.056+.092*pinch+.021*flank)*(1-reach)-.06*reach);
      // Slide the loaded folds over the broad jersey, including the
      // returning edge when the boat rolls into the net.
      if(wrap){
        offset.subVectors(point,st.hip);
        const y=offset.dot(vertical),u=offset.dot(out)/.309;
        if(y>-.05&&y<.62&&Math.abs(u)<1){
          const raise=bellyDepth(y,u)-offset.dot(front);
          if(raise>0)point.addScaledVector(front,raise*wrap*bellyEdge(y));
        }
      }
      if(world)point.applyMatrix4(world);
      if(mix===1)positions.setXYZ(k,point.x,point.y,point.z);
      else positions.setXYZ(k,lerp(positions.getX(k),point.x,mix),lerp(positions.getY(k),point.y,mix),lerp(positions.getZ(k),point.z,mix));
    }
  }
}

// One instanced draw for the wet perimeter, crimped leads and the two
// slack sections below the gathers. Coordinates are in the web's space.
export function weightedCord(scene,rows,cols){
  const line=new InstancedMesh(new CylinderGeometry(.87,1,1,6),
    new MeshStandardMaterial({color:0x25303a,metalness:.38,roughness:.43}),cols*3+96);
  line.name='Gathered leads';line.userData.early=true;
  line.frustumCulled=false;line.visible=false;
  scene.add(line);
  const a=new Vector3(),b=a.clone(),h=a.clone(),l=a.clone(),prev=a.clone(),p=a.clone(),dir=a.clone();
  const y=new Vector3(0,1,0),obj=new Object3D(),local=new Matrix4();
  let count=0;
  function span(u,v,r,lead=0){
    dir.subVectors(v,u);
    const size=dir.length();
    if(size<.0002)return;
    obj.position.lerpVectors(u,v,.5);
    obj.scale.set(r,lead||size+.001,r);
    obj.quaternion.setFromUnitVectors(y,dir.normalize());
    obj.updateMatrix();line.setMatrixAt(count++,obj.matrix);
  }
  const update=(attr,st,amount=1,world)=>{
    const mix=st?st.fold*amount:0;
    line.visible=mix>.005;
    if(!line.visible)return;
    count=0;
    if(world)local.copy(world).invert();
    const rim=rows*(cols+1),bands=pattern(cols);
    for(let i=0;i<cols;i++){
      a.fromBufferAttribute(attr,rim+i);b.fromBufferAttribute(attr,rim+i+1);
      span(a,b,.0038*mix);
      const k=bands[i];
      if(k.arc<.22){
        p.lerpVectors(a,b,.42);
        p.y-=.018+.009*k.ridge;
        span(a,p,.003*mix);span(p,b,.011*mix,.021*mix);
      }
    }
    // The two lengths of lead line hanging in the bow view are almost
    // bare. Keep the dark catenaries separate from the light diamond web.
    for(let j=0;j<2;j++){
      h.fromBufferAttribute(attr,rim+cols/2+(j?2:-2));
      l.fromBufferAttribute(attr,rim+(j?2:cols-2));
      prev.copy(h);
      if(world){h.applyMatrix4(local);l.applyMatrix4(local)}
      const swing=1-S(st.frame,64,145),fall=1-S(st.frame,101,170);
      for(let i=1;i<=22;i++){
        const t=i/22;
        p.lerpVectors(h,l,t);
        const arc=4*t*(1-t);
        p.y-=arc*((j?.112:.184)*swing+.029*fall)+.0042*(i%2);
        p.y=Math.max(.025,p.y);
        p.z+=arc*(j?.069:-.084)*fall;
        p.x-=st.side*arc*(j?.044:-.074)*fall;
        if(world)p.applyMatrix4(world);
        span(prev,p,.0034*mix);
        if(i%2)span(prev,p,.0091*mix,.019*mix);
        prev.copy(p);
      }
    }
    line.count=count;
    uploadRange(line.instanceMatrix,count);
  };
  update.mesh=line;
  return update;
}
