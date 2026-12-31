// Open cooler rig for live haul pours, inventory inspection, and opening titles.
//
// The cooler assembly (`rig`) lives in two places over its lifetime:
//   1. Off-deck studio (`createTitleStudio`) for the deterministic opening title
//      pour and studio camera orbit (`opening`).
//   2. Mounted directly onto the boat in place of its closed traveling shell
//      (`deck.locker`) during live catch pours (`render`) and deterministic
//      cover-reel takes (`spill`).
//
// Coordinates inside `rig` belong to the cooler, not the boat. Each hull in
// boats.js turns the chest its own way, so none of these mean port or forward:
//   X: along the chest (about -3.26 to +3.26, drain plug at +X)
//   Y: up from the base of the cooler feet (ice surface sits near `bed.top`)
//   Z: from the hinge (-1.76) toward the latch (+1.82)
//
// Two sets of instanced shrimp meshes share the rig:
//   - `shoal`: active physics bodies from `IceLog` during live hauls, reused by
//     the deterministic `spill()` and `opening()` sequences.
//   - `extras`: surplus shrimp beyond `CAPACITY` that heap on the ice and slide
//     over the lip onto the boat deck (`updateOverflow`).
import * as T from 'three';
import {describe} from '../finishes.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {instances,shrimpMeshes} from './shrimp-mesh.js';
import {bed,tick,IceLog,bucketX,iceCount,packedTins} from './ice.js';
import {jelly,limber,squish} from './shrimp-motion.js';
import {shrimpCue} from './net-sounds.js';
import {catchBasket} from './basket.js';
import {showFind} from './bycatch.js';
import {snack,firstSnack} from '../missions/provisions.js';
import {finish,paint,surface,box,mesh,rod,pipe,batch} from '../shapes.js';
import {sizes} from './shrimp.js';
import {bedShade} from './ice-shade.js';
import {feelers} from './feelers.js';
import {clamp,randomSeed} from '../math.js';
import {look} from '../governor.js';
import {deckView,lidAngle} from '../stern.js';
import {fitted} from '../boats.js';

// ---------------------------------------------------------------------------
// Constants & shared hot-path helpers
// ---------------------------------------------------------------------------

// Maximum simulated shrimp in one interactive pour, and total shrimp rendered
// in the opening title / cover-spill shots.
const CAPACITY=Math.max(...sizes);
const TITLE_COUNT=232;

// Shrimp that do not fit inside the simulated haul. Some remain heaped on the
// ice and the rest slide off onto the deck; beyond these caps extra bodies read
// identically. Performance draws fewer using the lighter net-shrimp mesh.
const RICH_SHELL=look('shell');
const SURPLUS=RICH_SHELL
  ?{heaped:40,falling:100,all:160}
  :{heaped:24,falling:60,all:100};

// Cooler resting geometry & animation timings.
const OPEN_LID_REST_ANGLE=-.33;
// Every boat's deck floor sits 12 inches up in boat coordinates; a cooler can
// rest on a step above it, so overflow converts this height into rig-local Y.
const DECK_FLOOR_Y=.305;
// Seconds after the last surplus shrimp releases before overflow stops stepping.
const SURPLUS_REST_DELAY_SEC=6;
// Duration an ice chip stays visible after a shrimp strikes the ice bed.
const CHIP_LIFETIME_SEC=.253;
// Drop duration (seconds) when a specimen or provision lands on the detail tray.
const DISPLAY_FALL_SEC=.53;

// The same 11 to 16 cm size run used for catches poured in ice.js.
const titleSize=t=>.955+.175*t;

// Reusable 8-channel pose scratch object passed synchronously to `limber()`,
// avoiding a per-shrimp object allocation on every frame across all pour modes.
const FLEX_POSE={curl:0,side:0,phase:0,life:0,x:0,y:0,z:0,swell:0};

function writeFlexPose(buffer,index,quat,quirk,curl,side,phase,life,x,y,z,swell){
  FLEX_POSE.curl=curl;
  FLEX_POSE.side=side;
  FLEX_POSE.phase=phase;
  FLEX_POSE.life=life;
  FLEX_POSE.x=x;
  FLEX_POSE.y=y;
  FLEX_POSE.z=z;
  FLEX_POSE.swell=swell;
  limber(buffer,index,quat,quirk,FLEX_POSE);
}

// ---------------------------------------------------------------------------
// Procedural cooler shell, ice bed & off-deck title studio builders
// ---------------------------------------------------------------------------

/**
 * Build a closed rounded-rectangle loft ring in cooler-local XZ at height `y`.
 * Four 90-degree corners are sampled at 10-degree steps (10 points per corner)
 * so lofted shell and liner walls stay smooth without visible faceting.
 */
function roundedRectRing(halfX,halfZ,y,cornerRadius){
  const path=[];
  for(let corner=0;corner<4;corner++){
    const startAngle=corner*Math.PI/2;
    const cx=(corner===0||corner===3?1:-1)*(halfX-cornerRadius);
    const cz=(corner<2?1:-1)*(halfZ-cornerRadius);
    for(let step=0;step<=9;step++){
      const angle=startAngle+step*Math.PI/18;
      path.push([
        cx+cornerRadius*Math.cos(angle),
        y,
        cz+cornerRadius*Math.sin(angle),
      ]);
    }
  }
  return [...path,path[0]];
}

/**
 * Construct the hollow moulded red Coleman shell, return lip, white inner
 * liner, hinged insulated lid, folding side handles, stainless hardware, drain
 * plug, and painted badges. Returns the hinged lid group for animation.
 */
