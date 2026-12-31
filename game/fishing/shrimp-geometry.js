// White shrimp in the resting curl used by the cooler solver and net.
// Local -X points toward the rostrum, +Y toward the dorsal ridge.
import * as T from 'three';
import {clamp,mix} from '../math.js';
import {plates,lengths} from './shrimp-cage.js';
import {entryBend,jointBend} from './shrimp-motion.js';
import {bounds} from './shell-field.js';

const tau=Math.PI*2;
const bend=.724,arch=x=>.062-bend*(x+.026)**2;
const smooth=t=>{const x=clamp(t);return x*x*(3-2*x)};
const bell=x=>Math.exp(-x*x);
const colors=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const rgb=h=>new T.Color(h).toArray();
const plateUV=[0,.12,.455,.78,.945,1],headUV=[0,.084,.171,.237,.424,.605,.862,.971,1];

// Each batch is indexed directly. The duplicated longitude seam is welded
// in normal space only, leaving the two ends of the texture chart distinct.
function batch(){
  const pos=[],uv=[],tints=[],faces=[],seams=[];
  function vertex(pt,st,color){
    const i=pos.length/3;pos.push(...pt);uv.push(...st);tints.push(...color);return i;
  }
  function grid(n,m,point,wrap=false){
    const start=pos.length/3;
    for(let row=0;row<=m;row++){
      for(let col=0;col<=n;col++){
        const d=vertex(...point(col/n,row/m,col,row));
        if(row&&col){
          const a=d-n-2,b=a+1,c=d-1;
          faces.push(a,b,d,a,d,c);
        }
      }
      if(wrap)seams.push([start+row*(n+1),start+row*(n+1)+n]);
    }
  }
  // Close the front of the rostrum and terminal opening under the fan.
  function cap(n,front){
    const first=front?0:pos.length/3-n-1;
    const center=[0,0,0];
    for(let i=0;i<n;i++)for(let j=0;j<3;j++)center[j]+=pos[(first+i)*3+j]/n;
    const middle=vertex(center,[uv[2*first],.33],[.74,.67,.55]);
    for(let i=first;i<first+n;i++){
      if(front)faces.push(middle,i+1,i);
      else faces.push(middle,i,i+1);
    }
  }
  function eye(n,m,point,flip){
    const top=vertex(...point(0,0));
    for(let j=1;j<m;j++)for(let i=0;i<n;i++)vertex(...point(i/n,j/m));
    const bot=vertex(...point(0,1));
    const tri=(a,b,c)=>flip?faces.push(a,c,b):faces.push(a,b,c);
    for(let i=0;i<n;i++){
      const a=top+1+i,b=top+1+(i+1)%n;
      tri(top,b,a);
      for(let j=0;j<m-2;j++){
        const l=a+n*j,r=b+n*j;
        tri(l,r,r+n);tri(l,r+n,l+n);
      }
      tri(a+n*(m-2),b+n*(m-2),bot);
    }
  }
  function finish(name){
    const g=new T.BufferGeometry();g.name=name;
    for(const [key,array,n] of [['position',pos,3],['uv',uv,2],['color',tints,3]])
      g.setAttribute(key,new T.Float32BufferAttribute(array,n));
    g.setIndex(faces);g.computeVertexNormals();
    const normal=g.attributes.normal,a=new T.Vector3(),b=new T.Vector3();
    for(const [i,j] of seams){
      a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,j)).normalize();
      for(const v of [i,j])normal.setXYZ(v,a.x,a.y,a.z);
    }
    g.computeBoundingBox();g.computeBoundingSphere();
    return g;
  }
  return {grid,cap,eye,finish};
}

