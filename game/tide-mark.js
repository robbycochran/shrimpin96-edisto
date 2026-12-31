// Wood and mud stay wet for a while after the tide leaves them. The wet
// band is what the water covered in the last hour, so it needs no memory
// and a jump in time or place lands on the right one.
import {tideAt} from './almanac.js';
import {tideOffset} from './channel.js';

const soak=50*60000;
export const drop=ms=>Math.max(0,tideOffset(tideAt(ms).level)-tideOffset(tideAt(ms-soak).level));
// Both in world metres. Land is the height of the fixed shore over the
// water, wet the top of the damp band.
export const tideMark={land:{value:0},wet:{value:0}};
export function markTide(ms,land){
  tideMark.land.value=land;
  tideMark.wet.value=drop(ms);
}
