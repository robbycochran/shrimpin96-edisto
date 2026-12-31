// What grows at each height of the tide, and its colors. Pilings, docks, ramps,
// oysters and mud all read these, so the bands meet at one level everywhere.
import {min,mix,smoothstep,vec3} from 'three/tsl';
import {fall} from './shore.js';

// Linear light. Algae is dark and saturated wet, pale olive once it dries.
export const wetSlime=vec3(.03,.072,.01),drySlime=vec3(.125,.15,.05),
  wetWeed=vec3(.03,.046,.009),dryWeed=vec3(.085,.085,.03),
  blackFilm=vec3(.036,.043,.02),barnacle=vec3(.36,.33,.27),salt=vec3(.4,.37,.3);
export const slimeColor=wet=>mix(drySlime,wetSlime,wet);
export const weedColor=wet=>mix(dryWeed,wetWeed,wet);
// How wet a point still is, by its height over the water.
export const dampness=over=>fall(.04,.42,over);

// Height is in metres over the shore's tide datum, and mark is the level of the
// highest tides, about .62 on a fixed piling. Add noise to the height first or
// every band is ruled. Each zone runs from 0 to 1.
// Oysters stop a metre over mean low water and barnacles climb 60 cm more
// (Ridge et al., and Bahr and Lanier 1981). The game's tide runs at .61 scale,
// so that is -.07 and .3 on the fixed land. A float carries its own low line.
export function tideZones(height,mark){
  return {
    // A dry line of salt, then black film, then green slime and hanging weed.
    dried:smoothstep(mark,mark.add(.12),height).mul(fall(mark.add(.14),mark.add(.55),height)),
    black:fall(mark.mul(.8),mark.mul(1.15).add(.04),height),
    green:fall(mark.mul(.5),mark.mul(.88),height).mul(smoothstep(-.75,-.2,height).mul(.6).add(.4)),
    weed:fall(mark.mul(.12),mark.mul(.6),height),
    barnacles:fall(min(mark.mul(.5),.2),min(mark,.36),height),
    oysters:fall(min(mark.mul(.3),-.12),min(mark.mul(.5),-.02),height)
  };
}
