import {UNIT} from './channel.js';
import {shapeBay} from './big-bay.js';
import {shapeStrand} from './strand.js';
import {clamp,mix,damp,randomSeed} from './math.js';

// Horizontal coordinates are metres east and south. The regional chart and boats share the same scale.
// A positive sample means water, zero is the bank.
export const SIZE = 5760*UNIT, RES = 2880, CELL = SIZE / RES;
export {clamp,mix,damp,randomSeed};

const CHAMFER_DIAG=2*Math.SQRT2;

// Tiny per-row helpers let V8/JSC tier up to native code by row ~5 on cold load
// instead of delaying OSR across a multi-pass function.
function chamferForwardRow(d,row,res){
  const end=row+res-1;
  let p=row-res+1,left=d[row],pL=d[p-1],pC=d[p];
  for(let n=row+1;n<end;n++,p++){
    const pR=d[p+1];
    const a=pL<pR?pL:pR,b=left<pC?left:pC;
    const c=Math.min(b+2,a+CHAMFER_DIAG),cur=d[n];
    if(c<cur){d[n]=c;left=Math.fround(c);}else{left=cur;}
    pL=pC;pC=pR;
  }
}

function chamferBackwardRow(d,row,res){
  const last=res-1;
  let p=row+res+last-1,right=d[row+last],pR=d[p+1],pC=d[p];
  for(let n=row+last-1;n>row;n--,p--){
    const pL=d[p-1];
    const a=pL<pR?pL:pR,b=right<pC?right:pC;
    const c=Math.min(b+2,a+CHAMFER_DIAG),cur=d[n];
    if(c<cur){d[n]=c;right=Math.fround(c);}else{right=cur;}
    pR=pC;pC=pL;
  }
}

// Two chamfer sweeps turn depth bands into signed distance to the bank.
export function chartField(depth,res=RES){
  const len=depth.length,d=new Float32Array(len).fill(96);
  const last=res-1;
  // Seed bank edges while sliding horizontal water flags in registers.
  for(let z=1;z<last;z++){
    const row=z*res,end=row+last;
    let wPrev=depth[row]>=2,wCur=depth[row+1]>=2;
    for(let i=row+1;i<end;i++){
      const wNext=depth[i+1]>=2;
      if(wCur!==wPrev||wCur!==wNext||wCur!==(depth[i-res]>=2)||wCur!==(depth[i+res]>=2))d[i]=.8;
      wPrev=wCur;wCur=wNext;
    }
  }
  for(let j=1;j<last;j++)chamferForwardRow(d,j*res,res);
  for(let j=last-1;j>=1;j--)chamferBackwardRow(d,j*res,res);
  for(let i=0;i<len;i++)d[i]=(depth[i]>=2?d[i]:-d[i])+.64;
  return {field:d,depth};
}

// Big Bay Creek has an uncharted gap by Live Oak Landing. Connect it
// along the aerial centreline and widen narrow runs for fishing and turns.
export const reaches=[
  [[-792,-683,14],[-819,-642,12],[-833,-613,12],[-853,-592,11]],
  [[102,38,10],[146,60,7],[180,84,8],[214,102,7],[247,117,7],[279,120,7],[325,115,7],[367,115,8],[385,105,9],
   [395,86,10],[400,59,10],[410,30,11],[421,1,12],[425,-22,12],[423,-43,10],[413,-61,10],
   [382,-88,11],[346,-103,11],[331,-109,10],[316,-160,9],[291,-210,8],[251,-230,8],
   [192,-240,7],[150,-273,6],[102,-284,6]],
  [[103,-284,6],[68,-294,6],[25,-289,5],[-27,-265,7],[-66,-256,9]]
];
// The land classifier reads pieces of the SC 174 deck as tiny islands.
// Restore the water under the bridge before adding its real piers.
const underpass=[[174,-2335,11],[192,-2343,11],[212,-2353,10]];
const detailOctaves=[[38,.56],[17,.34],[7,.23],[3,.16],[1,.12]];

