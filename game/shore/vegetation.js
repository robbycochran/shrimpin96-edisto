import * as T from 'three';
import {buffer,farewell,fixedPlacement,handBackAll,nudgeCleanup,tidies} from '../placement.js';
import {clamp,mix,randomSeed,docks} from '../basin.js';
import {clearing} from '../wildlife/habitat.js';
import {makeMarsh,reedsAtlas} from './marsh.js';
import {canopyMap,sunshine} from '../sky.js';
import {bankAt,beyondBanks,noise as scatter,openBed,onSlipway} from '../bank.js';
import {slipway,UNIT} from '../channel.js';
import {beacon,crossing,bridgePoint} from '../sites.js';
import {beachTrails,pathEdge} from './lots.js';
import {armourStone,deadfalls,scarpBudget,slumpBlocks,soundRidge,walkovers} from './bank-details.js';
import {oysterBanks} from './oysters.js';
import {growsGrass,grassView,tussockSize} from './cordgrass.js';
import {look} from '../governor.js';
import {felled,woodsEdge} from './oak-shore.js';
import {fenwickTrunks} from './fenwick-shore.js';
import {marinaMarsh} from './marina-shore.js';
import {shadeTrees} from './live-oak.js';
import {yardTrees,pointHomes,pointUV} from './point.js';
import {cutBankAt,cutBanks,cutLift,cutLimit} from '../cut-bank.js';
import {strandShade} from './strand-shade.js';
import {treesAtlas,prepareTrees,treeOutline} from './woodland.js';
import {restAfterUpload} from '../shapes.js';
import {horizon} from './horizon.js';
import {waterfrontShade} from './quays.js';
import {rillNetwork,rillAtlas,rillCells,decodeRill} from '../rills.js';

function pickTree(rnd,forest,d){
  const a=rnd();
  if(d<18&&a<.095)return 5;
  if(a<.105)return 7;
  if(forest>.53&&d>17&&a>.73)return rnd()<.5?3:6;
  return a>.58?4:Math.floor(rnd()*3);
}

// Photos put different woods along the water. By the beach and Big Bay Creek
// live oaks make one even roof over red cedars and palmettos. Back in the bay
// tall pines and mixed hardwoods take over. `back` runs from 0 to 1 that way.
const backBay=z=>clamp((25-z/UNIT)/230);
function shoreTree(rnd,forest,d,back){
  const a=rnd(),b=rnd();
  if(d<18&&a<.055)return 5;
  if(a<.13-.07*back)return 7;
  if(d<34&&a<.3-.14*back)return 2;
  if(forest>.53&&d>12&&a>.9-.37*back)return b<.5?3:6;
  return b<.16+.5*back?4:b<.62+.14*back?0:1;
}
// Metres, from young to old. The oaks by the beach are the lowest.
function shoreHeight(kind,age,strand,back){
  if(kind===3||kind===6)return 14.5+3.5*back+(5+3*back)*age;
  if(kind===2)return 5.5+3.5*age;
  if(kind===7)return 7+4*age;
  if(kind===5)return 6.5+3*age;
  return (strand?9:11.5)+(kind===4?4:2.5)*age;
}

// In the creek lots a palmetto or live oak usually stands to one side
// of the house. Add a low line of wax myrtle to break up the pilings.
// Bin them once, then reuse the existing tree atlas, shader and shadows.
function gardenTiles(lots,tile){
  const map=new Map(),rnd=randomSeed(494541);
  function add(x,z,h,k,low){
    const id=Math.floor(x/tile)*512+Math.floor(z/tile);
    if(!map.has(id))map.set(id,[]);
    map.get(id).push([x,z,h,k,low]);
  }
  for(const {x,z,dx,dz,creek,setback} of lots){
    if(!creek||setback===0)continue;
    const side=rnd()>.5?1:-1,stand=rnd();
    function place(a,b,h,k,low=false){
      add(x+dx*a+dz*b,z+dz*a-dx*b,h,k,low);
    }
    if(stand<.56){
      const n=1+Math.floor(rnd()*2.42);
      for(let i=0;i<n;i++)place(7.5+i*2.72,side*(8.7+rnd()*2),7+6*rnd(),7);
    }else if(stand>.68)place(17+6*rnd(),side*11.1,10.6+4*rnd(),rnd()>.5?2:4);
    const count=3+Math.floor(rnd()*8);
    for(let j=0;j<count;j++){
      const u=2.8+1.39*j+1.1*rnd(),v=side*(7.07+3.14*rnd());
      place(u,v,1.72+rnd()*3.85,j%3,true);
    }
    if(rnd()<.74)place(27+rnd()*14,-side*8,10+rnd()*7,rnd()<.7?0:3);
  }
  // The wooded approach at Live Oak narrows to a fringe of low brush
  // by the riprap. Leave a gap for the approach at the top of the lane.
  const oak=randomSeed(8712);
  for(const sign of [-1,1])for(let i=0;i<120;i++){
    const k=oak()*44-2;
    const edge=5.71+4.03*clamp((k-11)/6)-3.46*clamp((k-32)/5);
    const setback=oak()**1.68*8.8;
    const h=(1.25+oak()*1.91+.19*setback)*clamp(.48+k*.053,.35,1);
    add(slipway.x+k,slipway.z+sign*(edge+setback),h,i%3,true);
  }
  return map;
}

// Single-sample displays blend leaf fringes. Draw the background trees
// first so sky cannot show through the outline of a tree in front of them.
// Sort only the card indices, only when the tile enters a camera frustum,
// and only as the eye moves across the tile.
function orderPlants(mesh,x,z,dist){
  const {geometry:g,userData:u}=mesh;
  mesh.renderOrder=2-Math.min(dist,999)*.001;
  if(u.x!==undefined){
    const dx=x-u.x,dz=z-u.z,step=Math.max(10,.23*dist);
    if(dx*dx+dz*dz<step*step)return;
  }
  u.x=x;u.z=z;
  const p=g.attributes.position.array,index=g.index.array;
  const keys=u.keys??=new Uint32Array(index.length/6);
  for(let i=0;i<keys.length;i++){
    const a=p[12*i]-x,b=p[12*i+2]-z;
    keys[i]=(Math.floor(Math.sqrt(a*a+b*b)*32)<<16)|i;
  }
  keys.sort();
  for(let i=keys.length-1,k=0;i>=0;i--){
    const j=(keys[i]&65535)*4;
    index[k++]=j;index[k++]=j+1;index[k++]=j+3;
    index[k++]=j;index[k++]=j+3;index[k++]=j+2;
  }
  g.index.needsUpdate=true;
}

