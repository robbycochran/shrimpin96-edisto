// Spray between the eye and a low sun. Drops bend most of the light they catch
// only slightly, so thin spray flares in the sun's own color when you look
// toward it. Where the water is thick the light can't get through, and the side
// you see stays gray. The bow spray, the prop spray and the cloud from a landing
// all use this, so they match.
import {cameraPosition,clamp,dot,exp,max,mix,normalize,uniform,vec3} from 'three/tsl';
import {lighting} from '../sky.js';
import {link} from './air.js';

// Direct light on the boat: trees, clouds and rain take it away, and a full moon
// gives less than a tenth of what the sun does.
const direct=uniform(0).onRenderUpdate(()=>Math.min(1,lighting.direct.value/4));
export const backlight={
  // A tight flare around the sun on a broad, weak glow. Worked out at the
  // corners of each puff, since it changes slowly across one.
  toward(at){
    const c=dot(normalize(at.sub(cameraPosition)),link(lighting.sun));
    return exp(c.sub(1).mul(7)).add(max(0,c).mul(.22)).mul(direct);
  },
  // The near side of thick water loses the sun and turns gray. What gets
  // through is redder the lower the sun is.
  through(color,glow,thick){
    const low=mix(vec3(1),vec3(1.05,.73,.34),link(lighting.warmth));
    return color.mul(clamp(glow,0,1).mul(-.5).add(1)).add(link(lighting.lightColor).mul(low,glow,mix(2.2,.25,thick)));
  }
};
