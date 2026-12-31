// Offline only. Route on the original 13 m water mask before coarsening.
// Four face neighbours keep separate creeks apart even at diagonal corners.
import {bottomAt} from '../game/tide.js';
import {clamp,CELL,RES,SIZE} from '../game/basin.js';

export function waterPaths(field,n){
  const queue=new Int32Array(field.length),steps=new Int32Array(field.length);
  let count;
  function add(i,d){
    if(field[i]>0&&steps[i]===-1){
      steps[i]=d;
      queue[count++]=i;
    }
  }
  return function search(sources){
    steps.fill(-1);count=0;
    for(const i of sources)add(i,0);
    for(let k=0;k<count;k++){
      const i=queue[k],x=i%n,d=steps[i]+1;
      if(x)add(i-1,d);
      if(x<n-1)add(i+1,d);
      add(i-n,d);add(i+n,d);
    }
    return {steps,count};
  };
}

// Approximate the incoming tide by the gradient of water-path distance
// inland from an open Atlantic front. Diffuse only across wet faces so the
// gradient turns around bends and the staircase in the original grid fades.
function incoming(field,search){
  // The line x + z = 13.325 km sits seaward of all mapped land.
  const front=[];
  for(let x=0;x<RES;x++){
    const z=RES+1024-x;
    if(z<RES)front.push(z*RES+x);
  }
  const {steps}=search(front);
  let a=Float32Array.from(steps),b=a.slice();
  const indices=[];
  for(let i=0;i<a.length;i++){
    if(a[i]<0)continue;
    const along=RES+1024-i%RES-Math.floor(i/RES);
    if(along<=0)a[i]=b[i]=along;
    else indices.push(i);
  }
  for(let pass=0;pass<64;pass++){
    for(let k=0;k<indices.length;k++){
      const i=indices[k],x=i%RES;
      const l=x&&field[i-1]>0?a[i-1]:a[i],r=x<RES-1&&field[i+1]>0?a[i+1]:a[i];
      const u=field[i-RES]>0?a[i-RES]:a[i],d=field[i+RES]>0?a[i+RES]:a[i];
      b[i]=(l+r+u+d+2*a[i])/6;
    }
    [a,b]=[b,a];
  }
  return a;
}

// Sample smaller squares on bends and at station pins. Never put a dry
// cell inside a water square. Children are NW, NE, SW, SE in that order.
function partition(field,pins){
  const marks=new Uint8Array(field.length),shape=[],centres=[],sides=[];
  const tiles=new Int32Array(field.length).fill(-1);
  for(const i of pins)marks[i]=1;
  function tile(x,z,s){
    const first=x+z*RES,wet=field[first]>0;
    for(let r=0;r<s;r++)for(let c=0;c<s;c++){
      const i=first+r*RES+c;
      if(s>1&&((field[i]>0)!==wet||marks[i]||wet&&s>2&&field[i]<s*CELL)){
        shape.push(-1);
        const h=s/2;
        tile(x,z,h);tile(x+h,z,h);tile(x,z+h,h);tile(x+h,z+h,h);
        return;
      }
    }
    if(!wet){shape.push(0);return}
    for(let r=0;r<s;r++)tiles.fill(centres.length,first+r*RES,first+r*RES+s);
    shape.push(centres.length+1);
    sides.push(s);
    centres.push(first+(s>>1)*(RES+1));
  }
  for(let z=0;z<RES;z+=16)for(let x=0;x<RES;x+=16)tile(x,z,16);
  return {shape,centres,tiles,sides};
}

// Use the long axis of the visible water in a bend. Opposite directions
// describe the same axis, so average them as double angles. Stop every
// ray at the first bank, including dry corners on a diagonal step.
const rays=Array.from({length:16},(_,k)=>{
  const a=k*Math.PI/16;
  return {dx:Math.cos(a),dz:Math.sin(a),u:Math.cos(2*a),v:Math.sin(2*a)};
});
function channel(basin,potential,i){
  const {field,cellBand}=basin,x=i%RES,z=Math.floor(i/RES);
  const sample=j=>field[j]>0?potential[j]:potential[i];
  const u=sample(x<RES-1?i+1:i)-sample(x?i-1:i);
  const v=sample(i+RES)-sample(i-RES);
  let bearing=Math.atan2(v,u);
  function reach(dx,dz){
    let a=x,b=z;
    for(let k=1;k<=24;k++){
      const col=x+Math.round(k*dx),row=z+Math.round(k*dz);
      if(col<0||col>=RES||row<0||row>=RES)return 25;
      if(field[col+row*RES]<=0||field[a+row*RES]<=0||field[col+b*RES]<=0)return k;
      a=col;b=row;
    }
    return 25;
  }
  if(field[i]<200){
    let ax=0,az=0,sum=0;
    for(const ray of rays){
      const span=Math.min(16,reach(ray.dx,ray.dz))+Math.min(16,reach(-ray.dx,-ray.dz))-1;
      const weight=span*span;
      ax+=weight*ray.u;az+=weight*ray.v;sum+=weight;
    }
    const turn=Math.atan2(az,ax)-2*bearing;
    bearing+=.5*Math.atan2(Math.sin(turn),Math.cos(turn))*clamp(3*Math.hypot(ax,az)/sum);
  }
  const dx=-Math.sin(bearing),dz=Math.cos(bearing);
  const left=reach(-dx,-dz),right=reach(dx,dz);
  const width=(left+right-1)*CELL;
  const east=(x+.5)*CELL-SIZE/2,south=(z+.5)*CELL-SIZE/2;
  const bottom=bottomAt(field[i],cellBand(i),east,south);
  const shallow=.45+.55*clamp((bottom+.3)/2);
  const bank=.4+.6*clamp(field[i]/32);
  const pinch=1+.32*clamp((360-width)/260)*clamp((width-30)/45)*clamp(Math.min(left,right)/4);
  const offshore=clamp((east+south-5000)/12000);
  const channelWeight=1-.72*clamp((width-250)/370)*clamp(field[i]/140);
  return {bearing,gain:shallow*bank*pinch*(1-.6*offshore),channelWeight};
}

