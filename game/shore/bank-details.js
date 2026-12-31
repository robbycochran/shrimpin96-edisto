import {describe,worn} from '../finishes.js';
import * as T from 'three';
import {Vector3} from 'three';
import {fixedPlacement} from '../placement.js';
import {look} from '../governor.js';
import {groins} from '../strand.js';
import {randomSeed,mix} from '../math.js';
import {finish,paint,ditherFade,shoreBatch,batch,box,footless,rod,trimBox} from '../shapes.js';
import {bankAt,shellDensity,onSlipway} from '../bank.js';
import {hasWalkover} from './lots.js';
import {MAIN_DETAIL,DECK_DETAIL} from '../mirror.js';
import {MARSH} from '../cover.js';
import {grassClearance} from './cordgrass.js';
import {UNIT} from '../channel.js';

// Low rows of granite armour. The crest descends towards the end of
// each line and the outer blocks lie lower on both sides. All rocks
// rise and fall with the beach and share a single weathered material.
export function armourStone(land){
  const rand=randomSeed(1906830);
  const grains=paint(256,256,(ctx,w,h)=>{
    ctx.fillStyle='#95948f';ctx.fillRect(0,0,w,h);
    for(let i=0;i<14500;i++){
      const r=i<160?12:i<810?4:1.2;
      ctx.fillStyle=rand()<.53?'#15171950':'#efead951';
      ctx.fillRect(rand()*w,rand()*h,r*rand()+.5,r*rand()+.5);
    }
  });
  const granite=finish(0xbcbdbb,.76,.039,{map:grains,bumpMap:grains,bumpScale:.079});
  describe(granite,{granite:true});
  const shape=look('creek')?new T.DodecahedronGeometry(1):new T.IcosahedronGeometry(1);
  const points=shape.attributes.position;
  for(let k=0;k<points.count;k++){
    const x=points.getX(k),y=points.getY(k),z=points.getZ(k);
    points.setXYZ(k,x+.21*y*z,y-.12*z+.16*x,z+.21*y*x-.105*x);
  }
  shape.computeVertexNormals();
  const tr=new T.Object3D(),tone=new T.Color();
  const rows=groins.map(({x,z,dx,dz,span,loose,radius})=>{
    const width=loose?5:3;
    const row=shoreBatch(shape,granite,Math.ceil(span+21)*width*2);
    row.position.set(x,0,z);row.rotation.y=Math.atan2(-dx,-dz);
    row.name='Edisto Beach · granite armour';
    let count=0;
    for(let j=0;j<width;j++){
      const lateral=(j-(width-1)*.5)*.8;
      for(let v=span-.5*rand();v> -17;v-=.62+rand()*.321){
        const u=lateral+.34*(rand()-.5);
        const cap=.97-.46*(v+17)/(17+span)-.56*Math.abs(u)/radius;
        tr.scale.set(.59+.311*rand(),.54+.23*rand(),.61+.32*rand());
        tr.rotation.set(rand()*3.1,rand()*1.6,rand()*1.83);
        tr.position.set(u,cap-.68+.32*rand(),v);
        tr.updateMatrix();row.setMatrixAt(count,tr.matrix);
        tone.setHSL(.056+rand()*.1,.024+rand()*.14,.34+.62*rand());
        row.setColorAt(count++,tone);
      }
    }
    row.count=count;row.receiveShadow=true;row.computeBoundingSphere();land.add(fixedPlacement(row));
    return row;
  });
  for(const row of rows)ditherFade(row,370,455);
  return (x,z)=>{
    for(const row of rows)row.visible=(x-row.position.x)**2+(z-row.position.z)**2<500**2;
  };
}

// Timber walkovers from the oceanfront houses across the dunes. The 2003
// aerial shows them at about half the houses, straight out from the porch to
// the open sand. One bay is repeated, and each stretch of beach is one draw.
const bay=2.4,stretch=130;