function buildCoolerShell(parent){
  const shell=new T.Group();
  parent.add(shell);

  const red=finish(0xc32b1b,.36,.05,{side:T.DoubleSide});
  const liner=finish(0xe1e6dc,.4,0,{side:T.DoubleSide});
  const seal=finish(0x697576,.6);
  const steel=finish(0xb6bdbf,.24,.66);

  // Outer red tub with top return lip.
  surface(shell,red,[
    roundedRectRing(3.02,1.6,.03,.29),
    roundedRectRing(3.12,1.68,.11,.23),
    roundedRectRing(3.21,1.774,2.11,.204),
    roundedRectRing(3.26,1.824,2.15,.246),
    roundedRectRing(3.26,1.824,2.37,.246),
    roundedRectRing(3.2,1.79,2.41,.236),
  ],true);

  // White inner liner wrapping over the rim and stepping down to the tub floor.
  surface(shell,liner,[
    roundedRectRing(3.23,1.804,2.376,.23),
    roundedRectRing(3.24,1.814,2.425,.24),
    roundedRectRing(3.21,1.785,2.475,.229),
    roundedRectRing(3.15,1.72,2.48,.21),
    roundedRectRing(3.145,1.715,2.52,.21),
    roundedRectRing(3.095,1.68,2.52,.22),
    roundedRectRing(3.09,1.634,2.478,.19),
    roundedRectRing(3.012,1.574,2.477,.19),
    roundedRectRing(2.956,1.524,2.417,.19),
    roundedRectRing(2.906,1.478,1.63,.204),
    roundedRectRing(2.866,1.432,.33,.222),
    roundedRectRing(2.77,1.34,.22,.27),
  ],true);
  box(shell,liner,0,.125,0,5.72,.22,2.85,.1);

  // Insulated white lid, turning on the hinge side of the rim.
  const lid=new T.Group();
  shell.add(lid);
  lid.position.set(0,2.69,-1.76);
  lid.rotation.x=OPEN_LID_REST_ANGLE;
  lid.name='Cooler lid';
  box(lid,liner,0,1.81,0,6.51,3.61,.38,.155);
  box(lid,liner,0,1.81,.216,5.869,3.014,.163,.079);
  box(lid,finish(0xbac7c7),0,1.81,.303,5.52,2.72,.03,.012);
  box(lid,liner,0,1.81,.319,5.469,2.68,.03,.013);

  // Folding handles at both ends, hinge plates, and stainless pins.
  for(const side of [-1,1]){
    box(shell,liner,side*3.266,1.91,0,.133,.49,1.26,.06);
    pipe(shell,liner,[
      [side*3.32,1.94,-.54],
      [side*3.45,1.62,-.53],
      [side*3.5,1.19,-.48],
      [side*3.5,1.16,.48],
      [side*3.45,1.62,.53],
      [side*3.32,1.94,.54],
    ],.07,24);
    box(shell,seal,side*2.09,2.364,-1.842,.68,.314,.055,.025);
    rod(shell,steel,[side*2.09-.39,2.491,-1.83],[side*2.09+.39,2.491,-1.83],.074,.074,16);
    for(const pin of [-1,1]){
      rod(shell,steel,[side*3.321,1.95,pin*.45],[side*3.341,1.95,pin*.45],.064);
    }
    box(shell,liner,side*2.09,2.329,-1.79,.67,.23,.12,.04);
  }

  // Drain plug and cap, low on the latch side.
  rod(shell,liner,[2.76,.59,1.671],[2.76,.59,1.806],.14,.14,20);
  box(shell,liner,2.76,.59,1.825,.202,.065,.046,.015);

  // Printed Coleman emblem shared across the front wall and both lid faces.
  const badge=paint(768,242,ctx=>{
    ctx.fillStyle='#faf1dc';
    ctx.fillRect(0,0,768,242);
    ctx.fillStyle='#a92219';
    ctx.fillRect(8,8,752,226);
    ctx.fillStyle='#fff7e7';
    ctx.font='italic bold 152px Georgia';
    ctx.textAlign='center';
    ctx.fillText('Coleman',384,168,693);
    ctx.fillRect(82,192,603,4);
  });
  const logo=finish(0xffffff,.44,.04,{map:badge});
  mesh(shell,new T.PlaneGeometry(1.54,.484),logo,0,1.532,1.767).rotation.x=-.05;

  // Fine ruler divisions molded along the front lip.
  for(let tickIndex=-27;tickIndex<=27;tickIndex++){
    box(shell,seal,tickIndex*.1,2.482,1.754,.007,.005,tickIndex%5?.036:.069);
  }

  // Red outer lid cap and embossed badges on top and underside of the lid.
  box(lid,red,0,1.81,-.23,6.325,3.386,.165,.082);
  const lidBadge=mesh(lid,new T.PlaneGeometry(1.65,.526),logo,0,1.81,-.315);
  lidBadge.rotation.y=Math.PI;
  mesh(lid,new T.PlaneGeometry(1.24,.39),logo,0,2.66,.339);

  // Merge static sub-parts per group into vertex-colored palette meshes.
  batch(lid,{palette:true});
  batch(shell,{palette:true});
  return lid;
}

/**
 * Create the loose instanced ice cubes and displaced crushed-ice heightfield
 * beneath them. Returns `refreshIce(sim, still)` which updates cube transforms,
 * stamps ice shadows into `shade`, and re-displaces the crushed-ice grid.
 */