// Keep one record per plant until the tile is complete. Allocate the
// four matching corners only once, in their final upload buffers.
function plantGeometry(cards,outlines){
  const count=cards.length/7;
  const pos=buffer(Float32Array,count*12),shape=buffer(Float32Array,count*16),uv=buffer(Float32Array,count*8);
  const index=buffer(count*4>65535?Uint32Array:Uint16Array,count*6);
  for(let i=0;i<count;i++){
    const a=i*7,k=4*i,outline=outlines?.[cards[a+5]];
    for(let j=0;j<4;j++){
      const r=(k+j)*3,s=(k+j)*4,t=(k+j)*2;
      pos[r]=cards[a];pos[r+1]=cards[a+1];pos[r+2]=cards[a+2];
      shape[s]=cards[a+3];shape[s+1]=cards[a+4];shape[s+2]=cards[a+5];shape[s+3]=cards[a+6];
      uv[t]=outline?outline[j*2]:j&1;uv[t+1]=outline?outline[j*2+1]:j>>1;
    }
    const t=i*6;
    index[t]=k;index[t+1]=k+1;index[t+2]=k+3;index[t+3]=k;index[t+4]=k+3;index[t+5]=k+2;
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.BufferAttribute(pos,3));
  geom.setAttribute('shape',new T.BufferAttribute(shape,4));
  geom.setAttribute('uv',new T.BufferAttribute(uv,2));
  geom.setIndex(new T.BufferAttribute(index,1));
  // Each card has four copies of the same root. Use one rounded
  // position per card for both passes of Three's bounding sphere.
  const bounds=new T.Box3(),point=new T.Vector3();
  for(let i=0;i<pos.length;i+=12)bounds.expandByPoint(point.fromArray(pos,i));
  const sphere=geom.boundingSphere=new T.Sphere();
  bounds.getCenter(sphere.center);
  let far=0,reach=0;
  for(let i=0;i<count;i++){
    const c=sphere.center,w=Math.abs(cards[i*7+3]),h=cards[i*7+4];
    point.fromArray(pos,i*12);
    far=Math.max(far,c.distanceToSquared(point));
    // Cards turn to face the camera, so a crown reaches out on every side.
    const out=Math.hypot(point.x-c.x,point.z-c.z)+w/2,up=point.y-c.y;
    reach=Math.max(reach,Math.hypot(out,Math.max(Math.abs(up),Math.abs(up+h))));
  }
  // Most plants fit within 18 m of the roots. The tallest pines don't.
  sphere.radius=Math.max(Math.sqrt(far)+18,reach);
  return geom;
}

// The open marsh along Big Bay Creek, from Pressley's to Live Oak.
function creekMeadow(x,z){
  const u=x/UNIT,v=z/UNIT;
  return clamp(Math.min(u-196,540-u,v+80,128-v)/10);
}

// Deep in thick woods the front rows hide anything low behind them. Behind
// marsh there are no front rows, so look for trees on the way to the water.
function screened(basin,x,z){
  const gx=basin.distance(x+4,z)-basin.distance(x-4,z);
  const gz=basin.distance(x,z+4)-basin.distance(x,z-4),l=Math.hypot(gx,gz)||1;
  return [16,40].every(s=>bankAt(basin,x+gx/l*s,z+gz/l*s).land>.5);
}

// The bearing straight out to the water, for logs that lie along the bank.
function seaward(basin,x,z){
  const gx=basin.distance(x+3,z)-basin.distance(x-3,z);
  const gz=basin.distance(x,z+3)-basin.distance(x,z-3);
  return Math.atan2(gz,gx);
}

// Cells of the tree atlas. 0 and 1 are broad oaks, 2 a cedar or wax myrtle
// and 4 a hardwood. The reed atlas has cordgrass in 0-7 and sea oats in 8-11.
const DEAD=5,PALMETTO=7,OATS=8;
const isPine=kind=>kind===3||kind===6;
// Crown width for each metre of height.
const spread=kind=>isPine(kind)?.86:kind===PALMETTO?.55:1.37;

// Sample the coastline every four metres. A single grid is enough
// for both predicted tiles and direct arrivals on the same chart.
const tile=128,stride=33,vertices=stride*stride;
// The seabed map stores height and reed cover for the 32 by 32 cells.
const bedByte=y=>Math.round((y+1.65)*41);

// Everything one tile collects while it is planted. Each kind of growth
// draws from its own random sequence, so adding a fern can't move a tree.
// Within one sequence the order of the draws fixes every later plant.
function openPlot(site,ix,iz){
  const {basin,trunks,gardens,trails,walls,cards,grid:{edge}}=site;
  const left=ix*tile,top=iz*tile;
  const seeded=(a,b,c)=>randomSeed(Math.imul(ix,a)^Math.imul(iz,b)^c);
  const rand={
    shore:seeded(50857,846901,293830),ridge:seeded(71993,28411,417713),
    dune:seeded(39079,62513,131009),shade:seeded(60413,35677,518233),
    fringe:seeded(52711,31337,277841),logs:seeded(48271,69621,902347)
  };
  const grazed=clearing(left,top,tile),paths=trails.get(ix*512+iz);
  // Middles of the houses that can reach into this tile.
  const homes=site.homes.filter(([x,z])=>Math.abs(x-(ix+.5)*tile)<tile/2+14&&Math.abs(z-(iz+.5)*tile)<tile/2+14);
  const trees=[],{shade,reedCards,treeCards}=cards;
  shade.length=reedCards.length=treeCards.length=0;
  const plot={...site,ix,iz,rand,grazed,paths,trees,shade,reedCards,treeCards,
    timber:[],tufts:[],bankLogs:0,rills:null,
    garden:gardens.get(ix*512+iz)??[],back:backBay((iz+.5)*tile),
    onPoint:pointUV((ix+.5)*tile,(iz+.5)*tile,tile/2),
    holds:(x,z)=>Math.floor(x/tile)===ix&&Math.floor(z/tile)===iz,
    nearHome:(x,z)=>homes.some(([a,b])=>(a-x)**2+(b-z)**2<169),
    rillAt,wall,reed,tree};
  return plot;

  // Metres to the nearest marsh rill, negative inside one.
  function rillAt(x,z){
    const {rills}=plot;
    if(!rills)return 20;
    const u=clamp(Math.floor((x-left)/2),0,rillCells-1),v=clamp(Math.floor((z-top)/2),0,rillCells-1);
    return decodeRill(rills[v*rillCells+u]);
  }
  // How much of a cut bank stands at grid point n. It is slow to find and
  // only matters near the water, so work each one out on first use. That
  // first answer keeps its full precision. Later ones are 32-bit.
  function wall(n){
    if(walls[n]>=0)return walls[n];
    const near=edge[n*2]<10&&edge[n*2]> -5.7;
    return walls[n]=near?cutBankAt(basin,left+4*(n%stride),top+4*Math.floor(n/stride)):0;
  }
  // Test the final jittered position, with room for the card to turn.
  function blocked(x,z,w){
    return grazed?.(x,z,Math.min(2.7,.27*Math.abs(w)))||
      paths&&pathEdge(paths,x,z)<Math.min(1.9,Math.abs(w)*.29);
  }
  // A negative radius tells the contact shadows that light gets through.
  function porousShade(x,z,h,radius){
    shade.push(x,z,0,x,z,h,-Math.min(2.8,radius));
  }
  function reed(x,z,y,w,h,kind,tint){
    if(blocked(x,z,w))return;
    if(kind>=0&&kind<OATS&&rillAt(x,z)<.7)return;
    // The trees on the ridges by the sound hide any grass among them.
    if(soundRidge(x,z)<=0)return;
    if(kind>=OATS)porousShade(x,z,h*.17,Math.abs(w)*.35);
    reedCards.push(x,y,z,w,h,kind,tint);
  }
  function tree(x,z,y,w,h,kind,tint,byLot=false){
    if(trunks&&kind===PALMETTO){
      // Young or old, a palmetto's head is about as wide. Only the trunk
      // grows, so set the same tree deeper in the ground to make it shorter.
      const young=h<5,crown=y+h+(young?0:.9),size=young?6.4:8.3+tint%.1*12;
      y=crown-size;h=size;w=(w<0?-.8:.8)*size;
    }
    if(blocked(x,z,w))return;
    // Leave the side camera's full 8.95 m setback clear. A trunk
    // outside the ramp can still swing its crown over the trailer
    // when the canopy card turns.
    if(!byLot&&onSlipway(x,z,h<3.94?.42:.5*Math.abs(w)+4.1))return;
    // No tree stands in the wide cut beside the marina.
    if(rillAt(x,z)<-2.6)return;
    trees.push([x,z,w,y+h*.91]);
    if(h<4.8)porousShade(x,z,h*.29,Math.abs(w)*.48);
    treeCards.push(x,y,z,w,h,kind,tint);
  }
}