// Deck heights from the house to the beach. The deck clears the dune, never
// climbs steeply, and comes down to the sand at the last bay.
export function deckLine(l,ground){
  const from=l.setback-7,n=Math.max(2,Math.floor((from-13)/bay)),out=[];
  for(let i=0;i<=n;i++){
    const s=from-i*bay;
    out.push({s,y:ground(l.x+l.dx*s,l.z+l.dz*s)+(i===n?.12:.85)});
  }
  const steep=.24*bay;
  for(let i=n-1;i>=0;i--)out[i].y=Math.min(Math.max(out[i].y,out[i+1].y-steep),out[i+1].y+(i===n-1?1.1:3*steep));
  return out;
}

export function walkovers(land,basin,full){
  const g=new T.Group(),far=full?455:330;
  const deck=worn(finish(0xa39a86,.88,0,{side:T.DoubleSide}),'board'),post=worn(finish(0x81745f,.88,0,{side:T.DoubleSide}),'timber');
  // The underside and the joints between bays never show.
  trimBox(box(g,deck,0,-.05,0,1.3,.1,bay+.04),3,4,5);
  for(const a of [-.66,.66]){
    footless(rod(g,post,[a,-1.5,0],[a,.92,0],.075,.07,full?6:3));
    trimBox(box(g,deck,a,.93,0,.13,.05,bay+.04),3,4,5);
    if(full)box(g,post,a,.5,0,.04,.11,bay+.04);
  }
  if(full)for(let k=1;k<9;k++)box(g,post,0,.003,bay*(k/9-.5),1.3,.006,.018);
  batch(g,{palette:true});
  const [{geometry,material}]=g.children;
  // Lots run in order along the beach. A row fades by the distance to its
  // middle, so keep each one short.
  const sets=[];
  for(const l of basin.shore.lots)if(hasWalkover(l)){
    const first=sets.at(-1)?.[0];
    if(first&&Math.hypot(l.x-first.x,l.z-first.z)<stretch)sets.at(-1).push(l);
    else sets.push([l]);
  }
  const at=new T.Object3D();
  at.rotation.order='YXZ';
  const rows=sets.map(lots=>{
    const lines=lots.map(l=>deckLine(l,(x,z)=>bankAt(basin,x,z).y));
    const count=lines.reduce((n,line)=>n+line.length-1,0);
    const x=lots.reduce((n,l)=>n+l.x,0)/lots.length,z=lots.reduce((n,l)=>n+l.z,0)/lots.length;
    const row=shoreBatch(geometry,material,count);
    let n=0;
    lots.forEach((l,i)=>{
      for(let k=1;k<lines[i].length;k++){
        const a=lines[i][k-1],b=lines[i][k],s=(a.s+b.s)*.5;
        at.position.set(l.x+l.dx*s-x,(a.y+b.y)*.5,l.z+l.dz*s-z);
        // Local z runs from the beach up to the house.
        at.rotation.set(-Math.atan2(a.y-b.y,bay),Math.atan2(l.dx,l.dz),0);
        at.updateMatrix();row.setMatrixAt(n++,at.matrix);
      }
    });
    row.position.set(x,0,z);row.name='Edisto Beach · walkovers';
    row.receiveShadow=true;row.castShadow=false;row.computeBoundingSphere();
    // Too far up the sand to show in the water of a small screen.
    if(!full){row.layers.set(MAIN_DETAIL);row.layers.enable(DECK_DETAIL)}
    land.add(fixedPlacement(row));
    return ditherFade(row,far-85,far);
  });
  return (x,z)=>{
    for(const row of rows)row.visible=(x-row.position.x)**2+(z-row.position.z)**2<far**2;
  };
}

