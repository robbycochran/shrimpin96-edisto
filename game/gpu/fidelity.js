// Fidelity's looks. Performance never downloads this file or anything it
// imports, and none of its nodes reach a Performance shader. To add a look,
// import it here and give it a name for look() in governor.js.
import {Color} from 'three';
import {brine,soak} from '../salt.js';
import {stockroom} from '../boats.js';
import {describe} from '../finishes.js';
import {paletteCopy} from '../palette.js';
import {look,watchLookStart} from '../governor.js';
import {skyline} from '../skyline.js';
import {exposedMud} from './mud.js';
import {rakeSand,sandRelief,smoothSand} from './sand.js';
import {markTide} from '../tide-mark.js';
import {lighting,rainWith,squallLight} from '../sky.js';
import {plotterLight} from './plotter-light.js';
import {fitWear} from './helm-wear.js';
import {windshield} from './windshield.js';
import {boardCockpit,cockpit} from './cockpit.js';
import {courtesy,fitStrips} from './courtesy.js';
import {fiberglass} from './fiberglass.js';
import {dockLamps,douse,lampLit} from './docklight.js';
import {crust,salt,saltedCanvas,saltedGlass} from './salt.js';
import {age} from './age.js';
import {dressWith} from './surfaces.js';
import {paintwork} from './finishes.js';
import {reflectIn,reflections} from './reflections.js';
import {rippleWith} from './ripples.js';
import {wavelets} from './wavelets.js';
import {gustWith} from './field.js';
import {gusts} from './gusts.js';
import {showBeneath} from './glints.js';
import {floatHull,nearHull,silt,sinkDepths,submerged} from './submerged.js';
import {landingSheet,throwSheet} from './splash.js';
import {backlight} from './backlight.js';
import {sprayLight} from './spray-light.js';
import {shineWith} from './wash.js';
import {landings} from '../bow-spray.js';
import {foamWith} from './signals.js';
import {lace} from './lace.js';
import {lingerWith} from './breakers.js';
import {strandWith} from './soil.js';
import {swash} from './swash.js';
import {lapped} from './waterline.js';
import {pilingSlaps} from './slap.js';
import {Slaps} from '../slaps.js';
import {cumulus,gather} from './cumulus.js';
import {cloudsWith} from './daylight.js';
import {finishWith} from './edges.js';
import {finish as camera} from './finish.js';
import {develop} from './lens.js';
import {focusRodWith} from '../fishing/rod-view.js';
import {castLens} from './cast-focus.js';
import {wildFocus} from './wild-focus.js';
import {follow} from './steady.js';
import {balance,withGlow} from './sunlight.js';
import {crownShade} from './trees.js';
import {sheetWith,squallWith} from './air.js';
import {followSquall,squall} from './squall-shade.js';
import {rainAt,rainLayer} from './rain-sheet.js';
import {tracksWith,planktonWith,contactsWith} from './ocean.js';
import {waterline,floatRipples} from './meniscus.js';
import {plankton} from './plankton.js';
import {passTime,tracks,watchLamps} from './lamp-tracks.js';
import {midges} from './midges.js';
import {patrolWith,truer} from './field.js';
import {lightBar,lightsOut,patrolLight,sweep} from './patrol-lights.js';
import {barWith} from '../dnr-boat.js';
import {crownsWith} from './trees.js';
import {fellCrowns,growCrowns,outlines,relight,turnCrowns} from './crowns.js';

const
  salted=look('salt'),
  reflecting=look('reflections'),
  tracked=look('tracks'),
  glowing=look('plankton'),
  rippled=look('ripples'),
  gusty=look('gusts'),
  thrown=look('splash'),
  backlit=look('backlight'),
  spraylit=look('spraylight'),
  laced=look('foam'),
  beached=look('swash'),
  heaped=look('cumulus'),
  stormy=look('squall'),
  sheeted=look('sheet'),
  swarming=look('midges'),
  aged=look('age'),
  mounted=look('finder'),
  plotter=look('plotter'),
  muddy=look('mud'),
  sandy=look('sand'),
  shelled=look('reef'),
  lapping=look('lap'),
  slapping=look('slap'),
  wetHull=look('waterline'),
  floatwake=look('floatwake'),
  planted=look('foliage'),
  leafed=look('crowns'),
  lamps=look('lights'),
  patrolled=look('patrol'),
  ashore=look('docks'),
  fitted=look('cockpit'),
  helmwear=look('helmwear'),
  beaded=look('windshield'),
  glassed=look('fiberglass'),
  carved=look('relief')&&aged,
  sheer=look('hull'),
  filmed=look('lens'),
  castfocus=look('castfocus'),
  wildfocus=look('wildfocus'),
  grounded=look('contact'),
  sunny=look('sunlight'),
  steadied=look('steady');