function createIceBed(parent,shade){
  const frost=describe(finish(0xe2ebee,.27,.02),{frost:shade.map});
  const cubes=instances(parent,new RoundedBoxGeometry(1.76,1.59,1.79,3,.35),frost,iceCount);

  // Crushed ice fills every gap between the loose cubes, with no bath below.
  const crushed=new T.PlaneGeometry(bed.x*2,bed.z*2,95,49);
  crushed.rotateX(-Math.PI/2);
  const positions=crushed.attributes.position;
  const lumps=new Float32Array(positions.count);
  const rand=randomSeed(41);
  for(let i=0;i<positions.count;i++){
    const px=positions.getX(i);
    const pz=positions.getZ(i);
    const chunk=Math.sin(px*9.1+3*Math.sin(pz*5.3))*Math.sin(pz*10.7+2*Math.sin(px*6.1));
    lumps[i]=.035*chunk+.06*(rand()-.5)-.02;
  }

  const pack=mesh(parent,crushed,describe(finish(0xd6e2e7,.46,0),{crushed:shade.map}),0,bed.top-.03,0);
  pack.name='Crushed ice';
  pack.castShadow=false;
  pack.receiveShadow=true;

  const cubeDummy=new T.Object3D();
  return (sim,still=false)=>{
    shade.clear();
    sim.ice.forEach((cube,index)=>{
      const dent=still?sim.sample(clamp(.5+.5*cube.x/bed.x),clamp(.5+.5*cube.z/bed.z)):0;
      cubeDummy.position.set(cube.x,cube.y+dent,cube.z);
      cubeDummy.scale.set(cube.r,cube.aspect*cube.r,cube.r*(1.47-.45*cube.aspect));
      cubeDummy.rotation.set(cube.tilt,cube.spin,cube.roll);
      cubeDummy.updateMatrix();
      cubes.setMatrixAt(index,cubeDummy.matrix);
      shade.stamp(cube.x,cube.y+dent,cube.z,cube.r,false);
    });
    cubes.instanceMatrix.needsUpdate=true;
    for(let i=0;i<positions.count;i++){
      positions.setY(i,lumps[i]+sim.sample(i%96/95,Math.floor(i/96)/49));
    }
    positions.needsUpdate=true;
    crushed.computeVertexNormals();
  };
}

/**
 * Dim half-float radial backdrop texture behind the title cooler. Sampling it
 * through the camera keeps exposure tone-mapping consistent across WebGL 2 and
 * WebGPU, whereas a solid clear color can bypass exposure.
 */
