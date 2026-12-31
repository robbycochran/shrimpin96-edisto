import {clamp,mix} from './math.js';
import {bankAt,noise,onSlipway} from './bank.js';
import {sites} from './wildlife/habitat.js';

// Where the current eats into the marsh, the grass ends at a dark wall of
// mud. The four-metre bed can only slope there. Split the cells the shore
// runs through into a level top, a face and the old mud at its foot. The
// water, the depth and every hull still use the bed without the wall.
export const cutLimit=33*33*2*18;
const soften=t=>{t=clamp(t);return t*t*(3-2*t)};

// Animals, docks and what people left beside them stand on the bank
// without the wall. Keep it away from each of them, and from the lawns
// between neighbouring docks. Each entry is a line and its clear distance.
const yards=new WeakMap();
function keptClear(basin,x,z){
  let map=yards.get(basin);
  if(!map){
    yards.set(basin,map=new Map());
    const add=(ax,az,bx,bz,r)=>{
      const line=[ax,az,bx-ax,bz-az,r],m=r+6;
      for(let i=Math.floor((Math.min(ax,bx)-m)/64);i<=(Math.max(ax,bx)+m)/64;i++){
        for(let j=Math.floor((Math.min(az,bz)-m)/64);j<=(Math.max(az,bz)+m)/64;j++){
          const id=i*4096+j;
          if(!map.has(id))map.set(id,[]);
          map.get(id).push(line);
        }
      }
    };
    for(const [a,b] of sites)add(a,b,a,b,9);
    const {piers=[]}=basin.shore??{};
    for(const [i,p] of piers.entries()){
      const q=piers[i+1],back=(p.back??10)-1.5;
      add(p.x,p.z,p.x+p.dx*back,p.z+p.dz*back,17);
      if(q&&Math.hypot(q.x-p.x,q.z-p.z)<60)add(p.x,p.z,q.x,q.z,17);
    }
  }
  let clear=1;
  for(const [a,b,u,v,r] of map.get(Math.floor(x/64)*4096+Math.floor(z/64))??[]){
    const t=clamp(((x-a)*u+(z-b)*v)/(u*u+v*v||1));
    clear=Math.min(clear,clamp((Math.hypot(x-a-u*t,z-b-v*t)-r)/6));
  }
  return clear;
}

// A creek cuts the outside of its bends and drops mud on the inside. Look
// along the shore both ways. Outside a bend, both looks end on dry land.
const reachAlong=34;
export function bendAt(basin,x,z){
  const e=5,d=basin.distance(x,z),gx=basin.distance(x+e,z)-d,gz=basin.distance(x,z+e)-d,l=Math.hypot(gx,gz);
  if(l<e*.3)return -1;
  const nx=gx/l,nz=gz/l,u=x-nx*d,v=z-nz*d;
  // The current needs room to run. Dead ends and ditches do not cut.
  if(basin.distance(u+nx*15,v+nz*15)<7)return -1;
  const a=basin.distance(u-nz*reachAlong,v+nx*reachAlong);
  if(a>18)return -1;
  const b=basin.distance(u+nz*reachAlong,v-nx*reachAlong);
  return -(Math.max(a,-20)+Math.max(b,-20))/(2*reachAlong)-.35*clamp(Math.max(a,b)/reachAlong);
}

// How much of a wall stands here, from 0 to 1. Building shores, landings
// and beaches keep their slope. Oysters grow on the mud below it.
export function cutBankAt(basin,x,z){
  // Slumped gaps break the longer cuts. They also rule out some of the shore.
  const gaps=soften(noise(x*.047,z*.047+80)*4.4-.7);
  if(gaps<.01)return 0;
  const reach=gaps*soften((bendAt(basin,x,z)-bendLow)*bendRise);
  if(reach<.01||onSlipway(x,z,14))return 0;
  const clear=keptClear(basin,x,z);
  if(!clear)return 0;
  const {land,sand,reeds,strand,slips,ramp,urban}=bankAt(basin,x,z,1);
  if(strand||slips||ramp)return 0;
  return reach*clear*soften(Math.max(reeds,land)*2.6-1)*clamp(1-sand*4)*clamp(1-urban*2);
}
const bendLow=.03,bendRise=9;
export const cutTop=(x,z)=>.54+.32*noise(x*.11,z*.11+40);
// The sod stays level for a few metres, then settles into the marsh.
export const cutLift=(x,z,d,k)=>d>0&&k?k*cutTop(x,z)*clamp((10-d)*.2):0;

