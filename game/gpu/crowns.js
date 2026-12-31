// Fidelity's shoreline trees. The pictures come from trees grown limb by limb
// and leafed with scans, see scripts/crowns. They hold no light. A second,
// smaller sheet says which way each part of a crown is open and how open it is,
// so the sun lights the side it stands on and leaves the hollows dark.
// Both arrive after play starts. Until then the painted trees stand in, and
// then they fade into these.
import {DataTexture,LinearFilter,LinearMipmapLinearFilter,MathUtils,Texture} from 'three';
import {dot,fract,max,mix,normalize,pow,select,sign,smoothstep,sqrt,texture,uniform,varyingProperty,vec3} from 'three/tsl';
import {bitmapBands} from './targets.js';
import {lamplit} from './air.js';
import {light,patrolLight,sun} from './field.js';
import {nightLight} from '../governor.js';

// The first four numbers are the card's foot, left and right, then its top.
export const outlines=[[0.013,0,0.961,0,0.039,0.945,1,0.945],
  [0,0,1,0,0.218,1,1,1],
  [0,0,1,0,0,1,0.961,1],
  [0.423,0,0.551,0,0.09,0.945,0.935,0.945],
  [0.09,0,0.859,0,0.013,1,1,1],
  [0,0,0.961,0,0,0.743,0.987,0.743],
  [0.423,0,0.551,0,0.09,0.934,0.935,0.934],
  [0.295,0,0.602,0,0.013,0.945,1,0.945]];

const sheets=new Set();
const read=async(name,premultiplyAlpha)=>{
  const file=await fetch(new URL('../trees/'+name,import.meta.url));
  if(!file.ok)throw Error(name+' '+file.status);
  return createImageBitmap(await file.blob(),{imageOrientation:'flipY',premultiplyAlpha,colorSpaceConversion:'none'});
};
// The page doesn't need the pixels once the graphics chip has them.
function release(tex,image,then){
  const before=tex.onUpdate;
  // Painted trees that were never drawn still have to learn how to come back.
  before?.(tex);
  tex.image=image;tex.needsUpdate=true;
  tex.onUpdate=()=>{
    if(tex.image!==image)return before?.(tex);
    tex.image={width:image.width,height:image.height};
    image.close();
    tex.onUpdate=before;
    then?.();
  };
}
let asked;
// Fetch once the boat is in the water and drawing.
export function growCrowns(failed,renderer){
  if(asked||!sheets.size)return asked;
  // Wait for a painted tree to appear before downloading a replacement.
  // Otherwise the first turn towards the shore can upload all 18 MiB at once.
  for(const s of sheets){
    s.bands??=bitmapBands(renderer,s.atlas);
    if(s.bands&&!s.bands.drawn())return;
  }
  asked=Promise.all([read('crowns.webp','none'),read('crowns-lean.webp','none')]).then(async([bare,lean])=>{
    // Half size will do for the fade. The full one would take 25 MB more.
    const small=await createImageBitmap(bare,{resizeWidth:bare.width/2,resizeHeight:bare.height/2,resizeQuality:'high',premultiplyAlpha:'none',colorSpaceConversion:'none'});
    for(const s of sheets){
      const t=new Texture();
      t.minFilter=LinearMipmapLinearFilter;t.magFilter=LinearFilter;t.flipY=false;t.anisotropy=2;
      release(t,lean);
      s.lean.value=t;
      // For the length of the fade the new trees need a place of their own.
      s.next.value=new Texture();
      release(s.next.value,small);
      s.next.value.colorSpace=s.atlas.colorSpace;s.next.value.flipY=false;
      s.next.value.anisotropy=s.atlas.anisotropy;
      s.next.value.minFilter=LinearMipmapLinearFilter;
      s.bare=bare;
    }
  }).catch(error=>{console.warn('Shoreline trees stay painted:',error);failed?.()});
  return asked;
}
// Fade over about a second, in the opening film too, where the game's own clock
// stands still. A slow frame can't skip the fade. At the end the new trees
// take over the painted sheet, and the extra copy goes.
let last=0;
export function turnCrowns(now=performance.now()){
  const dt=(now-last)/1000;
  last=now;
  for(const s of sheets)if(s.bare){
    s.passed+=Math.min(dt,.05)/1.2;
    s.turn.value=MathUtils.smoothstep(s.passed,0,1);
    if(s.passed<1)continue;
    const {bare,atlas,bands}=s;
    atlas.flipY=false;
    if(bands&&atlas.image.width===bare.width&&atlas.image.height===bare.height){
      // At turn=1 only the smaller fade copy is visible.
      if(!bands.send(bare))continue;
      bare.close();
    }else release(atlas,bare);
    clear(s);
    s.grown.value=1;
  }
}
function clear(s){
  s.bands=s.bare=null;s.passed=s.turn.value=0;
  if(s.next.value!==s.none){
    s.next.value.image.close?.();
    s.next.value.dispose();
  }
  s.next.value=s.none;
}
// A lost graphics chip takes both sheets with it. The painted trees come back
// right side up, and cards made after this need no sheets.
export function fellCrowns(){
  for(const s of sheets){
    s.bare?.close();
    clear(s);
    s.grown.value=0;
    s.lean.value=s.blank;
    s.atlas.flipY=s.flipY;
  }
  sheets.clear();
}

