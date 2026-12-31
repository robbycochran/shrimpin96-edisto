import {UNIT} from './channel.js';
import {RES,shoreDetail} from './shore-grid.js';

// Each strip contains a level count, Float32 levels, two-byte index
// differences and literal repairs. Reconstruct the levels before applying
// seeded detail to the full field, so the seam consumes no extra samples.
function expand(bytes,field){
  const words=new Uint32Array(bytes.buffer);
  const count=words[0],offset=(1+count)*4;
  if(!count||count>65536||offset+field.length*2>bytes.length)throw Error('Invalid coast strip');
  const levels=new Float32Array(bytes.buffer,4,count);
  const codes=new Uint16Array(bytes.buffer,offset,field.length);
  const n=codes.length,first=Math.min(RES,n);
  let id=0;
  // Separate row 0 from rows 1..N-1 to remove the per-cell branch across 4.15M samples.
  for(let i=0;i<first;i++){
    id=(id+codes[i])&65535;
    if(id>=count)throw Error('Unknown contour level');
    field[i]=levels[id];
  }
  for(let i=first;i<n;i++){
    const code=(codes[i]+codes[i-RES])&65535;
    codes[i]=code;
    id=(id+code)&65535;
    if(id>=count)throw Error('Unknown contour level');
    field[i]=levels[id];
  }
  return words.subarray(1+count+field.length/2);
}

function repair(runs,field){
  let end=0;
  for(let i=0;i<runs.length;){
    const start=runs[i++],n=runs[i++];
    if(!n||start<end||start+n>field.length||i+n>runs.length)throw Error('Invalid coast repair');
    field.set(runs.subarray(i,i+n),start);
    end=start+n;i+=n;
  }
}

export function restoreCoast(north,south,seed){
  const field=new Float32Array(RES*RES),half=field.length/2;
  const a=expand(north,field.subarray(0,half));
  const b=expand(south,field.subarray(half));
  // Fuse the final UNIT scale into shoreDetail to avoid an extra 33 MB DRAM pass.
  if(shoreDetail(field,{scale:UNIT})!==seed)throw Error('Incompatible shore detail');
  const bits=new Uint32Array(field.buffer);
  repair(a,bits.subarray(0,half));
  repair(b,bits.subarray(half));
  return field;
}
