import {coastFiles} from './coast-files.js';
import {coastBudget,loadCoast} from './load-coast.js';

const progress=phase=>self.postMessage({phase});
async function prepare({version,depth,soundings,chartMs,touch}){
  const network=self.navigator.connection;
  const skip=network?.saveData||['slow-2g','2g','3g'].includes(network?.effectiveType);
  const baked=skip?null:await loadCoast(coastFiles,depth.length,coastBudget(chartMs,touch),progress);
  let map;
  if(baked?.field)map={...baked,version,source:'precomputed'};
  else{
    const [{shoreGrid},{buildBed,sampleBottom}]=await Promise.all([import('./shore-grid.js'),import('./depth.js')]);
    const grid=shoreGrid(depth,progress);
    if(!baked)progress('bed');
    const bed=baked?.bed??buildBed(grid,sampleBottom(soundings));
    map={...grid,version,bed,source:baked?'seabed':'worker'};
  }
  const {packShore}=await import('./shore-grid.js');
  map.field=packShore(map.field);
  // Identify the inputs we actually used, independently of the page.
  map.coastKey=coastFiles?.key;
  return map;
}

self.onmessage=async({data})=>{
  try{
    const map=await prepare(data);
    self.postMessage({map},[map.field.buffer,map.depth.buffer,map.bed.buffer]);
  }catch{self.postMessage({map:null})}
};