// Trees and logs with a known place, from photos and the house lots.
function plantLandmarks(plot){
  const {basin,rich,garden,timber,holds,tree}=plot;
  for(const [x,z,h,k] of shadeTrees){
    if(holds(x,z))tree(x,z,bankAt(basin,x,z).y-.42,h*(k===PALMETTO?.53:.84),h,k,.94,true);
  }
  const logs=rich?[...felled,...fenwickTrunks]:[...felled.slice(0,3),...fenwickTrunks.slice(0,2)];
  for(const [u,v,h,lean,a] of logs){
    const x=u*UNIT,z=v*UNIT;
    if(holds(x,z))timber.push([x,bankAt(basin,x,z).y+(lean>1?.16:0),z,h,lean,a,(u*977+v*131)|0]);
  }
  for(const [x,z,h,k] of yardTrees){
    if(holds(x,z))tree(x,z,bankAt(basin,x,z).y-.51,h*(k===PALMETTO?.51:isPine(k)?.86:1.44),h,k,.91);
  }
  for(const [x,z,h,k,low] of garden){
    if(basin.distance(x,z)>-1.4)continue;
    const w=h*(k===PALMETTO?.71:k===3?.91:low?1.7:1.19);
    tree(x,z,bankAt(basin,x,z).y-(low?.52*h:.45),w*(k%2?-1:1),h,k,low?.83:.98);
  }
}

// Walk the grid once. Each point shapes the ground, and all but the far
// rim, which belongs to the next tile, also grows plants.
function surveyBank(plot){
  const {grid,walls}=plot,seedbed=new Uint8Array(32*32*2);
  let used=0;
  walls.fill(-1);
  for(let j=0;j<stride;j++)for(let i=0;i<stride;i++){
    const spot=shapeGround(plot,i,j);
    if(i&&j&&showsGround(grid,spot))used=addCell(grid.index,used,spot.n);
    if(i===32||j===32)continue;
    recordBed(plot,spot,seedbed,(j*32+i)*2);
    plantSpot(plot,spot);
  }
  return {used,seedbed};
}

// Both are written over at every point, and read only until the next one.
const soil={},point={};
// Write one point of the ground mesh, and return what grows there.
// d is the distance inland from the waterline.
function shapeGround({basin,grid,paths,ix,iz,wall},i,j){
  const {bed,position,color,edge}=grid,n=i+j*stride,o=n*3;
  const x=ix*tile+4*i,z=iz*tile+4*j,d=-basin.distance(x,z),bank=bankAt(basin,x,z,d,soil);
  const {land,sand,reeds,patch,hollow,strand,ramp,slips,urban}=bank;
  // wall() reads this distance.
  edge[n*2]=d;bed[n]=bank.y;
  const y=d>0&&d<10?Math.max(bank.y,cutLift(x,z,d,wall(n))):bank.y;
  const path=paths&&strand&&d>8?clamp((3.33-pathEdge(paths,x,z))*.29):0;
  position[o]=x;position[o+1]=y-.16*path;position[o+2]=z;
  color[o]=Math.max(sand,path);color[o+1]=land;color[o+2]=reeds;
  edge[n*2+1]=bank.reef?-1:+!!strand+.44*path;
  const wild=strand&&(x<0||x>1000*UNIT);
  const bone=wild&&x>1654*UNIT&&x<1794*UNIT&&z< -705*UNIT;
  // Name every field. This runs 1,089 times a tile, and spreading is slower.
  point.n=n;point.x=x;point.z=z;point.d=d;point.y=y;
  point.land=land;point.sand=sand;point.reeds=reeds;point.patch=patch;point.hollow=hollow;
  point.strand=strand;point.ramp=ramp;point.slips=slips;point.urban=urban;point.wild=wild;point.bone=bone;
  return point;
}

// At the lowest tide the mud is bare 5.6 m out from the bank. Draw every
// cell with a corner inside that, or the sky shows through the gap.
function showsGround({edge},{n,d,strand}){
  return d> -9||strand||Math.max(edge[n*2-2],edge[(n-stride)*2],edge[(n-stride)*2-2])> -6;
}

// Two triangles between point n and its neighbours behind it.
function addCell(index,used,n){
  index[used++]=n-stride-1;index[used++]=n-1;index[used++]=n;
  index[used++]=n;index[used++]=n-stride;index[used++]=n-stride-1;
  return used;
}

// Retain these samples for close-up cordgrass. Otherwise the 4 x 4
// inner tiles would be resampled every time the streaming origin moves.
function recordBed({grazed,rillAt,wall},{n,x,z,d,y,reeds},seedbed,cell){
  seedbed[cell]=bedByte(y);
  if(grazed?.(x,z))return;
  const lip=d<2&&wall(n)?clamp(1+(d-1.5)*.8*wall(n)):1;
  seedbed[cell+1]=Math.round(reeds*255*clamp((y+.035)*8)*clamp((rillAt(x,z)+.3)*.8)*lip);
}

// From the water inland. The steps share random sequences, so keep the order.
function plantSpot(plot,spot){
  const {x,z,d,strand,ramp,wild,bone}=spot;
  if(bone&&d> -4&&d<19)standBoneyard(plot,spot);
  plantTussock(plot,spot);
  if(d< -2||ramp||keptOpen(x,z))return;
  if(wild&&!bone&&d>1&&d<29)strewDriftwood(plot,spot);
  if(strand&&d>10&&d<48)plantDune(plot,spot);
  const open=woodsEdge(x,z,d);
  plantCordgrass(plot,spot,open);
  fellBankOak(plot,spot);
  plantWoodsFringe(plot,spot);
  if(woodsCanStand(plot,spot))plantWoods(plot,spot,open);
}

// Nothing grows under the Dawhoo bridge. The lighthouse sits in a
// clearing between the access road and the beach.
function keptOpen(x,z){
  return Math.abs(z-crossing.z)<865&&Math.abs(x-bridgePoint(z-crossing.z).x)<16||
    (x-beacon.x)**2+(z-beacon.z)**2<29**2;
}

// Ocean erosion leaves the outer oaks standing, or topples one
// into the wash with its root plate facing back up the beach.
function standBoneyard({rand,timber},{x,y,z,d,land,patch,hollow}){
  const rnd=rand.shore,chance=(.14+.21*land)*(.28+.84*patch)*(.39+.83*hollow);
  if(rnd()>=chance)return;
  const fallen=rnd()<(d<4?.66:.42),h=3.4+Math.pow(rnd(),.7)*8.5;
  const tilt=fallen?1.48+.1*rnd():.12+.76*rnd()**2;
  const a=fallen?(rnd()<.5?-.42:2.72)+(rnd()-.48)*1.51:rnd()*6.283;
  timber.push([x+rnd()*2-1,y+(fallen?.16:0),z+rnd()*2-1,h,tilt,a,rnd()*4294967296|0,true]);
}

// A single clump on the open mud, below the ordinary grass line.
function plantTussock({basin,grazed,tufts,reed},{x,z,d,y,reeds,slips,strand,ramp}){
  if(d>= -1.35||d<= -4.1||reeds<=.46||slips||strand||ramp||grazed?.(x,z,1))return;
  const size=tussockSize(basin,x,z);
  if(!size)return;
  tufts.push({x,z,y,size});
  // Negative atlas indices let these distant reeds keep growing
  // below the ordinary grass line. Individual blades take over nearby.
  reed(x,z,y-.16,2.1*size,2.32,-.5,1);
  reed(x+.33*size,z-.22*size,y-.16,-1.54*size,1.95,-3.5,.86);
}

