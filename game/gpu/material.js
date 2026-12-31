import {NodeMaterial} from 'three/webgpu';

// The base NodeMaterial constructor takes no options. Set the
// pass state explicitly so back faces, blending and depth writes survive.
export function nodePass(options={}){
  return Object.assign(new NodeMaterial(),{fog:false},options);
}
