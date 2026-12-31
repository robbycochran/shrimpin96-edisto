import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {endianness} from 'node:os';
import {gzipSync} from 'node:zlib';
import {chartDepth} from '../game/basin.js';
import {UNIT} from '../game/channel.js';
import {chartField,shoreDetail,shoreGrid,RES,SIZE} from '../game/shore-grid.js';
import {buildBed} from '../game/depth.js';
import {bottomAt} from '../game/tide.js';

// A noisy bank has millions of distinct floats, but the underlying
// distance field uses just a few thousand. Represent each by an index.
function contour(base){
  const palette=Float32Array.from(new Set(base)).sort();
  if(palette.length>65536)throw Error('Too many contour levels');
  const ids=new Map();
  palette.forEach((v,i)=>ids.set(v,i));
  const codes=new Uint16Array(base.length);
  for(let i=0;i<base.length;i++)codes[i]=ids.get(base[i]);
  // Differentiate horizontally, then vertically. The many constant slopes
  // turn into zeros. Both directions wrap in unsigned 16-bit arithmetic.
  for(let i=codes.length-1;i>0;i--)codes[i]-=codes[i-1];
  for(let i=codes.length-1;i>=RES;i--)codes[i]-=codes[i-RES];
  return {palette,codes};
}

// Keep literal runs wherever the corrected channels, beach or bay differ
// from the prediction. Compare and save raw float bits, including sign.
function strip({palette,codes},prediction,actual){
  const runs=[];
  for(let i=0;i<actual.length;){
    if(prediction[i]===actual[i]){i++;continue}
    const start=i;
    while(i<actual.length&&prediction[i]!==actual[i])i++;
    runs.push(start,i-start);
    for(let k=start;k<i;k++)runs.push(actual[k]);
  }
  const parts=[Uint32Array.of(palette.length),palette,codes,Uint32Array.from(runs)];
  return Buffer.concat(parts.map(data=>{
    const bytes=Buffer.from(data.buffer);
    if(endianness()==='BE')return data===codes?bytes.swap16():bytes.swap32();
    return bytes;
  }));
}

// Two bytes a sample, each as its difference from the row above. All the first
// bytes go ahead of all the second ones, because each compresses best among its
// own kind. The browser puts them back in pairs as they arrive.
export function bedRows(bed){
  const stride=2*RES,half=bed.length/2,bytes=Buffer.alloc(bed.length);
  for(let i=0;i<bed.length;i++)bytes[(i>>1)+(i&1)*half]=bed[i]-(i<stride?0:bed[i-stride]);
  return bytes;
}

// The compressed strips depend on a predicted shoreline. Their digests
// alone cannot describe how the browser reconstructs the final floats.
// Bump the schema if the stored views or their interpretation changes.
const schema='coast-v3';
const inputs=['shore-grid','big-bay','strand','channel','depth','tide','basin',
  'shore-worker','load-coast','coast-codec','packed','math'];
const source=name=>readFileSync(new URL('../game/'+name+'.js',import.meta.url));
export function coastKey(files,chart,read=source){
  const hash=createHash('sha256');
  const {seed,depth,bed,north,south}=files;
  hash.update(JSON.stringify([schema,RES,SIZE,UNIT,seed,chart,depth,bed,north,south]));
  for(const name of inputs){
    const bytes=read(name);
    hash.update(JSON.stringify([name,bytes.length])).update(bytes);
  }
  return 'coast-'+hash.digest('hex');
}

export function coastAssets(emit){
  const bands=chartDepth();
  // shoreGrid corrects bands in place, so include the original chart now.
  const chart=createHash('sha256').update(bands).digest('hex');
  const {field:base}=chartField(bands);
  const {field,depth,seed}=shoreGrid(bands);
  const bed=buildBed({field,depth},bottomAt);
  const half=field.length/2;
  const north=contour(base.subarray(0,half)),south=contour(base.subarray(half));
  shoreDetail(base);
  for(let i=0;i<base.length;i++)base[i]*=UNIT;
  const predicted=new Uint32Array(base.buffer),actual=new Uint32Array(field.buffer);
  function pack(name,data){
    const file='coast-'+name+'.bin';
    const packed=gzipSync(data,{level:9});
    packed[9]=255; // Portable gzip OS field, as in tidal-grid.bin.
    emit(file,packed);
    const integrity='sha256-'+createHash('sha256').update(packed).digest('base64');
    return {file,integrity,bytes:packed.length,raw:data.byteLength};
  }
  const files={seed,depth:pack('depth',depth),bed:pack('bed',bedRows(bed)),
    north:pack('north',strip(north,predicted.subarray(0,half),actual.subarray(0,half))),
    south:pack('south',strip(south,predicted.subarray(half),actual.subarray(half)))};
  return {...files,key:coastKey(files,chart)};
}