// Eroding forest exposes roots close to the beach. Fallen trees
// wash up in groups along the wrack line, roughly parallel to it.
function strewDriftwood({basin,rand,timber},{x,y,z,d,land,patch,hollow}){
  const rnd=rand.shore,fallen=d<10||rnd()<.44;
  const density=(.006+.061*land+.016*patch)*(.23+1.43*hollow);
  if(rnd()>=density*(fallen?1.73:.83))return;
  const across=seaward(basin,x,z)+(rnd()<.5?1:-1)*1.57;
  const h=fallen?2.61+rnd()*5.57:3.6+rnd()*7.94;
  const angle=fallen?across+(rnd()-.5)*1.65:rnd()*6.283;
  const lean=fallen?1.485+rnd()*.101:.048+.49*rnd();
  timber.push([x,y+(fallen?.14:0),z,h,lean,angle,rnd()*4294967296|0]);
}

// Uneven belts of dry sea oats separated by blowouts. Broader
// wax myrtle crowns close the lee of the dune below the houses.
function plantDune({basin,mobile,rand,reed,tree},{x,z,d,y,land,patch,hollow,wild}){
  const rnd=rand.shore,oats=rand.dune;
  const dune=d-13.5-patch*4-hollow*6.5+(wild?3*land-1.9:0);
  const biomass=clamp(dune*.14)*(.51+.52*patch);
  if(biomass>.09&&d<35){
    // A lower, continuous layer between the taller sea oats.
    // Leave irregular blowouts and paths through the vegetation.
    const carpet=clamp((dune-1)*.17)*clamp((patch+.58*hollow-.298)*2.77);
    const stems=(mobile?3.9:6.6)*carpet+oats();
    for(let a=1;a<stems;a++){
      const u=x+oats()*4,v=z+oats()*4;
      const h=.66+.7*oats(),w=(2.6+2.15*oats())*(oats()<.5?1:-1);
      reed(u,v,y-.193*h,w,h,OATS+4*oats(),.74+.54*oats());
    }
    const density=3.64*biomass*(.6+hollow)+rnd();
    for(let a=1;a<density;a++){
      const h=(.93+.86*rnd())*(.61+.59*biomass);
      const rx=x+rnd()*4,rz=z+rnd()*4;
      const root=bankAt(basin,rx,rz).y;
      reed(rx,rz,root-.156*h,(1.29+rnd()*2.32)*(rnd()<.5?-1:1),
        h,OATS+Math.floor(rnd()*4),.64+.73*rnd());
    }
  }
  if(dune>4&&rnd()<.96*biomass*(wild?.078+.47*land:1)){
    const h=(1.92+rnd()*2.59)*clamp(dune*.094,.46,1);
    tree(x+rnd()*3,z+rnd()*3,y-.43*h,h*(1.54+rnd())*(rnd()<.5?-1:1),
      h,Math.floor(rnd()*3),.81+.69*rnd());
  }
}

// The mud under a blade between grid points. It climbs from the waterline
// and stands on the cut bank. `y` is the bed at the nearest grid point.
function mudAt({wall},{n,y,patch},x,z,bank){
  return Math.max(cutLift(x,z,bank,wall(n)),bank<7?Math.min(.44,bank*(.097+.071*patch)):y);
}

// Cordgrass grows thick between the docks, right up to the lawns.
// `open` is how far the marsh still runs before the traced woods.
function plantCordgrass(plot,spot,open){
  const {basin,mobile,rich,rand,wall,reed}=plot,rnd=rand.shore;
  const {n,x,z,d,sand,reeds,hollow,patch,slips}=spot;
  const flat=open>1,beside=marinaMarsh(x,z)>0,even=beside?1:creekMeadow(x,z);
  const levelBand=even&&(!slips||beside&&d>2)&&(d<19&&z>112*UNIT||flat&&sand<.3);
  const fringe=levelBand?even:0;
  if(d>=(flat&&!mobile?68:46)||reeds<=.08&&!fringe)return;
  const stand=Math.max(reeds,.92*fringe);
  const count=d<6?6:flat?(rich?4:3):fringe&&!mobile?(rich?7:4):d<17?3:2;
  for(let a=0;a<count;a++){
    const u=x+rnd()*4,v=z+rnd()*4,bank=-basin.distance(u,v);
    if(bank<.064||onSlipway(u,v,1.53)||rnd()>stand+.21)continue;
    let h=(1.33+rnd()*.55)*(.79+.26*hollow+.19*patch)*(.32+.69*stand);
    let w=(2.45+rnd()*1.77)*clamp(.21+bank*.53,.31,1);
    const side=rnd()>.5?1:-1,kind=rnd()*4+(patch<.56?4:0);
    let tint=.8+rnd()*.43;
    if(even){
      // Photos of Big Bay Creek show one level band of cordgrass, so
      // overlap the cards and draw height and tone toward the middle.
      h+=(1.52*(.32+.69*stand)-h)*.7*even;
      w*=1+(mobile?.15:.45)*even;
      tint+=(1.03-tint)*.65*even;
    }
    reed(u,v,mudAt(plot,spot,u,v,bank)-(bank<7&&wall(n)>.3?.07:.21),w*side,h,kind,tint);
  }
}

const besideDock=(x,z,reach)=>docks.some(([a,,b])=>Math.abs(x-a)<13&&Math.abs(z-b)<reach);

// Oaks undercut by the creek lie along the bank, crowns toward the water.
function fellBankOak(plot,{x,y,z,d,land,strand,slips}){
  const {basin,trunks,timber}=plot,drift=plot.rand.logs;
  if(!trunks||strand||slips||d<=.8||d>=6||land<=.4||drift()>=.13)return;
  if(onSlipway(x,z,9)||besideDock(x,z,12))return;
  const a=seaward(basin,x,z)+(drift()<.5?-1:1)*(.55+.75*drift()),h=4.2+4.5*drift();
  timber.push([x+drift()*2-1,y+.14,z+drift()*2-1,h,1.5+.09*drift(),a,drift()*4294967296|0]);
  plot.bankLogs++;
}

// With real trunks to see past, the woods meet the water more closely.
const woodedBank=({trunks},{strand,land})=>trunks&&!strand&&land>.4;

// Nearly every wooded bank here has a strip of cordgrass in front.
function plantWoodsFringe(plot,spot){
  const {basin,rand,reed}=plot,{x,z,d,patch,slips}=spot,sedge=rand.fringe;
  if(!woodedBank(plot,spot)||slips||d<=.2||d>=7||sedge()>=.93-.5*(patch>.68))return;
  for(let a=0;a<6;a++){
    const u=x+sedge()*4,v=z+sedge()*4,bank=-basin.distance(u,v);
    if(bank<.25||onSlipway(u,v,1.53))continue;
    const h=(1.25+.55*sedge())*clamp(.45+bank*.4,.5,1);
    reed(u,v,mudAt(plot,spot,u,v,bank)-.12,(2+1.5*sedge())*(sedge()<.5?1:-1),h,
      sedge()*4+(sedge()<.5?4:0),.85+.35*sedge());
  }
}

const besideHome=(x,z)=>pointHomes.some(p=>(p.x-x)**2+(p.z-z)**2<15**2);

function woodsCanStand(plot,spot){
  const {x,z,d,sand,slips}=spot;
  if(d<(woodedBank(plot,spot)?5.6:3.8)||d>350||sand>.51||slips||onSlipway(x,z,7.1))return false;
  return !(plot.onPoint&&besideHome(x,z));
}

