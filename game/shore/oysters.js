import * as T from 'three';
import {randomSeed} from '../math.js';
import {artSampler,finish} from '../finishes.js';
import {onBar} from '../big-bay.js';
import {bankAt,shellDensity} from '../bank.js';
import {cutBankAt} from '../cut-bank.js';
import {setting} from '../governor.js';
import {MAIN_DETAIL,DECK_DETAIL} from '../mirror.js';
import {uploadRange} from '../placement.js';

// The Fidelity look starts from one real oyster. A museum scan of an eastern
// oyster (see ART.md, Oyster shell) was reshaped in Blender into five reef
// oysters, each then reduced to a light shell at three levels of detail
// that wears the scan's own surface and relief. The file holds those fifteen
// shells, variant by variant, near to far, then the crust of a reef patch
// as a square grid: two counts, positions, normals, texture coordinates
// and 16-bit indices.
function shells(buffer){
  const counts=new Uint32Array(buffer),list=[];
  for(let at=0;at<buffer.byteLength;){
    const vertices=counts[at/4],indices=counts[at/4+1];
    const read=size=>{
      const part=new Float32Array(buffer,at,vertices*size);
      at+=vertices*size*4;return part;
    };
    at+=8;
    const shell={position:read(3),normal:read(3),uv:read(2),index:new Uint16Array(buffer,at,indices)};
    at+=Math.ceil(indices/2)*4;list.push(shell);
  }
  return list;
}

// One patch of reef. A stretch of real reef was built in Blender from the
// scanned shells, packed the way oysters set on each other, and pictured
// from above and from two sides. The patch is a low crust that wears the
// view from above, crossed by upright cards that wear the side views, with
// whole shells standing out of it near the boat. Patches overlap into one
// bed. A nearer level only adds facets, cards and shells.
const larger=1.55,up=new T.Vector3(0,1,0),half=.44,grid=17;
function clump(kit,level,cells,cards,count,full,fringe){
  const pos=[],normals=[],uvs=[],colors=[],index=[],crust=kit[15];
  const step=(grid-1)/cells,row=cells+1;
  // The pictures already hold the reef's own shade, so they take less
  // light, and less again far off, where a bed is a dark band.
  const far=1-.14*level,dim=[.28*far,.262*far,.225*far];
  for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
    const v=j*step*grid+i*step;
    // The bank slopes, so the rim turns down into the mud instead of hanging over the low side.
    const rim=Math.max(Math.abs(crust.position[v*3]),Math.abs(crust.position[v*3+2]))/half;
    pos.push(crust.position[v*3]*larger,(crust.position[v*3+1]-.14*Math.max(0,rim-.55)/.45)*larger,crust.position[v*3+2]*larger);
    normals.push(crust.normal[v*3]*.6,crust.normal[v*3+1],crust.normal[v*3+2]*.6);
    uvs.push(crust.uv[v*2],crust.uv[v*2+1]);colors.push(dim[0]*.7,dim[1]*.7,dim[2]*.7);
    if(i&&j){
      const a=(j-1)*row+i-1;
      index.push(a,a+1,a+row,a+1,a+row+1,a+row);
    }
  }
  const high=(x,z)=>{
    const i=Math.round((x/half+1)*(grid-1)/2),j=Math.round((1-z/half)*(grid-1)/2);
    return crust.position[(j*grid+i)*3+1];
  };
  // The side views cross at the middle, each seen from both sides. Later
  // cards are smaller and stand off to one side, like the rows behind.
  for(let i=0;i<cards;i++){
    const r=randomSeed(i*53+9),a=i*2.4,part=i>1?.8+.2*r():1,wide=half*larger*part,off=i>1?(.1+.16*r())*larger*(i%2?1:-1):0,first=pos.length/3;
    const cos=Math.cos(a),sin=Math.sin(a),v=i%2?.5:.75;
    // Each card is folded like a screen, so none is ever seen as a bare edge.
    const folds=level?level>1?1:2:3,fold=.09*larger*part*(i%2?1:-1);
    for(let k=0;k<=folds;k++){
      const x=k*2/folds-1,bend=off+(k&&k<folds?(k%2?fold:-fold):0);
      for(const y of [0,1]){
        pos.push(x*wide*cos+bend*sin,(y*.22*part-.01)*larger,-x*wide*sin+bend*cos);normals.push(0,1,0);
        uvs.push(.5+x*.498,v+.002+y*.246);colors.push(...dim);
      }
      if(k){
        const n=first+k*2;
        index.push(n-2,n,n+1,n-2,n+1,n-1,n-2,n+1,n,n-2,n-1,n+1);
      }
    }
  }
  // Whole shells stand out of the crust, lips up, each leaning its own way.
  const m=new T.Matrix4(),lean=new T.Quaternion(),turn=new T.Quaternion(),axis=new T.Vector3(),at=new T.Vector3(),size=new T.Vector3(),p=new T.Vector3();
  for(let i=0;i<count;i++){
    const r=randomSeed(i*817+3),thin=i>=full,shell=kit[i%5*3+(thin?1:0)];
    const a=i*2.4+r(),d=.04+.25*Math.sqrt((i+.5)/count),way=a+(r()-.5)*2.6,tilt=.25+.7*r(),scale=.55+.35*r(),tint=i%4?.3+.2*r():.55;
    at.set(d*Math.cos(a),0,d*Math.sin(a));at.y=high(at.x,at.z)-.012;
    lean.setFromAxisAngle(axis.set(Math.sin(way),0,-Math.cos(way)),tilt);
    turn.setFromAxisAngle(up,1.571-a+(r()-.5)*1.6);
    m.compose(at,lean.multiply(turn),size.set(scale,scale,scale));
    // A lighter shell is one sheet, so it is drawn twice, once for each face.
    for(const face of thin?[1,-1]:[1]){
      const first=pos.length/3;
      for(let v=0;v<shell.position.length;v+=3){
        const tall=shell.position[v+1]/.09;
        p.fromArray(shell.position,v).applyMatrix4(m);pos.push(p.x*larger,p.y*larger,p.z*larger);
        // The lip stays pale; mud and shade darken the foot.
        const shade=tint*(.35+.65*Math.min(1,tall*1.2))*(tall>.8?1.25:1);
        colors.push(shade*.95,shade*.93,shade*.74);
        // Lean every normal toward the sky, as for foliage. A shell's shaded
        // side then stays gray under the open sky and does not go black.
        p.fromArray(shell.normal,v).transformDirection(m).multiplyScalar(.7*face);p.y+=.55;p.normalize();normals.push(p.x,p.y,p.z);
      }
      uvs.push(...shell.uv);
      for(let v=0;v<shell.index.length;v++)index.push(first+shell.index[face>0?v:shell.index.length-1-v]);
    }
  }
  // A flat square around a near clump. Fidelity floats it on the water and cuts
  // it into foam where the creek laps the shells. A red below zero marks it.
  if(fringe&&level<2){
    const first=pos.length/3,r=.72*larger;
    // Green and blue carry the place across the ring.
    for(const [x,z] of [[-1,-1],[1,-1],[1,1],[-1,1]]){pos.push(x*r,0,z*r);normals.push(0,1,0);uvs.push(.25,.25);colors.push(-1,x,z)}
    index.push(first,first+2,first+1,first,first+3,first+2);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(index);return g;
}

