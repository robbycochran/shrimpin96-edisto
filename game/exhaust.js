import * as T from 'three';
import {clamp,randomSeed} from './math.js';

// Drop puffs at the relief port in world space. A throttle blip produces
// a blue haze. Boost fires a dark burst, then trails lighter soot. All
// engines share one bounded draw and leave the plume behind on turns.
export function exhaust(scene,particles){
  const Attribute=particles?.Attribute??T.BufferAttribute;
  const n=320,pos=new Attribute(new Float32Array(3*n),3);
  const life=new Attribute(new Float32Array(n),1);
  const soot=new Attribute(new Float32Array(n),1);
  const phase=new Attribute(new Float32Array(n),1);
  const geo=new T.BufferGeometry(),rand=randomSeed(389);
  for(let i=0;i<n;i++)phase.setX(i,rand()*19);
  geo.setAttribute('position',pos);geo.setAttribute('life',life);
  geo.setAttribute('soot',soot);geo.setAttribute('phase',phase);
  const velocity=new Float32Array(3*n);
  const height={value:720},size=new T.Vector2();
  const haze=particles.exhaust(pos,life,soot,phase,height);
  haze.onBeforeRender=renderer=>{height.value=renderer.getDrawingBufferSize(size).y};
  haze.frustumCulled=false;scene.add(haze);
  let previous=0,pulse=0,cursor=0,budget=0,cold=true,firstPuff=haze.isPoints;
  return {
    prepare(stage){stage(haze)},
    reset(){life.array.fill(0);pulse=previous=budget=0;haze.visible=false},
    update(b,dt,trolling,flow){
      const rpm=trolling?0:Math.abs(b.throttle);
      pulse=clamp(pulse*Math.exp(-dt*3.6)+1.7*Math.max(rpm-previous,0));
      previous=rpm;
      const count=b.engines||1,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
      const jet=trolling?0:Math.max(b.jet,b.foulSmoke||0);
      const speed=Math.abs(b.speed);
      const ink=jet*(.49+.43*Math.max(0,b.kick*2)+.09*rand());
      const density=jet*(26+speed*4.8)/(1+.36*(count-1));
      const added=dt*(52*pulse*(1-.7*clamp(speed/10))+density);
      budget+=added;
      while(budget>=1){
        budget--;
        // Distribute particles along the transom path even at low fps.
        const aft=3.44-(b.aft||0)+(b.speed>0?b.speed*dt*budget/added:0);
        for(let j=0;j<count;j++){
          const k=cursor++%n,offset=(j-(count-1)/2)*.612+rand()*.1-.05;
          const y=b.swell+b.heave+b.air+Math.max(.13,.36-3.3*(b.pitch+b.surge+b.airPitch))+.078*rand();
          pos.setXYZ(k,b.x+c*offset-s*aft,y,b.z+s*offset+c*aft);
          life.setX(k,1);soot.setX(k,ink);
          const back=1.65+jet*2.27,out=(rand()-.5)*(1+2.41*jet);
          velocity[3*k]=-back*s+out*c+flow.u+.31*(flow.windX||0);
          velocity[3*k+1]=.25+.42*rand()+jet*(.63+rand());
          velocity[3*k+2]=back*c+out*s+flow.v+.31*(flow.windZ||0);
        }
      }
      let live=false;
      for(let i=0;i<n;i++)if(life.array[i]>0){
        live=true;
        life.array[i]=Math.max(0,life.array[i]-dt*(soot.array[i]>.01?.91:1.12));
        for(let a=3*i;a<3*i+3;a++)pos.array[a]+=dt*velocity[a];
      }
      // Zero-life particles prime the actual camera and mirror on the
      // loading frame. No emission or random samples are needed.
      // Recompute the transparent sort center on the first live puff.
      if(live&&firstPuff){haze.geometry.boundingSphere=null;firstPuff=false}
      haze.visible=live||cold;cold=false;
      if(live)soot.needsUpdate=life.needsUpdate=pos.needsUpdate=true;
    }
  };
}
