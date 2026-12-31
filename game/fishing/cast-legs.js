// The existing bow trousers have two cuffs and a single waist. Prebind a
// pair of joint transforms per vertex. No extra geometry draws, and only
// the fitted angler's small lower-body mesh moves during a cast.
import {BufferAttribute,BufferGeometry,MathUtils,Matrix4,Quaternion,Sphere,Vector3} from 'three';
const {smoothstep:S}=MathUtils;
const V=(...p)=>new Vector3(...p),M=()=>new Matrix4(),Q=()=>new Quaternion();
const unit=V(1,1,1),vertical=V(0,1,0);
function part(){
  return {matrix:M(),bind:M(),origin:V(),turn:Q(),length:unit.clone()};
}
function limb(side){
  return {side,foot:part(),shin:part(),thigh:part(),waist:part()};
}
function skin(geom,left,right,shoe){
  const {position:p,normal:n}=geom.attributes,rest=p.array.slice(),norm=n.array.slice();
  // Both the folded stance and the standing origin share this mesh.
  geom.boundingSphere=new Sphere(V(0,.44,0),1.36);
  // One version change per pose feeds the sun, mirror and main view.
  // DynamicDrawUsage would upload the same trousers and boots per pass.
  const joints=[];
  for(let i=0;i<p.count;i++){
    const leg=p.getX(i)<0?left:right,y=p.getY(i);
    const {foot,shin,thigh,waist}=leg;
    const [a,b,w]=shoe?[foot,foot,0]:y<.312?[foot,shin,S(y,.161,.253)]:
      y<.609?[shin,thigh,S(y,.357,.523)]:[thigh,waist,S(y,.627,.834)];
    joints.push({a:a.matrix.elements,b:b.matrix.elements,w});
  }
  return active=>{
    if(!active){p.array.set(rest);n.array.set(norm)}
    else for(let i=0;i<p.count;i++){
      const {a,b,w}=joints[i],v=1-w,j=i*3;
      const x=rest[j],y=rest[j+1],z=rest[j+2],u=norm[j],h=norm[j+1],k=norm[j+2];
      for(let c=0;c<3;c++){
        const r=a[c]*v+b[c]*w,s=a[c+4]*v+b[c+4]*w,t=a[c+8]*v+b[c+8]*w;
        p.array[j+c]=x*r+y*s+z*t+a[c+12]*v+b[c+12]*w;
        n.array[j+c]=u*r+h*s+k*t;
      }
      const len=1/(Math.hypot(n.array[j],n.array[j+1],n.array[j+2])||1);
      n.array[j]*=len;n.array[j+1]*=len;n.array[j+2]*=len;
    }
    p.needsUpdate=n.needsUpdate=true;
  };
}

// Reuse the existing two-sole shadow texture and draw. Each half can
// now meet a different deck height, fade on toe-off and lift away.
function contacts(shade){
  const old=shade.geometry,at=shade.position.clone(),turn=shade.quaternion.clone();
  const g=new BufferGeometry(),p=new BufferAttribute(new Float32Array(24),3);
  const uv=[],o=V(),x=V(),z=V();
  for(const s of [-1,1])for(let i=0;i<4;i++){
    uv.push(.5+(s*.184+(i&1?.126:-.126))/.66,.5-(s*.112+(i&2?.205:-.205))/.68);
  }
  g.setAttribute('position',p);
  g.setAttribute('uv',new BufferAttribute(new Float32Array(uv),2));
  g.setIndex([0,2,1,1,2,3,4,6,5,5,6,7]);
  g.boundingSphere=new Sphere(V(0,.26,0),1.38);
  function patch(s,ankle,rotation,deck){
    x.set(1,0,0).applyQuaternion(rotation);
    z.set(0,0,1).applyQuaternion(rotation);
    const roll=S(z.y,.012,.62);
    o.set(0,-.1055+.045*roll,-.072-.102*roll).applyQuaternion(rotation).add(ankle);
    const width=1-S(o.y-.045*roll-deck,.004,.065);
    x.y=z.y=0;
    x.setLength(.117*width);z.setLength(.195*width*(1-.62*roll));
    for(let i=0;i<4;i++){
      const a=i&1?1:-1,b=i&2?1:-1;
      p.setXYZ((s<0?0:4)+i,o.x+a*x.x+b*z.x,deck+.003,o.z+a*x.z+b*z.z);
    }
  }
  return {
    patch,
    show(){
      shade.geometry=g;shade.visible=true;shade.quaternion.identity();shade.position.setScalar(0);p.needsUpdate=true;
    },
    reset(){
      shade.geometry=old;shade.position.copy(at);shade.quaternion.copy(turn);
    }
  };
}

