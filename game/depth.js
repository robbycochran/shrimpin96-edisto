import {coastWeight,beachSlope,tideScale,tideDatum,UNIT} from './channel.js';
import {SIZE,RES,CELL,shoreReader} from './shore-grid.js';
import {clamp} from './math.js';

// The GPU channel also uses a square root, with an extra metre for
// drying mud. Filter the codes before decoding, just as the GPU does.
export const depthSpan=20;
export const encodeBottom=d=>Math.round(255*Math.sqrt(clamp((d+1)/depthSpan)));
export const decodeBottom=q=>(q/255)**2*depthSpan-1;

export const encodeBank=d=>clamp(Math.round(d/.4)+48,0,255);

// Plumes of deposited sand on the inlet flats, traced from the light
// streaks in the state aerial. Relief is a gameplay estimate. The long
// tapered lee is less steep than the upstream nose on each bar.
const bars=[
  [-279,245,52,37,12,.72],[-322,247,37,42,9,.41],
  [-344,274,22,42,9,.65],[-376,292,16,34,10,.69],
  [-445,306,52,12,16,.38],[-552,418,64,35,9,.57],
  [-487,442,108,38,16,.47],[-542,442,62,42,11,.41],
  [-198,91,29,24,8,.48],[-209,130,38,35,11,.58]
].map(([x,z,u,v,w,h])=>{
  const len=Math.hypot(u,v);
  return {x,z,dx:u/len,dz:v/len,len,w,h};
});
function deposit(x,z){
  x/=UNIT;z/=UNIT;
  let height=0;
  for(const b of bars){
    const a=x-b.x,c=z-b.z;
    const along=(a*b.dx+c*b.dz)/b.len;
    if(along<-.32||along>1.44)continue;
    const side=(a*b.dz-c*b.dx)/b.w;
    if(Math.abs(side)>2.5)continue;
    const length=along*(along<0?3.125:.69);
    const cross=(side-.39*along*along)/(1+.63*along);
    const ridge=Math.max(0,1-length*length-cross*cross);
    height=Math.max(height,b.h*ridge*ridge);
  }
  return height;
}
const shoalMaxX=-136*UNIT,shoalMinX=-586*UNIT,shoalMinZ=62*UNIT,shoalMaxZ=555*UNIT;
function edistoShoal(x,z,distance,band){
  if(band!==2||distance<=25||x>=shoalMaxX||x<=shoalMinX||z<=shoalMinZ||z>=shoalMaxZ)return 0;
  const t=(distance-25)/27;
  return deposit(x,z)*(t<0?0:t>1?1:t);
}

const bands=[2.4,1.3,.85,2.75,5.7,9.7];

/**
 * @typedef {{
 *   size?: number,
 *   bands?: readonly number[],
 *   coastWeight?: (x: number, z: number) => number,
 *   beachSlope?: number,
 *   tideScale?: number,
 *   tideDatum?: number,
 *   shoalHeight?: ((x: number, z: number, distance: number, band: number) => number) | null,
 * }} BottomOptions
 */

/** @param {{floor?: Uint16Array | null, side?: number} | null} soundings @param {BottomOptions} [options] */
export function sampleBottom(soundings,options={}){
  const floor=soundings?.floor??null,side=soundings?.side??0;
  const {size=SIZE,bands:table=bands,coastWeight:coastAt=coastWeight,
    beachSlope:slope=beachSlope,tideScale:scale=tideScale,tideDatum:datum=tideDatum,
    shoalHeight=edistoShoal}=options;
  const cells=side/size,hasFloor=Boolean(floor&&side>=2),maxIdx=side-1,halfSide=maxIdx*.5;
  function sounding(x,z,nominal){
    if(!hasFloor)return nominal;
    const u=x*cells+halfSide,v=z*cells+halfSide;
    if(u<0||v<0||u>=maxIdx||v>=maxIdx)return nominal;
    const a=u|0,b=v|0,k=a+b*side,f=nominal*1900;
    const fx=u-a,fy=v-b;
    const g00=floor[k]||f,g10=floor[k+1]||f;
    const g01=floor[k+side]||f,g11=floor[k+side+1]||f;
    const top=g00+(g10-g00)*fx;
    const bot=g01+(g11-g01)*fx;
    return (top+(bot-top)*fy)/1900;
  }

  return function bottomAt(distance,band,x=0,z=0){
    const coast=distance<145&&distance> -22?coastAt(x,z):0;
    const mud=(distance-5)*.097;
    let bottom=table[band];
    if(distance>35&&band>=2){
      // The detailed channel contours take precedence over coarse relief
      // close to a bank. Fade in the model beyond a half-cell diagonal.
      const measured=sounding(x,z,bottom);
      let trust=1;
      if(band!==2&&measured<bottom){
        const r=1-(bottom-measured)/2.6;
        trust=r<0?0:r>1?1:r;
      }
      const fade=(distance-35)/53;
      const w=trust*(fade<0?0:fade>1?1:fade);
      bottom=bottom+(measured-bottom)*w;
    }
    if(shoalHeight){
      // Preserve narrow aerial ridges without counting the same
      // shoal twice where it already appears in the relief model.
      const height=shoalHeight(x,z,distance,band);
      if(height>0){
        const target=table[2]-height;
        const clamped=target<bottom?target:bottom;
        const w=height/.32;
        bottom=bottom+(clamped-bottom)*(w<0?0:w>1?1:w);
      }
    }
    const edge=coast?mud+(distance*slope/scale-datum-mud)*coast:mud;
    return bottom<edge?bottom:edge;
  };
}

/**
 * @param {{field: Float32Array|Int16Array, depth?: Uint8Array, cellBand?: (index: number) => number, res?: number, size?: number, cell?: number}} basin
 * @param {(distance: number, band: number, x: number, z: number) => number} bottomAt
 * @param {{res?: number, size?: number, cell?: number}} [options]
 */
export function buildBed(basin,bottomAt,options={}){
  // R is signed distance for the solver. G packs the same game bottom
  // used by the depth gauge, so the overhead tint also responds to tide.
  // A finished basin packs its bands. A fresh grid still has one per byte.
  const res=options.res??basin.res??RES;
  const size=options.size??basin.size??SIZE;
  const cell=options.cell??basin.cell??(size===SIZE&&res===RES?CELL:size/res);
  const half=size/2;
  const data=new Uint8Array(res*res*2),shoreAt=shoreReader(basin.field);
  const {depth,cellBand}=basin;
  const direct=!cellBand&&Boolean(depth);
  for(let r=0,i=0,p=0;r<res;r++){
    const z=(r+.5)*cell-half;
    for(let c=0;c<res;c++,i++,p+=2){
      const d=shoreAt(i);
      const bk=Math.round(d/.4)+48;
      data[p]=bk<0?0:bk>255?255:bk;
      const x=(c+.5)*cell-half;
      const band=direct?depth[i]:cellBand(i);
      const t=(bottomAt(d,band,x,z)+1)/depthSpan;
      data[p+1]=Math.round(255*Math.sqrt(t<0?0:t>1?1:t));
    }
  }
  return data;
}
