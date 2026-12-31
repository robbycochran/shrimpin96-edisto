// The Rocket 17's motor. Loaded the first time somebody picks that boat.
// rocket-engine.js is the physics, rocket-rig.js is the hardware, and this
// ties them to the boat, the flame, the sound and the camera. There is no
// button: hold the throttle wide open and it lights, ease off and it stops.
import * as T from 'three';
import {clamp,randomSeed} from './math.js';
import {signalPoints} from './missions/flare.js';
import {mesh,paint} from './shapes.js';
import {boats} from './boats.js';
import {Engine,hullDrag,airDrag,size} from './rocket-engine.js';
import {rocketRig,TIP} from './rocket-rig.js';
import {lighting} from './sky.js';

export const HOLD=1,REFILL=8;
const FULL=6.1e5;

// The throttle is the trigger. Wide open for a second opens the valves. It
// has to come off the stop before the next light. Easing off shuts them.
export class Trigger {
  constructor(engine=new Engine()){this.engine=engine;this.reset()}
  reset(){this.engine.reset();this.held=this.dry=0;this.armed=true}
  /** Returns true on the step that lights it. */
  pull(throttle,dt){
    const {engine}=this;
    if(throttle<.6){this.armed=true;engine.stop()}
    this.held=throttle>.95&&this.armed&&!engine.empty?this.held+dt:0;
    if(this.held<HOLD||!engine.start())return false;
    this.held=0;this.armed=false;
    return true;
  }
  /** Returns true when fresh bottles are on. */
  step(dt){
    const {engine}=this;
    engine.step(dt);
    this.dry=engine.empty&&!engine.pressure?this.dry+dt:0;
    if(this.dry<REFILL)return false;
    const {cone,shell}=engine;
    engine.reset();Object.assign(engine,{cone,shell});this.dry=0;
    return true;
  }
}

/** What the engine does to the hull. drive.js asks for these each step. */
export function push(engine){
  let over=false;
  return {
    // Rockets push down a little here, because the motor aims at the balance.
    get trim(){return -.022*engine.thrust/7500},
    afloat(v,net,top){
      over=engine.thrust>0||over&&v>top;
      if(!over||v<4)return over?net+engine.thrust/engine.mass:undefined;
      const force=engine.thrust*Math.cos(TIP);
      if(v<=top)return net+force/engine.mass;
      // Past its own top speed the propeller can only free-wheel.
      const prop=hullDrag(top,engine.mass)*clamp(1-(v-top)/(.15*top));
      return (force+prop-hullDrag(v,engine.mass,3.2-.6*engine.thrust/7500))/engine.mass;
    },
    aloft:v=>(engine.thrust*Math.cos(TIP)-airDrag(v))/engine.mass
  };
}

