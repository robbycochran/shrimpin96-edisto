// Every difference in a shader's text is another program to link before the
// first frame. Write the lit surfaces the same way where the math agrees.
import {AttributeNode,BackSide,InstancedBufferAttribute,NoBlending,NormalBlending} from 'three/webgpu';
import {context,faceDirection,materialColor,materialMetalness,materialRoughness,normalViewGeometry,varying} from 'three/tsl';

// Some hulls store three numbers for a normal and some four, with one to pad
// the row. Either fits a vec3 in the shader. A color of three reads back an
// alpha of one from a vec4.
class Stream extends AttributeNode{
  static get type(){return 'Stream'}
  getContextAttribute(){return null}
  generate(builder){
    const name=this.getAttributeName(builder);
    if(!builder.hasGeometryAttribute(name))return super.generate(builder);
    // Three would declare the stored width first, even from this stage.
    if(builder.shaderStage!=='vertex')return varying(this).build(builder,this.nodeType);
    return builder.getAttribute(name,this.nodeType).name;
  }
}
const normal=new Stream('normal','vec3'),color=new Stream('color','vec4');
const streams=both=>context({getAttribute:name=>name==='normal'?normal:both&&name==='color'?color:null});
const all=streams(true),normals=streams(false);

// Plain paint, painted corners and a palette differ only in what they multiply
// by. A part without a color or a gloss of its own reads this one row of ones
// for every corner, so all three share a program. Where the device can't hold a
// row still for a whole draw, the shader has the ones written in.
const ones=new InstancedBufferAttribute(new Float32Array([1,1,1,1]),4,false,2**30);
const filler={attribute:ones,getObjectAttribute:()=>ones};
class Filled extends Stream{
  static get type(){return 'Filled'}
  constructor(name,type,given=true){super(name,type);this.given=given}
  generate(builder){
    const name=this.getAttributeName(builder);
    if(this.given&&builder.hasGeometryAttribute(name))return super.generate(builder);
    if(!builder.renderer.holdsRows)return builder.generateConst(this.nodeType,this.nodeType==='vec2'?{x:1,y:1}:{x:1,y:1,z:1,w:1});
    if(builder.shaderStage!=='vertex')return varying(this).build(builder,this.nodeType);
    const row=builder.getAttribute(name,this.nodeType);
    row.node=filler;
    return row.name;
  }
}
const given=new Filled('color','vec4'),none=new Filled('color','vec4',false),gloss=new Filled('surface','vec2');
const cornered=materialColor.mul(given),painted=materialColor.mul(none);
const rough=materialRoughness.mul(gloss.x),metal=materialMetalness.mul(gloss.y);
const plain=m=>m.isMeshStandardNodeMaterial&&!m.isMeshPhysicalNodeMaterial&&!m.alphaTest&&!m.normalMap&&!m.bumpMap&&
  ['colorNode','emissiveNode','normalNode','opacityNode','lightsNode'].every(k=>!m[k]);
export function sharePaint(m,packedRough,packedMetal){
  const palette=m.roughnessNode===packedRough&&m.metalnessNode===packedMetal;
  if(!plain(m)||!palette&&(m.roughnessNode||m.metalnessNode))return;
  // A palette holds the whole number, not a share of the material's.
  if(palette)m.roughness=m.metalness=1;
  m.colorNode=m.vertexColors?cornered:painted;
  m.vertexColors=false;
  m.roughnessNode=rough;
  m.metalnessNode=metal;
  // Solid paint without a picture already has an alpha of one. Three would
  // write that out, and glass would need a program without the line.
  if(!m.map&&!m.transparent&&m.opacity===1&&m.blending===NormalBlending&&!m.alphaToCoverage)m.blending=NoBlending;
}

// The front of a one-sided surface faces the eye, so the sign is always one.
const facing=normalViewGeometry.mul(faceDirection);

// A fish and a lamp lens read their color as a vec3 themselves.
export function alike(m,plainColor=true){
  m.contextNode=plainColor?all:normals;
  if(m.side!==BackSide&&!m.flatShading&&!m.normalNode&&!m.bumpMap&&!m.normalMap)m.normalNode=facing;
}
