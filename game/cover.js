import {coverRows} from './cover-data.js';
import {unpackRuns} from './packed.js';

// Reclassified 10 m Sentinel land cover resampled at the chart cell centres.
// Every pair of 3-bit labels fits in one byte. Keep the charted depth separate.
export const WATER=0, MARSH=1, MEADOW=2, WOODS=3, BUILT=4, BARE=5;
export function makeCover(n){
  const packed=new Uint8Array(n*n/2);
  unpackRuns(coverRows,n,6,(value,start,end)=>{
    let p=start;
    if(p&1){
      packed[p>>1]|=value<<4;
      p++;
    }
    const span=end-p;
    if(span>=2){
      const pair=value*17,from=p>>1,to=end>>1;
      if(to-from<=16){
        for(let b=from;b<to;b++)packed[b]=pair;
      }else{
        packed.fill(pair,from,to);
      }
    }
    if(end&1)packed[end>>1]=value;
  });
  const read=i=>(packed[i>>1]>>((i&1)*4))&7;
  read.packed=packed;
  return read;
}
