import * as T from 'three';
import {ownAir} from './air.js';
import {describe,finish,traitsOf,wornAs} from './finishes.js';

// A painted batch is immutable. Keep named or textured finishes, custom
// shaders, clothing, labels and nonstandard raster state on their own draws.
const defaults=new T.MeshStandardMaterial();
const ignored=new Set(['uuid','color','roughness','metalness','side','envMapIntensity']);
const standard=Object.keys(defaults).filter(k=>!ignored.has(k)&&
  (defaults[k]===null||typeof defaults[k]!=='object'));
const _normalMatrix=new T.Matrix3();

function hasKeys(o){
  for(const k in o)if(Object.hasOwn(o,k))return true;
  return false;
}

export function paletteKey(m){
  // A described finish has its own shared surface.
  if(!ownAir(m)||traitsOf(m)||m.onBeforeCompile!==defaults.onBeforeCompile||m.constructor!==T.MeshStandardMaterial||hasKeys(m.userData))return null;
  if(!m.emissive.equals(defaults.emissive))return null;
  for(let i=0;i<standard.length;i++){
    const k=standard[i];
    if(m[k]!==defaults[k])return null;
  }
  let defCount=0;
  for(const k in m.defines)if(Object.hasOwn(m.defines,k))defCount++;
  if(defCount!==1||m.defines.STANDARD!==defaults.defines.STANDARD)return null;
  return m.side+':'+m.envMapIntensity;
}

export function plainGeometry(g){
  const {position,normal}=g.attributes;
  const xyz=a=>a.itemSize===3&&a.array instanceof Float32Array&&!a.isInterleavedBufferAttribute;
  return xyz(position)&&(!normal||xyz(normal))&&!hasKeys(g.morphAttributes);
}

// Transform positions and normals from `src` directly into the merged output
// buffers without cloning an intermediate BufferGeometry per child mesh.
export function copyTransformed(srcPos,srcNor,dstPos,dstNor,offset3,count,matrix){
  const e=matrix.elements;
  const len=count*3;
  // Fast path for affine translation-only transforms (the common case for
  // buildings, docks, posts and unrotated fittings).
  if(e[0]===1&&e[1]===0&&e[2]===0&&e[4]===0&&e[5]===1&&e[6]===0&&e[8]===0&&e[9]===0&&e[10]===1&&
     e[3]===0&&e[7]===0&&e[11]===0&&e[15]===1){
    const tx=e[12],ty=e[13],tz=e[14];
    if(tx===0&&ty===0&&tz===0){
      dstPos.set(srcPos,offset3);
    }else{
      for(let i=0,o=offset3;i<len;i+=3,o+=3){
        dstPos[o]=srcPos[i]+tx;
        dstPos[o+1]=srcPos[i+1]+ty;
        dstPos[o+2]=srcPos[i+2]+tz;
      }
    }
    if(srcNor&&dstNor){
      for(let i=0,o=offset3;i<len;i+=3,o+=3){
        const nx=srcNor[i],ny=srcNor[i+1],nz=srcNor[i+2];
        const inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
        dstNor[o]=nx*inv;dstNor[o+1]=ny*inv;dstNor[o+2]=nz*inv;
      }
    }
    return;
  }
  const e0=e[0],e1=e[1],e2=e[2],e3=e[3],e4=e[4],e5=e[5],e6=e[6],e7=e[7];
  const e8=e[8],e9=e[9],e10=e[10],e11=e[11],e12=e[12],e13=e[13],e14=e[14],e15=e[15];
  if(e3===0&&e7===0&&e11===0&&e15===1){
    for(let i=0,o=offset3;i<len;i+=3,o+=3){
      const x=srcPos[i],y=srcPos[i+1],z=srcPos[i+2];
      dstPos[o]=e0*x+e4*y+e8*z+e12;
      dstPos[o+1]=e1*x+e5*y+e9*z+e13;
      dstPos[o+2]=e2*x+e6*y+e10*z+e14;
    }
  }else{
    for(let i=0,o=offset3;i<len;i+=3,o+=3){
      const x=srcPos[i],y=srcPos[i+1],z=srcPos[i+2];
      const w=1/(e3*x+e7*y+e11*z+e15);
      dstPos[o]=(e0*x+e4*y+e8*z+e12)*w;
      dstPos[o+1]=(e1*x+e5*y+e9*z+e13)*w;
      dstPos[o+2]=(e2*x+e6*y+e10*z+e14)*w;
    }
  }
  if(srcNor&&dstNor){
    _normalMatrix.getNormalMatrix(matrix);
    const n=_normalMatrix.elements;
    const n0=n[0],n1=n[1],n2=n[2],n3=n[3],n4=n[4],n5=n[5],n6=n[6],n7=n[7],n8=n[8];
    for(let i=0,o=offset3;i<len;i+=3,o+=3){
      const nx=srcNor[i],ny=srcNor[i+1],nz=srcNor[i+2];
      const rx=n0*nx+n3*ny+n6*nz;
      const ry=n1*nx+n4*ny+n7*nz;
      const rz=n2*nx+n5*ny+n8*nz;
      const inv=1/(Math.sqrt(rx*rx+ry*ry+rz*rz)||1);
      dstNor[o]=rx*inv;dstNor[o+1]=ry*inv;dstNor[o+2]=rz*inv;
    }
  }
}