// Trees occupy actual wooded shoreline. Taller, irregular loblollies
// rise through a dark understory of live oak, wax myrtle and palmetto.
function plantWoods(plot,spot,open){
  const {basin,mobile}=plot,{x,z,d,land,hollow,strand,wild,urban}=spot;
  // Count from the traced tree line where the woods stand back.
  const depth=open<0?Math.min(d,-open+6):d;
  if(open<1&&open>-11)plantWoodsEdge(plot,spot);
  plantRidge(plot,spot);
  const residential=basin.residential(x,z);
  // Phones keep only the trees nearest the creek, which hide the rest.
  const town=residential&&(!mobile||depth<44);
  if(depth>117){plantFarWoods(plot,spot,depth,town);return}
  if(residential&&(d<30||plot.nearHome(x,z)))return;
  leadWithPalmettos(plot,spot);
  if(strand&&!wild&&d<54){plantStreetPalm(plot,spot);return}
  const forest=Math.max(land,town?.2+.24*hollow:strand&&!wild?.319+.38*hollow:0);
  if(forest<.08||urban>.83&&!strand&&!town)return;
  plantUnderstory(plot,spot,depth,forest,town);
  plantUndergrowth(plot,spot,depth,forest);
  plantCanopy(plot,spot,depth,forest);
}

// Palmettos and a few dead trunks stand along the edge.
function plantWoodsEdge({rand,tree},{x,z,y}){
  const rnd=rand.shore;
  if(rnd()>=.19)return;
  const palm=rnd()<.8,h=palm?6+rnd()*5:8+rnd()*5;
  tree(x+rnd()*3,z+rnd()*3,y-.5,h*(palm?.55:.8),h,palm?PALMETTO:DEAD,.86+.3*rnd());
}

// The traced ridges by the sound, where the land cover shows no woods.
function plantRidge({trunks,rand,tree},{x,z,d,y,land,patch}){
  const grove=rand.ridge,inside=-soundRidge(x,z);
  if(!(inside>=0)||land>=.5||d<=5)return;
  if(grove()<.4){
    const h=3.4+grove()*3.6;
    tree(x+grove()*3,z+grove()*3,y-h*.42,h*(1.41+grove()*.78)*(grove()<.5?1:-1),h,Math.floor(grove()*3),.59+grove()*.58);
  }
  if(grove()<.3){
    const kind=trunks?shoreTree(grove,.8,inside+8,0):pickTree(grove,.8,inside+8);
    const h=(isPine(kind)?13:8.5)+5*grove()+patch*3;
    tree(x+grove()*3,z+grove()*3,y-.72,h*spread(kind)*(.78+grove()*.36)*(grove()<.5?1:-1),h,kind,.68+grove()*.65);
  }
}

// Beyond the detailed tree line the low islands often have another
// belt of woodland. Keep that middle distance if the satellite
// class supports it, with sparse crowns and no fine undergrowth.
function plantFarWoods({trunks,rand,back,nearHome,tree},{x,z,y,land,hollow},depth,town){
  const rnd=rand.shore;
  // The town behind the creek stands under live oaks and pines. The
  // land cover calls it built, which used to leave an open field.
  const cover=town?Math.max(land,.42):land;
  if(land<=.46&&!town||rnd()>=.108*cover||nearHome(x,z))return;
  const k=trunks?shoreTree(rnd,land,depth,back):pickTree(rnd,land,depth);
  const h=(isPine(k)?19:13)+rnd()*7+hollow*3;
  tree(x,z,y-.97,h*(isPine(k)?.9:k===PALMETTO?.49:1.39),h,k,.62+.47*rnd());
}

// Palmettos lead the woods behind the beach.
function leadWithPalmettos({trunks,rand,tree},{x,z,d,y,land,hollow,patch,strand}){
  const sedge=rand.fringe;
  if(!trunks||!strand||d<=22||d>=64||land+hollow<=.45||sedge()>=.05+.16*(patch>.5))return;
  // Deveaux Bank has low dunes behind the colony. The bounds fall in
  // open water around the whole spit, clear of the wooded islands.
  if(x>2200*UNIT&&x<2550*UNIT&&z> -970*UNIT&&z< -770*UNIT)return;
  const h=5.5+4.5*sedge();
  tree(x+sedge()*4,z+sedge()*4,y-.4,h*.55*(sedge()<.5?1:-1),h,PALMETTO,.85+.35*sedge());
}

// Among the beach houses only a few palmettos stand.
function plantStreetPalm({rand,tree},{x,z,d,y,urban}){
  const rnd=rand.shore;
  if(urban<.81&&d>24&&rnd()<.018)tree(x,z,y-.41,6.2,8+rnd()*6,PALMETTO,1.24);
}

// Low crowns that close the front of the woods.
function plantUnderstory({basin,mobile,trunks,back,rand,tree},{x,z,y,strand},depth,forest,town){
  const rnd=rand.shore;
  if(depth>=(strand?108:town&&mobile?22:66)||rnd()>=forest*.51)return;
  // Along the creek the leaves hang nearly to the bank and hide the trunks.
  const low=3.7+rnd()*5,rise=strand?1:mix(1.62,1,clamp((depth-14)/20)),h=low*rise;
  const px=x+rnd()*3,pz=z+rnd()*3,w=low*mix(1,rise,.3)*(1.41+rnd()*.78)*(rnd()<.5?1:-1);
  const any=Math.floor(rnd()*3),tone=.59+rnd()*.58;
  // The tone is already random, so its digits settle the rest without
  // another draw. Back in the bay, oaks replace some of the cedars.
  const kind=trunks&&any===2&&tone*31%1<.5*back?0:any;
  // With real limbs to show, some of the front rows stand on their trunks.
  // Others hang to the ground, as most do on the creek. Farther back in
  // the bay there is more room between them.
  const pick=trunks&&!strand&&depth<20?tone*10%1:2;
  const stands=pick<.34,gap=pick>.34&&pick<.34+.3*(.5+back),small=pick>.86&&pick<1;
  if(gap||!strand&&depth>=40&&forest>=.5&&screened(basin,x,z))return;
  const size=stands?1.25:small?.45:1,sunk=stands?.03:small?.12:.42;
  tree(px,pz,y-h*sunk,w*size,h*size,kind,tone);
}

// Saw palmetto and wax myrtle fill the shade between the trunks. Both
// are pictures already on the sheet, set low in the ground.
function plantUndergrowth({trunks,rand,tree},{x,z,y,strand},depth,forest){
  const fern=rand.shade;
  if(!trunks||strand||depth<=4||depth>=24||fern()>=forest*.85)return;
  const palm=fern()<.42,h=palm?3.1+fern()*1.7:1.9+fern()*1.5,side=fern()<.5?1:-1;
  tree(x+fern()*4,z+fern()*4,y-h*(palm?.36:.3),h*(palm?.8:1.5)*side,h,
    palm?PALMETTO:Math.floor(fern()*3),(palm?.8:.55)+fern()*.3);
}

function plantCanopy({trunks,back,rand,tree},{x,z,y,strand,patch,hollow},depth,forest){
  const rnd=rand.shore;
  if(depth<6||rnd()>forest*(depth<64?.34:.157)||besideDock(x,z,10))return;
  const kind=trunks?shoreTree(rnd,forest,strand?depth-16:depth,strand?0:back):pickTree(rnd,forest,depth);
  const pine=isPine(kind);
  const h=trunks?shoreHeight(kind,rnd(),strand,back)+(kind===2||kind===PALMETTO?0:patch*2.6+hollow*1.4):
    (pine?17:10)+(pine?6:7)*rnd()+patch*4.2+hollow*1.8;
  // Here and there one old loblolly stands well above the oaks.
  const old=pine&&!strand&&scatter(x*.83+11,z*.83)>(trunks?1.05-.45*back:.7);
  const height=old?h*1.42:h*clamp(.52+forest*.5,.56,1)*clamp(.55+.026*depth,.62,1);
  const w=spread(kind)*height*(old?.8:1)*(.78+rnd()*.36);
  tree(x+rnd()*3,z+rnd()*3,y-.72,w*(rnd()>.5?1:-1),height,kind,.68+rnd()*.65);
}

