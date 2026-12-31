// Bake the phone files from the regular, editable outfits. Each of these
// GLBs has a single BIN chunk and one tightly packed view per accessor.
// Refuse other layouts instead of rounding bytes belonging to a second
// attribute, a morph target or an embedded texture.
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {MeshoptEncoder} from 'meshoptimizer/encoder';
import sharp from 'sharp';
import {crewNames} from '../game/crew/skipper.js';

const extension='EXT_meshopt_compression';
const pad=n=>-n&3;
function glb(json,bin){
  const text=Buffer.from(JSON.stringify(json)),space=Buffer.alloc(pad(text.length),32);
  const header=Buffer.alloc(20),tail=Buffer.alloc(8);
  header.write('glTF');header.writeUInt32LE(2,4);
  header.writeUInt32LE(28+text.length+space.length+bin.length,8);
  header.writeUInt32LE(text.length+space.length,12);header.write('JSON',16);
  tail.writeUInt32LE(bin.length);tail.write('BIN\0',4);
  return Buffer.concat([header,text,space,tail,bin]);
}

function streams(model){
  const names=[];
  function mark(index,name){
    if(!Number.isInteger(index)||index<0||index>=model.accessors.length||names[index]&&names[index]!==name)
      throw Error('Ambiguous crew accessor');
    names[index]=name;
  }
  for(const mesh of model.meshes)for(const p of mesh.primitives){
    if((p.mode??4)!==4)throw Error('Expected indexed crew triangles');
    mark(p.indices,'indices');
    for(const [key,value] of Object.entries(p.attributes))mark(value,key);
    for(const morph of p.targets||[])for(const index of Object.values(morph))mark(index,'morph');
  }
  return names;
}

function round(data,key,a){
  const stride=key==='TANGENT'?4:3;
  if(a.componentType!==5126||a.type!=='VEC'+stride||data.length!==a.count*stride*4)
    throw Error('Expected float crew '+key);
  const position=key==='POSITION',scale=position?65536:1024;
  const values=new Float32Array(data.buffer,data.byteOffset,data.length/4);
  if(position){
    a.min=[Infinity,Infinity,Infinity];
    a.max=[-Infinity,-Infinity,-Infinity];
  }
  for(let i=0;i<values.length;i++){
    const v=Math.round(values[i]*scale)/scale||0;
    if(!Number.isFinite(values[i]))throw Error('Invalid crew '+key);
    values[i]=v;
    if(position){
      a.min[i%3]=Math.min(a.min[i%3],v);
      a.max[i%3]=Math.max(a.max[i%3],v);
    }
  }
}

// The original vertex order is significant for the jaw, lids and hands.
// Keep both scenes and every triangle. Only the index codec may rotate
// the first vertex within a triangle, preserving winding.
export async function packModel(source,part){
  await MeshoptEncoder.ready;
  if(source.length<28)throw Error('Expected a GLB 2.0 crew file');
  const end=20+source.readUInt32LE(12);
  if(source.toString('ascii',0,4)!=='glTF'||source.readUInt32LE(4)!==2||
     source.readUInt32LE(8)!==source.length||source.toString('ascii',16,20)!=='JSON'||
     source.toString('ascii',end+4,end+8)!=='BIN\0'||end+8+source.readUInt32LE(end)!==source.length)
    throw Error('Expected a GLB 2.0 crew file');
  const model=JSON.parse(source.subarray(20,end)),bin=Buffer.from(source.subarray(end+8));
  if(model.buffers.length!==1||model.buffers[0].uri||model.buffers[0].byteLength!==bin.length||
     model.accessors.length!==model.bufferViews.length||!model.extensionsRequired?.includes('EXT_texture_webp')||
     model.extensionsUsed.includes(extension))
    throw Error('Unsupported crew buffer layout');
  const names=streams(model),blocks=[];
  let offset=0,previousEnd=0;
  for(const [index,a] of model.accessors.entries()){
    const key=names[index],view=model.bufferViews[index],start=view.byteOffset??0;
    const stride=view.byteLength/a.count,indices=key==='indices';
    if(!key||a.bufferView!==index||a.sparse||a.byteOffset||view.byteStride||view.buffer!==0||view.extensions||
       !Number.isInteger(start)||start%4||start<previousEnd||start+view.byteLength>bin.length||
       !Number.isInteger(a.count)||a.count<1||!Number.isInteger(stride)||stride<1||stride>256||
       (indices?stride!==2||a.type!=='SCALAR'||a.componentType!==5123||a.count%3:stride%4))
      throw Error('Unsupported crew stream '+part+' #'+index);
    previousEnd=start+view.byteLength;
    const data=bin.subarray(start,start+view.byteLength);
    if(['POSITION','NORMAL','TANGENT'].includes(key))round(data,key,a);
    const mode=indices?'TRIANGLES':'ATTRIBUTES';
    const out=MeshoptEncoder.encodeGltfBuffer(data,a.count,stride,mode);
    view.buffer=1;
    view.extensions={[extension]:{buffer:0,byteOffset:offset,byteLength:out.length,
      byteStride:stride,count:a.count,mode}};
    const padding=Buffer.alloc(pad(out.length));
    blocks.push(out,padding);
    offset+=out.length+padding.length;
  }
  model.extensionsUsed.push(extension);
  model.extensionsRequired.push(extension);
  model.buffers=[{byteLength:offset},{byteLength:bin.length,extensions:{[extension]:{fallback:true}}}];
  for(const image of model.images){
    if(image.uri==='wisp.webp')continue;
    if(![part+'.webp',part+'-n.webp'].includes(image.uri))throw Error('Unexpected crew texture '+image.uri);
    image.uri='mobile/'+image.uri;
  }
  return gzipSync(glb(model,Buffer.concat(blocks)),{level:9});
}

export async function packTexture(source,normal){
  const [width,height]=normal?[512,448]:[1024,896];
  const image=sharp(source),meta=await image.metadata();
  if(meta.width!==2*width||meta.height!==2*height||meta.hasAlpha)
    throw Error('Expected an opaque crew atlas at '+2*width+' × '+2*height);
  return image.resize(width,height,{kernel:'lanczos3'})
    .webp({quality:92,smartSubsample:true,effort:6}).toBuffer();
}

export async function buildCrew(emit,solo){
  const vendor='meshoptimizer/meshopt_decoder_reference.js';
  // Keep the published decoder and its license together. Use the JS
  // decoder in a short-lived worker under the normal script policy.
  const license=readFileSync('node_modules/meshoptimizer/LICENSE.md','utf8');
  emit('vendor/'+vendor,'/*\n'+license+'\n*/\n'+readFileSync('node_modules/'+vendor,'utf8'));
  emit('crew/crew-worker.js',readFileSync('game/crew/crew-worker.js','utf8').replace('../../node_modules/','../vendor/'));
  emit('castaways/wisp.webp');
  for(const name of crewNames){
    emit('castaways/'+name+'-face.webp');
    for(const part of [name,name+'-shirt']){
      const file='castaways/'+part+'.glb',model=readFileSync('game/'+file);
      emit(file,model);
      if(solo)emit(file+'.bin',gzipSync(model,{level:9}));
      emit('castaways/'+part+'-mobile.glb.bin',await packModel(model,part));
      for(const suffix of ['.webp','-n.webp']){
        const image=part+suffix,source=readFileSync('game/castaways/'+image);
        emit('castaways/'+image,source);
        emit('castaways/mobile/'+image,await packTexture(source,suffix==='-n.webp'));
      }
    }
  }
}