function createTitleBackdrop(){
  const width=112;
  const height=72;
  const rgba=new Uint16Array(width*height*4);
  const toHalf=T.DataUtils.toHalfFloat;
  const alpha=toHalf(1);

  for(let py=0;py<height;py++){
    for(let px=0;px<width;px++){
      const rSq=(px/width-.5)**2+(py/height-.5)**2;
      const glow=Math.exp(-6*rSq);
      const offset=(px+py*width)*4;
      rgba[offset]=toHalf((3+glow*3)/255);
      rgba[offset+1]=toHalf((7+glow*9)/255);
      rgba[offset+2]=toHalf((10+glow*10)/255);
      rgba[offset+3]=alpha;
    }
  }

  const texture=new T.DataTexture(rgba,width,height,T.RGBAFormat,T.HalfFloatType);
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

/**
 * Build the isolated studio scene, camera, and lights used only for the
 * opening title pour (`opening`). Live deck inspections move `rig` out of this
 * scene and onto the boat model.
 */
function createTitleStudio(environment){
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(32,1,.05,100);
  scene.environment=environment;
  scene.environmentIntensity=.39;
  scene.background=createTitleBackdrop();

  const keyLight=new T.DirectionalLight(0xffefd6,2.24);
  keyLight.position.set(-3,7,3);
  keyLight.castShadow=true;
  keyLight.shadow.mapSize.set(1024,1024);
  Object.assign(keyLight.shadow.camera,{left:-5,right:5,bottom:-5,top:5,near:.1,far:19});
  keyLight.shadow.bias=-.00037;
  keyLight.shadow.normalBias=.009;
  scene.add(keyLight,new T.HemisphereLight(0xd6f0ff,0xa5b9bd,1.21));

  return {scene,camera};
}

// ---------------------------------------------------------------------------
// Shrimp coloration, burial occlusion, ice chips & provision rack helpers
// ---------------------------------------------------------------------------

/**
 * Generate quasi-random natural coat tints for one haul: mostly slate-blue to
 * olive-tan with roughly 20% carrying a subtle reddish blush and individual
 * brightness variation.
 */
function generateShrimpCoats(count){
  const olive=new T.Color(.96,.95,.82);
  const blush=new T.Color(1.12,.68,.62);
  return Array.from({length:count},(_,index)=>{
    const blend=(index*.618034)%1;
    const redChance=(index*.754878)%1;
    const tint=new T.Color(.74,.88,.98).lerp(olive,blend);
    return tint.lerp(blush,redChance>.8?.27:0).multiplyScalar(.84+.3*((index*.35)%1));
  });
}

/**
 * Apply instance tint and burial darkening to a three-part shrimp mesh set
 * (`[shell, legs, eyes]`). The eyes take only the darkening, not the tint.
 */
function applyShrimpCoat(meshes,coats,scratchCoat,index,open=1){
  scratchCoat.copy(coats[index]).multiplyScalar(open);
  meshes[0].setColorAt(index,scratchCoat);
  meshes[1].setColorAt(index,scratchCoat);
  meshes[2].setColorAt(index,scratchCoat.setScalar(open));
}

/**
 * Estimate how strongly shrimp `index` is shadowed by neighboring released
 * shrimp resting above it in the pile. Returns an openness scalar in `(0, 1]`.
 */
function computeBurialOcclusion(sim,index){
  const center=sim.shrimp[index].points[1];
  let cover=0;
  for(let other=0;other<sim.released;other++){
    const above=sim.shrimp[other].points[1];
    const up=above.y-center.y;
    if(up<.04)continue;
    const distSq=(center.x-above.x)**2+(center.z-above.z)**2;
    if(distSq<.36)cover+=(1-distSq/.36)*Math.min(1,up*4);
  }
  return 1/(1+.75*cover);
}

/**
 * Write one flying ice chip kicked up by a shrimp impact at `(x, z)` along
 * azimuth `phi` at `elapsed` seconds after contact.
 */
function stampIceChip(chips,dummy,x,z,phi,elapsed){
  const speed=4.1+1.6*Math.sin(phi*1.7);
  const y=bed.top+.17+elapsed*(speed-29*elapsed);
  if(y<bed.top)return;
  const size=.016+.011*Math.cos(phi*2.3);
  dummy.scale.set(size*1.4,size*.8,size);
  dummy.rotation.set(phi+elapsed*19,phi*2,elapsed*23);
  dummy.position.set(x+elapsed*Math.sin(phi)*2.6,y,z+elapsed*Math.cos(phi)*2.6);
  dummy.updateMatrix();
  chips.setMatrixAt(chips.count++,dummy.matrix);
}

/**
 * Rebuild the decorative cans and snacks tucked into the ice bed from `tins`.
 */
function populateSnackRack(rack,tins){
  rack.clear();
  for(const [index,{id,x,y,z}] of tins.entries()){
    const item=snack(id);
    if(id>=firstSnack)item.scale.setScalar(.86);
    item.position.set(x,y,z);
    item.rotation.set(
      -.86+.26*Math.cos(4*index+id*.74),
      -.087*x,
      .22*Math.sin(index*7+2),
      'YXZ'
    );
    rack.add(item);
  }
}

// ---------------------------------------------------------------------------
// Cohesive sub-controllers: deck mounting/lighting & specimen inspection tray
// ---------------------------------------------------------------------------

/**
 * Manage moving the cooler rig between the title studio and the boat's closed
 * cooler locker, hiding deck clutter that would obstruct the open-chest camera
 * (bow basket, burgee staff on tight berths, forward angler), and aiming the
 * temporary catch fill lamp & sunlight direction.
 */
function createDeckMount(studioScene,rig,lid){
  const lamp=new T.Vector3();
  const heart=new T.Vector3();
  const ray=new T.Vector3();
  // Reused synchronously by `deck.lightCatch` so `withDeckLight` allocates nothing.
  const sunSource={at:heart,toward:ray};

  let deck=null;
  let lidTime=0;
  let bow=null;
  let flag=null;
  let mate=null;
  let berth=null;

  function lift(mount){
    deck=mount;
    lidTime=0;
    bow=deck.model.getObjectByName('Bow basket');
    deck.locker.visible=false;

    // Where the staff stands beside the chest, its flag would cover the ice.
    const fit=fitted(deck.model);
    berth=fit.cooler;
    flag=fit.furlFlag?deck.model.getObjectByName('Burgee'):null;
    if(flag)flag.visible=false;

    // On forward cooler berths the angler sits on the lid and blocks the view
    // looking down into the chest.
    mate=berth.forward?deck.model.getObjectByName('Angler'):null;
    if(mate?.visible)mate.visible=false;
    else mate=null;

    // Open the working chest at the exact transform of its closed shell.
    deck.model.add(rig);
    const {position,rotation,scale}=deck.locker;
    rig.position.copy(position);
    rig.rotation.copy(rotation);
    rig.scale.copy(scale);
  }

  function stow(){
    if(!deck)return;
    bow.visible=true;
    bow=null;
    if(flag)flag.visible=true;
    if(mate)mate.visible=true;
    flag=null;
    mate=null;
    deck.locker.visible=true;
    deck=null;

    studioScene.add(rig);
    rig.position.set(0,0,0);
    rig.scale.setScalar(1);
    rig.rotation.set(0,0,0);
    lid.rotation.x=OPEN_LID_REST_ANGLE;
  }

  function withDeckLight(draw,height=12,sunlit=false){
    rig.localToWorld(lamp.set(-2,height,5.8));
    // The sun comes in over the near left corner, clear of the open lid.
    if(sunlit){
      rig.localToWorld(heart.set(0,1.9,0));
      rig.localToWorld(ray.set(-4.2,8.4,2.6)).sub(heart).normalize();
    }
    deck.lightCatch(lamp,draw,sunlit?sunSource:false);
  }

  return {
    lift,
    stow,
    withDeckLight,
    hideBowBasket(){
      bow.visible=false;
    },
    advanceLid(dt){
      lidTime+=dt;
      return lidTime;
    },
    deckFloorLocalY(){
      return (DECK_FLOOR_Y-rig.position.y)/rig.scale.y;
    },
    get deck(){
      return deck;
    },
    get berth(){
      return berth;
    },
    get lidTime(){
      return lidTime;
    },
    get furled(){
      return !!flag;
    },
  };
}

/**
 * Manage the single specimen or provision lifted onto the inspection tray
 * above the ice, including its drop-in hop, sound trigger, and temporary
 * hiding of the matching can resting in the rack below.
 */
function createDisplayTray(rig,rack){
  const tray=new T.Group();
  rig.add(tray);

  const cachedFinds=new Map();
  let current=null;
  let arrival=0;
  let hiddenSlot=null;
  let impactCue=null;

  function display(kind,fall=false,length,sound){
    if(current)tray.remove(current.object);
    if(hiddenSlot)hiddenSlot.visible=true;
    current=null;
    hiddenSlot=null;
    impactCue=sound;
    if(kind==null)return;

    if(typeof kind==='number'){
      if(kind<firstSnack)impactCue='canOnIce';
      // Allow inspecting older pickups that no longer sit in the nine rack
      // slots; if one is on the ice, hide it while the detail copy is shown.
      if(!cachedFinds.has(kind)){
        const object=snack(kind);
        object.scale.setScalar(1.95);
        object.rotation.x=-1;
        cachedFinds.set(kind,{object,height:.79});
      }
      hiddenSlot=rack.getObjectByName(cachedFinds.get(kind).object.name);
      if(hiddenSlot)hiddenSlot.visible=false;
    }else if(!cachedFinds.has(kind)){
      cachedFinds.set(kind,showFind(kind));
    }

    current=cachedFinds.get(kind);
    current.fit?.(length);
    tray.add(current.object);
    arrival=fall?DISPLAY_FALL_SEC:-2;
  }

  function resetDrop(){
    if(current)arrival=DISPLAY_FALL_SEC;
  }

  function update(dt,quiet,play){
    if(!current)return;
    if(impactCue&&arrival>0&&arrival<=dt)play?.(impactCue);
    arrival-=dt;
    // Only the chosen specimen sits on top. Replaying changes the pose and
    // ice settling without altering the trip inventory.
    const elapsed=-arrival;
    const drop=clamp(arrival/DISPLAY_FALL_SEC);
    const hop=elapsed>0?.52*Math.exp(-6.6*elapsed)*Math.abs(Math.sin(elapsed*15)):0;
    tray.position.set(
      -.73*drop,
      2.057+current.height+4.83*(2*drop-drop*drop)+hop,
      .32
    );
    tray.rotation.set(
      .033*Math.cos(10*elapsed)*Math.exp(-3*Math.abs(elapsed)),
      -.093,
      .72*drop+.036*Math.sin(2*elapsed)*Math.exp(-2*Math.abs(elapsed))
    );
    current.pose?.(Math.max(0,elapsed),quiet);
  }

  return {display,resetDrop,update};
}

// ---------------------------------------------------------------------------
// Public iceChest controller
// ---------------------------------------------------------------------------

export function iceChest(renderer,environment){
  const {scene,camera}=createTitleStudio(environment);

  // Only the opening titles render inside the studio scene. For a real haul or
  // inventory check, `rig` mounts onto the boat where its closed locker stood.
  const rig=new T.Group();
  rig.name='Open cooler';
  rig.userData.whole=true;
  scene.add(rig);

  const lid=buildCoolerShell(rig);
  const view=deckView();
  const mountCtrl=createDeckMount(scene,rig,lid);
  let shown=false;

  // Ice bed, catch/title shrimp (`shoal`), surplus overflow shrimp (`extras`),
  // feeler strands, splashed ice chips, and pouring basket.
  const shade=bedShade();
  const refreshIce=createIceBed(rig,shade);
  const shoal=shrimpMeshes(rig,Math.max(TITLE_COUNT,CAPACITY),'catch',shade.map);
  const extras=shrimpMeshes(rig,SURPLUS.all,RICH_SHELL?'catch':'plain',shade.map);
  const strands=feelers(rig,shoal[0].instanceMatrix.count,shade.height);
  // Keep equal-depth pixels on the ice in a consistent draw order whether the
  // shared shrimp material was compiled for the title or the net.
  for(const part of [...shoal,...extras])part.renderOrder=1;

  const chips=instances(
    rig,
    new T.OctahedronGeometry(1),
    finish(0xeaf2f4,.2,.02),
    CAPACITY*3
  );
  chips.castShadow=false;

  const bucket=catchBasket();
  rig.add(bucket);

  // Eight-float per-instance pose buffers consumed by the shrimp vertex stage.
  const flex=new T.InstancedInterleavedBuffer(
    new Float32Array(shoal[0].instanceMatrix.count*8),
    8
  );
  for(const part of shoal)part.userData.flex=flex;

  const slack=new T.InstancedInterleavedBuffer(new Float32Array(SURPLUS.all*8),8);
  for(const part of extras){
    part.userData.flex=slack;
    part.count=0;
  }

  // Pre-seed base shrimp coats for both primary and surplus pools.
  const coats=generateShrimpCoats(shoal[0].count);
  const scratchCoat=new T.Color();
  coats.forEach((_,index)=>applyShrimpCoat(shoal,coats,scratchCoat,index,1));
  for(let i=0;i<SURPLUS.all;i++)applyShrimpCoat(extras,coats,scratchCoat,i,1);

  const rack=new T.Group();
  rig.add(rack);
  const trayCtrl=createDisplayTray(rig,rack);

  const dummy=new T.Object3D();
  const log=new IceLog();
  let accumulator=0;
  let flood={lying:0,falling:0,still:true};
  let settled=false;
  // Flat Float64 triple buffer storing `(x, y, z)` of settled heaped surplus
  // shrimp so settled frames re-stamp ice shadows with zero heap allocation
  // while preserving exact IEEE-754 coordinate precision.
  const strewnCoords=new Float64Array(SURPLUS.heaped*3);
  let strewnCount=0;

  // Release time (seconds) for surplus shrimp `index` leaving the basket mouth.
  const surplusDropTime=index=>.95+1.75*index/Math.max(12,flood.falling);

  function load(haul,animated,cans=[],{lying=0,falling=0}={}){
    // Reserve slots for surplus already lying on the ice before capping new falls.
    falling=Math.min(falling,Math.max(SURPLUS.falling,SURPLUS.all-lying));
    flood={
      falling,
      lying:Math.min(lying,SURPLUS.all-falling),
      still:!animated,
    };
    settled=false;
    for(const part of extras)part.count=0;

    trayCtrl.display(null);
    log.load(haul,animated);
    accumulator=0;
    log.sim.tins=packedTins(cans);
    populateSnackRack(rack,log.sim.tins);
  }

  function replay(){
    const tins=log.sim.tins;
    log.replay();
    log.sim.tins=tins;
    accumulator=0;
    flood.still=false;
    settled=false;
    trayCtrl.resetDrop();
  }

  function commitShoalBuffers(visibleCount,dt){
    shade.finish();
    strands.lay(visibleCount,dt);
    chips.instanceMatrix.needsUpdate=true;
    flex.needsUpdate=true;
    for(const part of shoal){
      part.count=visibleCount;
      part.instanceMatrix.needsUpdate=true;
      part.instanceColor.needsUpdate=true;
    }
  }

  /**
   * Position surplus shrimp beyond `CAPACITY`. Each drops from the moving
   * basket onto the full chest: the first `SURPLUS.heaped` stay mounded on the
   * ice and the remainder slide over the latch or open end onto the deck floor.
   */
  function updateOverflow(age,quiet){
    const total=flood.lying+flood.falling;
    const floor=mountCtrl.deckFloorLocalY();

    // Once settled, only the ice shadow stamps need refreshing each frame.
    if(settled){
      for(let s=0;s<strewnCount;s++){
        const base=s*3;
        shade.stamp(strewnCoords[base],strewnCoords[base+1],strewnCoords[base+2],.2,true);
      }
      return;
    }

    strewnCount=0;
    let count=0;
    for(let i=0;i<total;i++){
      const quirk=(i*.618034)%1;
      const size=.8+.33*((i*.754878)%1);
      const from=i<flood.lying||flood.still?-9:surplusDropTime(i-flood.lying);
      const elapsed=age-from;
      if(elapsed<0)break;
      count++;

      const radius=Math.sqrt((i*.754878)%1);
      const angle=i*2.39996;
      const stay=i<SURPLUS.heaped;
      const u=2.45*radius*Math.cos(angle);
      const v=1.12*radius*Math.sin(angle);
      const top=2.2+.5*(1-radius*radius)*Math.min(1,.4+total/90);
      const fallTime=Math.sqrt((4.9-top)/49);
      const after=elapsed-fallTime;

      let x=u;
      let y=top;
      let z=v;
      let spin=0;
      let hit=after;

      if(after<0){
        const frac=elapsed/fallTime;
        const mouth=bucketX(from,flood.falling);
        x=mouth+(u-mouth)*frac;
        y=4.9-49*elapsed*elapsed;
        z=-.22+(v+.22)*frac;
        spin=after;
      }else if(!stay){
        // Spill mostly over the latch where the crew stands, plus a fraction
        // off one end (or all endwise on cramped berths). Behind the hinges
        // and past the other end there is no open deck.
        const {endwise}=mountCtrl.berth;
        const overEnd=endwise||i%5===0;
        const far=.35+1.75*((i*.569840)%1);
        const lipX=overEnd?3.3:u*1.12;
        const lipZ=overEnd?v:1.86;
        const slideTime=.2+.3*quirk;
        const dropTime=Math.sqrt((2.66-floor)/49);
        const slideFrac=clamp(after/slideTime);
        const ease=slideFrac*slideFrac;

        if(after<slideTime){
          x=u+(lipX-u)*ease;
          y=top+(2.66-top)*ease;
          z=v+(lipZ-v)*ease;
          spin=-(1-slideFrac)*.3;
        }else{
          const dropFrac=Math.min(1,(after-slideTime)/dropTime);
          x=lipX+(overEnd?far*(endwise?1.5:.4):.5*Math.sin(i*5))*dropFrac;
          z=lipZ+(overEnd?(endwise?.8:.3)*Math.sin(i):far)*dropFrac;
          y=2.66-(2.66-floor-.11)*dropFrac*dropFrac;
          spin=dropFrac<1?-dropFrac*.4:0;
          hit=after-slideTime-dropTime;
        }
      }

      dummy.position.set(x,y,z);
      dummy.rotation.set(
        (i%2?1:-1)*(1.3+.2*Math.sin(17*i))+spin*7,
        i*13.7+spin*9,
        (stay?.25:.06)*Math.sin(i*7)+spin*5,
        'YZX'
      );
      const wob=quiet||hit<0?0:jelly(hit,20,6);
      squish(dummy.scale,dummy.quaternion,size,.3*wob);
      dummy.updateMatrix();
      for(const part of extras)part.setMatrixAt(i,dummy.matrix);
      applyShrimpCoat(extras,coats,scratchCoat,i,stay||y>2?1:.86);

      if(stay&&after>0){
        shade.stamp(x,y,z,.2,true);
        const base=strewnCount*3;
        strewnCoords[base]=x;
        strewnCoords[base+1]=y;
        strewnCoords[base+2]=z;
        strewnCount++;
      }

      writeFlexPose(
        slack.array,i,dummy.quaternion,quirk,
        -1.2*wob,
        0,
        20*Math.min(elapsed,3),
        quiet||hit<0?0:.8*Math.exp(-1.2*hit),
        0,0,0,
        .3*wob
      );
    }

    for(const part of extras){
      part.count=count;
      part.instanceMatrix.needsUpdate=true;
      part.instanceColor.needsUpdate=true;
    }
    slack.needsUpdate=true;
    settled=flood.still||age>surplusDropTime(flood.falling-1)+SURPLUS_REST_DELAY_SEC;
  }

  /**
   * Position and tilt the pouring catch basket across the open rim, hiding the
   * bow basket while the same pail is visibly pouring aft.
   */
  function updatePourBucket(sim,age,pouring,lidElapsed,quiet){
    const lastRelease=Math.max(
      sim.incoming?sim.shrimp.at(-1).release:.47,
      pouring?surplusDropTime(pouring-1):0
    );
    const rise=clamp(age-lastRelease-.16);
    const totalIncoming=sim.incoming+pouring;
    bucket.visible=totalIncoming>0&&rise<1;
    // The same basket travels aft for the pour and returns when we stow.
    if(bucket.visible)mountCtrl.hideBowBasket();

    bucket.position.set(
      bucketX(age,totalIncoming)+rise*rise*14,
      5.23+rise*rise*21,
      -.22
    );
    // Keep the pail clear of the rim while the lid swings open.
    if(!quiet)bucket.position.y+=3.1*(1-T.MathUtils.smoothstep(lidElapsed,.2,.45));
    bucket.rotation.z=-1.3-1.28*clamp(age*2.2)+rise;
  }

  /**
   * Sync every released physics shrimp from `IceLog` into the instanced `shoal`
   * matrices, burial tint, feeler strands, vertex flex buffer, and ice chips.
   */
  function updateLiveShrimp(sim,age,quiet){
    chips.count=0;
    const ease=quiet?.3:1;
    for(let i=0;i<sim.released;i++){
      const body=sim.shrimp[i];
      const [left,mid,right]=body.points;
      const dxSpan=right.x-left.x;
      const dzSpan=right.z-left.z;

      dummy.position.set(mid.x,mid.y,mid.z);
      const tumble=clamp((mid.y-1.92)*.62);
      dummy.rotation.set(
        (body.roll<0?-1:1)*(1.22+.25*Math.sin(i*17))+tumble*body.spin,
        body.flick-Math.atan2(dzSpan,dxSpan),
        Math.atan2(right.y-left.y,Math.hypot(dxSpan,dzSpan)),
        'YZX'
      );
      squish(dummy.scale,dummy.quaternion,body.scale,body.squash*ease);
      dummy.updateMatrix();

      for(const part of shoal)part.setMatrixAt(i,dummy.matrix);
      if(mid.y<bed.top+1.1)shade.shrimp(body.points,.15*body.scale);
      strands.hold(i,dummy.matrix,body.quirk,body.scale,body.landed);

      const open=computeBurialOcclusion(sim,i);
      const [dragX,dragY,dragZ]=body.drag;
      applyShrimpCoat(shoal,coats,scratchCoat,i,open);

      // A shrimp weighed down by its neighbors can hardly move.
      const life=quiet?0:body.alive*open*open;
      const curl=(3.4*Math.abs(body.flick)-2.4*body.squash)*ease
        +(body.landed?0:.7*life*Math.sin(.62*body.phase));
      writeFlexPose(
        flex.array,i,dummy.quaternion,body.quirk,
        curl,
        2.6*body.flick*ease,
        body.phase,
        life,
        dragX*ease,
        dragY*ease,
        dragZ*ease,
        1.5*body.squash*ease
      );

      for(const point of body.points){
        const sinceHit=age-point.hit;
        if(!point.hit||sinceHit>CHIP_LIFETIME_SEC)continue;
        stampIceChip(chips,dummy,point.hx,point.hz,point.phi,sinceHit);
      }
    }
  }

  function animate(dt,play){
    const sim=log.sim;
    const before=sim.age;
    const quiet=mountCtrl.deck.reduceMotion.matches;
    sim.calm=quiet;

    accumulator+=dt;
    while(accumulator>=tick){
      sim.step();
      accumulator-=tick;
    }
    refreshIce(sim);
    trayCtrl.update(dt,quiet,play);

    const lidElapsed=mountCtrl.advanceLid(dt);
    lid.rotation.x=lidAngle(lidElapsed,quiet);

    const age=sim.age;
    const pouring=flood.still?0:flood.falling;
    updatePourBucket(sim,age,pouring,lidElapsed,quiet);
    updateLiveShrimp(sim,age,quiet);
    if(flood.lying+flood.falling)updateOverflow(age,quiet);
    commitShoalBuffers(sim.released,dt);

    // One audio cue covers the whole pour, triggered when the first body lands.
    const incoming=sim.incoming+pouring;
    const surplusTouch=surplusDropTime(0)+.23;
    if(sim.incoming?sim.firstLanding>before:pouring&&before<surplusTouch&&age>=surplusTouch){
      play?.(shrimpCue(incoming),incoming);
    }
  }

  /**
   * Deterministic ballistic pour synced to song time (`age`) for cover-reel
   * shots. Solving flight and first bounce analytically keeps slow frames from
   * queuing collision substeps while live catches keep using `IceLog` above.
   * Returns the number of newly contacted shrimp in this frame step.
   */
  function spill(age,haul){
    const sim=log.sim;
    const before=sim.age;
    sim.age=age;
    const quiet=mountCtrl.deck.reduceMotion.matches;

    lid.rotation.x=lidAngle(age,quiet);
    bucket.visible=false;
    chips.count=0;

    accumulator+=Math.min(age-before,.06);
    while(accumulator>=tick){
      sim.pack();
      accumulator-=tick;
    }
    refreshIce(sim,true);

    let visible=0;
    let contacts=0;
    const total=TITLE_COUNT-CAPACITY+haul;
    for(let i=0;i<total;i++){
      // Two surges from the moving mouth of the net.
      const frac=i/total;
      const release=.47+.77*frac+(frac<.58?0:.44)+.49*frac**3;
      const elapsed=age-release;
      if(elapsed<0)break;

      const angle=i*2.4+haul;
      const radius=Math.sqrt(i*.754878%1);
      const top=2.04+(.29+1.18*frac)*(1-radius*radius);
      const flight=(Math.sqrt(1.8**2+116*(4.75-top))-1.8)/58;
      const after=Math.max(0,elapsed-flight);
      const roll=Math.min(elapsed,flight)+.064*(1-Math.exp(-after*17));
      const bounce=Math.max(0,after*(3.4-29*after));
      const y=elapsed<flight?4.75-elapsed*(1.8+29*elapsed):top+bounce;
      const spread=clamp(elapsed/(flight+.064));
      const x=bucketX(release,haul)*(1-spread)+(.47+2.04*spread)*radius*Math.cos(angle);
      const z=-.22*(1-spread)+(.39+.74*spread)*radius*Math.sin(angle);

      dummy.position.set(x,y,z);
      dummy.rotation.set(
        1.32*Math.sin(7*i),
        i*13.7+roll*3,
        (roll-.35)*9*Math.sin(i*13)+.21*Math.cos(i)
      );
      squish(
        dummy.scale,
        dummy.quaternion,
        titleSize(Math.cos(17*i)),
        (quiet?.14:.48)*jelly(after)
      );
      dummy.updateMatrix();

      for(const part of shoal)part.setMatrixAt(visible,dummy.matrix);
      applyShrimpCoat(shoal,coats,scratchCoat,visible,1);
      if(after)shade.stamp(x,y,z,.24,true);

      const quirk=(i*.618034)%1;
      strands.hold(visible,dummy.matrix,quirk,titleSize(0),after>0);

      const soft=quiet?.3:1;
      const wob=jelly(after,20,4.5);
      const live=quiet?0:Math.exp(-.5*after);
      writeFlexPose(
        flex.array,visible,dummy.quaternion,quirk,
        (after?-1.5*wob:.7*Math.sin(14*elapsed+i))*soft,
        0,
        elapsed*20,
        live,
        0,
        -.2*wob*soft,
        0,
        .4*jelly(after)*soft
      );
      visible++;

      if(after>0&&after<=age-before){
        contacts++;
        sim.pulse(x,z,3);
      }
      if(after>0&&after<CHIP_LIFETIME_SEC)stampIceChip(chips,dummy,x,z,angle,after);
    }

    commitShoalBuffers(visible,Math.max(0,age-before));
    return contacts;
  }

  function render(dt,yaw,tilt,zoom,play){
    shown=true;
    animate(dt,play);
    const eye=view(
      rig,
      innerWidth/innerHeight,
      yaw,
      tilt,
      zoom,
      mountCtrl.lidTime,
      mountCtrl.deck.reduceMotion.matches
    );
    mountCtrl.withDeckLight(()=>renderer.render(mountCtrl.deck.scene,eye),12,true);
  }

  /**
   * Warm one cooler mesh shader offscreen through the exact deck mount, lamp,
   * and lens before the player opens the chest for the first time. See
   * `warmPasses` in `game/gpu/warm.js`.
   */
  function rehearse(part,mount,draw){
    if(mountCtrl.deck)return;
    const hiddenOthers=[];
    rig.traverse(node=>{
      if(node.isMesh&&node!==part&&node.visible){
        hiddenOthers.push(node);
        node.visible=false;
      }
    });

    const savedCount=part.count;
    const savedRange=part.geometry.drawRange.count;
    const savedBucket=bucket.visible;
    bucket.visible=true;
    // One instance or one triangle is enough; feelers have zero range until a catch.
    if(part.isInstancedMesh)part.count=1;
    if(savedRange===0)part.geometry.setDrawRange(0,3);

    mountCtrl.lift(mount);
    try{
      const eye=view(rig,innerWidth/innerHeight,-.087,.937,1,1,true);
      mountCtrl.withDeckLight(()=>draw(mountCtrl.deck.scene,eye),12,true);
    }finally{
      mountCtrl.stow();
      part.count=savedCount;
      part.geometry.setDrawRange(0,savedRange);
      bucket.visible=savedBucket;
      for(const node of hiddenOthers)node.visible=true;
    }
  }

  function parts(){
    const list=[];
    rig.traverse(node=>{
      if(node.isMesh)list.push(node);
    });
    return list;
  }

  /**
   * Deterministic title-screen pour in the isolated studio scene. Reuses the
   * three `shoal` instance buffers without touching the live `IceLog` solver.
   */
  function opening(t){
    trayCtrl.display(null);
    bucket.visible=false;
    chips.count=0;
    for(const part of extras)part.count=0;
    refreshIce(log.sim);

    let visible=0;
    for(let i=0;i<TITLE_COUNT;i++){
      const frac=i/TITLE_COUNT;
      const age=t-.011*i;
      if(age<0)break;

      const angle=i*2.39996;
      const radiusBase=Math.sqrt((i*.61803399)%1);
      const overboard=i>78&&i%3!==0;
      const slide=overboard?Math.max(0,age-.49):0;
      const travel=slide*4.6;
      const radius=overboard?.73+slide*1.45:radiusBase;
      const x=2.7*Math.cos(angle)*radius;
      const z=1.48*Math.sin(angle)*radius;
      const stack=1.92+(.26+1.22*frac)*(1.24-radiusBase*radiusBase)+.063*Math.sin(i*5);
      const bounce=Math.max(0,.14-Math.abs(age-.64)*1.8);
      const y=(overboard?3.07:stack)+Math.max(0,5.7-19.7*age*age)+bounce+travel*.87-slide*slide*14;
      if(y<-3)continue;

      const roll=Math.max(0,.54-age)*6+slide*5;
      dummy.position.set(x,y,z);
      dummy.rotation.set(roll+i*1.61,angle+i*.37,roll+.36*Math.cos(i*3));
      dummy.scale.setScalar(titleSize(Math.sin(i*13)));
      dummy.updateMatrix();

      for(const part of shoal)part.setMatrixAt(visible,dummy.matrix);
      const quirk=(i*.618034)%1;
      strands.hold(visible,dummy.matrix,quirk,titleSize(0),false);

      const wob=jelly(age-.54,20,4.5);
      writeFlexPose(
        flex.array,visible,dummy.quaternion,quirk,
        -1.5*wob,
        0,
        age*20,
        Math.exp(-.5*age),
        0,
        -.2*wob,
        0,
        0
      );
      visible++;
    }

    flex.needsUpdate=true;
    strands.lay(visible,0);
    for(const part of shoal){
      part.count=visible;
      part.instanceMatrix.needsUpdate=true;
    }

    camera.aspect=innerWidth/innerHeight;
    const distance=Math.max(11.7,13.1/camera.aspect);
    camera.position.set(-.21+.77*Math.sin(.68*t),.55,.86).multiplyScalar(distance);
    camera.position.y+=2.97;
    camera.lookAt(0,2.97,0);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }

  return {
    load,
    lift:mountCtrl.lift,
    stow:mountCtrl.stow,
    replay,
    render,
    opening,
    display:trayCtrl.display,
    spill,
    rig,
    parts,
    rehearse,
    get shown(){
      return shown;
    },
    get furled(){
      return mountCtrl.furled;
    },
  };
}