export function relight(atlas){
  // One each: the shader would join two samplers that start with one texture.
  const [blank,none]=[0,1].map(()=>{
    const t=new DataTexture(new Uint8Array([128,166,204,255]),1,1);
    // The shader samples the way its first texture does. With nearest filtering
    // WebGPU gets no sampler, and the fade can't ask for a sharper picture.
    t.minFilter=t.magFilter=LinearFilter;
    t.needsUpdate=true;
    return t;
  });
  const grown=uniform(0),turn=uniform(0),toward=varyingProperty('vec3'),beam=varyingProperty('vec3'),open=varyingProperty('vec3'),rise=varyingProperty('float'),beamed=(nightLight||patrolLight)&&varyingProperty('vec3');
  const sheet={atlas,grown,turn,passed:0,bare:null,bands:null,blank,none,flipY:atlas.flipY,lean:texture(blank),next:texture(none)};
  sheets.add(sheet);
  return {
    sheet,grown,turn,next:sheet.next,
    // Turn the sun into the card's own right, up and out.
    aim(shape,ray,at,exposed,ambient,dim){
      const height=at.y;
      rise.assign(height);
      // The bow lamp, then the patrol's blue lights.
      if(beamed)beamed.assign(lamplit(vec3(0),at,vec3(3.9,3.8,3.35).mul(shape.w)));
      if(patrolLight)beamed.addAssign(patrolLight.leaf(at).mul(shape.w,2.4));
      // Work from where the tree stands, not where the camera points, or its
      // light would slide as the view turns.
      const right=normalize(vec3(ray.z.negate(),0,ray.x));
      const back=normalize(vec3(ray.x,0,ray.z)).negate();
      toward.assign(vec3(dot(sun,right).mul(sign(shape.x)),sun.y,dot(sun,back)));
      const low=smoothstep(.12,.6,sun.y).oneMinus();
      // The shade map stops all of a low sun at the first tree. Real woods let
      // some through, so a crown here and there catches it, toward the top.
      const stray=smoothstep(.35,.8,fract(shape.w.mul(17.3))).mul(smoothstep(2.5,8,height),low,.8);
      beam.assign(light.mul(max(exposed.mul(.8).add(.2),stray),shape.w,dim));
      // Under a low sun the whole sky lights the leaves, and light that comes
      // through them is green and warm.
      open.assign(ambient.mul(low.mul(1.5).add(1)).add(light.mul(vec3(.03,.034,.012),low.mul(4.2).add(.6))).mul(shape.w,dim));
    },
    lean:st=>sheet.lean.sample(st).toVar(),
    // Trees without light in their picture, lit here.
    bare(tex,at){
      const x=at.xy.mul(2).sub(1);
      const n=vec3(x,sqrt(max(0,dot(x,x).oneMinus()))),facing=dot(n,toward);
      // Little light gets in under the lowest limbs at the bank.
      const floor=smoothstep(.4,4.2,rise);
      const lit=smoothstep(-.05,.95,facing).mul(floor.mul(.5).add(.5)).mul(mix(.2,1.1,at.z.mul(at.z)));
      // Thin leaves at the rim glow with a low sun behind them.
      const glow=pow(max(0,toward.z.negate()),2).mul(smoothstep(.45,.9,at.z),.42);
      const color=open.mul(at.z.mul(at.z).mul(1.25).add(.3),floor.mul(.45).add(.55))
        .add(beam.mul(lit.mul(1.5).add(vec3(1.05,1,.45).mul(glow))));
      if(!beamed)return tex.rgb.mul(color);
      // Both shine from the water, about where the eye is, so they find the
      // leaves that face you and leave the hollows between them dark.
      const caught=max(0,n.z).mul(.65).add(.35).mul(at.z.mul(at.z).add(.25));
      return tex.rgb.mul(color.add(beamed.mul(caught)));
    },
    paint(tex,at,painted){return select(grown.greaterThan(.5),this.bare(tex,at),painted)}
  };
}