function dress(m,info,source,mapped,single){
  if(reflecting)reflections(m,info,source);
  if(aged)age(m,info,source,mapped,single);
  if(fitted)cockpit(m,info,source);
  if(glassed)fiberglass(m,info,fitted);
  // The fitted skipper's wheel already reflects the daytime sky.
  if(info?.spill)m.emissiveNode=m.emissiveNode?m.emissiveNode.add(info.spill):info.spill;
  if(lamps)courtesy(m,info,source);
  if(patrolled)sweep(m,info,source);
  if(ashore)lampLit(m,!!(source.userData.deck&&info?.covered));
  if(lapping&&source.userData.reef)lapped(m);
  if(sheer&&(info?.finish==='gelcoat'||info?.finish==='metal'||info?.lacquer||info?.sunk))silt(m);
  if(source.name==='Windshield'){
    if(salted)saltedGlass(m);
    drops?.dress(m);
    return;
  }
  if(!salted)return;
  if(info?.finish==='gelcoat'||info?.finish==='metal'||info?.lacquer)salt(m);
  else if(source.name==='Sunbrella')saltedCanvas(m);
}

// The motors, the T-top and the dash share their palette with the rest of the
// boat. Give them copies so that each look lands there and not on the deck gear.
function lacquer(model,spill){
  const coats=traits=>{
    const copies=new Map();
    return o=>{
      if(!o.isMesh||!o.geometry.getAttribute('surface'))return;
      if(!copies.has(o.material))copies.set(o.material,describe(paletteCopy(o.material),traits));
      o.material=copies.get(o.material);
    };
  };
  const wet=salted||reflecting||sheer,coat=coats({lacquer:true});
  if(wet)model.getObjectByName('Outboard')?.traverse(coat);
  // The rest of each leg and its propeller only change under the water.
  if(sheer)model.getObjectByName('Outboard')?.traverse(o=>{if(o.material?.isMeshStandardMaterial)describe(o.material,{sunk:true})});
  // Salt lands on the T-top's tubing too. From the wheel it also mirrors the
  // boat, which the motors never do.
  const roof=model.getObjectByName('T-top'),top=fitted?coats({cabin:true,lacquer:wet}):coat;
  // The dash moves with the wheel and belongs to no shell. Its soft shadows are
  // drawn in its own coordinates, so the wheel and throttle go without.
  const dash=(fitted||spill)&&model.getObjectByName('Helm panel');
  const light=spill&&dash&&plotterLight(dash,spill);
  const panel=coats({cabin:'dash'}),control=coats({cabin:true});
  const lip=light?coats({cabin:'dash',spill:light.lip}):panel;
  const wheel=light?coats({cabin:true,spill:light.rim}):control;
  const fit=part=>{
    if(part.name==='Steering wheel')part.traverse(wheel);
    else if(part.isMesh)lip(part);
    else if(fitted)part.traverse(part.name==='Throttle lever'?control:panel);
  };
  // Fit the permanent controls here. The stockroom supplies the current
  // console and roof as well as those built when a player changes boats.
  const stock=stockroom.get(model);
  if(dash)for(const part of dash.children)if(!stock||part.userData.stock===undefined)fit(part);
  if(!stock)roof?.traverse(top);
  stock?.settle((part,container)=>{
    if(container===roof)part.traverse(top);
    if(dash&&container===dash)fit(part);
  });
}

let guard,built,dimSpray,strong,wear,drops;