// These parts never share vertices between finishes. Store the original
// linear-light PBR values, with no sRGB conversion or eight-bit rounding.
export function paintedGeometry(sets){
  let n=0,hasWorn=false;
  for(const [m,parts] of sets){
    if(wornAs(m))hasWorn=true;
    for(const part of parts)n+=(part.isBufferGeometry?part:part.geometry).attributes.position.count;
  }
  const g=new T.BufferGeometry();
  const pos=new Float32Array(n*3),nor=new Float32Array(n*3);
  const color=new Float32Array(n*3),surface=new Float32Array(n*2);
  const kind=hasWorn?new Float32Array(n):null;
  let offset=0;
  for(const [m,parts] of sets){
    const r=m.color.r,gr=m.color.g,b=m.color.b;
    const rough=m.roughness,metal=m.metalness;
    const worn=hasWorn?wornAs(m):0;
    for(const entry of parts){
      const part=entry.isBufferGeometry?entry:entry.geometry;
      const matrix=entry.isBufferGeometry?null:entry.matrix;
      if(!part.attributes.normal){
        const tmp=new T.BufferGeometry().copy(part);
        if(matrix)tmp.applyMatrix4(matrix);
        tmp.computeVertexNormals();
        pos.set(tmp.attributes.position.array,offset*3);
        nor.set(tmp.attributes.normal.array,offset*3);
        tmp.dispose();
      }else if(matrix){
        copyTransformed(part.attributes.position.array,part.attributes.normal.array,
          pos,nor,offset*3,part.attributes.position.count,matrix);
      }else{
        pos.set(part.attributes.position.array,offset*3);
        nor.set(part.attributes.normal.array,offset*3);
      }
      const count=part.attributes.position.count;
      let cOff=offset*3,sOff=offset*2;
      for(let i=0;i<count;i++){
        color[cOff]=r;color[cOff+1]=gr;color[cOff+2]=b;cOff+=3;
        surface[sOff]=rough;surface[sOff+1]=metal;sOff+=2;
      }
      // A baked gradient uses the same linear color stream as flat paint.
      if(part.attributes.pigment)color.set(part.attributes.pigment.array,offset*3);
      if(kind&&worn)kind.fill(worn,offset,offset+count);
      offset+=count;
    }
  }
  g.setAttribute('position',new T.BufferAttribute(pos,3));
  g.setAttribute('normal',new T.BufferAttribute(nor,3));
  g.setAttribute('color',new T.BufferAttribute(color,3));
  g.setAttribute('surface',new T.BufferAttribute(surface,2));
  if(kind)g.setAttribute('worn',new T.BufferAttribute(kind,1));
  return g;
}

const palettes=new Map();
export function paletteMaterial(key,like,aged=false){
  if(aged)key+=':worn';
  if(!palettes.has(key))palettes.set(key,aged?describe(paletteCopy(like),{wornPalette:true}):paletteCopy(like));
  return palettes.get(key);
}

// A fitted helm shares the palette layout but owns moving hand contacts.
export function paletteCopy(like){
  const m=finish(0xffffff,1,0,{vertexColors:true,side:like.side,envMapIntensity:like.envMapIntensity});
  // The shared material reads roughness and metalness from the geometry's
  // surface attribute. Keep this copy out of a second palette.
  describe(m,{palette:true});
  return m;
}