/**
 * @typedef {{
 *   res?: number,
 *   unit?: number,
 *   paths?: readonly (readonly (readonly number[])[])[],
 *   detailSeed?: number,
 *   octaves?: readonly (readonly number[])[],
 *   shapers?: readonly ((field: Float32Array, depth: Uint8Array, res: number) => void)[],
 * }} ShoreOptions
 */

/** @type {ShoreOptions} */
export const edistoShore={
  res:RES,
  unit:UNIT,
  paths:[...reaches,underpass],
  detailSeed:8326,
  octaves:detailOctaves,
  shapers:[shapeBay,shapeStrand]
};

// Add one octave of shoreline variation. Only the two rows surrounding a
// sample contribute. Round noise to Float32 as in the original square grid,
// and consume its border too. The same random stream places piers and lots.
export function roughenShore(field,side,rand,span,amount){
  if(span===1){
    for(let y=0,start=0;y<side;y++,start+=side){
      for(let x=0;x<side;x++)field[start+x]+=amount*Math.fround(rand()*2-1);
      rand(); // Consume the trailing border sample on each row.
    }
    // Consume the unused final lower border row so the PRNG state matches.
    for(let i=0;i<=side;i++)rand();
    return;
  }
  const count=Math.ceil(side/span)+1;
  const column=new Uint32Array(side),weight=new Float64Array(side);
  for(let x=0;x<side;x++){
    const t=x%span/span;
    column[x]=Math.floor(x/span);
    weight[x]=t*t*(3-2*t);
  }

  // A full row of horizontal interpolants is shared by up to 38 scan
  // lines. Keep them as doubles to preserve the original rounding order.
  const points=new Float32Array(count);
  let upper=new Float64Array(side),lower=new Float64Array(side);
  function fill(values){
    for(let i=0;i<count;i++)points[i]=rand()*2-1;
    for(let x=0;x<side;x++){
      const n=column[x],a=points[n];
      values[x]=a+(points[n+1]-a)*weight[x];
    }
  }
  fill(upper);
  for(let row=0;row<side;row+=span){
    fill(lower);
    const end=Math.min(side,row+span);
    for(let y=row;y<end;y++){
      const start=y*side;
      const t=(y-row)/span,v=t*t*(3-2*t);
      if(!v){
        for(let x=0;x<side;x++)field[start+x]+=amount*upper[x];
      }else{
        for(let x=0;x<side;x++){
          const a=upper[x];
          field[start+x]+=amount*(a+(lower[x]-a)*v);
        }
      }
    }
    const hold=upper;upper=lower;lower=hold;
  }
}

// The page keeps its distances to the shore in two bytes a cell, on a square
// scale: a millimetre apart at the waterline, four centimetres at 640 m. Land
// stays land and water stays water, however thin the strip.
const farthest=640,finest=farthest/32767**2;
export function packShore(field){
  const packed=new Int16Array(field.length);
  for(let i=0;i<field.length;i++){
    const d=field[i],n=Math.min(32767,Math.round(Math.sqrt(Math.abs(d)/finest)));
    if(d)packed[i]=Math.sign(d)*Math.max(1,n);
  }
  return packed;
}
// Metres in either form. A grid made on the page itself is never packed.
export const shoreReader=field=>field instanceof Int16Array?
  i=>field[i]*Math.abs(field[i])*finest:i=>field[i];

export const index = (p,res=RES) => clamp(Math.floor(p/2+res/2),0,res-1);

const INV2P31=1/2147483648;

// Tiny per-row helpers for the 4-coarse + 1-fine Edisto octave stack so JITs
// compile the scanline kernel on cold run 1 without branch-feedback deopts.
function detailRow4(field,start,res,u0,l0,v0,a0,u1,l1,v1,a1,u2,l2,v2,a2,u3,l3,v3,a3,fineAmt,s){
  for(let x=0;x<res;x++){
    let f=field[start+x],p=u0[x];
    f=Math.fround(f+a0*(p+(l0[x]-p)*v0));
    p=u1[x];f=Math.fround(f+a1*(p+(l1[x]-p)*v1));
    p=u2[x];f=Math.fround(f+a2*(p+(l2[x]-p)*v2));
    p=u3[x];f=Math.fround(f+a3*(p+(l3[x]-p)*v3));
    s=(Math.imul(1664525,s)+1013904223)>>>0;
    field[start+x]=f+fineAmt*Math.fround(s*INV2P31-1);
  }
  return (Math.imul(1664525,s)+1013904223)>>>0;
}