export function furnish(port){
  guard=watchLookStart();
  if(!guard)return;
  built=port.built={
    salt:salted,
    reflections:reflecting,
    tracks:tracked,
    plankton:glowing,
    ripples:rippled,
    gusts:gusty,
    splash:thrown,
    backlight:backlit,
    spraylight:spraylit,
    foam:laced,
    swash:beached,
    cumulus:heaped,
    squall:stormy,
    sheet:sheeted,
    midges:swarming,
    finder:mounted,
    plotter,
    mud:muddy,
    sand:sandy,
    reef:shelled,
    lap:shelled&&lapping,
    slap:slapping,
    waterline:wetHull,
    floatwake,
    foliage:planted,
    crowns:leafed,
    lights:lamps,
    patrol:patrolled,
    docks:ashore,
    helmwear,
    windshield:beaded,
    cockpit:fitted,
    fiberglass:glassed,
    relief:carved,
    hull:sheer,
    castfocus,
    wildfocus,
    lens:filmed,
    contact:grounded,
    sunlight:sunny,
    steady:steadied
  };
  const filters=[];
  // The oyster beds are built with the plants. They report back if the
  // shells never arrive, so the Graphics page shows what is drawn.
  if(shelled)port.plants={...port.plants,shells:()=>{built.reef=built.lap=false},lap:lapping};
  if(leafed){
    crownsWith(relight);
    port.plants={...port.plants,outlines,trunks:true};
    // Every picture, the opening film's too.
    port.turnTrees=()=>turnCrowns();
  }
  if(planted)truer.value=1;
  if(castfocus){
    const lens=castLens();
    focusRodWith(lens);
    filters.push(lens.world);
  }
  if(wildfocus)filters.push(wildFocus);
  if(muddy)port.tide=markTide;
  if(filmed||grounded||steadied||filters.length)finishWith(camera({filters,film:filmed,ground:grounded,flats:leafed,still:steadied}));
  if(steadied){
    const {nightWatch}=port;
    port.nightWatch=(model,...more)=>{follow(model);return nightWatch(model,...more)};
  }
  if(filmed)port.develop=develop;
  if(backlit)shineWith(backlight);
  landings.sheets=thrown;
  let hull;
  if((thrown||spraylit)&&port.ocean){
    const {sheets}=port.ocean;
    port.ocean={...port.ocean,sheets(clock,noise,scene){
      if(port.built.splash)landingSheet(scene,noise,port.built.backlight&&backlight);
      if(!port.built.spraylight)return sheets(clock,noise);
      const lit=sheets(clock,noise,scene,sprayLight(hull,scene));
      // Device recovery keeps the water and its particles. Give the existing
      // mesh a plain shader before the new renderer sees it.
      dimSpray=()=>{
        const mist=scene.getObjectByName('Bow spray');
        if(mist?.material!==lit)return;
        mist.material=sheets(clock,noise);
        lit.dispose();
      };
      return lit;
    }};
  }
  const spill=plotter?new Color(0):null;
  if(tracked)tracksWith(tracks);
  if(glowing)planktonWith(plankton);
  contactsWith(wetHull&&waterline,floatwake&&floatRipples);
  if(tracked||spill){
    const {nightWatch}=port;
    port.nightWatch=(model,coast,lamp,start)=>{
      if(tracked)watchLamps(coast);
      return nightWatch(model,coast,lamp,start,spill);
    };
  }
  if(rippled)rippleWith(wavelets);
  if(gusty)gustWith(gusts);
  if(sheer)showBeneath(submerged,nearHull);
  if(laced)foamWith(lace);
  if(beached){lingerWith(swash);strandWith(swash)}
  if(heaped||sunny)cloudsWith(sunny?withGlow(heaped&&cumulus):cumulus,heaped?gather:undefined);
  // The scene keeps this object, so rest() can take the balance back out.
  if(sunny){port.sky=strong={...port.sky,balance};crownShade.value=.58}
  if(stormy){squallWith(squall);squallLight(followSquall)}
  if(sheeted){sheetWith(true);rainWith(rainAt);port.weather={...port.weather,rainLayer}}
  if(swarming)port.midges=(parent,basin)=>{
    const {update}=midges(parent,basin);
    return (boat,t,dt,sky,flow,weather,quiet)=>update(boat,t,dt,sky,flow,weather,quiet||!built.midges);
  };
  if(floatwake)port.pilings=new Slaps();
  let slaps;
  if(slapping&&port.ocean){
    // The splashes ride the same passing waves as the water does.
    const {material}=port.ocean;
    port.ocean={...port.ocean,material(slots){slaps=pilingSlaps(slots,port.pilings);return material(slots)}};
  }
  if((slapping||spraylit)&&port.ocean){
    const {prepareDeck}=port;
    port.prepareDeck=model=>{hull=model;prepareDeck(model)};
  }
  if(beaded)drops=windshield(sheeted);
  if(helmwear||beaded){
    const {prepareDeck}=port;
    port.prepareDeck=model=>{
      prepareDeck(model);
      if(port.built.helmwear){wear?.dispose();wear=fitWear(model)}
      drops?.fit(model);
    };
  }
  if(patrolled){patrolWith(patrolLight);barWith(lightBar)}
  if(salted||reflecting||aged||lamps||ashore||fitted||glassed||patrolled||sheer||spill||beaded){
    dressWith(dress);
    const {prepareDeck}=port;
    port.prepareDeck=model=>{
      if(salted||reflecting||fitted||sheer||spill)lacquer(model,spill);
      if(lamps)fitStrips(model);
      if(fitted||glassed)boardCockpit(model);
      prepareDeck(model);
      if(sheer)sinkDepths(model);
    };
  }
  if(reflecting){
    paintwork.shimmer=false;
    port.ocean={...port.ocean,reflectIn};
    port.plants={...port.plants,skyline};
  }
  if(muddy||sandy){
    const {island}=port.plants;
    port.plants={...port.plants,island:(marsh,contact,noise,rills)=>island(marsh,contact,noise,rills,built.mud?exposedMud:undefined,built.sand?sandRelief:undefined)};
  }
  if(ashore){
    // The houses are drawn from a table, so keep it as they go up. The boat and
    // the finished coast come together when the night lights are fitted.
    const {groupLots,nightWatch}=port,sets=[];
    port.groupLots=(scene,rows,finishes)=>{sets.push(...rows);return groupLots(scene,rows,finishes)};
    port.nightWatch=(model,coast,lamp,start)=>{
      dockLamps(model,coast,sets);
      return nightWatch(model,coast,lamp,start);
    };
  }
  port.wear=(boat,weather,dt,stage)=>{
    passTime(dt);
    wear?.update();
    drops?.update(boat,weather,dt,stage);
    guard.advance(dt);
    if(slaps)slaps.update(hull.parent,boat,dt,built.slap&&!stage);
    if(sheer)floatHull(boat,stage);
    if(thrown)throwSheet(boat,dt,stage,built.splash);
    if(sandy)rakeSand(dt);
    if(built.crowns)growCrowns(()=>{built.crowns=false},port.device?.renderer);
    if(!salted)return;
    boat.salt=brine(boat.salt||0,boat,weather,dt);
    boat.spray=soak(boat.spray||0,boat,weather,dt);
    // The ramp hoses it off. In the rig menu it only hides.
    if(stage==='tow')boat.salt=boat.spray=0;
    const parked=stage==='tow'||stage==='setup';
    crust(parked?0:boat.salt,parked?0:boat.spray);
  };
}