export function fitStance(actor){
  const jacket=actor.getObjectByName('Angler torso'),standing=actor.getObjectByName('Standing');
  const legs=standing.getObjectByName('Working knees'),shade=standing.getObjectByName('Boot contact');
  const boots=standing.children.find(m=>m.isMesh&&m!==legs&&m!==shade);
  const contact=contacts(shade);
  const left=limb(-1),right=limb(1),limbs=[left,right];
  const jeans=skin(legs.geometry=legs.geometry.clone(),left,right,false);
  const rubber=skin(boots.geometry=boots.geometry.clone(),left,right,true);
  const u=V(),v=V(),w=V(),pos=V(),size=V(),basis=M(),orientation=Q(),q=Q(),offset=M();
  const shin=V(),ankle=V(),hip=V(),rest=Q(),seat=V(0,.84,0);
  function bone(a,b,twist){
    u.set(1,0,0).applyQuaternion(twist);v.subVectors(b,a).normalize();
    w.crossVectors(u,v).normalize();u.crossVectors(v,w).normalize();
    basis.makeBasis(u,v,w);
    return q.setFromRotationMatrix(basis);
  }
  function bind(j,start,rot){
    j.origin.copy(start);j.turn.copy(rot);
    j.bind.compose(start,rot,unit).invert();
  }
  for(const leg of limbs){
    const s=leg.side;
    ankle.set(.184*s,.1055,.112*s);
    shin.set(.168*s,.445,.112*s-.055);
    hip.set(.105*s,.84,0);
    bind(leg.foot,ankle,rest);bind(leg.shin,ankle,bone(ankle,shin,rest));
    bind(leg.thigh,shin,bone(shin,hip,rest));bind(leg.waist,seat,rest);
    leg.shin.length.y=.351/shin.distanceTo(ankle);
    leg.thigh.length.y=.407/hip.distanceTo(shin);
  }
  let active=false;
  const foot=Q(),waist=Q(),belt=V();
  function transform(j,p,rot,mix){
    size.lerpVectors(unit,j.length,mix);
    j.matrix.compose(p,rot,size).multiply(j.bind);
  }
  const root=Q(),origin=V(),world=M();
  function place(st,amount=1){
    // The playable actor can already be turned toward either rail.
    // Align the source step with the actual moulding on the game boat.
    root.setFromAxisAngle(vertical,Math.PI-actor.rotation.y);
    origin.set(0,.635,-2.39).sub(actor.position).applyAxisAngle(vertical,-actor.rotation.y);
    offset.compose(origin,root,unit);
    jacket.position.lerp(pos.copy(st.hip).applyMatrix4(offset),amount);
    jacket.quaternion.slerp(orientation.multiplyQuaternions(root,st.turn),amount);
    for(let i=0;i<3;i++)legs.morphTargetInfluences[i]*=1-amount;
    waist.multiplyQuaternions(root,st.pelvis).slerp(rest,1-amount);
    belt.copy(st.hip).applyMatrix4(offset).lerp(seat,1-amount);
    for(const leg of limbs){
      const rear=leg.side===st.side;
      const a=rear?st.rear:st.front;
      // Get the toe above the step before carrying it forward. Transfer
      // support to that foot before picking up the trailing boot.
      const raised=!rear&&st.frame<=235;
      const step=rear?S(amount,.59,1):raised?S(amount,.159,.57):S(amount,0,.58);
      ankle.copy(a.ankle).applyMatrix4(offset).lerp(leg.foot.origin,1-step);
      foot.multiplyQuaternions(root,a.rotation).slerp(rest,1-step);
      shin.copy(a.knee).applyMatrix4(offset);
      hip.copy(a.hip).applyMatrix4(offset);
      if(amount<1){
        if(raised)ankle.y=.1055+.3455*S(amount,0,.257)+.271*step*(1-step);
        else ankle.y+=.19*step*(1-step);
        hip.set(.105*leg.side,0,0).applyQuaternion(waist).add(belt);
        shin.lerp(leg.thigh.origin,1-amount);
        st.hinge(shin,hip,ankle,.407,.351);
      }
      contact.patch(leg.side,ankle,foot,raised&&step>.82?.3455:0);
      transform(leg.foot,ankle,foot,amount);
      transform(leg.shin,ankle,bone(ankle,shin,foot),amount);
      transform(leg.thigh,shin,bone(shin,hip,waist),amount);
      transform(leg.waist,belt,waist,amount);
    }
    jeans(true);rubber(true);contact.show();
    active=true;
  }
  function reset(){
    if(!active)return;
    jeans(false);rubber(false);contact.reset();
    active=false;
  }
  return {place,reset,world:()=>world.multiplyMatrices(actor.matrixWorld,offset)};
}