// Blend only the static geometry across wet tile faces. Keep station
// clocks separate, then restore each pin after smoothing. This limits
// jumps where a creek widens into a much coarser inlet tile.
function smoothChannels(basin,potential,{centres,tiles,sides}){
  const neighbours=new Int32Array(4*centres.length);
  let a=new Float32Array(neighbours.length),b=a.slice();
  for(let j=0;j<centres.length;j++){
    const i=centres[j],s=sides[j],left=(s>>1)+1,right=s-(s>>1);
    const {bearing,gain,channelWeight}=channel(basin,potential,i);
    const k=4*j;
    a[k]=Math.cos(bearing);a[k+1]=Math.sin(bearing);
    a[k+2]=gain;a[k+3]=channelWeight;
    const faces=[i%RES>=left?i-left:-1,i%RES+right<RES?i+right:-1,i-left*RES,i+right*RES];
    for(let f=0;f<4;f++){
      const tile=tiles[faces[f]];
      neighbours[k+f]=4*(tile>=0?tile:j);
    }
  }
  for(let pass=0;pass<16;pass++){
    for(let k=0;k<a.length;k+=4)for(let c=0;c<4;c++){
      b[k+c]=(a[k+c]*4+a[neighbours[k]+c]+a[neighbours[k+1]+c]+
        a[neighbours[k+2]+c]+a[neighbours[k+3]+c])/8;
    }
    [a,b]=[b,a];
  }
  return j=>({bearing:Math.atan2(a[j*4+1],a[j*4]),gain:a[j*4+2],channelWeight:a[j*4+3]});
}

// Keep a small stencil of the closest sites over water. Taper to zero at
// the fourth site so changing the last contributor does not make a seam.
export function contributors(distances,omit=-1){
  const nearest=[];
  for(let k=0;k<distances.length;k++){
    const d=distances[k];
    if(k===omit||d<0||(nearest.length===4&&d>=nearest[3].d))continue;
    let j=nearest.length;
    while(j&&d<nearest[j-1].d)j--;
    nearest.splice(j,0,{id:k,d});nearest.length=Math.min(nearest.length,4);
  }
  if(!nearest.length)return;
  const edge=nearest[3]?.d??Infinity;
  // Inverse distance through water. Keep more than one useful clock in
  // long unobserved reaches and taper near the cutoff.
  const weights=nearest.slice(0,3).map(({d})=>(1-(d/edge)**4)/Math.max(1,d));
  const sum=weights.reduce((a,b)=>a+b,0);
  if(!nearest[0].d)return {ids:[nearest[0].id,0,0],weights:[1,0,0]};
  if(!sum)return {ids:nearest.slice(0,3).map(s=>s.id),weights:[1/3,1/3,1/3]};
  return {ids:[0,1,2].map(k=>nearest[k]?.id??0),weights:[0,1,2].map(k=>(weights[k]||0)/sum)};
}

export function bakeCurrents(basin,stations){
  const pins=stations.map(({x,z})=>Math.floor(x/CELL+RES/2)+RES*Math.floor(z/CELL+RES/2));
  const search=waterPaths(basin.field,RES);
  const potential=incoming(basin.field,search);
  const grid=partition(basin.field,pins);
  const {shape,centres}=grid;
  const geometry=smoothChannels(basin,potential,grid);
  const paths=[],between=[];
  for(const pin of pins){
    const {steps}=search([pin]);
    paths.push(Int32Array.from(centres,i=>steps[i]));
    between.push(pins.map(i=>steps[i]));
  }
  const bytes=[],distances=new Int32Array(pins.length);
  let covered=0,isolated=0;
  for(const node of shape){
    if(node<=0){bytes.push(node===0?255:254);continue}
    for(let k=0;k<paths.length;k++)distances[k]=paths[k][node-1];
    const mix=contributors(distances);
    if(!mix){bytes.push(253);isolated++;continue}
    const {bearing,gain,channelWeight}=geometry(node-1);
    const [a,b]=mix.weights;
    const first=Math.round(a*255),second=Math.min(255-first,Math.round(b*255));
    // Restore the station's own amplitude and bearing at its pin. Over
    // 350 m, fade in the channel and depth adjustments.
    const local=clamp(distances[mix.ids[0]]*CELL/350);
    bytes.push(...mix.ids,first,second,Math.round(bearing*128/Math.PI)&255,
      Math.round(128*(1+local*(gain-1))),Math.round(255*local*channelWeight));
    covered++;
  }
  const {count}=search(pins);
  return {data:Uint8Array.from(bytes),covered,isolated,count,between,
    atPin:pins.map(i=>geometry(grid.tiles[i]))};
}