// Short grass hides the edge of a cut bank and hangs over it, tall grass
// stands right behind, as on the real creeks. Woods keep a few tufts.
function edgeGrass({rand,reed}){
  const oats=rand.dune,side=()=>oats()<.5?1:-1,blade=()=>oats()*4+(oats()<.5?4:0);
  return (x,z,y,k,land,cover,u,v,low)=>{
    const wood=land>.4;
    if(wood?oats()>.5:cover<.35)return;
    reed(u,v,low-.24*k-.05,(wood?1.4+oats():1.9+1.4*oats())*side(),.4+.36*oats(),blade(),.72+.4*oats());
    if(wood)return;
    reed(x,z,y-.07,(2.1+1.3*oats())*side(),(.7+.35*k)+.45*oats(),blade(),.72+.4*oats());
  };
}

// Add the cut banks, torn blocks and fallen trees to the grid, then copy it.
function groundGeometry(plot,used){
  const {basin,mobile,rich,grid,grazed,timber,shade,reedCards,tufts,wall,reed}=plot;
  if(!used&&!timber.length)return null;
  grid.first=vertices;
  if(used)({used,first:grid.first}=cutBanks(basin,grid,used,wall,rich,edgeGrass(plot)));
  // Keep boneyard beaches separate. Only reuse existing ground and grass.
  const plain=used&&timber.length===plot.bankLogs&&reedCards.length;
  const blocks=plain?slumpBlocks(basin,grid,used,grazed,reed,tufts,wall):0;
  const count=grid.first+blocks*scarpBudget.vertices;
  let position=grid.position.subarray(0,count*3),cover=grid.color.subarray(0,count*3),beach=grid.edge.subarray(0,count*2);
  let faces=grid.index.subarray(0,used+blocks*scarpBudget.indices);
  if(timber.length){
    // Fallen oaks have an unpredictable vertex count. Grow just those
    // beaches, and choose their index width below.
    position=Array.from(position);cover=Array.from(cover);beach=Array.from(beach);
    faces=Array.from(faces);
    deadfalls(timber,mobile,position,cover,beach,faces,shade);
  }
  // Copy the current samples. A prefetched tile must never alias the
  // scratch grid or the next tile's indices.
  const own=(Kind,from,size)=>{
    const to=buffer(Kind,from.length);
    to.set(from);
    return new T.BufferAttribute(to,size);
  };
  const ground=new T.BufferGeometry();
  ground.setAttribute('position',own(Float32Array,position,3));
  ground.setAttribute('color',own(Float32Array,cover,3));
  ground.setAttribute('foreshore',own(Float32Array,beach,2));
  ground.setIndex(own(position.length/3>65535?Uint32Array:Uint16Array,faces,1));
  return ground;
}

export function bankTiles(basin,mobile,{rich=false,groundMaterial,grass,tree,banks,creeks,outlines=treeOutline,trunks=false}){
  // Seed heights are copied into the four-by-four near grid, never
  // modified in place. Offshore tiles can share this empty bed.
  const wetBed=new Uint8Array(32*32*2),noShade=new Float32Array(0);
  for(let i=0;i<wetBed.length;i+=2)wetBed[i]=bedByte(openBed);
  // One scratch grid serves every tile, with room for the largest cut bank.
  const capacity=vertices+cutLimit+scarpBudget.limit*scarpBudget.vertices;
  const grid={stride,first:vertices,bed:new Float32Array(vertices),
    position:new Float32Array(capacity*3),color:new Float32Array(capacity*3),edge:new Float32Array(capacity*2),
    index:new Uint16Array((stride-1)*(stride-1)*6+cutLimit*6+scarpBudget.limit*scarpBudget.indices)};
  // The film plants over 2,000 tiles a minute. Their plants are listed here,
  // and copied into the tile's own buffers once it is complete.
  const cards={shade:[],reedCards:[],treeCards:[]};
  const site={basin,mobile,rich,trunks,grid,cards,walls:new Float32Array(vertices),
    homes:basin.shore.lots.map(l=>[l.x+l.setback*l.dx,l.z+l.setback*l.dz]),
    gardens:gardenTiles(basin.shore.lots,tile),trails:beachTrails(basin.shore.lots,tile)};
  return function populate(ix,iz){
    const group=new T.Group(),plot=openPlot(site,ix,iz);
    const {trees,tufts,grazed,reedCards,treeCards}=plot;
    plantLandmarks(plot);
    if(!trees.length&&beyondBanks(basin.field,ix*tile,iz*tile,tile)){
      fixedPlacement(group);
      return {group,trees,ground:null,shade:noShade,seedbed:wetBed,tufts,ix,iz};
    }
    // The landmarks ignore the rills. Everything after this avoids them.
    plot.rills=creeks?.tile(ix*tile,iz*tile)??null;
    const {used,seedbed}=surveyBank(plot);
    if(grazed)plot.timber=plot.timber.filter(([x,,z])=>!grazed(x,z,3.3));
    const ground=groundGeometry(plot,used);
    if(ground&&!banks)group.add(new T.Mesh(ground,groundMaterial));
    if(reedCards.length)group.add(new T.Mesh(plantGeometry(reedCards),grass));
    if(treeCards.length)group.add(new T.Mesh(plantGeometry(treeCards,outlines),tree));
    for(const plants of group.children)plants.userData.opening=true;
    // Vertices are in basin coordinates. Only their parent follows the tide.
    group.traverse(fixedPlacement);
    return {group,trees,ground:banks?ground:null,shade:new Float32Array(plot.shade),seedbed,tufts,rills:plot.rills,ix,iz};
  };
}

function stamp(field,chunk){
  for(const crown of chunk.trees)field.tree(...crown);
}

// A stationary skipper can tap Jump after only a few chart frames. Spend
// spare CPU time on the chosen bank while the chart covers the main view.
// Individual tiles are indivisible. Cap the count too for coarse timers.
const bankClock=()=>performance.now();
export function prepareTiles(pending,queue,populate,staging,now=bankClock,shade=null){
  if(!queue.length)return;
  // The opening has to draw and stamp shadows while it prepares the
  // next shot. Only a full chart can spend the extra time on the bank.
  const timed=staging&&!shade;
  const until=timed?now()+5:0;
  const count=!staging?2:shade?5:16;
  for(let i=0;i<count&&queue.length;i++){
    const [id,x,z]=queue.pop();
    pending.set(id,populate(x,z));
    if(shade){
      // The film packs all the new ground on the cut. Measure each tile
      // here so that the first frame needn't scan the whole shore.
      const chunk=pending.get(id);
      chunk.ground?.computeBoundingSphere();
      stamp(shade,chunk);
    }
    if(timed&&now()>=until)break;
  }
}

// All three textures use their own fixed seeds and need no terrain data.
export async function prepareBankArt({paint,stage}){
  // A tab opened before an update may still have the older boot module.
  // Leave texture creation to plantBanks when it cannot yield for paint.
  if(typeof paint!=='function')return;
  const atlas=await prepareTrees(paint);
  await stage('marsh');
  const marsh=makeMarsh();
  await paint();
  return {atlas,marsh,reeds:reedsAtlas()};
}

