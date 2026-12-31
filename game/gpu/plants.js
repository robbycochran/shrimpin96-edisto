import {DataTexture,DoubleSide,FloatType,RGBAFormat} from 'three';
import {Fn,If,cameraProjectionMatrix,cameraViewMatrix,cameraPosition,dot,float,floor,fract,
  instanceIndex,ivec2,length,max,mix,modelViewMatrix,normalize,positionGeometry,pow,sin,smoothstep,
  select,step,texture,textureLoad,varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {link,landLight,lamplit,moonlight,skyUnder,stormOver} from './air.js';
import {nodePass} from './material.js';
import {marshWind,windPulse,gustReach,gustSheen,gustDrop,exposure,growth,light,night,patrolLight,sun,wind} from './field.js';
import {fall} from './shore.js';
import {horizon,cards} from './trees.js';
import {island} from './soil.js';
import {groundBatches} from './banks.js';
import {canopies} from './canopy.js';

function hash(p){
  const q=fract(p.xyx.mul(vec3(.1031,.103,.0973)));
  const s=q.add(dot(q,q.yzx.add(33.33)));
  return fract(s.xxy.add(s.yzz).mul(s.zyx));
}

// A patch has 24² or 32² blades. Use one set of coordinates per active
// patch even where the GPU can't repeat an attribute for N instances.
function blades(cells,row,terrain,marsh,offset,center,time){
  const batches=new DataTexture(cells.array,cells.count,1,RGBAFormat,FloatType);
  batches.needsUpdate=true;
  const mat=nodePass({side:DoubleSide});
  const origin=link({value:offset}),close=link(center),clock=link(time);
  const tint=varyingProperty('vec3');
  mat.vertexNode=Fn(()=>{
    const group=floor(float(instanceIndex).div(row*row));
    const id=float(instanceIndex).sub(group.mul(row*row));
    const first=textureLoad(batches,ivec2(group,0)),tuft=first.z.greaterThan(0);
    const cell=first.xy.add(vec2(id.mod(row),floor(id.div(row)))).toVar();
    const r=hash(cell).toVar(),offset=r.xy.sub(.5);
    const root=select(tuft,first.xy.mul(4/row).add(offset.mul(first.z)),cell.add(r.xy).mul(4/row)).toVar();
    const dist=length(root.sub(close));
    const clip=vec4(2,2,2,1).toVar();
    // Skip the terrain texture fetch and second hash for blades outside the
    // 27 m cut-off (~24% of the 31 m patch circle), and skip terrain for tufts.
    If(dist.lessThanEqual(27),()=>{
      const u=hash(cell.add(23.1));
      const y=float(0).toVar(),density=float(0).toVar();
      If(tuft,()=>{
        y.assign(first.w);
        density.assign(float(1.72).sub(dot(offset,offset).mul(2.65)));
      }).Else(()=>{
        const ground=texture(terrain,root.sub(origin).add(2).div(512).add(.5)).rg;
        y.assign(ground.x.mul(255/41).sub(1.65));
        density.assign(ground.y);
      });
      If(tuft.or(y.greaterThanEqual(-.038)).and(y.lessThanEqual(2.5))
        .and(density.greaterThanEqual(u.y.mul(.28).add(.06))),()=>{
        const found={},patch=growth(marsh,root,select(tuft,.16,y),found);
        // Needlerush stands stiff and nearly straight, a little over the cordgrass.
        const limp=found.rush?found.rush.mul(.68).oneMinus():null,bend=v=>limp?v.mul(limp):v;
        const seed=step(.956,u.z);
        const tall=patch.a.mul(density.mul(.67).add(.42),r.z.mul(.58).add(.64,seed.mul(.41)));
        const h=found.rush?tall.mul(found.rush.mul(.16).add(1)):tall;
        const right=normalize(vec2(cameraViewMatrix[0].x,cameraViewMatrix[2].x));
        const sway=sin(clock.mul(1.47).add(dot(root,vec2(.757,.88)))).mul(.063)
          .add(sin(dot(root,vec2(.95,.88))).mul(.197));
        const pulse=windPulse(root);
        const tip=vec2(sway.add(.086),.056).add(u.xy.sub(.5).mul(.71)).sub(vec2(.13,.24).mul(wind))
          .add(marshWind.xy.mul(gustReach(.54),pulse));
        const v=positionGeometry.y;
        const width=u.z.mul(.021).add(.011).mul(seed.mul(.72).oneMinus(),fall(17,27,dist));
        const p=root.add(right.mul(positionGeometry.x,width),bend(tip).mul(v,v,h));
        const pos=vec3(p.x,y.sub(.115).add(h.mul(v)).sub(h.mul(v,v,gustDrop(pulse,bend(pulse)))),p.y);
        const color=mix(vec3(.023,.018,.012),patch.rgb.mul(u.y.mul(.85).add(.52)),v.mul(v.mul(.42).add(.58)));
        const through=pow(max(0,dot(sun,normalize(pos.sub(cameraPosition)))),4);
        const over=stormOver(root);
        const lit=landLight(root,over);
        const glow=mix(vec3(1),light,.84).mul(exposure(pos),lit.sun,v.mul(through.mul(1.34).add(1.1)).add(.17));
        tint.assign(lamplit(gustSheen(color,pulse,v).mul(mix(vec3(.56,.86,.75),vec3(1.13,1.07,.91),smoothstep(.36,1,v)),
          u.x.mul(.85).add(.43),lit.fill(skyUnder(vec3(.207,.257,.337),over)).add(glow),mix(vec3(1),moonlight(vec3(.018,.042,.111)),night)),pos,color.mul(vec3(3,2.95,2.6))));
        if(patrolLight)tint.addAssign(color.mul(patrolLight.leaf(pos)));
        clip.assign(cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(pos,1))));
      });
    });
    return clip;
  })();
  mat.fragmentNode=vec4(tint,1);
  return {material:mat,update(){batches.needsUpdate=true}};
}

export const plants={blades,island,cards,horizon,groundBatches,canopies};