// Intertidal deadfalls and storm-snapped snags. Build them into the same
// indexed buffer as the bank, keeping their weathered sides visible from
// any bearing without issuing another draw per log or per branch.
export function deadfalls(sites,mobile,position,colors,uv,faces,shade){
  const tau=2*Math.PI,up=new Vector3(0,1,0),east=new Vector3(1,0,0);
  const axis=new Vector3(),u=new Vector3(),v=new Vector3();
  const origin=new Vector3();
  for(const [x,y,z,height,lean,angle,seed,bleached] of sites){
    const rnd=randomSeed(seed);
    const fallen=lean>1,steps=fallen?7:9,root=height*(fallen?.038:.032);
    const grey=(bleached?.85:.57)+.44*rnd(),bark=(bleached?.88:.6)+(bleached?.15:.4)*rnd();
    origin.set(x,y-(fallen?.065:.49),z);
    const heading=(a,h)=>new Vector3(Math.cos(a),h,Math.sin(a)).normalize();
    function limb(start,dir,len,r,n,sides,bend,light){
      const path=[start];
      // Parallel transport avoids twisting the grain at each elbow.
      const along=dir.clone(),side=new Vector3().crossVectors(dir,Math.abs(dir.y)>.85?east:up).normalize();
      for(let j=0;j<n;j++){
        along.x+=bend*(rnd()-.5);
        along.z+=bend*(rnd()-.5);
        along.y+=bend*(rnd()-.39);
        if(fallen&&r===root)along.y=.058*Math.sin(4.1*j)+dir.y;
        path.push(path[j].clone().addScaledVector(along.normalize(),len/n));
      }
      const station=rnd()*139;
      for(let j=0;j<=n;j++){
        const center=path[j],t=j/n;
        axis.subVectors(path[Math.min(j+1,n)],path[Math.max(j-1,0)]).normalize();
        v.crossVectors(axis,side).normalize();u.crossVectors(v,axis);side.copy(u);
        const w=r*(1-.853*t)*(1+.24*rnd()+(j===0?.25:0));
        if(j&&r>.029){
          const a=path[j-1];
          shade.push(a.x,a.z,Math.max(0,a.y-y),center.x,center.z,Math.max(0,center.y-y),w);
        }
        const base=position.length/3;
        for(let k=0;k<=sides;k++){
          const a=tau*k/sides,du=w*Math.cos(a),dv=w*Math.sin(a);
          const dx=u.x*du+v.x*dv,dy=u.y*du+v.y*dv,dz=u.z*du+v.z*dv;
          const bright=(.78+.21*rnd()+.122*dy/w)*light*grey;
          position.push(center.x+dx,center.y+dy,center.z+dz);
          colors.push(.52*bright,.452*bright,.381*bright*bark);
          uv.push(station+t*len,2+k/sides);
          if(!j||!k)continue;
          const b=base+k,a0=b-1-sides;
          faces.push(a0-1,a0,b-1,b-1,a0,b);
        }
        if(j===n)for(let k=2;k<sides;k++)faces.push(base,base+k-1,base+k);
      }
      return path;
    }
    const dir=new Vector3(Math.cos(angle)*Math.sin(lean),Math.cos(lean),Math.sin(angle)*Math.sin(lean));
    const trunk=limb(origin,dir,height,root,steps,mobile?6:9,.22,.75);
    // Alternating forks, broken spars and sparse fine branches.
    const count=(fallen?3:4)+Math.floor(4*rnd());
    for(let i=0;i<count;i++){
      const f=Math.floor((.25+.63*(i+rnd())/count)*steps);
      const a=angle+2.4*i+rnd();
      const length=height*(.12+.36*rnd());
      const y=fallen?.16+rnd():.13+.9*rnd();
      const p=limb(trunk[f],heading(a,y),length,root*(.24+.32*rnd()),5,5,.57,.71+.48*rnd());
      if(length<1.2)continue;
      for(let j=0;j<(mobile?1:3);j++){
        const side=(j%2?1:-1)*(.39+rnd());
        limb(p[2+j],heading(a+side,.04+1.12*rnd()),length*(.27+.39*rnd()),root*.141,3,4,.72,1);
      }
    }
    if(bleached&&!fallen){
      // Buttress roots arch above the eroded sand, then disappear below
      // it. Stop the bigger forks short like salt-killed live oaks.
      for(let i=0;i<(mobile?5:8);i++){
        const a=i*2.4+rnd();
        const p=limb(trunk[1],heading(a,-.24),root*(2.7+rnd()),root*.78,4,5,.42,.71);
        for(const side of [-1,1]){
          limb(p[2],heading(a+.62*side,-1.27),root*(3.18+rnd()*3),root*.38,4,4,.33,.69);
        }
      }
    }
    if(fallen){
      // Torn root fan in the sand, radiating from one end of the log.
      for(let i=0;i<(mobile?5:10);i++){
        const q=rnd()*3.57-.45,w=Math.cos(q),a=angle+Math.PI*.5;
        const ray=new Vector3(Math.cos(a)*w-.36*dir.x,Math.sin(q),Math.sin(a)*w-.36*dir.z);
        limb(origin,ray.normalize(),height*(.081+.151*rnd()),root*(.18+.38*rnd()),4,4,.78,.63);
      }
    }
  }
}