export function plantBanks(scene,basin,mobile=false,msaa=false,port,art){
  const clock={value:0},close={value:new T.Vector2()};
  const marsh=art?.marsh??makeMarsh(),shadowMap=canopyMap(mobile?768:1024),quays=waterfrontShade(basin.shore);
  const atlas=art?.atlas??treesAtlas(),reeds=art?.reeds??reedsAtlas(),distant=horizon(scene,basin,atlas,port);
  // Animation frames stop in a hidden page and timers can wait a minute there.
  // Paint straight through instead. Nobody is watching it stall.
  restAfterUpload(atlas,()=>prepareTrees(async()=>{
    if(!document.hidden)await new Promise(done=>setTimeout(done));
  }));
  restAfterUpload(reeds,reedsAtlas);
  // Fade broad crowns with continuous coverage. On a four-sample screen,
  // alpha-to-coverage imprints a crosshatch on the whole receding canopy.
  const tree=port.cards(atlas,false,clock,marsh,close,false);
  const grass=port.cards(reeds,true,clock,marsh,close,msaa);
  const leave=farewell(),chunks=new Map(),contact=strandShade(mobile),creeks=rillNetwork(basin),drains=rillAtlas();
  const groundMaterial=islandMaterial(marsh,contact,drains.texture,port);
  // Fidelity gives the oysters real shells, ?reef=on or off compares. Like
  // the other looks they are dropped after a failed start, and the Graphics
  // page hears if the shells never arrive.
  const oysters=oysterBanks(scene,basin,mobile,!!port.shells,undefined,port.shells,!!port.lap),rocks=armourStone(scene),decks=walkovers(scene,basin,look('creek'));
  const banks=port.groundBatches?.(scene,groundMaterial);
  const ring=port.skyline?.(basin.distance,shadowMap.height);
  const crowns=port.canopies?.(scene,tree);
  // How far off, in meters, reeds and everything else on a tile are drawn.
  const reedRange=330,bankRange=820;
  const tidy=tidies();
  const populate=bankTiles(basin,mobile,{rich:look('creek'),groundMaterial,grass,tree,banks,creeks,outlines:port.outlines,trunks:port.trunks});
  const footprint=[];
  for(let x=-7;x<7;x++)for(let z=-7;z<7;z++){
    if(Math.hypot(x+.5,z+.5)<=7.2)footprint.push([x,z]);
  }
  // Prepare the next strip on the current course. These groups have
  // no GPU resources until promoted. A sudden turn or Jump still fills
  // the visible set synchronously so the edge can't open up mid-frame.
  const pending=new Map(),queue=[];
  let expected,staging=false,shadeAhead;
  function clearQueue(){
    pending.clear();queue.length=0;expected=undefined;staging=false;shadeAhead=null;
  }
  // Aim the queue at a new center. Tiles already built for the old course
  // are kept when the new footprint still wants them.
  function retarget(u,v,light){
    expected=u*512+v;queue.length=0;
    shadeAhead=light?shadowMap.stage(u*tile,v*tile):null;
    if(shadeAhead)quays(shadeAhead.rooftop);
    const needed=new Set();
    for(const [a,b] of footprint){
      const x=u+a,z=v+b,id=x*512+z;
      if(shadeAhead){
        const existing=chunks.get(id)??pending.get(id);
        if(existing)stamp(shadeAhead,existing);
      }
      if(chunks.has(id))continue;
      needed.add(id);
      if(!pending.has(id))queue.push([id,x,z]);
    }
    for(const id of pending.keys())if(!needed.has(id))pending.delete(id);
    if(staging)queue.reverse();
  }
  function prepare(boat,cx,cz,target,light){
    const reach=boat.speed*1.17;
    const u=Math.round((target?.x??boat.x+reach*Math.sin(boat.yaw))/tile);
    const v=Math.round((target?.z??boat.z-reach*Math.cos(boat.yaw))/tile);
    if(u===cx&&v===cz){if(staging)clearQueue();return}
    staging=!!target;
    if(expected!==u*512+v||!!shadeAhead!==!!light)retarget(u,v,light);
    // Only actual arrival can upload tiles or change the visible shoreline.
    prepareTiles(pending,queue,populate,staging,bankClock,shadeAhead);
    // Wait for all the trees, then project a strip per frame. Arrival
    // finishes any rows still missing, including after an early seek.
    if(shadeAhead&&!queue.length)shadeAhead.project(light,64);
  }
  const heights=new Uint8Array(128*128*2),center=new T.Vector2(),tufts=[];
  // The same 4 m bed serves the roots and the visible water column.
  const terrain=new T.DataTexture(heights,128,128,T.RGFormat);
  terrain.minFilter=terrain.magFilter=T.LinearFilter;
  terrain.needsUpdate=true;
  const blades=cordgrass(scene,terrain,tufts,center,close,clock,marsh,port);
  // Shared sort callback so off-screen tiles never allocate keys or rewrite
  // index buffers until Three's frustum cull or canopies() actually draws them.
  const eye={x:0,z:0};
  function sortVisible(){
    orderPlants(this,eye.x,eye.z,this.userData.sortDist);
    return true;
  }
  // Fill the whole footprint, taking prepared tiles where they exist, and
  // return its ids. A canopy map staged for this spot already has its crowns.
  function plantFootprint(cx,cz,stamped){
    const here=new Set();
    for(const [a,b] of footprint){
      const x=cx+a,z=cz+b,id=x*512+z;
      here.add(id);
      if(!chunks.has(id)){
        const chunk=pending.get(id)??populate(x,z);
        chunks.set(id,chunk);scene.add(chunk.group);
      }
      drains.put(chunks.get(id));
      if(!stamped)stamp(shadowMap,chunks.get(id));
    }
    return here;
  }
  function evict(here){
    const gone=[],spent=[];
    for(const [id,c] of chunks){
      if(here.has(id))continue;
      scene.remove(c.group);
      gone.push(...c.group.children);
      // When groundBatches owns the shore pages, c.ground stays out of
      // c.group.children and must be released here on tile eviction.
      for(const plants of c.group.children)spent.push(plants.geometry);
      if(c.ground){c.ground.dispose();spent.push(c.ground);c.ground=null;}
      chunks.delete(id);
    }
    if(gone.length)leave(gone);
    return spent;
  }
  // Copy the four-by-four tiles around the boat into the bed texture.
  function fillNearBed(cx,cz){
    center.set(cx*tile,cz*tile);
    tufts.length=0;
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
      const {seedbed,tufts:local}=chunks.get((cx+i-2)*512+cz+j-2);
      tufts.push(...local);
      for(let k=0;k<32;k++)heights.set(seedbed.subarray(k*64,k*64+64),((j*32+k)*128+i*32)*2);
    }
  }
  function arrive(cx,cz,opening){
    // The opening shot may have staged its canopy map here. It only counts
    // once every tile is in it.
    const prepared=opening&&shadeAhead&&!queue.length&&expected===cx*512+cz?shadeAhead:null;
    shadowMap.center(cx*tile,cz*tile,prepared);
    if(!prepared)quays(shadowMap.rooftop);
    const here=plantFootprint(cx,cz,!!prepared);
    clearQueue();
    const spent=evict(here);
    // The shared draws read the final set of tiles, so they follow eviction.
    banks?.(chunks);
    crowns?.(chunks);
    // Nothing draws the old tiles any more. The next ones reuse their buffers.
    spent.forEach(handBackAll);
    if(opening&&tidy)nudgeCleanup(tidy);
    fillNearBed(cx,cz);
  }
  // Tiles on the way stay out of sight until arrival. A stopped boat only
  // prepares for a chosen target, a moving one for the course it is on.
  function lookAhead(boat,cx,cz,target,nextBank){
    if(nextBank||target&&Math.abs(boat.speed)<=.25){
      prepare(boat,cx,cz,nextBank?.center??target,nextBank?.light);
      return;
    }
    if(staging)clearQueue();
    if(Math.abs(boat.speed)>.25)prepare(boat,cx,cz);
  }
  // Decide how one tile's reeds, trees or ground are drawn at this distance.
  function showPatch(patch,dist){
    const inRange=dist<(patch.material===grass?reedRange:bankRange);
    patch.visible=inRange;
    if(crowns&&patch.material===tree){
      // Keep local trees interleaved with reeds. More distant ones
      // retain their internal order in the shared canopy draw.
      patch.userData.distant=inRange&&dist>=reedRange;
      if(patch.userData.distant)patch.visible=false;
    }
    if(!inRange||patch.material===groundMaterial)return;
    if(patch.material.alphaToCoverage){patch.renderOrder=2-dist*.001;return}
    patch.renderOrder=2-Math.min(dist,999)*.001;
    patch.userData.sortDist=dist;
    if(!patch.selectShore)patch.selectShore=sortVisible;
  }
  function showTiles(boat){
    eye.x=boat.x;eye.z=boat.z;
    for(const cell of chunks.values()){
      const {group,ix,iz}=cell;
      const dist=Math.hypot((ix+.5)*tile-boat.x,(iz+.5)*tile-boat.z);
      if(banks)cell.nearShore=dist<bankRange;
      for(const patch of group.children)showPatch(patch,dist);
    }
  }
  let lastX,lastZ;
  const update=(boat,t,bank,target,nextBank)=>{
    clock.value=t;
    distant(boat.x,boat.z);
    const anchor=nextBank?boat.home:boat;
    const cx=Math.round(anchor.x/tile),cz=Math.round(anchor.z/tile);
    if(cx!==lastX||cz!==lastZ){
      lastX=cx;lastZ=cz;
      arrive(cx,cz,nextBank);
    }else lookAhead(boat,cx,cz,target,nextBank);
    // On the water there are no cuts to hide it behind. Leave a jump alone.
    if(tidy&&!nextBank&&!boat.airborne)nudgeCleanup(tidy);
    if(!nextBank)shadowMap.release();
    const direct=shadowMap.update(boat.x,boat.z);
    ring?.update(boat,lastX*512+lastZ);
    contact.update(boat.x,boat.z,sunshine,chunks);
    blades(boat,basin.distance(boat.x,boat.z));
    // The lens can resolve individual shells at the opposite bank.
    oysters(bank??boat,nextBank);rocks(boat.x,boat.z);decks(boat.x,boat.z);
    showTiles(boat);
    return direct;
  };
  // Prepare a few tiles of the shore around a spot, out of sight. True if there
  // are more. The next update there then has nothing left to grow.
  update.stage=({x,z},light)=>{
    const u=Math.round(x/tile),v=Math.round(z/tile);
    if(u===lastX&&v===lastZ)return false;
    staging=true;
    if(expected!==u*512+v||!shadeAhead)retarget(u,v,light);
    if(queue.length){prepareTiles(pending,queue,populate,true,bankClock,shadeAhead);return true}
    return shadeAhead.project(light,64);
  };
  update.bed={terrain,center};
  update.skyline=ring?.map;
  // Over open water all the visible tiles can disappear. One sample of
  // each surface keeps the next inlet from rebuilding their programs.
  update.filmSamples=()=>{
    // Each packed page belongs to one camera. Sample a plain tile on the
    // shared layer so both the main view and the mirror get the program.
    const chunk=[...chunks.values()].find(c=>c.ground);
    return [chunk&&new T.Mesh(chunk.ground,groundMaterial),
      scene.getObjectByProperty('material',grass),scene.getObjectByProperty('material',tree)];
  };
  return update;
}