function detailRow4Scaled(field,start,res,u0,l0,v0,a0,u1,l1,v1,a1,u2,l2,v2,a2,u3,l3,v3,a3,fineAmt,scale,s){
  for(let x=0;x<res;x++){
    let f=field[start+x],p=u0[x];
    f=Math.fround(f+a0*(p+(l0[x]-p)*v0));
    p=u1[x];f=Math.fround(f+a1*(p+(l1[x]-p)*v1));
    p=u2[x];f=Math.fround(f+a2*(p+(l2[x]-p)*v2));
    p=u3[x];f=Math.fround(f+a3*(p+(l3[x]-p)*v3));
    s=(Math.imul(1664525,s)+1013904223)>>>0;
    field[start+x]=Math.fround(f+fineAmt*Math.fround(s*INV2P31-1))*scale;
  }
  return (Math.imul(1664525,s)+1013904223)>>>0;
}

// The packed coast uses the same deterministic detail as its predictor.
// Precompute coarse octave control grids in exact PRNG order, then apply all
// octaves in one cache-resident scan over `field` while keeping exact Float32
// rounding after every octave.
/**
 * @param {Float32Array} field
 * @param {{res?: number, seed?: number, octaves?: readonly (readonly number[])[], scale?: number}} [options]
 */
export function shoreDetail(field,{res=RES,seed=8326,octaves=detailOctaves,scale=1}={}){
  if(!octaves.length){
    if(scale!==1)for(let i=0;i<field.length;i++)field[i]*=scale;
    return seed;
  }
  // Fall back to sequential roughenShore if an interior octave uses span<=1.
  for(let o=0;o<octaves.length-1;o++){
    if(octaves[o][0]<=1){
      const rand=randomSeed(seed);
      for(const [span,amount] of octaves)roughenShore(field,res,rand,span,amount);
      if(scale!==1)for(let i=0;i<field.length;i++)field[i]*=scale;
      return rand.state();
    }
  }
  // Same Numerical Recipes LCG as math.js randomSeed, kept in a local uint32
  // register (no nested closure capture) so JITs keep it in a CPU register.
  let s=seed>>>0;
  const lastIdx=octaves.length-1;
  const hasFine=octaves[lastIdx][0]===1;
  const fineAmt=hasFine?octaves[lastIdx][1]:0;
  const coarseCount=hasFine?lastIdx:octaves.length;
  const scaled=scale!==1;
  const layers=[];
  for(let o=0;o<coarseCount;o++){
    const [span,amount]=octaves[o];
    const count=Math.ceil(res/span)+1;
    const grid=new Float32Array(count*count);
    for(let i=0;i<grid.length;i++){
      s=(Math.imul(1664525,s)+1013904223)>>>0;
      grid[i]=s*INV2P31-1;
    }
    const col=new Uint32Array(res),wt=new Float64Array(res);
    for(let x=0;x<res;x++){
      const t=x%span/span;
      col[x]=Math.floor(x/span);
      wt[x]=t*t*(3-2*t);
    }
    const upper=new Float64Array(res),lower=new Float64Array(res);
    for(let x=0;x<res;x++){
      const n=col[x],a=grid[n];
      upper[x]=a+(grid[n+1]-a)*wt[x];
    }
    layers.push({span,amount,count,grid,col,wt,upper,lower,band:-1,v:0});
  }
  for(let y=0,start=0;y<res;y++,start+=res){
    for(let k=0;k<coarseCount;k++){
      const L=layers[k],b=Math.floor(y/L.span);
      if(b!==L.band){
        if(L.band>=0){const hold=L.upper;L.upper=L.lower;L.lower=hold;}
        L.band=b;
        const off=(b+1)*L.count,g=L.grid,col=L.col,wt=L.wt,lo=L.lower;
        for(let x=0;x<res;x++){
          const n=off+col[x],a=g[n];
          lo[x]=a+(g[n+1]-a)*wt[x];
        }
      }
      const t=(y-b*L.span)/L.span;
      L.v=t*t*(3-2*t);
    }
    if(coarseCount===4&&hasFine){
      const L0=layers[0],L1=layers[1],L2=layers[2],L3=layers[3];
      s=scaled
        ?detailRow4Scaled(field,start,res,L0.upper,L0.lower,L0.v,L0.amount,L1.upper,L1.lower,L1.v,L1.amount,L2.upper,L2.lower,L2.v,L2.amount,L3.upper,L3.lower,L3.v,L3.amount,fineAmt,scale,s)
        :detailRow4(field,start,res,L0.upper,L0.lower,L0.v,L0.amount,L1.upper,L1.lower,L1.v,L1.amount,L2.upper,L2.lower,L2.v,L2.amount,L3.upper,L3.lower,L3.v,L3.amount,fineAmt,s);
    }else{
      for(let k=0;k<coarseCount;k++){
        const L=layers[k],u=L.upper,l=L.lower,v=L.v,amt=L.amount;
        for(let x=0;x<res;x++){
          const a=u[x];
          field[start+x]+=amt*(a+(l[x]-a)*v);
        }
      }
      if(hasFine){
        for(let x=0;x<res;x++){
          s=(Math.imul(1664525,s)+1013904223)>>>0;
          field[start+x]+=fineAmt*Math.fround(s*INV2P31-1);
        }
        s=(Math.imul(1664525,s)+1013904223)>>>0;
      }
      if(scaled){
        for(let x=0;x<res;x++)field[start+x]*=scale;
      }
    }
  }
  if(hasFine){
    // Consume the unused final lower border row so the returned seed matches.
    for(let i=0;i<=res;i++)s=(Math.imul(1664525,s)+1013904223)>>>0;
  }
  return s;
}