// Bind just the close-up animal. Never deform the cached geometry used
// by the net, cooler or more distant swimmers. Hinge coordinates follow
// the plate origins below. Start every pose from the resting arch.
export function rigTail([shell,fins]){
  const parts=[shell,fins].map(part=>{
    const source=part.geometry;
    part.geometry=source.clone();
    const {position,normal}=part.geometry.attributes;
    return {rest:source.attributes,position,normal};
  });
  let origin=1.1,resting=true;
  const joints=lengths.map(length=>{
    const x=-.472+.243*origin;
    origin+=length;
    return {x,y:arch(x),c:1,s:0};
  });
  return (t,fan,entry=-1)=>{
    const still=t<=.08||t>=.45&&entry<=-.04;
    if(still&&resting)return;
    resting=still;
    for(const [i,j] of joints.entries()){
      // The catch already has more resting curl than the atlas specimen.
      const angle=.68*(jointBend(t,i)+entryBend(entry,i));
      j.c=Math.cos(angle);j.s=Math.sin(angle);
    }
    for(const {rest,position,normal} of parts){
      for(let i=0;i<position.count;i++){
        const along=rest.position.getX(i);
        if(along<joints[0].x)continue;
        let x=along,y=rest.position.getY(i),nx=rest.normal.getX(i),ny=rest.normal.getY(i);
        for(let k=joints.length-1;k>=0;k--){
          const j=joints[k];
          if(along<j.x)continue;
          const dx=x-j.x,dy=y-j.y,old=nx;
          x=j.x+j.c*dx-j.s*dy;y=j.y+j.s*dx+j.c*dy;
          nx=j.c*old-j.s*ny;ny=j.s*old+j.c*ny;
        }
        const spread=1+.42*fan*smooth((along-.369)/.15);
        position.setXYZ(i,x,y,rest.position.getZ(i)*spread);
        normal.setXYZ(i,nx,ny,rest.normal.getZ(i)/spread);
      }
      position.needsUpdate=normal.needsUpdate=true;
    }
  };
}

