// This import is rebased to the same-origin vendor copy by buildCrew.
import {MeshoptDecoder} from '../../node_modules/meshoptimizer/meshopt_decoder_reference.js';

self.postMessage({ready:true});
self.onmessage=({data:{id,count,stride,source,mode,filter}})=>{
  try{
    const result=new Uint8Array(count*stride);
    MeshoptDecoder.decodeGltfBuffer(result,count,stride,source,mode,filter);
    self.postMessage({id,result},[result.buffer]);
  }catch{
    self.postMessage({id,error:true});
  }
};
