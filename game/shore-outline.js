import {UNIT} from './channel.js';

// Metres from a chart point to the edge of a traced outline, positive inside.
// NaN outside, so each caller falls back to the land cover there.
export function insideOf(outline,u,v){
  let inside=false,near=Infinity;
  for(let i=0,j=outline.length-1;i<outline.length;j=i++){
    const [a,b]=outline[i],[c,d]=outline[j];
    if((b>v)!==(d>v)&&u<(c-a)*(v-b)/(d-b)+a)inside=!inside;
    const t=Math.max(0,Math.min(1,((u-a)*(c-a)+(v-b)*(d-b))/((c-a)**2+(d-b)**2)));
    near=Math.min(near,Math.hypot(u-a-t*(c-a),v-b-t*(d-b)));
  }
  return inside?near*UNIT:NaN;
}
