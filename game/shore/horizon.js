import * as T from 'three';
import {paint} from '../shapes.js';
import {randomSeed} from '../math.js';
import {RES,CELL,shoreReader} from '../shore-grid.js';
import {WOODS,BUILT,BARE} from '../cover.js';
import {beachAt} from '../channel.js';

// At water level the far bank is often only a few pixels high. Draw
// the same maritime trees in small stands at those actual bearings.
// They recede into haze without extending the depth range of the camera.
function silhouettes(atlas){
  const rnd=randomSeed(2655),image=atlas.image,cell=image.width/4;
  return paint(2048,256,c=>{
    for(let n=0;n<8;n++){
      c.save();c.translate(n%4*512,Math.floor(n/4)*128);
      c.beginPath();c.rect(2,0,508,128);c.clip();
      const crest=2+rnd()*4;
      c.fillStyle='#222e27';
      c.beginPath();c.moveTo(0,128);
      for(let x=0;x<=512;x+=8){
        const edge=Math.min(1,x/63,(512-x)/63);
        c.lineTo(x,111-edge*(23+3*Math.sin(x*.19+crest)));
      }
      c.lineTo(512,128);c.fill();
      for(let i=0;i<99;i++){
        const x=rnd()*482+15,edge=Math.min(1,x/78,(512-x)/78);
        const kind=rnd()<.26?3:Math.floor(rnd()*3);
        const h=edge*(kind===3?1.17:1)*(.48+.52*rnd())*(92+11*Math.sin(.052*x)+9*Math.sin(.015*x+crest));
        const w=h*(kind===3?.69:1+rnd()*.48);
        c.drawImage(image,kind*cell,0,cell,cell,x-w/2,114-h,w,h);
      }
      if(n>5)for(let i=0;i<7;i++){
        const x=21+rnd()*418,w=27+rnd()*39,y=94-rnd()*14;
        c.fillStyle=['#898677','#a89980','#958a7a'][i%3];
        c.fillRect(x,y,w,18);
        c.fillStyle='#343b3c';c.beginPath();
        c.moveTo(x-3,y);c.lineTo(x+w*.21,y-8);c.lineTo(x+w*.76,y-8);c.lineTo(x+w+2,y);c.fill();
        for(let a=3;a<w-4;a+=6)c.fillRect(x+a,y+3,3,6);
      }
      c.restore();
    }
  });
}
const noBeach=()=>false;

export function horizon(parent,basin,atlas,port){
  const mask=silhouettes(atlas),stride=6;
  const res=basin.res??RES,cell=basin.cell??CELL;
  const isBeach=basin.terrain?basin.terrain.beachAt??noBeach:beachAt;
  const shoreAt=shoreReader(basin.field);
  // Bin coastal stands once. No full-map scans as the boat moves.
  const bucket=32*cell,bins=new Map(),rnd=randomSeed(26119),patch=randomSeed(571);
  for(let z=3;z<res;z+=stride)for(let x=3;x<res;x+=stride){
    const k=z*res+x,d=shoreAt(k),kind=basin.cover(k);
    const forest=kind===WOODS||kind===BUILT;
    if(d>0||d< (forest?-355:-85))continue;
    const u=(x+.5-res/2)*cell,v=(z+.5-res/2)*cell;
    const id=Math.floor(u/bucket)*512+Math.floor(v/bucket);
    if(!bins.has(id))bins.set(id,[]);
    if(forest){
      const stand=.81+.14*Math.sin(u*.019-v*.006)+.11*Math.cos(v*.024+u*.013);
      bins.get(id).push(u,v,kind===WOODS?Math.floor(rnd()*6):6+Math.floor(2*rnd()),stand+.29*rnd());
    }else{
      // The low blade line continues across tidal flats with no woodland.
      // Bin only its seaward edge, alongside the existing distant stands.
      bins.get(id).push(u,v,kind===BARE||isBeach(u,v)?9:8,.82+.31*patch());
    }
  }
  // The strip of houses is too narrow to hit every 78 m habitat
  // sample. Carry its actual curve through the gaps in the far canopy.
  let prev;
  for(const {x,z,dx,dz,setback,rear,creek} of basin.shore?.lots??[]){
    if(rear||creek||prev&&Math.hypot(x-prev[0],z-prev[1])<63)continue;
    const u=x+dx*(setback+23),v=z+dz*(setback+23);
    const id=Math.floor(u/bucket)*512+Math.floor(v/bucket);
    if(!bins.has(id))bins.set(id,[]);
    bins.get(id).push(u,v,6+Math.floor(2*rnd()),.74+.23*rnd());
    prev=[x,z];
  }
  const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  // The banks only move between buckets or every 60 m. DynamicDrawUsage would make
  // Three upload all 16,384 stands again for each eye, even at rest.
  // Publish the changed prefix through needsUpdate below instead.
  const stands=new T.InstancedBufferAttribute(new Float32Array(4*16384),4);

  g.setAttribute('stand',stands);
  const mat=port.horizon(mask);
  const strip=new T.Mesh(g,mat);strip.frustumCulled=false;
  strip.renderOrder=1;
  strip.name='Distant wooded shore';strip.userData.urgent=2;strip.userData.opening=true;parent.add(strip);
  // Draw the farthest first. A stand blends its soft edge and also writes
  // depth, so drawing the near one early leaves a sky-colored outline.
  const near=new Float32Array(stands.array.length),keys=new Float64Array(stands.count);
  let last,sortedX,sortedZ;
  return (x,z)=>{
    const px=Math.floor(x/bucket),pz=Math.floor(z/bucket),key=px*512+pz;
    if(key===last&&Math.hypot(x-sortedX,z-sortedZ)<60)return;
    last=key;sortedX=x;sortedZ=z;
    let k=0;
    for(let i=-19;i<=19;i++)for(let j=-19;j<=19;j++){
      if(i*i+j*j>365)continue;
      const group=bins.get((px+i)*512+pz+j);
      if(!group||k+group.length>near.length)continue;
      near.set(group,k);k+=group.length;
    }
    const n=k/4,size=keys.length;
    for(let i=0;i<n;i++)keys[i]=Math.floor(8*Math.hypot(near[4*i]-x,near[4*i+1]-z))*size+i;
    keys.subarray(0,n).sort();
    for(let i=0;i<n;i++){
      const from=4*(keys[n-1-i]%size),to=4*i;
      for(let c=0;c<4;c++)stands.array[to+c]=near[from+c];
    }
    g.instanceCount=n;strip.visible=k>0;
    stands.clearUpdateRanges();if(k)stands.addUpdateRange(0,k);stands.needsUpdate=true;
  };
}
