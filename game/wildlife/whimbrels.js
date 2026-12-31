// The Deveaux Bank roost shares the pelican flight shader.
// Each flight of 125 keeps its IDs and one curve, with per-bird shear,
// height, spacing and turn lag. No neighbor lookup or recorded frames.
import * as T from 'three';
import {clamp,randomSeed} from '../math.js';
import {minOffset,maxOffset} from '../channel.js';
import {bankAt} from '../bank.js';
import {distanceFade} from '../finishes.js';
import {MAIN_DETAIL} from '../mirror.js';
import {flightMaterial} from './pelicans.js';
import {roost} from '../sites.js';

const flights=160,size=125,count=flights*size;
const tideSteps=96,center=Math.floor(size/2),west=-237,spacing=2.6;
const {cos,sin,PI}=Math;

// Body points down -Z, wing hinge units match the shared flight shader.
function shape(air){
  const geo=new T.BufferGeometry();
  const vertices=[
    0,.21,-.28, 0,-.14,-.16, 0,.02,.57, -.17,.04,.02, .17,.04,.02,
    0,.29,-.44, 0,.19,-.72, 0,.23,-.43
  ];
  const palette=[0x88745e,0xe7d7bb,0x463b34,0x8e785c,0x604e3c,0xc2a883,0x201e1a,0x44352c];
  const triangles=[0,1,3,0,4,1,0,3,2,0,2,4,1,2,3,1,4,2,0,5,7,0,7,1,5,6,7];
  for(const s of [-1,1]){
    const k=vertices.length/3,shoulder=s<0?3:4;
    if(air){
      vertices.push(.66*s,.13,-.14,.72*s,.12,.23,1.23*s,.03,.12);
      palette.push(0x8d785f,0x674f40,0x2e2926);
      triangles.push(0,k,shoulder,shoulder,k,k+1,shoulder,k+1,2,k,k+2,k+1);
    }else{
      vertices.push(.07*s,-.42,.07,.12*s,-.12,0);
      palette.push(0x493c31,0x43372d);
      triangles.push(1,k,k+1);
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(palette.flatMap(c=>new T.Color(c).toArray()),3));
  geo.setIndex(triangles);
  return geo;
}

// Sample the upper foreshore once every 2.6 m. Follow its curve around
// the spit. Keep a cross-section for each row so tide changes never
// require per-bird terrain queries. Positive land offsets expose sand.
function beach(basin){
  const row=[];
  for(let i=0;i<=flights;i++){
    const x=roost.x+west+spacing*i;
    let z=roost.z+30;
    while(z>roost.z-65&&bankAt(basin,x,z).y<.77)z-=1;
    const heights=[];
    for(let j=-12;j<=12;j++)heights.push(bankAt(basin,x,z-j).y);
    row.push({z:z-roost.z,heights});
  }
  return row;
}

// Let the leading rows spread farther down the beach on the ebb.
// Use a small tide key so a drifting water level rarely touches this buffer.
function settle(rows,home,slots,exposed){
  for(let i=0,j=0;i<count;i++,j+=8){
    const u=slots[i*2],lane=slots[i*2+1],col=Math.floor(u),t=u-col;
    const d=lane-exposed*(12-.29*lane),base=Math.floor(d),k=base+12,f=d-base;
    const a=rows[col],b=rows[col+1];
    const h=a.heights[k]*(1-f)+a.heights[k+1]*f;
    const l=b.heights[k]*(1-f)+b.heights[k+1]*f;
    home[j+1]=h+(l-h)*t;
    home[j+2]=a.z+(b.z-a.z)*t-d;
  }
}

function place(m,j,x,y,z,c,s,scale,spread){
  // A yaw and a uniform scale apart from the folded/flying span.
  // Other entries have the identity values from InstancedMesh.
  m[j]=scale*c*spread;
  m[j+2]=-scale*s*spread;
  m[j+5]=scale;
  m[j+8]=scale*s;
  m[j+10]=scale*c;
  m[j+12]=x;
  m[j+13]=y;
  m[j+14]=z;
}

export function whimbrels(scene,basin){
  const g=new T.Group(),clock={value:0},rand=randomSeed(17519);
  g.name='Whimbrels on Deveaux Bank';
  g.position.set(roost.x,0,roost.z);
  const air=new T.InstancedMesh(shape(true),flightMaterial(clock),count);
  const rest=new T.InstancedMesh(shape(false),new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}),count);
  for(const mesh of [air,rest]){
    mesh.frustumCulled=false;
    mesh.layers.set(MAIN_DETAIL);
    g.add(mesh);
  }
  scene.add(distanceFade(g,750,1020));
  // The flight index determines which of the 160 ribbons takes off.
  // Offset alternate rows and keep one bird per slot on the dry sand.
  const rows=beach(basin),home=new Float32Array(count*8),slots=new Float32Array(count*2);
  for(let i=0;i<count;i++){
    const col=Math.floor(i/25),lane=i%25;
    const u=(col+.37+.23*(lane%2)+.22*sin(2.1*lane+col*.13))/5;
    slots[i*2]=u;
    slots[i*2+1]=.3+.44*lane+.17*rand();
    const j=i*8;
    home[j]=west+spacing*u+.12*(rand()-.5);
    home[j+3]=.33+.065*rand();
    home[j+4]=rand()*2-1;
    home[j+5]=rand()*2-1;
    const angle=.7+rand()*1.7;
    home[j+6]=cos(angle);
    home[j+7]=sin(angle);
  }
  const groups=Array.from({length:flights},(_,i)=>{
    const phase=i*2.39996;
    return {phase,start:i*.26+5*rand()+(i%3===0?32:0),period:91+8*sin(phase),
      alarm:-Infinity,span:0,bend:0,run:0,armed:true,escape:15+2.8*cos(phase),slot:-1,
      duration:22+6*rand(),wide:42+16*cos(phase*1.61),
      reach:36+14*sin(phase*.72),high:9+5.8*sin(phase*.61)};
  });
  // Track the same bird through lift, flight and rest. Do not retarget
  // the camcorder when another group moves between it and the shore.
  const subject=new T.Object3D(),follow=82,lead=8*(follow*size+center);
  subject.name='Whimbrel flight';
  subject.userData={focus:[0,0,0],height:4.6,span:13,cameraPriority:1};
  // Keep the rest buffer packed. On takeoff only the vacated block
  // needs a replacement. Flying groups are packed anew on each draw.
  const parked=new Int16Array(flights);
  let resting=0,last=-Infinity,checkAt=-Infinity,shore=-1,waveReady=true;
  function park(i,slot,all){
    parked[slot]=i;
    groups[i].slot=slot;
    let offset=slot*size*16;
    if(!all)rest.instanceMatrix.addUpdateRange(offset,size*16);
    for(let j=i*size*8,end=j+size*8;j<end;j+=8){
      place(rest.instanceMatrix.array,offset,home[j],home[j+1]+.42*home[j+3],home[j+2],home[j+6],home[j+7],home[j+3],1);
      offset+=16;
    }
  }
  // Sample closing speed at most ten times a second. The distances
  // are artistic controls in game metres. Wildlife thresholds are uncalibrated.
  function approach(time,boat){
    const speed=boat.speed||0,bx=boat.x-roost.x,bz=boat.z-roost.z;
    const vx=sin(boat.yaw||0)*speed,vz=-cos(boat.yaw||0)*speed;
    const range=26+1.45*Math.min(14,Math.abs(speed));
    // One fast run at the south beach can carry an alarm beyond the
    // boat's own reach. Use the component perpendicular to the beach.
    const near=clamp(Math.floor((bx-west)/spacing),0,flights-1);
    const j0=(near*size+center)*8;
    const depth=bz-home[j0+2],offset=bx-home[j0];
    const distance2=depth*depth+offset*offset;
    if(distance2>115*115)waveReady=true;
    const inward=Math.min(14,-vz);
    let radius=0;
    if(waveReady&&depth>0&&inward>8&&distance2<(range+2.85*inward)**2){
      radius=Math.min(196,90+22*(inward-8));
      waveReady=false;
    }
    for(let i=0;i<flights;i++){
      const group=groups[i];
      const j=(i*size+center)*8,rx=home[j]-bx,rz=home[j+2]-bz,d2=rx*rx+rz*rz;
      if(d2>115*115)group.armed=true;
      if(!group.armed||Math.abs(speed)<=.6||time<group.alarm+group.escape)continue;
      const wave=Math.abs(rx)<radius;
      if(!wave){
        if(d2>115*115)continue;
        const d=Math.sqrt(d2),closing=clamp((rx*vx+rz*vz)/Math.max(1,d),0,14);
        if(closing<=.25||d>=range+2.85*closing)continue;
      }
      const age=(time+15-group.start+group.period)%group.period;
      if(age<group.duration)continue;
      group.armed=false;
      group.alarm=time+.09+.15*(1+sin(group.phase))+(wave?.032:.018)*Math.abs(rx);
      // The first groups fan inland. The outer flocks turn back across
      // the approach at different depths as the wave reaches the tips.
      if(wave){
        group.span=group.wide*.49*sin(group.phase*1.52);
        group.bend=-.62*rx;
        group.run=group.reach*(-.59+.41*sin(group.phase*2.16));
      }else{
        group.span=rx<0?-group.wide:group.wide;
        group.bend=0;
        group.run=group.reach*.62;
      }
    }
  }
  // A chart jump may skip the normal rearming distance. Keep existing
  // flights on their own clocks and let the next approach wake the roost.
  function leave(){
    waveReady=true;
    checkAt=-Infinity;
    for(const group of groups)group.armed=true;
  }
  return {g,air,rest,subject,leave,update(time,tide,night,storm,depthAt,boat,flow){
    clock.value=time*2.35;
    g.position.y=tide;
    const light=(1-.91*night)*(1-.51*storm);
    air.material.color.setScalar(.48*light);
    rest.material.color.setScalar(.69*light);
    const key=Math.round(tideSteps*clamp((tide-minOffset)/(maxOffset-minOffset)));
    const shifted=key!==shore;
    if(shifted){
      shore=key;
      settle(rows,home,slots,key/tideSteps);
    }
    // The weather system reports leeward metres per second. Bound the
    // bend in storms, and pin the ends of every arc to dry ground.
    const windX=clamp(flow?.windX||0,-8,8)*1.8,windZ=clamp(flow?.windZ||0,-8,8)*1.8;
    if(time<last){
      for(const group of groups){group.alarm=-Infinity;group.armed=true}
      checkAt=-Infinity;waveReady=true;
    }
    if(boat&&time>=checkAt){
      approach(time,boat);
      checkAt=time+.1;
    }
    last=time;
    let moving=0,alarmed=0;
    // The chart can skip draws while the simulation keeps running. Three
    // clears the ranges after upload. Keep any unconsumed block writes.
    const matrix=rest.instanceMatrix,pending=matrix.updateRanges.length;
    for(let i=0;i<flights;i++){
      const group=groups[i],{phase,start,period,duration,wide,reach,high}=group;
      const age=(time+15-start+period)%period;
      // A disturbed group finishes its own flight and skips any ambient
      // departure it missed. A stopped motor cannot keep flushing it.
      const elapsed=time-group.alarm,escape=elapsed<group.escape;
      const missed=time-age<group.alarm+group.escape+5;
      const u=escape?elapsed/group.escape:(missed?1:age/duration);
      const flying=u>=0&&u<1;
      if(flying&&escape)alarmed+=size;
      if(flying&&group.slot!==-1){
        const slot=group.slot;
        resting--;
        if(slot<resting)park(parked[resting],slot,shifted);
        group.slot=-1;
      }else if(!flying&&(group.slot===-1||shifted)){
        park(i,group.slot===-1?resting++:group.slot,shifted);
      }
      if(!flying){
        if(i===follow)subject.position.set(home[lead],home[lead+1]+.16,home[lead+2]);
        continue;
      }
      const f=u*PI,q=sin(f),arc=q*q,s=sin(2*f),c=cos(2*f);
      const span=escape?group.span:wide;
      const w=11*sin(phase)+4+windX+(escape?group.bend:0);
      const run=(escape?group.run:reach)+windZ;
      const pull=escape?-14:4,peak=escape?high+2.5:high;
      const x=span*s+w*arc,z=run*arc+pull*s;
      const dx=2*span*c+w*s,dz=run*s+2*pull*c,inv=1/Math.max(.01,Math.hypot(dx,dz));
      const y=peak*q*(1+.19*sin(phase+4*f));
      const eddy=q*sin(phase+time*.7),drift=q*cos(phase+time*.54);
      // Lag along the tangent stretches a flight into a loose line.
      // The front and rear of the line bank at different times.
      const spread=.18+.82*clamp(q*8),lag=q*(.18+.07*sin(phase));
      const dy=peak*cos(f),turn=2*(span*run-w*pull)*inv*inv*lag;
      const forwardX=-dx*inv,forwardZ=-dz*inv;
      for(let j=i*size*8,end=j+size*8;j<end;j+=8){
        const r=home[j+4],b=home[j+5];
        const shift=lag*r,heading=turn*r,length=1/Math.sqrt(1+heading*heading);
        const px=home[j]+x+dx*shift+q*b*3.6+eddy*b*3.1;
        const pz=home[j+2]+z+dz*shift+q*b*4.3+drift*r*2.7;
        const py=home[j+1]+.16+Math.max(.6*q,y+dy*shift+q*(b*1.6+r*.75)+eddy*b);
        const c0=(forwardZ+heading*forwardX)*length,s0=(forwardX-heading*forwardZ)*length;
        if(j===lead)subject.position.set(px,py,pz);
        place(air.instanceMatrix.array,16*moving++,px,py,pz,c0,s0,home[j+3]*(1+.25*clamp(q*6)),spread);
      }
    }
    subject.position.add(g.position);
    air.count=moving;
    air.visible=moving>0;
    air.instanceMatrix.clearUpdateRanges();
    if(moving){
      air.instanceMatrix.addUpdateRange(0,16*moving);
      air.instanceMatrix.needsUpdate=true;
    }
    rest.count=resting*size;
    rest.visible=resting>0;
    const changed=matrix.updateRanges.length>pending;
    if(shifted||matrix.updateRanges.length>flights){
      matrix.clearUpdateRanges();
      if(rest.count)matrix.addUpdateRange(0,16*rest.count);
    }
    if(rest.count&&(shifted||changed))matrix.needsUpdate=true;
    return alarmed;
  }};
}
