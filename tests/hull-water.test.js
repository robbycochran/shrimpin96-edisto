import test from 'node:test';
import assert from 'node:assert/strict';
import {boats} from '../game/boats.js';
import {Boat} from '../game/drive.js';
import {moulds} from '../game/hull.js';
import {peerPoses} from '../game/crew/peer-poses.js';
import {motion} from '../game/swell.js';

const far=()=>600,deep=()=>50;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} vs ${b}`);

// At the origin in a calm sea the only water comes from this test wake.
function slope(model){
  const points=[];
  const b={x:0,z:0,yaw:0,model,speed:12,rollers:{near:[{}],height(x,z){
    points.push([x,z]);
    return .05*x-.1*z;
  }}};
  motion(b,0,600,0);
  points.length=0;
  motion(b,1/60,600,1/60);
  return {points,pitch:b.floatState.nose,heel:b.floatState.bank};
}

test('the probes follow the mould and motor while a steady slope keeps the same angles',()=>{
  const original=slope('190');
  for(const [id,boat] of Object.entries(boats)){
    const {stations}=moulds[boat.hull];
    const {points,pitch,heel}=slope(id);
    const [bow,stern,keel,left,right,leg]=points;
    assert.equal(points.length,6);
    close(bow[1]/stations.at(-1)[0],2.21/3.01);
    close(stern[1]/stations[0][0],2.33/2.84);
    close(right[0]/Math.max(...stations.map(row=>row[1])),1.03/1.192);
    close(left[0],-right[0]);
    close(leg[1],3.04-boat.aft);
    assert.deepEqual(keel,[0,0]);
    close(pitch,original.pitch);
    close(heel,original.heel);
  }
  assert.deepEqual(slope('17r'),slope('17'));
  for(const id of [undefined,'unknown','constructor'])assert.deepEqual(slope(id),original);
});

function course(model,hz){
  const b=new Boat(far,{x:6045,z:6400,yaw:2.62});
  b.rigUp({model});
  b.trim=.5;b.plow=0;
  const n=10*hz;
  let heave=0,pitch=0,roll=0,vent=0;
  for(let i=1;i<=n;i++){
    // Hold the water track constant even when a slam would shed speed.
    b.speed=12;b.x+=12/hz*Math.sin(b.yaw);b.z-=12/hz*Math.cos(b.yaw);
    motion(b,i/hz,600,1/hz,.65,null,far,deep);
    heave+=b.swell**2;pitch+=b.surge**2;roll+=b.bank**2;vent+=b.vent;
  }
  return [Math.sqrt(heave/n),Math.sqrt(pitch/n),Math.sqrt(roll/n),vent/n];
}

test('the same short chop separates the hulls at phone and desktop rates',()=>{
  const baseline=[.803452,.220777,.078820,.276343];
  course('190',60).forEach((v,i)=>assert.ok(Math.abs(v-baseline[i])<1e-6));
  for(const hz of [12,30,60,120]){
    const small=course('17',hz),large=course('19',hz),original=course('190',hz);
    assert.ok(small[1]>original[1]&&original[1]>large[1]);
    for(const run of [small,large,original])
      run.forEach((v,i)=>assert.ok(Math.abs(v/baseline[i]-1)<.05));
  }
});

test('a fleet seat uses the latest reported hull, including legacy packets',()=>{
  const pos={x:6045,z:6400,yaw:2.62};
  const peer={...pos,received:0,target:{...pos,age:0,speed:0}};
  const poses=peerPoses(new Map([[1,peer]]),{x:6040,z:6400},{depthAt:deep,weather:{sea:.65}},far);
  for(const model of [...Object.keys(boats),undefined]){
    peer.target.model=model;
    poses.advance(2,1/60,0);
    const local={...pos,model};
    motion(local,2,600,0,.65,null,null,deep);
    for(const key of ['swell','surge','bank'])close(peer[key],local[key]);
  }
});