// A torn-off patch of rooted mud, tilted toward the creek. The front
// corners are unequal so the edge doesn't read as a course of stones.
// Local u runs along the bank and v points out of it. u × v points up.
const rim=[[-.94,-.5],[-.33,-1.23],[.57,-.96],[1,-.35],
  [.87,.51],[.56,.69],[.38,1],[.13,.78],[-.09,.96],[-.32,.72],[-.7,.79],[-1,.21]];
const limit=3,roots=11;
const vertices=1+rim.length*3+roots*3,indices=3*(rim.length*5+roots);
export const scarpBudget={limit,vertices,indices};

// Read the existing 4 m bed. One candidate at the center of each 8 m
// square, including those beside tile seams. No extra field in the map.
export function slumpBlocks(basin,grid,first,grazed,plant,tufts,wall){
  const {position,color,edge,index,stride}=grid;
  let cursor=grid.first,used=first,blocks=0;
  for(let j=1;j<stride-1;j+=2)for(let i=1;i<stride-1;i+=2){
    const k=i+j*stride,t=k*2,p=k*3,d=edge[t];
    if(Math.abs(d)>3.1||edge[t+1]||color[p]>.04||color[p+1]>.1||color[p+2]<.76||wall?.(k)>.2)continue;
    const dx=edge[t-2]-edge[t+2],dz=edge[t-2*stride]-edge[t+2*stride];
    const length=Math.sqrt(dx*dx+dz*dz);
    if(length<5)continue;
    const nx=dx/length,nz=dz/length,shift=d*8/length;
    if(Math.abs(shift)>3.5)continue;
    const x=position[p]+nx*shift,z=position[p+2]+nz*shift;
    // Bare sand, oyster reefs, landings and grazed wildlife openings
    // have distinct silhouettes. Only use gaps against actual marsh.
    const gap=basin.distance(x,z);
    if(Math.abs(gap)>1)continue;
    const u=x-nx*gap,v=z-nz*gap;
    if(basin.habitat(u-nx*4,v-nz*4)!==MARSH||grazed?.(u,v,3)||onSlipway(u,v,9))continue;
    const shells=shellDensity(basin,u,v,basin.distance(u,v));
    if(shells<0||shells>.16||grassClearance(basin,u,v)<6)continue;
    const seed=Math.imul(position[p],32117)^Math.imul(position[p+2],764893);
    if(!block(u,v,nx,nz,randomSeed(seed)))continue;
    if(++blocks===limit)return blocks;
  }
  return blocks;

  function block(x,z,nx,nz,rnd){
    const half=1.35+.82*rnd(),depth=.73+.21*rnd(),height=.268+.12*rnd();
    const tilt=.087+.03*rnd(),skew=(rnd()-.5)*.19;
    function point(a,b,y,reed,wood=0){
      const n=cursor++,t=n*3;
      position[t]=x-nz*a+nx*b;
      position[t+1]=y;
      position[t+2]=z+nx*a+nz*b;
      color[t]=wood;color[t+1]=.76*wood;color[t+2]=wood?.49*wood:reed;
      edge[n*2]=-b;edge[n*2+1]=wood?2+y:0;
    }
    function triangle(a,b,c){
      index[used++]=a;index[used++]=b;index[used++]=c;
    }
    const top=cursor,start=used;
    point(0,-.3,height+.021,1);
    for(let i=0;i<rim.length;i++){
      const [a,b]=rim[i],s=half*a,r=depth*b-.31+.26*(rnd()-.5);
      const y=height-b*tilt-.245*a*a+a*skew+.138*(rnd()-.5);
      const n=cursor,m=top+1+(i+1)%rim.length*3;
      point(s,r,y,.68+.29*rnd());
      point(s*.89,r-(.058+.095*rnd())*b,y-.047-.099*rnd(),0);
      point(s*1.17,r+(.24+.26*rnd())*b,-.275-.15*rnd(),0);
      triangle(top,n,m);
      triangle(n,n+1,m);triangle(m,n+1,m+1);
      triangle(n+1,n+2,m+1);triangle(m+1,n+2,m+2);
    }
    // Thin hanging roots use the same fiber and wetting as fallen trees.
    for(let i=0;i<roots;i++){
      const at=4.25+5.5*rnd(),k=Math.floor(at),t=at-k,n=cursor;
      // Interpolate along the torn front edge between two rim tops.
      const a=3*(top+1+k*3),b=a+9;
      const px=mix(position[a],position[b],t)-x,pz=mix(position[a+2],position[b+2],t)-z;
      const y=mix(position[a+1],position[b+1],t);
      const s=pz*nx-px*nz,r=px*nx+pz*nz,w=.009+.02*rnd();
      point(s-w,r-.014,y-.01,0,.19);
      point(s+w,r-.014,y-.01,0,.14);
      point(s+.077*(rnd()-.5),r+.047,y-.08-.127*rnd(),0,.065);
      triangle(n,n+1,n+2);
    }
    // A four-metre sample can hide a sharper bend in the actual bank.
    // Keep the vertices behind the boat's 1.26 m bow clearance.
    for(let i=top;i<cursor;i++){
      if(basin.distance(position[3*i],position[3*i+2])<=1.12)continue;
      cursor=top;used=start;
      return false;
    }
    // Use the tile's existing grass cards. No new draw or texture.
    const cx=x-.35*nx,cz=z-.35*nz,size=1.03+.27*rnd();
    tufts.push({x:cx,z:cz,y:height-.133,size});
    plant(cx,cz,height-.22,half*1.27,1.49+.72*rnd(),-.5,.93,false);
    return true;
  }
}