// Fans sharing a low, mud-darkened base. The hinge and broad fluted lip
// keep their positions while the number of intermediate ribs changes.
function fans(rows,cols,count){
  const rnd=randomSeed(7401),pos=[],colors=[],index=[],color=new T.Color();
  const palette=[0x746958,0x63635d,0x90877c,0x423e38,0x636268,0x595b50];
  for(let i=0;i<count;i++){
    const a=rnd()*6.283,r=.348*Math.sqrt(rnd()),tilt=rnd()*1.28;
    const x=r*Math.cos(a),z=r*Math.sin(a),h=.086+.146*rnd(),width=.032+.052*rnd();
    const base=palette[i%palette.length],edge=i%7===0?0xcac4b2:i%4?0x908877:base;
    const rib=randomSeed(i*817);
    for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){
      const t=j/rows,u=k*2/cols-1,v=t*(1-.16*u*u+rib()*.17);
      const side=width*u*(.18+.86*t),cup=(u*u*.035+.01*(k%2)+.01*rib())*t;
      const out=h*v*Math.sin(tilt)+cup*Math.cos(tilt),y=h*v*Math.cos(tilt)-cup*Math.sin(tilt);
      const n=pos.length/3,w=cols+1;
      pos.push(x+out*Math.cos(a)-side*Math.sin(a),y+.091-.53*r*r,z+out*Math.sin(a)+side*Math.cos(a));
      color.set(j===rows?edge:base).multiplyScalar((.2+t*.73)*(.56+rib()*.62));
      colors.push(...color.toArray());
      if(j&&k)index.push(n-w-1,n-w,n,n,n-1,n-w-1);
    }
  }
  // Embed the stems in a scalloped skirt of mud, algae and broken shell.
  const top=pos.length/3;
  pos.push(0,.125,0);colors.push(.043,.038,.028);
  const sides=rows>1?10:5;
  for(let i=0;i<sides;i++){
    const a=i*2*Math.PI/sides,r=.31+.122*rnd();
    pos.push(r*Math.cos(a),-.042-rnd()*.033,r*Math.sin(a));
    colors.push(.024,.021,.018);
    index.push(top,top+1+(i+1)%sides,top+i+1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(index);g.computeVertexNormals();return g;
}


const span=24,bedMax=38*38;
const bedObj=new T.Object3D();
const bedMats=new Float32Array(bedMax*16);
const bedXs=new Float64Array(bedMax);
const bedZs=new Float64Array(bedMax);
const bedRanks=new Uint8Array(bedMax);
const emptyBed={count:0,matrices:new Float32Array(0),xs:new Float64Array(0),zs:new Float64Array(0),ranks:new Uint8Array(0)};
function copyMatrix(dst,dstIdx,src,srcOff){
  const d=dstIdx*16;
  dst[d]=src[srcOff];dst[d+1]=src[srcOff+1];dst[d+2]=src[srcOff+2];dst[d+3]=src[srcOff+3];
  dst[d+4]=src[srcOff+4];dst[d+5]=src[srcOff+5];dst[d+6]=src[srcOff+6];dst[d+7]=src[srcOff+7];
  dst[d+8]=src[srcOff+8];dst[d+9]=src[srcOff+9];dst[d+10]=src[srcOff+10];dst[d+11]=src[srcOff+11];
  dst[d+12]=src[srcOff+12];dst[d+13]=src[srcOff+13];dst[d+14]=src[srcOff+14];dst[d+15]=src[srcOff+15];
}
function bed(basin,ix,iz,real=false){
  const x=ix*span,z=iz*span;
  if(Math.abs(basin.distance(x+12,z+12))>28)return emptyBed;
  const rnd=randomSeed(Math.imul(ix,81917)^Math.imul(iz,49663)^51);
  let count=0;
  for(let i=0;i<38;i++)for(let j=0;j<38;j++){
    const u=x+(i+rnd())*span/38,v=z+(j+rnd())*span/38;
    const d=basin.distance(u,v);
    const rib=onBar(u,v);
    const live=shellDensity(basin,u,v,d,rib);
    if(live<0)continue;
    if(live<rnd()*.44+.04)continue;
    // A real reef stands in groups with lanes of wet mud winding between.
    if(real&&(Math.sin(u*1.7+1.5*Math.sin(v*1.3))*Math.sin(v*1.9+1.5*Math.sin(u*1.1))>.05||Math.sin(u*4.3+2*Math.sin(v*3.1))*Math.sin(v*4.7+2*Math.sin(u*2.9))>.45))continue;
    // The reef stops at the foot of a cut bank.
    if(!rib&&d<.8&&cutBankAt(basin,u,v)>.25)continue;
    // Deliberately low and asymmetric. Only a few chalky edges show at
    // high tide. At low tide the clumps interrupt the dark wet shelf.
    const rise=.08+.93*live+.19*rnd();
    const mud=rib?bankAt(basin,u,v,-d).y:-.18*d;
    bedObj.position.set(u,mud-.083+.097*live,v);
    if(real){
      // Real shells keep their shape: a clump grows, it doesn't stretch.
      const size=(.45+.42*live)*(.8+.4*rnd());
      bedObj.rotation.set(.2*(rnd()-.5),6.28*rnd(),.2*(rnd()-.5));
      bedObj.scale.set(size*(.9+.2*rnd()),size*(.8+.4*rnd()),size);
    }else{
      bedObj.rotation.set(.51*(rnd()-.5),6.28*rnd(),.63*(rnd()-.5));
      bedObj.scale.set(.86+.46*rnd(),rise,.78+.55*rnd());
    }
    bedObj.updateMatrix();
    const te=bedObj.matrix.elements,base=count*16;
    for(let m=0;m<16;m++)bedMats[base+m]=te[m];
    bedXs[count]=u;bedZs[count]=v;
    // Rank is tied to the bed, so a shift in the 5 m sampling centre
    // cannot move a bank full of shells from one side of the boat to the other.
    bedRanks[count++]=(Math.imul((u*57|0)^(v*324479|0),1597334677)>>>26);
  }
  if(!count)return emptyBed;
  return {
    count,
    matrices:bedMats.slice(0,count*16),
    xs:bedXs.slice(0,count),
    zs:bedZs.slice(0,count),
    ranks:bedRanks.slice(0,count)
  };
}

// The shell model and its pictures, from beside this file. A test supplies its own.
const files={
  model:()=>fetch(new URL('../reef/shells.bin',import.meta.url)).then(file=>{
    if(!file.ok)throw Error('No oyster shells: '+file.status);
    return file.arrayBuffer();
  }),
  picture:name=>new T.TextureLoader().load(new URL(`../reef/${name}.webp`,import.meta.url).href)
};

// `real` asks for the Fidelity look. Its model and pictures load after the
// scene is built, so they add nothing to the start. If the model does not
// arrive, the beds fall back to the fans, placed and drawn as without it,
// and `missed` is told.
export function oysterBanks(scene,basin,mobile=false,real=false,source=files,missed,fringe=false){
  const plain=finish(0xffffff,.61,0,{vertexColors:true,side:T.DoubleSide});
  const material=real?finish(new T.Color(1.5,1.5,1.5),.85,0,{vertexColors:true,alphaTest:.5,
    map:Object.assign(source.picture(mobile?'shells-small':'shells'),artSampler),
    normalMap:Object.assign(source.picture(mobile?'shells-relief-small':'shells-relief'),artSampler,{colorSpace:T.NoColorSpace})
  }):plain;
  // Fidelity wets these shells at the waterline.
  if(real)material.userData.reef=true;
  // A detailed cupped shell at the bow, a folded fan by the gunwale,
  // then a cluster of simple facets. Keep the density at the far edge,
  // where the lit silhouette matters more than the fluting.
  const fanned=mobile?[[3,4,15,178],[1,2,12,540],[1,1,7,1192]]:[[4,5,19,237],[2,2,14,660],[1,1,9,1390]];
  // In Fidelity the nearest level is the full model, so a phone draws
  // fewer of them, closer in.
  const grown=mobile?[[8,6,6,6,80],[4,4,4,0,540],[2,2,0,0,1192]]:[[16,8,8,8,237],[8,5,6,0,660],[4,3,0,0,1390]];
  const layers=fanned.map(level=>new T.InstancedMesh(real?new T.BufferGeometry():fans(...level),material,level.at(-1)));
  // How many clumps each level may draw. The buffers hold the fans' share.
  let limits=(real?grown:fanned).map(level=>level.at(-1)),ready=!real;
  const loaded=real?source.model().then(buffer=>{
    const kit=shells(buffer);
    for(const [i,[cells,cards,count,full]] of grown.entries())layers[i].geometry=clump(kit,i,cells,cards,count,full,fringe);
  }).catch(()=>{
    real=false;limits=fanned.map(level=>level.at(-1));
    for(const [i,level] of fanned.entries())Object.assign(layers[i],{geometry:fans(...level),material:plain});
    patches.clear();pending.clear();
    missed?.();
  }).then(()=>{
    ready=true;bx=undefined;
  }):Promise.resolve();
  // The Fidelity clumps are heavier, so the nearest level reaches less far.
  const reach=mobile?setting('oysterNear'):12,mid=(mobile?setting('oysterMid'):35)**2;
  const near=()=>(real?reach*(mobile?.67:.8):reach)**2;
  // The farthest shells stand a few pixels high. On a phone the ripples
  // hide their reflection, so only the main camera draws them.
  if(mobile){
    layers[2].layers.set(MAIN_DETAIL);
    layers[2].layers.enable(DECK_DETAIL);
  }
  for(const layer of layers){
    layer.name='Intertidal reef';layer.userData.opening=true;scene.add(layer);
  }
  // Pick the far shells once for the whole bed, so the density doesn't
  // change with the view. Each camera then submits the patches it faces.
  // Flat reused buffers avoid per-frame closures, Maps, strings and
  // per-shell wrapper objects.
  const maxFar=layers[2].instanceMatrix.count;
  const chosenMats=new Array(maxFar).fill(null);
  const chosenOff=new Int32Array(maxFar);
  const chosenPatch=new Uint16Array(maxFar);
  // The 11x11 patch window around the snapped boat cell holds at most 121 patches.
  const maxPatches=121;
  const activePatches=new Array(maxPatches).fill(null);
  const activeX=new Float64Array(maxPatches);
  const activeZ=new Float64Array(maxPatches);
  const seen=new Uint8Array(maxPatches);
  const packed=new Uint8Array(maxPatches);
  const farPatches=Array.from({length:64},()=>[]);
  const lastCam=new Float64Array(8);
  const shoreMargin=span*.75;
  let chosenCount=0,activeCount=0,bedVersion=0,lastCamBed=-1,lastCamSeen=false;
  function spread(part,matsBuckets,offsBuckets){
    for(let p=0;p<activeCount;p++){
      activePatches[p].slot=-1;
      activePatches[p]=null;
    }
    const prevChosen=chosenCount;
    activeCount=0;chosenCount=0;
    bedVersion++;
    const dst=part.instanceMatrix.array;
    for(let rank=0;rank<64;rank++){
      const ms=matsBuckets[rank],os=offsBuckets[rank],ps=farPatches[rank];
      for(let k=0;k<ms.length;k++){
        if(chosenCount===maxFar)break;
        const mats=ms[k],off=os[k],patch=ps[k];
        let slot=patch.slot;
        if(slot<0){
          slot=activeCount++;
          patch.slot=slot;
          activePatches[slot]=patch;
          activeX[slot]=patch.x;
          activeZ[slot]=patch.z;
          packed[slot]=1;
        }
        chosenMats[chosenCount]=mats;
        chosenOff[chosenCount]=off;
        chosenPatch[chosenCount]=slot;
        copyMatrix(dst,chosenCount++,mats,off);
      }
      if(chosenCount===maxFar)break;
    }
    for(let k=chosenCount;k<prevChosen;k++)chosenMats[k]=null;
    for(let rank=0;rank<64;rank++){matsBuckets[rank].length=0;offsBuckets[rank].length=0;farPatches[rank].length=0}
    part.count=chosenCount;part.visible=chosenCount>0;
    if(!part.visible)return;
    uploadRange(part.instanceMatrix,chosenCount);
    part.computeBoundingSphere();
  }
  layers[2].selectShore=function(camera){
    if(!activeCount)return false;
    const e=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
    const ae1=Math.abs(e[1]),e8=e[8],e10=e[10],e12=e[12],ae13=Math.abs(e[13]),e14=e[14];
    const ap0=Math.abs(p[0]),ap5=Math.abs(p[5]);
    if(lastCamBed===bedVersion&&
      lastCam[0]===ae1&&lastCam[1]===e8&&lastCam[2]===e10&&lastCam[3]===e12&&
      lastCam[4]===ae13&&lastCam[5]===e14&&lastCam[6]===ap0&&lastCam[7]===ap5){
      return lastCamSeen;
    }
    const flat=Math.hypot(e8,e10);
    let any=0,changed=0;
    if(flat<.35){
      any=1;
      for(let i=0;i<activeCount;i++){
        seen[i]=1;
        if(packed[i]!==1)changed=1;
      }
    }else{
      const fx=-e8/flat,fz=-e10/flat;
      const roll=Math.min(1,ae1/flat),drop=ae13+3;
      const slope=(1/ap0+roll/ap5)/Math.max(.2,Math.sqrt(1-roll*roll));
      const edge=shoreMargin*Math.hypot(1,slope),minAhead=-shoreMargin-drop;
      for(let i=0;i<activeCount;i++){
        const dx=activeX[i]-e12,dz=activeZ[i]-e14,ahead=dx*fx+dz*fz;
        const v=ahead>minAhead&&Math.abs(dx*fz-dz*fx)<slope*Math.max(0,ahead+drop)+edge?1:0;
        seen[i]=v;
        if(v)any=1;
        if(v!==packed[i])changed=1;
      }
    }
    lastCamBed=bedVersion;
    lastCam[0]=ae1;lastCam[1]=e8;lastCam[2]=e10;lastCam[3]=e12;
    lastCam[4]=ae13;lastCam[5]=e14;lastCam[6]=ap0;lastCam[7]=ap5;
    if(!any){
      lastCamSeen=false;
      return false;
    }
    lastCamSeen=true;
    if(!changed)return true;
    for(let i=0;i<activeCount;i++)packed[i]=seen[i];
    const dst=this.instanceMatrix.array;
    let n=0;
    for(let k=0;k<chosenCount;k++){
      if(seen[chosenPatch[k]])copyMatrix(dst,n++,chosenMats[k],chosenOff[k]);
    }
    this.count=n;
    uploadRange(this.instanceMatrix,n);
    return true;
  };
  const binMats=layers.map(()=>Array.from({length:64},()=>[]));
  const binOffs=layers.map(()=>Array.from({length:64},()=>[]));
  let bx,bz;
  const patches=new Map(),pending=new Map();
  let target,work;
  function makePatch(i,j){
    const b=bed(basin,i,j,real);
    return {i,j,x:(i+.5)*span,z:(j+.5)*span,slot:-1,count:b.count,matrices:b.matrices,xs:b.xs,zs:b.zs,ranks:b.ranks};
  }
  // Only the title knows the next camera position. Keep one patch set
  // ahead without touching the visible instance buffers.
  function* prepare(b){
    const x=Math.round(b.x/5)*5,z=Math.round(b.z/5)*5;
    if(basin.distance(x,z)>=132)return;
    const cx=Math.floor(x/span),cz=Math.floor(z/span);
    for(let i=cx-5;i<=cx+5;i++)for(let j=cz-5;j<=cz+5;j++){
      const key=i*2048+j;
      if(patches.has(key))continue;
      pending.set(key,makePatch(i,j));
      yield;
    }
  }
  function display(b){
    const x=Math.round(b.x/5)*5,z=Math.round(b.z/5)*5;
    if(!ready||bx===x&&bz===z)return;
    bx=x;bz=z;
    const cx=Math.floor(x/span),cz=Math.floor(z/span),close=near();
    for(let l=0;l<3;l++){
      const ms=binMats[l],os=binOffs[l];
      for(let r=0;r<64;r++){ms[r].length=0;os[r].length=0}
    }
    for(let r=0;r<64;r++)farPatches[r].length=0;
    for(const [id,p] of patches)if(Math.abs(p.i-cx)>5||Math.abs(p.j-cz)>5)patches.delete(id);
    if(basin.distance(x,z)<132){
      const farMax=108*108,halfSpan=span*.5;
      for(let i=cx-5;i<=cx+5;i++)for(let j=cz-5;j<=cz+5;j++){
        const key=i*2048+j;
        let patch=patches.get(key);
        if(!patch){
          patch=pending.get(key)??makePatch(i,j);
          patches.set(key,patch);
        }
        const count=patch.count;
        if(!count)continue;
        const dx=Math.max(0,Math.abs(x-patch.x)-halfSpan);
        const dz=Math.max(0,Math.abs(z-patch.z)-halfSpan);
        if(dx*dx+dz*dz>farMax+.01)continue;
        const mats=patch.matrices,xs=patch.xs,zs=patch.zs,ranks=patch.ranks;
        for(let k=0;k<count;k++){
          const ddx=x-xs[k],ddz=z-zs[k],distSq=ddx*ddx+ddz*ddz;
          if(distSq>farMax)continue;
          const rank=ranks[k],off=k*16;
          if(distSq<close){binMats[0][rank].push(mats);binOffs[0][rank].push(off)}
          else if(distSq<mid){binMats[1][rank].push(mats);binOffs[1][rank].push(off)}
          else{
            binMats[2][rank].push(mats);binOffs[2][rank].push(off);
            farPatches[rank].push(patch);
          }
        }
      }
    }
    // Consume the same fixed instance budget from across the entire
    // bed. Full sorting isn't needed and the buckets are reused.
    for(let i=0;i<layers.length;i++){
      const part=layers[i];
      if(i===2){spread(part,binMats[2],binOffs[2]);continue}
      part.count=0;
      const dst=part.instanceMatrix.array;
      const limit=limits[i],msBuckets=binMats[i],osBuckets=binOffs[i];
      filled: for(let rank=0;rank<64;rank++){
        const ms=msBuckets[rank],os=osBuckets[rank];
        for(let k=0;k<ms.length;k++){
          copyMatrix(dst,part.count++,ms[k],os[k]);
          if(part.count===limit)break filled;
        }
      }
      part.visible=part.count>0;
      if(!part.visible)continue;
      // Each camera can read the same placement until the next 5 m step.
      part.instanceMatrix.clearUpdateRanges();
      part.instanceMatrix.addUpdateRange(0,part.count*16);
      part.instanceMatrix.needsUpdate=true;part.computeBoundingSphere();
    }
  }
  const update=(b,ahead)=>{
    // Consume by position even when two cuts share the same destination
    // (for example the night cast followed by the night pour).
    display(b);
    if(ahead!==target){
      pending.clear();
      target=ahead;work=ahead?prepare(ahead):null;
    }
    for(let i=0;i<4&&work;i++)if(work.next().done)work=null;
  };
  // Settles once the beds show shells or fans.
  update.loaded=loaded;
  return update;
}
