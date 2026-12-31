import * as T from 'three';
import {clamp,randomSeed} from './math.js';
import {MARSH,MEADOW} from './cover.js';
import {UNIT,beachAt} from './channel.js';
import {creekGullies} from './shore/creekside.js';
import {marinaGullies} from './shore/marina-shore.js';
import {oakDistance} from './shore/live-oak.js';
import {nearSlips} from './shore/marina.js';
import {pointUV,yardAt} from './shore/point.js';

// The chart stops at creeks about 13 m wide. From above, a real marsh is
// drained by many more: muddy fingers 1-5 m across that leave the channel,
// wander inland, fork and die out in the grass. Three ACE Basin marshes
// average 90-170 m of creek per hectare. Grow them once per block from the
// charted banks. They are painted on the ground and thin the grass. They
// never change the depth, the shoreline or where a hull can go.
const traced=[...creekGullies,...marinaGullies];
const block=384,step=3,reach=290;
export const rillCells=64,rillSpan=2048;
const cell=2,far=22.5;
// One byte holds the distance to the edge of the nearest rill, in metres,
// from 3 m inside it to 22.5 m out in the grass.
export const decodeRill=byte=>byte/10-3;
const encode=d=>Math.round(clamp((d+3)/25.5)*255);

export function rillNetwork(basin){
  const blocks=new Map();
  const inland=(x,z)=>-basin.distance(x,z);
  function wild(x,z){
    const kind=basin.habitat(x,z);
    return (kind===MARSH||kind===MEADOW)&&!beachAt(x,z)&&!nearSlips(x,z)&&
      oakDistance(x,z)>16&&!yardAt(pointUV(x,z))&&(inland(x,z)>55||!basin.residential(x,z));
  }
  function grow(bx,bz){
    const rand=randomSeed(Math.imul(bx,73856093)^Math.imul(bz,19349663)^6151);
    const taken=new Map(),lines=[];
    const key=(x,z)=>Math.floor(x/16)*65536+Math.floor(z/16);
    // Leave a strip of grass between neighbours. A branch may start on
    // its parent, so ignore that one line until it has pulled away.
    function crowded(x,z,gap,parent,travelled){
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        for(const [u,v,id] of taken.get(key(x+i*16,z+j*16))??[]){
          if(id===parent&&travelled<gap*1.7)continue;
          if((u-x)**2+(v-z)**2<gap*gap)return true;
        }
      }
      return false;
    }
    function trace(x,z,heading,length,width,parent,order){
      const id=lines.length,points=[],phase=rand()*6.283;
      const wave=.13+.07*rand(),swing=(order?.5:.72)+.3*rand();
      let base=heading;
      for(let s=0;s<length;s+=step){
        const d=inland(x,z);
        if(s>9&&(d<1.5||!wild(x,z)||crowded(x,z,order?14:23,parent,s)))break;
        points.push(x,z,Math.max(.32,width*Math.pow(1-s/length,.62)));
        // Drain toward the bank. Far inside the marsh the slope is
        // too faint to follow, so a creek mostly keeps its own course.
        const gx=inland(x+5,z)-inland(x-5,z),gz=inland(x,z+5)-inland(x,z-5);
        const slope=Math.sqrt(gx*gx+gz*gz);
        if(slope>.5){
          const turn=Math.atan2(gz,gx)-base;
          base+=Math.atan2(Math.sin(turn),Math.cos(turn))*(order?.025:.09);
        }
        base+=(rand()-.5)*.17;
        const a=base+swing*Math.sin(s*wave+phase);
        x+=step*Math.cos(a);z+=step*Math.sin(a);
      }
      if(points.length<15)return;
      lines.push({points,order});
      for(let i=0;i<points.length;i+=3){
        const k=key(points[i],points[i+1]);
        if(!taken.has(k))taken.set(k,[]);
        taken.get(k).push([points[i],points[i+1],id]);
      }
      return id;
    }
    function fork(id,order){
      if(id===undefined)return [];
      const {points}=lines[id],children=[],count=points.length/3;
      let side=rand()<.5?1:-1;
      for(let i=5+Math.floor(rand()*5);i<count-3;i+=8+Math.floor(rand()*9)){
        const k=i*3,x=points[k],z=points[k+1];
        const heading=Math.atan2(z-points[k-5],x-points[k-6])+side*(.85+.45*rand());
        const child=trace(x,z,heading,(count-i)*step*(.42+.4*rand())+12,points[k+2]*.66,id,order);
        if(child!==undefined)children.push(child);
        side*=-1;
      }
      return children;
    }
    const trunks=[],mouths=[],n=block/16;
    for(const [kind,...spots] of traced){
      const side=Math.max(0,kind);
      const path=[];
      for(let i=0;i<spots.length;i+=2)path.push(new T.Vector2(spots[i]*UNIT,spots[i+1]*UNIT));
      const [mouth,next]=path;
      if(Math.floor(mouth.x/block)!==bx||Math.floor(mouth.y/block)!==bz)continue;
      // Carry the mouth out past the mud, wherever the chart has the bank.
      const out=mouth.clone().sub(next).setLength(step);
      for(let i=0;!side&&i<15&&inland(mouth.x,mouth.y)>-3.5;i++)mouth.add(out);
      if(!side)mouths.push([mouth.x,mouth.y]);
      const curve=new T.SplineCurve(path),count=Math.ceil(curve.getLength()/step),points=[],id=lines.length;
      for(let i=0;i<=count;i++){
        const {x,y}=curve.getPointAt(i/count);
        // A tidal cut keeps its width, with banks that wander in and out.
        points.push(x,y,kind<0?(4.9+.8*Math.sin(i*.9)+.5*Math.sin(i*2.3))*Math.pow(1-i/(count+1),.3):
          Math.max(.4,(side?1.2:2.4)*Math.pow(1-i/(count+1),.62)));
        const k=key(x,y);
        if(!taken.has(k))taken.set(k,[]);
        taken.get(k).push([x,y,id]);
      }
      lines.push({points,order:side});
    }
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      let x=bx*block+(i+rand())*16,z=bz*block+(j+rand())*16;
      const size=rand(),d=inland(x,z);
      if(d<1||d>17||!wild(x,z))continue;
      const spacing=48+48*rand();
      if(mouths.some(([u,v])=>(u-x)**2+(v-z)**2<spacing*spacing))continue;
      const gx=inland(x+4,z)-inland(x-4,z),gz=inland(x,z+4)-inland(x,z-4),slope=Math.sqrt(gx*gx+gz*gz);
      if(slope<1)continue;
      // Open the mouth into the channel, past the mud at low water.
      x-=gx/slope*(d+3.5);z-=gz/slope*(d+3.5);
      mouths.push([x,z]);
      const length=60+(reach-70)*Math.pow(size,1.7);
      const id=trace(x,z,Math.atan2(gz,gx)+(rand()-.5)*.7,length,.75+length*.0068,-1,0);
      if(id!==undefined)trunks.push(id);
    }
    // All the trunks claim their ground before any branch fills the gaps.
    const second=trunks.flatMap(id=>fork(id,1));
    for(const id of second)fork(id,2);
    for(const line of lines){
      const p=line.points;
      line.x0=line.z0=Infinity;line.x1=line.z1=-Infinity;
      for(let i=0;i<p.length;i+=3){
        line.x0=Math.min(line.x0,p[i]);line.x1=Math.max(line.x1,p[i]);
        line.z0=Math.min(line.z0,p[i+1]);line.z1=Math.max(line.z1,p[i+1]);
      }
    }
    return lines;
  }
  function linesNear(x0,z0,x1,z1){
    const found=[];
    // Blocks regrow identically, so a long trip need not keep them all.
    if(blocks.size>96)blocks.clear();
    for(let i=Math.floor((x0-reach)/block);i<=Math.floor((x1+reach)/block);i++){
      for(let j=Math.floor((z0-reach)/block);j<=Math.floor((z1+reach)/block);j++){
        const id=i*4096+j;
        if(!blocks.has(id))blocks.set(id,grow(i,j));
        for(const line of blocks.get(id)){
          if(line.x1>=x0&&line.x0<=x1&&line.z1>=z0&&line.z0<=z1)found.push(line);
        }
      }
    }
    return found;
  }
  let scratch=new Float32Array(rillCells*rillCells);
  // Rasterize the distance to nearby segments. It interpolates cleanly, so
  // two-metre cells still give a one-metre creek a smooth, unbroken edge.
  function tile(x,z,size=rillCells*cell){
    const n=size/cell,lines=linesNear(x-far,z-far,x+size+far,z+size+far);
    if(!lines.length)return null;
    const total=n*n;
    if(scratch.length!==total)scratch=new Float32Array(total);
    const nearest=scratch;
    nearest.fill(far);
    // Two steps make one segment. The bends are far longer than six metres.
    for(const {points:p} of lines)for(let j=0,i;j<p.length-3;j=i){
      i=Math.min(j+6,p.length-3);
      const ax=p[j]-x,az=p[j+1]-z,bx=p[i]-x,bz=p[i+1]-z;
      const pad=far+2,left=Math.max(0,Math.floor((Math.min(ax,bx)-pad)/cell)),right=Math.min(n-1,Math.ceil((Math.max(ax,bx)+pad)/cell));
      const top=Math.max(0,Math.floor((Math.min(az,bz)-pad)/cell)),bottom=Math.min(n-1,Math.ceil((Math.max(az,bz)+pad)/cell));
      if(left>right||top>bottom)continue;
      const dx=bx-ax,dz=bz-az,l=dx*dx+dz*dz||1,r0=p[j+2],dr=p[i+2]-r0;
      for(let v=top;v<=bottom;v++){
        const pz=(v+.5)*cell-az,row=v*n;
        for(let u=left;u<=right;u++){
          const px=(u+.5)*cell-ax,t=clamp((px*dx+pz*dz)/l);
          const ex=px-t*dx,ez=pz-t*dz,k=row+u;
          const r=r0+t*dr,limit=nearest[k]+r;
          // Reject cells farther than the current minimum before taking sqrt.
          if(limit>0){
            const d2=ex*ex+ez*ez;
            if(d2<limit*limit){
              const d=Math.sqrt(d2)-r;
              if(d<nearest[k])nearest[k]=d;
            }
          }
        }
      }
    }
    const out=new Uint8Array(total);
    for(let k=0;k<total;k++)out[k]=encode(nearest[k]);
    return out;
  }
  return {tile,linesNear};
}

// A 16 by 16 tile torus. The visible ring spans at most 14 tiles, so an
// arriving strip only overwrites ground that has already left the view.
export function rillAtlas(){
  const n=rillSpan/cell,data=new Uint8Array(n*n).fill(255);
  const texture=new T.DataTexture(data,n,n,T.RedFormat);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  const slots=new Array(256),wrap=i=>((i%16)+16)%16;
  return {texture,put({ix,iz,rills}){
    const u=wrap(ix),v=wrap(iz),slot=v*16+u;
    if(slots[slot]===(rills??null))return;
    slots[slot]=rills??null;
    for(let j=0;j<rillCells;j++){
      const row=(v*rillCells+j)*n+u*rillCells;
      if(rills)data.set(rills.subarray(j*rillCells,(j+1)*rillCells),row);
      else data.fill(255,row,row+rillCells);
    }
    texture.needsUpdate=true;
  }};
}