// Thin lines of trees on the old dune ridges around St. Helena Sound, traced
// from the 2011 federal farm aerial and checked against NOAA's 2003 aerial.
// The land cover is too coarse to hold them, so it shows open marsh there.
// Each ridge is a line of u, v points and half its width in metres.
/** @type {[number,number[][]][]} */
const ridges=[
  // Behind the beach on Pine Island.
  [9,[[-220,133],[-217,119],[-208,105],[-200,94.5],[-190,86.5],[-180.5,80],[-169,71],[-161,65],[-154,53],[-145,42.7],[-138,34.6]]],
  // The north bank, east of the river mouth.
  [8,[[-465,210],[-448,214.5],[-428.7,219],[-412,222.5],[-395.3,222.5],[-378.6,219],[-372,215]]],
  // The south side of the river mouth.
  [8,[[-494,241],[-504,232],[-511,228],[-517.7,240],[-526,252],[-537,262]]]
];
const boxes=ridges.map(([w,line])=>{
  const us=line.map(p=>p[0]),vs=line.map(p=>p[1]),m=w/UNIT;
  return [Math.min(...us)-m,Math.max(...us)+m,Math.min(...vs)-m,Math.max(...vs)+m];
});

// Metres to the edge of a ridge, negative among its trees. NaN away from them.
export function soundRidge(x,z){
  const u=x/UNIT,v=z/UNIT;
  if(u< -540||u> -130||v<30||v>270)return NaN;
  for(let r=0;r<ridges.length;r++){
    const [a,b,c,e]=boxes[r];
    if(u<a||u>b||v<c||v>e)continue;
    const [half,line]=ridges[r];
    let near=Infinity;
    for(let i=1;i<line.length;i++){
      const [p,q]=line[i-1],s=line[i][0]-p,t=line[i][1]-q;
      const k=Math.max(0,Math.min(1,((u-p)*s+(v-q)*t)/(s*s+t*t)));
      near=Math.min(near,Math.hypot(u-p-k*s,v-q-k*t));
    }
    if(near*UNIT<half)return near*UNIT-half;
  }
  return NaN;
}
