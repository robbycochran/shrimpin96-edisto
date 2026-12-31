// The drops stay in world space while the lamps pitch and roll with the
// boat. Find that frame only when the existing spray is drawn.
import {Matrix4,Vector3,Vector4} from 'three';
import {Fn,If,cameraWorldMatrix,dot,length,max,mix,smoothstep,uniform,vec3,vec4} from 'three/tsl';
import {lampCut} from '../whaler-fittings.js';
import {fall} from './shore.js';

function lens(kind){
  const at=new Vector4(0,0,0,0),sector=new Vector4();
  return {at,sector,fit(lights){
    const lamp=lights?.find(l=>l.kind===kind);
    if(!lamp){at.w=0;return}
    at.set(...lamp.at,1);
    const [x,,z]=lamp.axis,n=Math.hypot(x,z);
    const [edge,full]=lampCut(lamp);
    sector.set(x/n,z/n,edge,full);
  }};
}

export function sprayLamps(model,deck){
  const port=lens('port'),starboard=lens('starboard');
  const roof=model.getObjectByName('T-top'),cabin=new Vector4(),point=new Vector3();
  const inverse=new Matrix4();
  let fitted;
  return {port,starboard,cabin,inverse,update(){
    // A shell and its fittings arrive together when a boat is first picked.
    const id=model.userData.boat;
    if(id!==fitted){
      const lights=model.children.find(o=>o.visible&&o.userData.lights?.length)?.userData.lights;
      port.fit(lights);starboard.fit(lights);
      fitted=lights?id:undefined;
    }
    inverse.copy(model.matrixWorld).invert();
    if(roof?.visible&&deck?.visible&&deck.intensity>0){
      point.copy(deck.position).applyMatrix4(inverse);
      cabin.set(point.x,point.y,point.z,Math.min(1,deck.intensity/1.35));
    }else cabin.w=0;
    return inverse;
  }};
}

// Broaden the edge of the fitted beam in meters. Mist can scatter light
// across that edge, especially right beside the lens. Farther out the same
// width takes up less of the beam and the light falls away.
function sectorLight(p,light){
  const at=uniform(light.at),sector=uniform(light.sector);
  const q=p.sub(at.xyz).toVar(),r=length(q.xz).toVar();
  const side=smoothstep(sector.z.mul(r).sub(.46),sector.w.mul(r).add(.51),dot(q.xz,sector.xy));
  // Some light scatters out through the mist beyond the direct beam.
  // Keep that softer light on the same side as the lens.
  const outboard=smoothstep(0,.65,q.x.mul(sector.x));
  const diffuse=mix(side,1,outboard.mul(.34));
  const d2=dot(q,q).toVar();
  // The running lights throw a low beam. Let the crest keep its sky
  // color even where the foot of the spray passes right by the lens.
  const fade=fall(.12,4,d2).mul(fall(.004,.35*.35,q.y.mul(q.y)));
  return diffuse.mul(at.w,fade).div(d2.mul(3.5).add(r,1));
}

// The ordinary spray has a bright blue fill so it reads at night.
// Tone that down before any direct light reaches it. Fine drops catch
// a little more sky than the mist. A lightning flash brings it back.
function sky(ambient,night,flash,sheet){
  const dim=night.mul(night,flash.oneMinus(),mix(.78,1,sheet));
  return ambient.mul(mix(vec3(1),vec3(.35,.26,.205),dim));
}

export function sprayLight(model,scene){
  const lamps=sprayLamps(model,scene.getObjectByName('Deck lamp'));
  const aboard=uniform(lamps.inverse).onRenderUpdate(lamps.update),deck=uniform(lamps.cabin);
  const color=Fn(([p,night,veil,sheet])=>{
    const light=vec3(0).toVar();
    If(night.greaterThan(0),()=>{
      const red=sectorLight(p,lamps.port),green=sectorLight(p,lamps.starboard);
      // The lamp under the T-top points down over the console.
      const q=p.sub(deck.xyz).toVar(),d2=dot(q,q).toVar();
      const cone=smoothstep(.5,.88,q.y.mul(q.y).div(max(.01,d2)));
      const warm=fall(.45,4.41,d2).mul(fall(-.85,-.19,q.y),cone,deck.w).div(d2.mul(.85).add(1));
      // The thick parts of a sheet already have more opacity. Soften the
      // highlights there to keep a veil of light between the bright drops.
      const scatter=mix(.17,veil.mul(4.8).add(1).reciprocal().mul(1.8),sheet);
      light.assign(vec3(2.88,.235,.08).mul(red).add(vec3(.066,1.1,.24).mul(green),
        vec3(1.33,.78,.41).mul(warm)).mul(night,scatter));
    });
    return light;
  });
  // Interpolate the position across the whole sheet so overlapping
  // plumes see the same light wherever they share a point in space.
  return {sky,color,point(world,corner){
    const offset=cameraWorldMatrix.mul(vec4(corner,0,0)).xyz;
    return aboard.mul(vec4(world.add(offset),1)).xyz;
  }};
}