// Go back to the painted trees before a lost device's textures are repainted,
// so sheets that arrive meanwhile can't replace them.
export function uproot(){
  crownsWith();fellCrowns();
  if(built)built.crowns=false;
}

// Materials built from here on are plain. After a failure, or a device lost
// in view before the start was proven, so is the next start.
export function rest(failed=false){
  guard?.stop(failed);
  dressWith();
  rippleWith();
  gustWith();
  foamWith();
  lingerWith();
  strandWith();
  showBeneath();
  landings.sheets=false;
  shineWith();
  dimSpray?.();dimSpray=undefined;
  cloudsWith();
  squallWith();
  squallLight();
  sheetWith();
  rainWith();
  tracksWith();
  planktonWith();
  contactsWith();
  patrolWith();
  barWith();
  lightsOut();
  paintwork.shimmer=true;
  wear?.dispose();wear=undefined;
  drops?.dispose();drops=undefined;
  douse();
  lighting.deckStrips.value=0;
  smoothSand();
  if(truer)truer.value=0;
  focusRodWith();
  finishWith();
  if(strong)strong.balance=undefined;
  if(crownShade)crownShade.value=1;
  uproot();
  if(built){
    built.salt=false;
    built.reflections=false;
    built.tracks=false;
    built.plankton=false;
    built.ripples=false;
    built.gusts=false;
    built.splash=false;
    built.backlight=false;
    built.spraylight=false;
    built.foam=false;
    built.swash=false;
    built.cumulus=false;
    built.squall=false;
    built.sheet=false;
    built.midges=false;
    built.finder=false;
    built.plotter=false;
    built.mud=false;
    built.sand=false;
    built.reef=false;
    built.lap=false;
    built.slap=false;
    built.waterline=false;
    built.floatwake=false;
    built.foliage=false;
    built.crowns=false;
    built.lights=false;
    built.patrol=false;
    built.docks=false;
    built.helmwear=false;
    built.windshield=false;
    built.cockpit=false;
    built.fiberglass=false;
    built.relief=false;
    built.hull=false;
    built.castfocus=false;
    built.wildfocus=false;
    built.lens=false;
    built.contact=false;
    built.sunlight=false;
    built.steady=false;
  }
}