export function shrimpGeometry(small,long=true){
  const shell=batch(),legs=batch(),eyes=batch();
  const white=[1,1,1],shade=rgb(0xc2b294),bronze=rgb(0xc27b4b),pearl=rgb(0xb4b8a6);
  const feeler=rgb(0x541d1b),cream=rgb(0xc9b88f),rose=rgb(0x8c4a3a);
  function at(x,y,z){
    const slope=-2*bend*(x+.026),d=y/Math.hypot(1,slope);
    return [x-slope*d,arch(x)+d,z];
  }
  // The back runs on in one straight line over the eyes. Lift the front of
  // the head up to it and draw the throat up behind, so the head is a wedge.
  const ridge=x=>.108+.1*(x+.33);
  const lift=[[.088,.078],[.078,.04],[.064,.02],[.05,.008],[.02,0]];
  // Young (1959, figs. 1 and 2) draws an adult about .13 of its length across
  // and .14 deep. That also gives the weight measured at each length.
  const bodyDepth=.257,bodyWidth=.302;
  // Keep the same plate boundaries and texture islands in both meshes.
  // Simplify only the intermediate rings and angular samples in the net.
  const angles=small?[0,2,3,4,6,8,9,10,12]:Array.from({length:13},(_,i)=>i);
  let origin=0;
  for(let j=0;j<plates.length;j++){
    if(j)origin+=j===1?1.1:lengths[j-2];
    const plate=plates[j],rows=small?(j?[0,2,4,5]:[0,2,4,6,7,8]):plate.map((_,i)=>i);
    shell.grid(angles.length-1,rows.length-1,(u,v,col,row)=>{
      const a=angles[col],ring=rows[row],f=Math.min(a,12-a);
      const [px,py,pz]=plate[ring][f].map(n=>n/4000);
      const x=-.472+.243*(origin+px),y=(py+(j?0:.074))*bodyDepth;
      const z=(a>6?-1:1)*pz*bodyWidth;
      const t=(j?plateUV:headUV)[ring];
      const s=(bounds[j]+1+(bounds[j+1]-bounds[j]-2)*t)/bounds.at(-1);
      const k=(j&&row===0)?.74:1;
      const pt=at(x,y,z);
      if(!j&&ring<lift.length)pt[1]+=mix(...lift[ring],smooth(f/6));
      return [pt,[s,a/12],k===1?white:[k,k,k]];
    },true);
  }
  shell.cap(angles.length-1,false);
  shell.cap(angles.length-1,true);

  // Parallel transport prevents triangular feelers from corkscrewing in a loop.
  function tube(path,radii,c1,c2=c1,sides=3){
    const pts=path.map(p=>new T.Vector3(...p));
    // Carry the radial axis through the shortest rotation between tangents.
    // Crossing a tangent with its own binormal would flip the next ring.
    const turn=new T.Quaternion();
    let previous,radial;
    const frames=pts.map((p,i)=>{
      const axis=pts[Math.min(i+1,pts.length-1)].clone().sub(pts[Math.max(i-1,0)]).normalize();
      if(previous){
        radial=radial.clone().applyQuaternion(turn.setFromUnitVectors(previous,axis));
      }else{
        const up=Math.abs(axis.z)>.93?new T.Vector3(0,1,0):new T.Vector3(0,0,1);
        radial=axis.clone().cross(up).normalize();
      }
      previous=axis;
      return [radial,axis.clone().cross(radial)];
    });
    legs.grid(sides,path.length-1,(u,v,col,i)=>{
      const [a,b]=frames[i],r=radii[i];
      return [pts[i].clone().addScaledVector(a,Math.cos(tau*u)*r)
        .addScaledVector(b,Math.sin(tau*u)*r).toArray(),[.06,v],colors(c1,c2,v)];
    },true);
  }
  function antenna(path,size,steps){
    const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)));
    const points=curve.getPoints(steps).map(p=>p.toArray());
    tube(points,points.map((_,i)=>size*(1-.83*i/steps)),feeler,feeler);
  }
  // The rostrum is a thin blade that grows out of the back halfway along the
  // head. Its teeth lean forward, then it runs out to a bare point.
  const spine=arch(-.462),notch=rgb(0x4d4031),clear=rgb(0x8b9284),scale=rgb(0xa3a493);
  const crest=small?[[-.29,-.004],[-.4,.006],[-.53,.004],[-.69,0]]:[[-.29,-.004]];
  if(!small){
    for(let k=0;k<6;k++){
      const x=-.335-.047*k;
      crest.push([x,.0075-.0005*k],[x-.008,-.001]);
    }
    crest.push([-.69,0]);
  }
  legs.grid(4,crest.length-1,(u,v,col,i)=>{
    const [x,up]=crest[i],thin=clamp((x+.692)/.2),top=ridge(x)+up;
    const deep=.004+.046*thin**.8,wide=.0008+.0095*thin;
    const [y,z]=[[top-deep,0],[top-deep*.55,wide],[top,0],[top-deep*.55,-wide],[top-deep,0]][col];
    return [[x,y,z],[.06,v],col===2&&up<.003&&i<crest.length-1?notch:clear];
  },true);
  for(const side of [-1,1]){
    // Smoky olive, never black. Paler underneath, and cream at the stalk.
    const lens=rgb(0x4d4634),haze=rgb(0x776c52),stalk=rgb(0xbfb393);
    const eye=[-.463,.034,side*.066];
    tube([[-.43,.03,side*.034],eye],[.024,.017],clear,scale,5);
    eyes.eye(small?6:9,small?4:6,(u,v)=>{
      const r=.03*Math.sin(v*Math.PI),a=tau*u;
      const color=colors(colors(lens,haze,.5-.5*Math.sin(a)),stalk,.85*smooth((v-.5)*3));
      return [[eye[0]+r*Math.cos(a),eye[1]+r*Math.sin(a),eye[2]+side*.027*Math.cos(v*Math.PI)],[u,v],color];
    },side===1);
    const start=[-.505,-.022,side*.03];
    // One feeler trails under the legs and the other along the back.
    const under=[[-.596,spine-.024,side*.083],[-.716,spine-.124,side*.145],
      [-.558,-.295,side*.191],[-.265,-.306,side*.175],[.107,-.238,side*.146],[.41,-.291,side*.09]];
    const over=[[-.62,spine+.031,side*.083],[-.708,spine+.13,side*.16],
      [-.51,.154,side*.215],[-.16,.189,side*.221],[.21,.172,side*.196],[.5,.03,side*.11]];
    if(long)antenna([start,...side>0?over:under],.0052,small?9:18);
    antenna([[-.52,.022,side*.018],[-.6,.028,side*.03],[-.655,.022,side*.05],
      [-.705,.004+.012*side,side*.1]],.0034,small?3:6);
    // A clear scale on each side carries the head forward under the blade.
    legs.grid(2,small?2:4,(u,t)=>{
      const across=(u-.5)*(.046*Math.sin(Math.PI*(.24+.76*t))**.8+.0015);
      const belly=.009*(1-4*(u-.5)**2)*(1-t);
      return [[mix(-.468,-.642,t),mix(.006,.03,t)+across*.87,side*(mix(.036,.043,t)-across*.42+belly)],
        [.06,t],colors(clear,scale,t)];
    });
    for(let i=0;i<5;i++){
      const x=-.402+i*.037,r=i/4;
      // All ten walking legs hang from the front third. Limp ones stick to
      // their neighbors, so each side ends in one tuft ahead and one behind.
      const ahead=i<(side>0?3:2),stray=Math.sin(i*2.4+side*1.7),lie=Math.sin(i*4.1+side);
      const lean=ahead?-.55:.8,elbow=ahead?1.15:.75;
      const go=(from,reach,turn,z)=>[from[0]+reach*Math.sin(turn),from[1]-reach*Math.cos(turn),side*z];
      const hip=at(x,-.05,side*.034),wide=ahead?.055:.085;
      const knee=go(hip,.064+.008*lie,lean*.45+.12*stray,wide);
      const shin=go(knee,.07+.012*stray,lean+.16*lie,wide+.02+.016*stray);
      const wrist=go(shin,.055,lean+elbow*.55+.2*stray,wide+.03+.02*lie);
      const leg=[hip,knee,shin,wrist,go(wrist,.056+.014*lie,lean+elbow+.34*stray,wide+.022+.034*stray)];
      tube(small?[leg[0],leg[2],leg[4]]:leg,small?[.009,.006,.001]:[.0095,.0074,.006,.004,.00078],shade,cream);
      if(!small&&i<3){
        const [a,b,c]=leg[3];tube([leg[2],[a+.006,b,c+.01*side],[a+.015,b-.007,c+.006*side]],[.003,.002,.00036],pearl,bronze);
      }
      // Limp paddles fold back against the belly.
      // Two flattened swimming vanes below a broad basal joint.
      const sx=-.154+i*.093,depth=.075-.005*i;
      const base=at(sx,-depth,side*.034),joint=at(sx+.034,-depth-.018,side*.05);
      tube([base,joint],[.014,.0076],shade,pearl);
      const reach=.07+.018*Math.sin(i*.93+side*.35);
      for(const a of small?[1]:[-1,1]){
        legs.grid(1,small?2:3,(u,t)=>{
          const curve=Math.sin(Math.PI*t);
          const w=(.0013+(.008+.002*a)*curve)*(2*u-1);
          const paddleX=joint[0]+(reach+.012*a)*t+w-.011*curve;
          const y=joint[1]-(.024-.012*a+.012*r)*t+w*.67-.012*curve;
          const z=joint[2]+side*(a*.026*t+w*.4+.006*curve);
          return [[paddleX,y,z],[.16+.84*u,t],colors(pearl,rose,t).map(c=>c*(.55+.37*t))];
        });
      }
    }
    if(!small)for(let k=0;k<3;k++)
      tube([[-.408,-.06,side*.034],[-.44,-.135,side*.045],[-.496-.015*k,-.182+.015*k,side*.07]],[.009,.006,.0015],shade,bronze);
    // Paired uropods overlap the central telson.
    for(let k=0;k<2;k++){
      const edge=rgb(0x9fce6c),dark=rgb(0x2a1a1f),wine=rgb(0x6d3a35);
      legs.grid(small?2:4,small?4:6,(u,t)=>{
        const f=Math.sin(Math.PI*t)**.69,width=(k?.092:.07)*f+.003;
        const w=(u-.5)*width;
        const x=.369+t*(k?.156:.197)-w*(k?.54:.20)+.013*f;
        const z=side*(.010+(k?.062:.024)*t+w-.014*f);
        const y=arch(.366)-(.121+.042*k+.007*side)*t+.016*f+.009*k
          +.010*f*Math.sin(u*Math.PI)-w*(k?.5:.28);
        const boundary=Math.abs(u-.5)*2;
        // Clear at the root, wine then nearly black, with a thin green hem.
        const core=colors(colors(pearl,wine,smooth(t*1.9)),dark,smooth((t-.42)*2.6));
        const color=colors(core,edge,Math.max(boundary**7*smooth((t-.3)*2),bell((t-1)/.06))*.85);
        return [[x,y,z],[.16+.84*u,t],color];
      });
    }
  }
  tube([[.359,arch(.36),0],[.473,arch(.36)-.06,0],[.563,arch(.36)-.126,0]],[.028,.014,.001],pearl,bronze,5);
  return [shell.finish('Carapace and six pleomeres'),legs.finish('Legs, antennae and tail'),eyes.finish('Stalked eyes')];
}