// The jet as light added up along the line of sight. It is worked out once
// from a turbulent jet: a core with shock cells, eaten away by a shear layer
// where leftover carbon monoxide and hydrogen burn in the outside air.
const REACH=3,HALF=.34;
export function jetLight(z,r,cell,lump=1){
  const lip=size.exit/2,core=Math.max(0,lip*(1-z/1.7)),mix=.012+.085*z;
  const inside=1/(1+Math.exp((r-core)/(.006+.02*z)));
  const beat=1+.9*Math.cos(2*Math.PI*(z/cell-.15))*Math.exp(-z/(7*cell));
  const hot=inside*beat*Math.exp(-z/1.5)*(core?1:0);
  const shear=Math.exp(-(((r-core)/mix)**2));
  const burn=shear*(1-Math.exp(-z/.45))*Math.exp(-((z/2.7)**2.2))*lump;
  const blue=Math.exp(-(((r-core)/(mix*1.25))**2))*Math.exp(-z/.5);
  return [hot,burn,blue];
}
// Three frames of the jet, then a round glow, stacked on one sheet. The
// light is summed once, and only the lumps differ between frames.
const W=256,H=64;
function jetArt(cell){
  const roll=randomSeed(11),grid=Array.from({length:480},()=>roll()),smooth=t=>t*t*(3-2*t);
  const noise=(x,y)=>{
    const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j),n=(a,b)=>grid[((b%12+12)%12)*40+(a%40+40)%40];
    const top=n(i,j)+(n(i+1,j)-n(i,j))*u,low=n(i,j+1)+(n(i+1,j+1)-n(i,j+1))*u;
    return top+(low-top)*v;
  };
  // Plain bytes, because a canvas forgets the color of clear pixels and the
  // jet would get a dark rim. The last row is the bottom one.
  const data=new Uint8Array(W*H*16);
  // Color at full strength, with how much it covers kept apart. Bright sky
  // behind the jet is hidden by it, not added to it, so it can't go pink.
  const put=(x,y,rgb,a)=>{const i=((H*4-1-y)*W+x)*4,top=Math.max(...rgb,1e-6);for(let q=0;q<3;q++)data[i+q]=255*rgb[q]/top;data[i+3]=255*a};
  for(let x=0;x<W;x++)for(let half=0;half<H/2;half++){
    const z=(x+.5)/W*REACH,y=(half+.5)/(H/2)*HALF;
    let hot=0,burn=0,blue=0;
    for(let k=0;k<12;k++){
      const deep=(k+.5)/12,e=jetLight(z,Math.hypot(deep*deep*.5,y),cell),step=deep/12;
      hot+=e[0]*step;burn+=e[1]*step;blue+=e[2]*step;
    }
    const edge=clamp((REACH-z)*2.5)*clamp((HALF-y)*12);
    for(const row of [H/2+half,H/2-1-half])for(let f=0;f<3;f++){
      const n=.62*noise(z*5+f*13,row*.2)+.38*noise(z*13+7+f*5,row*.47),a=hot*26*Math.exp(-z/.75),b=burn*7*clamp(.15+1.75*n*n+.35*(1-z/REACH)),d=blue*1.2;
      const rgb=[a+b+d*.16,a*.9+b*.55+d*.24,a*.78+b*.2+d*.85];
      put(x,f*H+row,rgb,edge*Math.exp(-((z/1.9)**3))*(1-Math.exp(-Math.max(...rgb))));
    }
  }
  for(let x=0;x<W;x++)for(let y=0;y<H;y++){
    const q=Math.hypot((x+.5)/W*2-1,(y+.5)/H*2-1),g=Math.pow(clamp(1-q),2.2);
    put(x,3*H+y,[1,1,1],g);
  }
  const map=new T.DataTexture(data,W,H*4);
  map.colorSpace=T.SRGBColorSpace;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  map.anisotropy=4;
  return map;
}

