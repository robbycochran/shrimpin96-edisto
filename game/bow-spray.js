import * as T from 'three';
import {randomSeed,clamp} from './math.js';
import {MAIN_DETAIL} from './mirror.js';
import {setting} from './governor.js';

// Fast sheets break into mist and individual ballistic droplets. Particles
// inherit part of the boat's velocity at impact, so the boat actually
// drives through the spray. Only the emission ring is touched on the CPU.
// Fidelity draws the cloud a landing throws, and only needs drops from here.
export const landings={sheets:false};

// A drop with this climb is never faded against the water below it.
export const unmeasured=-99;

export function bowSpray(scene,mobile,noise,material){
  const count=mobile?setting('sprayDrops'):1040;
  const geo=new T.InstancedBufferGeometry(),random=randomSeed(3921);
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  geo.instanceCount=count;
  const origin=new T.InstancedBufferAttribute(new Float32Array(count*4).fill(-999),4);
  const speed=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
  geo.setAttribute('birth',origin);geo.setAttribute('velocity',speed);
  // How fast the sea climbs under each drop, in m/s.
  const climb=new T.InstancedBufferAttribute(new Float32Array(count).fill(unmeasured),1);
  geo.setAttribute('climb',climb);
  const clock={value:0};
  const mat=material(clock,noise,scene);
  const mist=new T.Mesh(geo,mat);
  mist.name='Bow spray';mist.frustumCulled=false;mist.visible=false;
  mist.layers.set(MAIN_DETAIL);scene.add(mist);
  let cursor=0,budget=0,last=-99,aloft=0;
  // Place one drop in boat coordinates, x to starboard and z aft.
  function drop(b,t,dt,x,y,z,out,up,forward,seed,rise=unmeasured){
    const i=cursor++%count,s=Math.sin(b.yaw),c=Math.cos(b.yaw);
    origin.setXYZW(i,b.x+c*x-s*z,y,b.z+s*x+c*z,t-random()*Math.min(dt,.027));
    speed.setXYZW(i,forward*s+out*c,up,-forward*c+out*s,seed);
    if(climb.getX(i)!==rise){climb.setX(i,rise);climb.needsUpdate=true}
    origin.needsUpdate=speed.needsUpdate=true;last=t;
  }
  // The falling hull squeezes water out from under both chines along its
  // length. It leaves low and flat, and keeps pace with the boat at first.
  function landing(b,t,dt){
    const sweep=b.landing?.sweep||0,age=b.landing?.since||0;
    const wet=sweep?clamp((age+dt*.5)/Math.abs(sweep)):1;
    for(let n=b.landKick*dt*count*2.8;n>random();n--){
      // Faster water climbs higher, so the drops lie along one thin fan.
      const side=random()<.5?-1:1,along=random()*wet;
      const z=sweep>0?2.6-4.2*along:4.2*along-1.6;
      const reach=Math.sqrt(random()),fine=random()<(landings.sheets?0:.32);
      drop(b,t,dt,side*(1.04-.085*Math.max(0,-z)),b.swell+.06-z*(b.surge||0),z,side*(3.1+8.4*reach),
        b.landKick*(1.34+3.6*reach+1.2*random()),b.speed*(landings.sheets?.94-.32*random():.985-.13*random()),fine?1-.2*random():.78*random());
    }
  }
  // Water still on the bottom streams off for the first second in the air.
  function shed(b,t,dt){
    for(let n=(1-aloft)*dt*count*.55;n>random();n--){
      const x=1.7*random()-.85;
      drop(b,t,dt,x,b.swell+b.air-.3+.2*Math.abs(x),2.7-3*random(),x*.6,b.vy-.3-1.5*random(),b.speed*(.995-.08*random()),.78*random());
    }
  }
  // Water squeezed out along a wet chine hangs briefly above the wake.
  // Spend the same ring of droplets, biasing the fan toward the low side.
  function chines(b,t,dt,seaTime,contact){
    const s=Math.sin(b.yaw),c=Math.cos(b.yaw);
    for(const side of [-1,1]){
      const load=side<0?contact.port:contact.starboard;
      const rate=contact.rough*load*count*.66;
      if(!rate)continue;
      // The next wave can stand higher than the chine. Look where the
      // middle of the fan will be when it opens, so its puffs can fade
      // out above that water instead of being sliced off by it.
      const later=.7,x=side*3.5,aft=1.6-b.speed*.56*later;
      const level=b.levelAt(b.x+c*x-s*aft,b.z+s*x+c*aft,seaTime+later);
      const rise=(level-(b.swell-1.6*b.surge+side*b.bank))/later;
      for(let n=dt*rate;n>random();n--){
        const z=.55+random()*2.13,reach=random();
        const y=b.swell-z*b.surge+side*b.bank;
        drop(b,t,dt,side*1.01,y+.04,z,side*(1.3+reach*4.7),1.1+load*(.74+reach*2.27),
          b.speed*(.38+.37*random()),random()<.43?.79+.21*random():.78*random(),rise);
      }
    }
  }
  function update(b,t,dt,seaTime,contact){
    clock.value=t;
    aloft=b.airborne?aloft+dt:0;
    if(aloft&&aloft<1)shed(b,t,dt);
    const hit=b.airborne?0:clamp(b.landKick*3);
    if(hit===1)landing(b,t,dt);
    const rough=contact?.rough||0;
    if(rough&&dt>0&&hit<1)chines(b,t,dt,seaTime,contact);
    const pressure=clamp(Math.max((b.slam||0)*1.14,b.pounding||0)-.08);
    const bowDry=b.landing&&b.landing.since<(b.landing.sweep||0);
    if(b.air<.17&&!b.airborne&&!bowDry&&b.speed>3.2&&pressure>.04){
      const s=Math.sin(b.yaw),c=Math.cos(b.yaw);
      const x=b.x+2.23*s,z=b.z-2.23*c;
      const surface=b.levelAt(x,z,seaTime);
      const waterline=b.swell+(b.heave||0)+2.23*(b.surge+(b.pitch||0));
      const base=Math.max(b.swell,surface);
      const y=rough?base+rough*(Math.min(surface,waterline+.22)-base):base;
      // Residual slam decays more slowly than the bow can lift clear.
      const wet=rough?1-rough*clamp((waterline-surface-.12)/.36):1;
      budget+=wet*pressure*dt*count*3.91*(1-(landings.sheets?clamp(b.landKick*12):.9*hit));
      if(budget>=1){origin.needsUpdate=speed.needsUpdate=true;last=t}
      while(budget>=1){
        budget--;
        const i=cursor++%count,side=random()<.5?-1:1;
        const bow=random(),lip=side*(.12+bow*.72),along=.41-bow*.9;
        // A high, narrower jet spills over the rail. The wider lateral
        // sheet hits the next trough ahead of the chine.
        const carry=random()<.29-.19*rough;
        const out=side*(carry?random()*1.91-.77:1.61+random()*5.82+rough*1.8);
        // The steep inner lip keeps more forward momentum. Otherwise on
        // a hard landing the console overtakes the jet before it clears
        // the bow. Keep the wide fan low so it reads against the water.
        const slip=b.speed*(.42-.33*random());
        const forward=b.speed-Math.min(slip,carry?10.8:28)+.31;
        const up=1.32+pressure*(2.89+random()*4.91)*(1-.31*rough)
          +(carry?1.53+pressure*Math.min(b.speed*.23,5.3)*(1-.79*rough):0);
        origin.setXYZW(i,x+c*lip+s*along,y+.093,z+s*lip-c*along,t-random()*Math.min(dt,.027));
        speed.setXYZW(i,forward*s+out*c,up,-forward*c+out*s,random());
        if(climb.getX(i)!==unmeasured){climb.setX(i,unmeasured);climb.needsUpdate=true}
      }
    }
    mist.visible=t-last<1.41;
  }
  return {update,mist,prepare:stage=>stage(mist),reset(){
    last=-99;budget=0;mist.visible=false;
    origin.array.fill(-999);origin.needsUpdate=true;
  }};
}