// The generator state after the final octave determines pier and house
// placement. Carry it with the field so every path resumes at the same lot.
/** @param {Uint8Array} depth @param {((phase: string) => void) | null} [progress] @param {ShoreOptions} [options] */
export function shoreGrid(depth,progress=null,options=edistoShore){
  const {res=RES,unit=UNIT,paths=edistoShore.paths,detailSeed=8326,
    octaves=detailOctaves,shapers=edistoShore.shapers}=options;
  const {field}=chartField(depth,res);
  for (const path of paths) {
    for (let k = 1; k < path.length; k++) {
      const [ax,az,r] = path[k-1], [bx,bz,s] = path[k];
      const dx=bx-ax, dz=bz-az, inv=1/(dx*dx+dz*dz);
      const span=Math.max(r,s)+96;
      const left=index(Math.min(ax,bx)-span,res), right=index(Math.max(ax,bx)+span,res);
      const top=index(Math.min(az,bz)-span,res), bottom=index(Math.max(az,bz)+span,res);
      for(let j=top;j<=bottom;j++) {
        const z=(j+.5)*2-res-az;
        for(let i=left;i<=right;i++) {
          const x=(i+.5)*2-res-ax;
          const t=clamp((x*dx+z*dz)*inv), u=x-dx*t, v=z-dz*t;
          const d=mix(r,s,t)-Math.sqrt(u*u+v*v), n=j*res+i;
          const h=Math.max(4-Math.abs(field[n]-d),0);
          field[n]=Math.max(field[n],d)+h*h/16;
        }
      }
    }
  }
  progress?.('creeks');
  // Break up the straight banks at several salt-creek scales.
  const seed=shoreDetail(field,{res,seed:detailSeed,octaves});
  progress?.('strand');
  for(const shape of shapers)shape(field,depth,res);
  for(let i=0;i<field.length;i++)field[i]*=unit;
  return {field,depth,seed};
}