// Where along the jet the glow sits, how wide, and its light. Seen from
// behind, the light stacks up along the jet instead of across it.
const glows=[[.1,.34,3.6,3.1,2.5,1],[.7,.5,3,1.7,.7,.45]];
const QUADS=glows.length+1,PUFFS=360;
function plume(scene,mouth,port){
  const trial=new Engine();trial.start();trial.step(1);
  // Prandtl's shock spacing for this jet, at full pressure.
  const cell=1.306*size.exit*Math.sqrt(trial.mach**2-1);
  // One draw for the whole flame. Its corners are placed in the world.
  const shape=new T.BufferGeometry(),moving=n=>new T.BufferAttribute(new Float32Array(QUADS*4*n),n);
  const corner=moving(3),light=moving(4),uv=new T.BufferAttribute(new Float32Array(QUADS*8),2);
  const sheetRow=(i,row)=>[[0,row],[1,row],[1,row+1],[0,row+1]].forEach(([x,y],k)=>uv.setXY(i*4+k,x,1-(y*H+(y>row?-.5:.5))/(H*4)));
  for(let i=1;i<QUADS;i++)sheetRow(i,3);
  shape.setAttribute('position',corner);shape.setAttribute('color',light);shape.setAttribute('uv',uv);
  shape.setIndex(Array.from({length:QUADS},(_,i)=>[0,1,2,0,2,3].map(k=>i*4+k)).flat());
  const flame=mesh(scene,shape,new T.MeshBasicMaterial({map:jetArt(cell),vertexColors:true,transparent:true,depthWrite:false,
    toneMapped:false,side:T.DoubleSide,fog:false}));
  flame.name='Rocket flame';flame.frustumCulled=false;flame.renderOrder=22;flame.castShadow=flame.receiveShadow=false;
  // Steam off the jacket and the river, whipped along by the jet.
  const soft=paint(64,64,c=>{
    const halo=c.createRadialGradient(32,32,0,32,32,32);
    for(const [t,a] of [[0,1],[.3,.6],[.65,.2],[1,0]])halo.addColorStop(t,'rgba(255,255,255,'+a+')');
    c.fillStyle=halo;c.fillRect(0,0,64,64);
  });
  const {pos,col,dots}=signalPoints(scene,port,PUFFS,2.4,soft,false);
  dots.name='Rocket steam';dots.renderOrder=20;
  const roll=randomSeed(407),at=new T.Vector3(),aft=new T.Vector3(),eye=new T.Vector3(),across=new T.Vector3(),p=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3();
  const life=new Float32Array(PUFFS),span=new Float32Array(PUFFS),v=new Float32Array(PUFFS*3);
  // Both stay out of sight until there is light or steam to draw.
  flame.visible=dots.visible=false;
  let next=0,owed=0,frame=0,live=false;
  function steam(dt,k,speed){
    owed+=dt*125*k;
    for(;owed>=1;owed--){
      const i=next++%PUFFS,back=.8+roll()*3.4+roll()*dt*speed;
      pos.setXYZ(i,at.x+aft.x*back+(roll()-.5)*.5,at.y+aft.y*back-.35*roll(),at.z+aft.z*back+(roll()-.5)*.5);
      const go=26*(.4+.6*roll())-speed*.55;
      v[3*i]=aft.x*go+(roll()-.5)*3;v[3*i+1]=1+1.7*roll();v[3*i+2]=aft.z*go+(roll()-.5)*3;
      span[i]=life[i]=1.1+1.5*roll();live=true;
    }
  }
  function drift(dt){
    dots.visible=live;
    if(!live)return;
    live=false;
    const {x,y}=lighting.breeze.value,drag=Math.exp(-dt*2.8);
    for(let i=0;i<PUFFS;i++){
      if(life[i]<=0)continue;
      life[i]-=dt;
      if(life[i]<=0){col.setXYZW(i,0,0,0,0);continue}
      live=true;
      const k=life[i]/span[i];
      for(let a=0;a<3;a++)v[3*i+a]*=drag;
      pos.setXYZ(i,pos.getX(i)+(v[3*i]+x*.6)*dt,Math.max(.1,pos.getY(i)+v[3*i+1]*dt),pos.getZ(i)+(v[3*i+2]+y*.6)*dt);
      col.setXYZW(i,.93,.95,.97,.16*k*clamp((1-k)*7));
    }
    pos.needsUpdate=col.needsUpdate=true;
  }
  function quad(i,centre,wide,tall,r,g,b,a){
    [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(([x,y],k)=>{
      p.copy(centre).addScaledVector(wide,x).addScaledVector(tall,y);
      corner.setXYZ(i*4+k,p.x,p.y,p.z);light.setXYZW(i*4+k,r,g,b,a);
    });
  }
  function clear(){flame.visible=false;life.fill(0);col.array.fill(0);col.needsUpdate=true;live=dots.visible=false}
  return {
    clear,parts:[flame,dots],
    update(engine,camera,dt,speed,night){
      // Before full flow, a soft yellow torch. After it, thrust sets the size.
      const k=engine.lit?clamp(engine.pressure/FULL,.05,1.1):0;
      flame.visible=!!k;
      if(k){
        mouth.getWorldPosition(at);aft.set(0,0,1).transformDirection(mouth.matrixWorld);
        eye.copy(camera.position).sub(at);
        across.crossVectors(aft,eye);
        const sideways=across.length()/Math.max(.01,eye.length());
        across.normalize();
        frame+=dt*34;
        const flick=1+.05*engine.wobble,long=REACH*(.35+.65*Math.sqrt(k))*flick,tall=HALF*(.75+.25*k);
        right.copy(aft).multiplyScalar(long/2);
        quad(0,eye.copy(at).add(right),right,across.multiplyScalar(tall*(Math.floor(frame/3)%2?1:-1)),3.6,3.6,3.6,1);
        sheetRow(0,Math.floor(frame)%3);uv.needsUpdate=true;
        glows.forEach(([z,wide,r,g,b,a],i)=>{
          const half=wide*(.3+.2*k)*flick,power=a*k*Math.max(i?.02:.25,1-sideways)*(.9+.1*engine.wobble);
          right.setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(half);
          up.setFromMatrixColumn(camera.matrixWorld,1).multiplyScalar(half);
          quad(i+1,eye.copy(at).addScaledVector(aft,z*long/REACH),right,up,r,g,b,clamp(power));
        });
        corner.needsUpdate=light.needsUpdate=true;
        // The solver clears this lamp every frame. Water and hull share it.
        const lamp=lighting.fuel.value,power=k*flick*(.03+2*night);
        if(lamp.w<power)lamp.set(at.x+aft.x*1.2,at.y,at.z+aft.z*1.2,power);
        if(dt>0)steam(dt,k,speed);
      }
      drift(dt);
    }
  };
}

// Filtered noise: a crackling low roar, a hiss on top, and a thump to start.
// Silence takes the loops off the graph, so none can outlive the burn.
export function roar(){
  let voice;
  function hush(){
    for(const {source,gain} of voice??[]){
      const {currentTime:now}=gain.context;
      gain.gain.setTargetAtTime(0,now,.03);
      source.onended=()=>gain.disconnect();
      source.stop(now+.2);
    }
    voice=undefined;
  }
  return (bench,level,fuse)=>{
    if(!bench||!level&&!fuse){hush();return}
    const {ctx,output,noise}=bench,now=ctx.currentTime;
    if(!voice){
      const band=(type,hz,q,rate)=>{
        const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
        source.buffer=noise;source.loop=true;source.playbackRate.value=rate;
        filter.type=type;filter.frequency.value=hz;filter.Q.value=q;gain.gain.value=0;
        source.connect(filter);filter.connect(gain);gain.connect(output);source.start(0,rate);
        return {source,gain,hz:filter.frequency};
      };
      voice=[band('lowpass',190,1.4,.6),band('bandpass',620,.7,.8),band('highpass',3100,.5,1)];
    }
    const crackle=.8+.4*Math.random(),[low,mid,high]=voice;
    low.gain.gain.setTargetAtTime(level*1.25*crackle,now,.03);
    low.hz.setTargetAtTime(120+150*level,now,.05);
    mid.gain.gain.setTargetAtTime(level*.42*crackle,now,.03);
    high.gain.gain.setTargetAtTime(level*.055+(fuse?.05:0),now,.03);
  };
}

// The 17's cushioned seat, against the front of its console. The hull is one
// merged shape, so leave out the seat's triangles instead of adding a draw to
// every 17. The points are shared with the whole hull.
const seat=new T.Box3(new T.Vector3(-.45,.3,-.97),new T.Vector3(.45,1.25,-.405)),seatless=new WeakMap();
function withoutSeat(whole){
  let g=seatless.get(whole);
  if(g)return g;
  const {index,attributes:{position}}=whole,kept=[],p=new T.Vector3();
  const inside=i=>seat.containsPoint(p.fromBufferAttribute(position,i));
  for(let i=0;i<index.count;i+=3){
    const corners=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    if(!corners.every(inside))kept.push(...corners);
  }
  if(kept.length===index.count)g=whole;
  else{
    g=new T.BufferGeometry();g.name=whole.name;
    for(const [name,points] of Object.entries(whole.attributes))g.setAttribute(name,points);
    g.setIndex(new T.BufferAttribute(new index.array.constructor(kept),1));
    g.userData={...whole.userData,whole};
  }
  seatless.set(whole,g);
  return g;
}
// The motor would stand between the eye and an open cooler at the stern. Its
// boat carries the chest forward, on a stand where the white seat was. The next
// fitBoat puts both back, so call this after it.
export function stowForward(model){
  const chest=model.getObjectByName('Port cooler');
  model.userData.variant='17r';
  model.getObjectByName('Montauk 17')?.traverse(o=>{if(o.isMesh&&o.geometry.index)o.geometry=withoutSeat(o.geometry.userData.whole??o.geometry)});
  if(!chest)return;
  const {at,turn}=boats['17r'].cooler;
  chest.position.fromArray(at);chest.rotation.y=turn;
  if(!chest.matrixAutoUpdate)chest.updateMatrix();
}

const nextFrame=()=>new Promise(done=>requestAnimationFrame(done));
export function mountRocket({scene,model,boat,camera,port,audio,allowed,timed,toast,go,reduced,repaint}){
  const trigger=new Trigger(),{engine}=trigger,sound=roar(),drive=push(engine);
  let aboard=false,late=false,told=0,held=0,wanted=false,rig,fire;
  // Nobody sees the motor until it can be drawn without a pause.
  async function build(){
    const made=await rocketRig(model,nextFrame);
    await nextFrame();
    const flame=plume(scene,made.mouth,port.particles);
    await made.arrived;
    await port.introduce?.(scene,[...made.group.children.filter(o=>o.isMesh),...flame.parts],repaint)
      .catch(error=>console.warn('The rocket will compile on demand',error));
    rig=made;fire=flame;
    fit(wanted);
    if(wanted)repaint();
  }
  // A draft in the boat form shows the motor. Only the saved boat has it.
  function fit(shown){
    wanted=shown;
    if(!rig)return;
    late=shown&&!aboard;
    rig.group.visible=aboard=shown;
    if(shown)stowForward(model);
    boat.rocket=boats[boat.model].rocket?drive:null;
    if(!shown||!boat.rocket)reset();
  }
  const force=()=>engine.pressure/FULL;
  const quiet=()=>sound(null,0,false);
  function reset(){trigger.reset();fire?.clear();quiet()}
  const built=build();
  return {
    // Menus and the cooler stop the frame, so they ask for quiet themselves.
    trigger,engine,reset,quiet,
    get aboard(){return aboard},
    fit,built,
    // Clock the display from the film. No inputs, refills, messages or
    // acceleration are applied to a visitor's live boat.
    film(age){
      if(!aboard)return;
      if(age<engine.age)reset();
      if(!engine.open)engine.start();
      if(age>engine.age)engine.step(age-engine.age);
    },
    advance(dt){
      if(!boat.rocket)return;
      const burning=engine.open,barred=timed(),may=allowed()&&!boat.disabled;
      // Best times belong to the outboard. Say so once in each run.
      if(!barred)held=0;
      else if(held<HOLD&&(held=boat.throttle>.95?held+dt:0)>=HOLD)toast('No rocket in timed runs','prompt');
      if(!may||barred)engine.stop();
      else if(trigger.pull(boat.throttle,dt)){told=Infinity;audio.towCue('flare')}
      // Say how it works once, if the first run goes by without a light.
      else if(told<6&&boat.speed>2&&(told+=dt)>=6)toast(go()+' · Full throttle lights the rocket','prompt');
      const low=engine.pressure<5e4;
      if(trigger.step(dt))toast('Rocket ready');
      if(boat.airborne)boat.vy+=engine.thrust*Math.sin(boat.airPitch+TIP)/engine.mass*dt;
      if(low&&engine.pressure>=5e4&&engine.open){audio.towCue('blast');boat.crewMotion.impulse(8,.7)}
      if(burning&&!engine.open&&engine.peak.thrust&&!boat.disabled)
        toast(engine.empty?'Rocket empty · Ready in '+REFILL+' s':'Rocket off · '+Math.ceil(engine.left)+' s of burn left','result');
    },
    // Chase and helm cameras widen and rattle with chamber pressure. The slow
    // throb is the engine's own chugging. Neither moves with motion off.
    lens:()=>reduced()?0:7*force(),
    shake(view,time){
      const k=force()*(1+.35*engine.wobble);
      if(!k||reduced())return;
      view.position.x+=.035*k*Math.sin(time*67);
      view.position.y+=.03*k*Math.sin(time*83+1);
      view.rotateZ(.0045*k*Math.sin(time*59));
    },
    render(dt,time,playing,pouring=false){
      if(!aboard)return;
      // If it arrives while the film has the cooler open at the stern, it
      // would stand in front of the lens. Wait for the next shot.
      late&&=pouring;
      rig.group.visible=!late;
      rig.show(engine);
      fire.update(engine,camera,dt,boat.speed,lighting.night.value);
      // A still frame, as when a paused view is redrawn, makes no sound.
      playing&&=dt>0;
      sound(audio.bench,playing?force()*(1+.12*engine.wobble):0,playing&&engine.open&&!engine.pressure);
    }
  };
}