// Allocate instancing data per 4 m patch. Discard open water, concrete
// and bare sand on the CPU, before submitting hundreds of blades per patch.
function cordgrass(scene,terrain,tufts,origin,center,clock,marsh,port){
  const heights=terrain.image.data;
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,0,0, 1,0,0, -.48,.568,0, .48,.568,0, 0,1,0],3));
  geometry.setIndex([0,1,2,2,1,3,2,3,4]);
  const row=matchMedia('(pointer:coarse)').matches?24:32;
  // XY is the blade grid origin. ZW optionally holds tuft size and bed height.
  const cells=new T.InstancedBufferAttribute(new Float32Array(17*17*4),4,false,row*row);
  const blades=port.blades(cells,row,terrain,marsh,origin,center,clock);
  if(blades.attribute)geometry.setAttribute(blades.attribute,cells);
  geometry.instanceCount=0;
  const grass=new T.Mesh(geometry,blades.material);grass.frustumCulled=false;
  grass.name='Near cordgrass';
  grass.userData.opening=true;
  scene.add(grass);
  // Everything near enough to draw, packed as [x, z, d0, d1, d2, d3] per cell
  // to avoid per-step object allocations. Each camera keeps what it faces.
  const near=new Float32Array(cells.count*6),kept=new Int16Array(cells.count);
  let nearCount=0,keptCount=0,ox,oz,lastX,lastZ,stale=true;
  grass.selectShore=camera=>{
    const sees=grassView(camera);
    let count=0,changed=stale;
    for(let i=0;i<nearCount;i++){
      const o=i*6;
      if(!sees(near[o],near[o+1]))continue;
      if(kept[count]!==i){kept[count]=i;changed=true}
      count++;
    }
    if(!count)return false;
    if(keptCount!==count){keptCount=count;changed=true}
    if(!changed)return true;
    stale=false;
    for(let i=0;i<count;i++){
      const o=kept[i]*6;
      cells.setXYZW(i,near[o+2],near[o+3],near[o+4],near[o+5]);
    }
    blades.update();
    geometry.instanceCount=count*row*row;
    return true;
  };
  // Grassy ground within about 30 m comes first, then the mud clumps. Clumps
  // are dropped if the buffer is full, since a missing one is hard to see.
  function gather(x,z){
    nearCount=0;stale=true;
    for(let j=z-7;j<=z+7;j++)for(let i=x-7;i<=x+7;i++){
      if((i-x)**2+(j-z)**2>60)continue;
      const k=2*(i-ox/4+64+(j-oz/4+64)*128);
      if(!growsGrass(heights,k))continue;
      const o=nearCount++*6;
      near[o]=i*4+2;near[o+1]=j*4+2;near[o+2]=i*row;near[o+3]=j*row;near[o+4]=0;near[o+5]=0;
    }
    const cx=4*x+2,cz=4*z+2;
    for(const t of tufts){
      if(nearCount===cells.count)break;
      const dx=t.x-cx,dz=t.z-cz;
      if(dx*dx+dz*dz<961){
        const o=nearCount++*6;
        near[o]=t.x;near[o+1]=t.z;near[o+2]=t.x*row/4;near[o+3]=t.z*row/4;near[o+4]=t.size;near[o+5]=t.y;
      }
    }
    geometry.instanceCount=nearCount*row*row;
  }
  // Gather again only when the boat enters another 4 m cell or new tiles arrive.
  return (b,d)=>{
    center.value.set(b.x,b.z);
    const x=Math.floor(b.x/4),z=Math.floor(b.z/4);
    if(ox!==origin.x||oz!==origin.y){
      ox=origin.x;oz=origin.y;terrain.needsUpdate=true;lastX=lastZ=null;
    }
    grass.visible=d<35;
    if(!grass.visible||x===lastX&&z===lastZ)return;
    lastX=x;lastZ=z;
    gather(x,z);
  };
}

function islandMaterial(marsh,contact,rills,port){
  const rnd=randomSeed(2875),n=256;
  const data=Uint8Array.from({length:n*n},()=>rnd()*256);
  const noise=new T.DataTexture(data,n,n,T.RedFormat);
  noise.minFilter=T.LinearMipmapLinearFilter;noise.magFilter=T.LinearFilter;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.generateMipmaps=true;noise.needsUpdate=true;
  return port.island(marsh,contact,noise,rills);
}