// Replace crossed cells in the index and add their points after the grid.
export function cutBanks(basin,grid,used,strength,rich,sprout){
  const rows=4;
  const {position,color,edge,index,stride,bed}=grid;
  let cursor=grid.first,kept=0;
  const extra=[],seen=new Map();
  const face=(a,b,c)=>{if(a!==b&&b!==c&&a!==c)extra.push(a,b,c)};
  function add(x,y,z,sand,land,reed,d,kind=0){
    const n=cursor++;
    position[n*3]=x;position[n*3+1]=y;position[n*3+2]=z;
    color[n*3]=sand;color[n*3+1]=land;color[n*3+2]=reed;
    edge[n*2]=d;edge[n*2+1]=kind;
    return n;
  }
  // One column of the wall. A shared column is built once per tile, and
  // from world positions only, so the next tile makes the same one.
  // `fall` is how far the old bed drops with each metre from the bank.
  function column(x,z,y,fall,k,land,reed){
    const e=.6;
    const gx=basin.distance(x+e,z)-basin.distance(x-e,z),gz=basin.distance(x,z+e)-basin.distance(x,z-e);
    const l=Math.hypot(gx,gz)||1,nx=gx/l,nz=gz/l;
    // Here and there the sod has slipped. The edge dips and steps back, and
    // what fell lies as a low heap against the foot.
    const slip=k*soften(noise(x*.71+60,z*.71)*5-2.9),crumb=noise(x*1.27,z*1.27+21)-.5;
    const full=mix(y,Math.max(y,cutTop(x,z)),k),top=full-(full-y)*clamp(.5*slip+k*(.14+.5*crumb));
    const free=k*(1.2*(noise(x*.39+9,z*.39)-.5)+.5*crumb-.12)-.3*slip,run=k*(.42+.3*noise(x*.6,z*.6+5)+.35*slip);
    // A hull stops 1.26 m from the bank, so nothing may reach that far.
    // The chart is steeper than the ground in tight bends. Look, then pull in.
    let lip=free;
    for(let i=0;i<9&&lip>-1&&basin.distance(x+nx*(lip+run+.04),z+nz*(lip+run+.04))>1.2;i++)lip-=.2;
    const out=(r,h,s,g,c)=>add(x+nx*r,h,z+nz*r,s,g,c,-r);
    // Grass grows right over the edge. Its twin starts the wet mud, which
    // slopes out, bulges, and is the flat's own mud again at the foot.
    // The ground between the stems is dark thatch.
    const first=out(lip,top,-.6*k*clamp(reed*2-land),Math.max(land,.5*k),reed);
    out(lip,top,-.7*k,land*(1-k),reed*(1-k));
    // The foot lies on the old bed. Any higher, and the flat beside it tips
    // and catches the light on its own.
    const foot=y-fall*(lip+run);
    out(lip+run*.45,mix(foot,top,.5+.14*crumb),-k,land*(1-k),0);
    out(lip+run,foot,-.22*k,land*(1-k),reed*(1-k));
    if(rich&&land>.45&&k>.4&&lip===free){
      // Roots of the trees behind hang down the face in loose bunches.
      const bunch=(noise(x*.9+3,z*.9)-.5)*3;
      for(let i=0;i<5;i++){
        if(noise(x*4.3+i*11,z*4.3)<.42)continue;
        const at=bunch+(i-2)*.23+.6*(noise(x*3.1+i*7,z*3.1)-.5),w=.01+.022*noise(z*2.7,x*2.7+i*5);
        const hung=.16+.62*noise(x*1.9,z*1.9+i*3),sway=1.1*(noise(x*2.3+i*9,z*2.3)-.5);
        const hang=(s,r,h,c)=>add(x+nx*r-nz*s,h,z+nz*r+nx*s,.15*c,.115*c,.085*c,-r,2+h);
        face(hang(at-w,lip-.06,top+.03,1),hang(at+w,lip-.06,top+.03,.8),hang(at+sway,lip+.2,top-hung,.6));
      }
    }
    if(k>.12)sprout(x-nx*(.5-lip),z-nz*(.5-lip),full,k,land,reed,x+nx*(lip-.12),z+nz*(lip-.12),top);
    return first;
  }
  function crossing(a,b){
    const id=Math.min(a,b)*65536+Math.max(a,b);
    let hit=seen.get(id);
    if(hit)return hit;
    if(a>b)[a,b]=[b,a];
    const da=edge[a*2],db=edge[b*2],pa=a*3,pb=b*3;
    const at=t=>[mix(position[pa],position[pb],t),mix(position[pa+2],position[pb+2],t)];
    let t=da/(da-db);
    // The chart line bends between two samples. One correction finds it.
    const d=-basin.distance(...at(t));
    t=clamp(d*da<0?t*da/(da-d):t+(1-t)*d/(d-db),.03,.97);
    const [x,z]=at(t),k=mix(strength(a),strength(b),t);
    const wet=da<db?pa:pb,dry=da<db?pb:pa;
    const land=color[dry+1],reed=mix(mix(color[pa+2],color[pb+2],t),color[dry+2],k);
    const y=mix(bed[a],bed[b],t),fall=(bed[dry/3]-bed[wet/3])/(Math.abs(da)+Math.abs(db));
    hit={k,x,z,y,fall,land,reed,n:column(x,z,y,fall,k,land,reed)};
    seen.set(id,hit);
    return hit;
  }
  const fan=points=>{for(let i=2;i<points.length;i++)face(points[0],points[i-1],points[i])};
  // Join two chains of points that share both ends.
  function zip(a,b){
    const gap=(p,q)=>Math.hypot(position[p*3]-position[q*3],position[p*3+2]-position[q*3+2]);
    let i=0,j=0;
    while(i<a.length-1||j<b.length-1){
      const side=j===b.length-1||i<a.length-1&&gap(a[i+1],b[j])<gap(a[i],b[j+1]);
      if(side){face(a[i],b[j],a[i+1]);i++}
      else{face(a[i],b[j],b[j+1]);j++}
    }
  }
  for(let f=0;f<used;f+=6){
    const n=index[f+2],nw=n-stride-1,sw=n-1,ne=n-stride;
    const land=(edge[nw*2]>0)+(edge[sw*2]>0)+(edge[ne*2]>0)+(edge[n*2]>0);
    if(!land||land===4||!(strength(nw)||strength(sw)||strength(ne)||strength(n))){
      if(kept!==f)for(let i=0;i<6;i++)index[kept+i]=index[f+i];
      kept+=6;continue;
    }
    const cell=[nw,sw,n,ne],dry=cell.map(q=>edge[q*2]>0);
    // Start on dry ground that follows water, then walk around the cell.
    const start=dry.findIndex((v,i)=>v&&!dry[(i+3)%4]);
    const shore=[],flats=[];
    for(let i=0;i<4;i++){
      const s=(start+i)%4,next=(s+1)%4;
      if(dry[s]&&!dry[(s+3)%4])shore.push([crossing(cell[(s+3)%4],cell[s])]);
      if(dry[s])shore.at(-1).push(cell[s]);
      else flats.push(cell[s]);
      if(dry[s]&&!dry[next]){
        const q=crossing(cell[s],cell[next]);
        shore.at(-1).push(q);flats.push(q);
      }
      if(!dry[s]&&dry[next])flats.push(crossing(cell[s],cell[next]));
    }
    const toe=new Map();
    for(const run of shore){
      const p=run[0],q=run.at(-1),k=(p.k+q.k)/2;
      const line=[p,q];
      const span=Math.hypot(p.x-q.x,p.z-q.z),parts=k>.08?Math.min(rich?3:2,Math.floor(span/(rich?1.25:2.4))):1;
      for(let m=1;m<parts;m++){
        // Break the straight run again, on the real shoreline.
        const t=m/parts;
        let x=mix(p.x,q.x,t),z=mix(p.z,q.z,t);
        const e=.6,gx=basin.distance(x+e,z)-basin.distance(x-e,z),gz=basin.distance(x,z+e)-basin.distance(x,z-e);
        const l=Math.hypot(gx,gz)||1,move=clamp(basin.distance(x,z),-.7,.7);
        x-=gx/l*move;z-=gz/l*move;
        line.splice(m,0,{k,x,z,n:column(x,z,mix(p.y,q.y,t),mix(p.fall,q.fall,t),k,mix(p.land,q.land,t),mix(p.reed,q.reed,t))});
      }
      const ground=run.slice(1,-1);
      zip(line.map(v=>v.n),[p.n,...ground,q.n]);
      for(let i=1;i<line.length;i++)for(let r=1;r<rows-1;r++){
        const a=line[i-1].n+r,b=line[i].n+r;
        face(a,b,a+1);face(b,b+1,a+1);
      }
      if(line.length>2)toe.set(q,line.slice(1,-1).reverse());
    }
    if(shore.length===1){
      const q=shore[0].at(-1),p=shore[0][0],foot=[q,...toe.get(q)??[],p];
      zip(foot.map(v=>v.n+rows-1),[q.n+rows-1,...flats.filter(v=>typeof v==='number'),p.n+rows-1]);
    }else{
      const ring=[];
      for(const v of flats){
        ring.push(typeof v==='number'?v:v.n+rows-1);
        for(const m of toe.get(v)??[])ring.push(m.n+rows-1);
      }
      fan(ring);
    }
  }
  index.set(extra,kept);
  return {used:kept+extra.length,first:cursor};
}
