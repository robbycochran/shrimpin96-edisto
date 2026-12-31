import {extract} from './isofield.js';

self.onmessage=({data:{id,parts,step}})=>{
  const geometry=extract(parts,step);
  self.postMessage({id,geometry},Object.values(geometry).map(a=>a.buffer));
};
