import * as T from 'three';
import {along,across} from './squall.js';
import {MAIN_DETAIL} from './mirror.js';
import {stormSky,turbulence} from './storm-sky.js';
import {randomSeed,clamp} from './math.js';

// Ray march only the box around the vortex. The curved core, looser skirt
// of condensation and annular spray cloud are separate distance fields.
// Coordinates are local to the vortex so an orbit sees a true volume.
export function waterspout(scene,uniforms,mobile,port){
  const base={value:new T.Vector3()},height={value:1};
  const material=port.spout(uniforms,base,height,mobile);
  const mesh=new T.Mesh(new T.BoxGeometry(1.42,1.32,1.42),material);
  mesh.visible=false;scene.add(mesh);
  return v=>{
    mesh.visible=!!v&&v.power>.005;
    if(!mesh.visible)return;
    base.value.set(v.x,0,v.z);height.value=v.height;
    mesh.scale.setScalar(v.height);
    mesh.position.set(v.x,v.height*.61,v.z);
  };
}

function quads(n){
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3));
  geo.setIndex([0,1,2,2,1,3]);
  geo.instanceCount=n;
  return geo;
}

// Wrap streaks in a camera-centered volume while moving them in world
// space. The projected streak is the relative velocity over a short shutter.
function downpour(scene,uniforms,mobile,port){
  const rand=randomSeed(847),n=mobile?6500:16900;
  const geo=quads(n);
  const seeds=Float32Array.from({length:n*4},rand);
  geo.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
  const boat={value:new T.Vector4()},drive={value:new T.Vector3()};
  const m=port.rain(uniforms,boat,drive);
  const drops=new T.Mesh(geo,m);
  // Keep particles out of the mirror pass. No full-screen rain filter.
  drops.layers.set(MAIN_DETAIL);drops.frustumCulled=false;drops.renderOrder=3;scene.add(drops);
  return (camera,b,visible,scale)=>{
    drops.visible=visible&&uniforms.rain.value>.002;
    if(!drops.visible)return;
    geo.instanceCount=Math.floor(n*uniforms.rain.value*scale);
    boat.value.set(b.x,b.z,Math.cos(b.yaw),Math.sin(b.yaw));
    drive.value.set(b.swell+b.heave,b.open?0:1,b.speed);
  };
}

// A forked, emissive channel rooted in the world. Use camera-facing
// ribbons so both the hot core and its blue halo survive on small screens.
function lightning(scene,uniforms,port){
  const g=quads(176),start=new T.InstancedBufferAttribute(new Float32Array(176*4),4),
    end=new T.InstancedBufferAttribute(new Float32Array(176*3),3);
  g.setAttribute('startPoint',start);g.setAttribute('endPoint',end);
  const mat=port.bolt(uniforms);
  const sheet=new T.Mesh(g,mat);sheet.frustumCulled=false;scene.add(sheet);
  let last;
  return (bolt,active)=>{
    sheet.visible=!!bolt&&active&&uniforms.flash.value>.026;
    if(!sheet.visible||last===bolt)return;
    last=bolt;
    const random=randomSeed(bolt.seed),rng=()=>random()-.5;
    let i=0;
    function channel(x,y,z,n,bias,width){
      for(let j=0;j<n&&i<176;j++){
        start.setXYZW(i,x,y,z,width);
        x+=rng()*6+bias;y-=2.29;z+=rng()*5.47;
        end.setXYZ(i++,x,y,z);
        if(width===1&&j>7&&j<55&&random()<.085)channel(x,y,z,6+Math.floor(random()*11),rng()*6,.47);
      }
    }
    channel(bolt.x,144,bolt.z,64,rng()*.79,1);
    start.needsUpdate=end.needsUpdate=true;g.instanceCount=i;
  };
}

export function makeStorm(renderer,coast,background,lighting,mobile,port){
  // Bake the cloud volume once while loading. Put these materials in
  // the same precompile pass as the coast, including the mirror variants,
  // so the first rain or lightning does not interrupt steering.
  const effects=new T.Group();
  coast.add(effects);
  const uniforms={...lighting,tick:{value:0},volume:{value:port.volume??turbulence()},
    band:lighting.frontBand,intensity:lighting.frontStrength,axis:{value:new T.Vector2(along,across)}};
  const dome=stormSky(renderer,coast,background,uniforms,mobile,port);
  const spout=waterspout(effects,uniforms,mobile,port);
  const rain=downpour(effects,uniforms,mobile,port);
  const bolt=lightning(effects,uniforms,port),sheet=port.rainLayer?.(effects);
  let density=1;
  return {refresh:dome.refresh,get covers(){return dome.covers},rainScale(factor){density=factor},update(weather,camera,boat,time,overhead,towing){
    const cell=weather.cell;
    const distance=cell?Math.hypot(camera.position.x-cell.x,camera.position.z-cell.z):Infinity;
    const fade=clamp((11600-distance)/5100);
    uniforms.intensity.value=cell&&!towing?cell.power*fade*fade*(3-2*fade):0;
    const active=effects.visible=!towing&&(!!port.volume||lighting.cloudCover.value>.001||uniforms.intensity.value>.003);
    // A boat on the trailer floats off within seconds.
    dome.show(active,towing&&!!port.volume);
    if(cell)uniforms.band.value.set(cell.x,cell.z,cell.width,cell.depth);
    if(!active)return;
    uniforms.tick.value=time;
    spout(!overhead&&distance<1850&&weather.vortex);
    rain(camera,boat,!overhead,density);
    bolt(weather.bolt,!overhead);
    sheet?.(camera,boat,cell,uniforms.intensity.value);
  }};
}
