import {resolveCrewArt} from './crew/crew-art.js';
import {makeScreens,tripConfirmation} from './screens.js';
import {controlFocus,dragToLook,helmKeys,heldBehind,heldControls,netControl,pressButtons,watchControls} from './controls.js';
import {rescue} from './missions/rescue.js';
import {manageDisplay} from './webgl.js';
import {bodycam,chestLens,clipOn,landscape,readBodycam} from './bodycam.js';
import {boats,boatId,fitted as fittings,lengthOf} from './boats.js';
import {sendoff,restoreRig,savedBoat} from './sendoff.js';
import {fireEffects} from './combustion.js';
import {slip} from './fleet/room.js';
import {waterInputs,waterContacts} from './water-inputs.js';
import {tackle} from './fishing/tackle.js';
import {feedingJumps} from './audio/jump-sounds.js';
import {plunge} from './missions/passage.js';
import {makeSea} from './sea.js';
import {marinePatrol} from './missions/marine.js';
import {offense,limit,kept,netCount} from './missions/patrol.js';
import {starts,startPosition,earnings,atWharf,trailerPort,sell,price} from './shore/wharf.js';
import {pilot,activity,grounds,destinations} from './pilot.js';
import {exhaust} from './exhaust.js';
import {windOverDeck} from './fabric.js';
import {staff} from './pennant.js';
import {makeSnacks,flavors} from './missions/snacks.js';
import {vintage} from './missions/tins.js';
import {services,sailAlone} from './fleet/services.js';
import {screenControls,homeScreen} from './display.js';
import {jumpCamera,nextBoatView,wildlifeCamera} from './camera.js';
import {ibisFlight} from './wildlife/ibis.js';
import {makeWildlife} from './wildlife/wildlife.js';
import {releases} from './fleet/releases.js';
import {tripSave,keepTrips} from './trip-save.js';
import {makeFleet} from './fleet/fleet.js';
import {loadSkipper,profile} from './crew/skipper.js';
import {TripClock,eastern,tideAt,skyAt,lightTime} from './almanac.js';
import {timebase,makeOuting,selectMode,outingRolls} from './outing.js';
import {surfaceAt} from './swell.js';
import {marshWeather} from './marsh-weather.js';
import {Weather,weatherModes} from './weather.js';
import {boatDrift} from './boat-drift.js';
import {alongside,giveRoom,joinRamp,swing} from './reel-storm.js';
import {wakeOffense} from './missions/idle-watch.js';
import {FleetWorld} from './fleet/fleet-world.js';
import {makeRodView} from './fishing/rod-view.js';
import {aboard} from './fishing/creel.js';
import * as T from 'three';
import {fixedPlacement,setElevation} from './placement.js';
import {makeBasin,clamp,mix,damp,angle,docks,launch,locationOf} from './basin.js';
import {Boat,motorName,boostLens} from './drive.js';
import {mired} from './impacts.js';
import {openRun,runUp} from './jumps.js';
import {buildMontauk} from './montauk.js';
import {lightScene,lighting} from './sky.js';
import {makeStorm} from './storm.js';
import {plantBanks,prepareBankArt} from './shore/vegetation.js';
import {buildLandings} from './shore/landing.js';
import {conditions} from './tide.js';
import {sights,bridgeShadow} from './shore/sights.js';
import {roost} from './sites.js';
import {salvage} from './missions/wreckage.js';
import {worldPasses} from './passes.js';
import {makeWater} from './water.js';
import {viewLayers} from './mirror.js';
import {makeTraffic} from './traffic.js';
import {rampTrim,rampPose} from './pontoon.js';
import {makeAtlas} from './atlas.js';
import {landingView} from './shore/live-oak.js';
import {makeViewer} from './viewer.js';
import {travelChest} from './stern.js';
import {makeClub} from './club.js';
import {makeHud,el,setHidden,setText,toast,mountNotices,helmMessages,supperToast,updateCurrentMeter} from './hud.js';
import {cameraWord} from './helm-labels.js';
import {workingRadio} from './audio/working-radio.js';
import {soundscape} from './audio/audio.js';

import {ShrimpTrip,TOSS,HAUL,netCue} from './fishing/shrimp.js';
import {gamepads} from './gamepad.js';
import {plainNight,readNight} from './governor.js';
import {makeFishing} from './fishing/cast.js';

// Probe the camera boom against the roof footprint. Gradually lift it toward
// overhead as it approaches the structure, keeping the orbit radius constant.
function clearDocks(boat,sn,cs,d) {
  let lift=0;
  for(const [,x,z,covered] of docks){
    if(!covered || Math.hypot(boat.x-x,boat.z-z)>d+10)continue;
    for(let t=1;t<=d;t+=.5){
      const dx=Math.max(0,Math.abs(boat.x-sn*t-x)-2.5);
      const dz=Math.max(0,Math.abs(boat.z+cs*t-z)-4.6);
      const proximity=clamp(1-Math.hypot(dx,dz)/3.4);
      const weight=proximity*proximity*(3-2*proximity);
      lift=Math.max(lift,weight*clamp(1-(t-1.65)/d));
    }
  }
  return lift;
}

/** @param {import('../types/graphics.js').GraphicsPort} graphicsPort */
export async function start(boot,graphicsPort,makeSounder,firstLight){
  resolveCrewArt(!!boot.styleCrew);
  const {benchmark}=boot;
  const rolls=outingRolls(benchmark?.seeds);
  const tick=timebase();
  let missions,titles;
  let canvas=el('view');
  const mobile=matchMedia('(pointer:coarse)').matches;
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const {device}=graphicsPort;
  const {renderer}=device;
  const camera=new T.PerspectiveCamera(43,1,1.25,1700);
  camera.coordinateSystem=renderer.coordinateSystem;
  viewLayers(camera,'main');
  const scene=fixedPlacement(new T.Scene());
  const sun=lightScene(renderer,scene,graphicsPort.sky);
  const coast=fixedPlacement(new T.Group());scene.add(coast);
  if(firstLight)await boot.stage('basin');
  const art=firstLight?await prepareBankArt(boot):undefined;
  const prepared=firstLight?await boot.coast:null;
  boot.coast=null; // The basin keeps what it needs.
  const basin=makeBasin(prepared),contacts=waterContacts(graphicsPort.built,scene,graphicsPort.pilings);
  const traffic=makeTraffic(coast,contacts.add);
  const ibis=ibisFlight(coast,basin,mobile,camera),midges=graphicsPort.midges?.(coast,basin);
  let lightDetail=false;
  const clock=new TripClock();
  // A shareable solo start. Never change a fleet clock or saved launch choices.
  const query=new URLSearchParams(location.search);
  const nightRun=!benchmark&&!!graphicsPort.nightWatch&&query.has('solo')&&query.has('nightwatch')&&!query.has('tide')&&!firstLight;
  // Near high water at Live Oak. Using today's tide can put the launch on a shoal.
  if(nightRun){clock.ms=lightTime('2026-12-26',4);clock.rate=0}
  // Only the repeatable solo comparison overrides the launch and clock.
  const study=!firstLight&&!benchmark&&!nightRun&&!services.fleet&&query.has('solo')&&query.has('whimbrels');
  const showWhimbrels=!study||query.get('whimbrels')!=='off';
  if(study)clock.ms=lightTime(query.get('whimbrels')==='low'?'2026-05-21':'2026-05-17',3);
  // Start the rocket boat lined up on the Sound jump, without saving the rig.
  const rocketRun=!firstLight&&!benchmark&&!nightRun&&!study&&!services.fleet&&query.has('solo')&&query.has('rocket');
  if(rocketRun)clock.ms=lightTime('2026-09-15',2);
  let solar,skyTime=-Infinity,display=0,period='Sunrise';
  const land=fixedPlacement(new T.Group());coast.add(land);
  if(firstLight)await boot.stage('boat',prepared?.source??'local');
  const sea=makeSea(basin,prepared?.bed),waterGap=sea.gap;
  const boat=new Boat((x,z)=>Math.min(sea.clearance(x,z),traffic.clearance(x,z,boat)),rocketRun?runUp(0):launch);
  boat.ramps=traffic.ramps;
  const {model,outfit,steer,instruments,roof,dress}=buildMontauk(graphicsPort.particles,rocketRun?'17r':savedBoat(benchmark));
  graphicsPort.prepareDeck?.(model);
  // The first view of a trip can't open without these, see gpu/gather.js.
  model.userData.vital=true;
  scene.add(model);
  if(firstLight)await boot.stage('banks');
  let plants=plantBanks(land,basin,mobile,device.multisampled,graphicsPort.plants,art);
  if(firstLight)await boot.stage('docks');
  const introduce=meshes=>graphicsPort.introduce?.(scene,meshes,()=>previewMode?.repaint())??Promise.resolve();
  const buildings=buildLandings(coast,basin,mobile,graphicsPort.groupLots,introduce);
  const wreckage=salvage(coast),landmarks=sights(coast,basin,{showWhimbrels});
  const locker=travelChest();model.add(locker);
  const parts=model.children.slice();
  const flag=staff(model);
  let ensign;
  // Include the local net in the existing material warmup. The first
  // shrimp and dripping leads can then surface without a shader stall.
  if(firstLight)await boot.stage('gear');
  const trip=new ShrimpTrip(basin.clearance,rolls.net,rolls.crew,rolls.luck),fishing=makeFishing(coast,model,null,contacts.add);
  // The fleet snapshots the original controls before fitting the local crew.
  graphicsPort.prepareReflection?.(model);
  const crewStudy=boot.styleCrew?.(model,services.fleet);
  // The private comparison can link straight to the chosen seat.
  // Use a sunny high tide without changing saved rig or launch options.
  const seat=!firstLight&&!services.fleet&&!benchmark&&crewStudy?.entry;
  if(seat)clock.ms=lightTime('2026-09-15',2);
  const weather=trip.weather=new Weather(basin.distance);
  const world=new FleetWorld(clock,weather,boat);
  // Under the cover, downloads that the first picture can do without wait for
  // it. Sounds also belong to the film. The current grid waits for the helm.
  let drawn=()=>{},wheeled=()=>{};
  const picture=firstLight?new Promise(done=>{drawn=()=>done(true)}):undefined;
  const helmFrame=firstLight?new Promise(done=>{wheeled=()=>done(true)}):undefined;
  const drift=boatDrift({clock,world,boat,trip,canFlow:sea.canFlow,soon:helmFrame});
  const storm=makeStorm(renderer,coast,scene.background,lighting,mobile,graphicsPort.weather);
  // The motor and its physics load the first time somebody picks that boat.
  let rocket,rocketParts,rocketShown=false;
  function fitRocket(shown){
    rocketShown=shown;
    rocket?.fit(shown);
    if(shown&&!previewMode?.rehearsing)prepareRocket();
  }
  function prepareRocket(){
    rocketParts??=import('./rocket.js').then(m=>{
      rocket=m.mountRocket({scene,model,boat,camera,port:graphicsPort,audio,toast,
        go:()=>mobile?'Push throttle up':'Hold W',
        reduced:()=>reduceMotion.matches,repaint:()=>previewMode?.repaint(),
        timed:()=>!!missions?.timed,
        allowed:()=>!panels.paused&&!overhead&&!trip.active&&!rodView.active&&!lensKit.active&&!patrol.caught});
      rocket.fit(rocketShown);
    }).catch(()=>{rocketParts=undefined});
  }
  function preview(skipper,rig,install=true){
    // A draft changes the 3D model only. Keep the rig sent to the fleet
    // and the current handling intact until Save or launch.
    ensign=rig.flag;
    dress(skipper);
    if(install)boat.rigUp(rig);
    outfit(Number(rig.hp),rig.canopy,rig.boat==='open',rig.model);
    fitRocket(boats[boatId(rig.model)].rocket);
    const {name,tops}=boats[boatId(rig.model)];
    el('spec').textContent=name+(rig.boat==='open'&&tops?' · No top':'')+' · '+lengthOf(rig.model)+' ft · '+motorName(rig.hp);
  }
  if(benchmark){
    trip.earnings=0;trip.skipper=profile({shirt:'B&B Seafood',decal:'balls'});
    Object.assign(trip.rig,{hp:'1600',cooler:'48'});
  }else{
    trip.earnings=earnings();trip.skipper=loadSkipper();restoreRig(trip.rig);
    if(rocketRun)Object.assign(trip.rig,{model:'17r',hp:'90'});
  }
  preview(trip.skipper,trip.rig);
  trip.flow=conditions(0,boat.x,boat.z,basin.distance);
  const snacks=makeSnacks(scene,basin,rare=>{
    boot.record('boost',flavors[boat.pantry.at(-1)]);
    audio.can(rare);
  },traffic.ramps,()=>audio.net('canOnIce'),contacts.add),vapor=exhaust(scene,graphicsPort.particles);
  const audio=soundscape({interactive:!benchmark,basin,caption:mountNotices(),opening:boot.opening,soon:picture});
  const wildlife=makeWildlife(coast,basin,rolls.wildlife,audio.jump,introduce,graphicsPort.particles);
  const shrimpJumps=feedingJumps(audio.jump);
  const working=workingRadio(audio,boat,traffic,trip,weather);
  const tow=rescue(scene,model,boat,basin,traffic,audio,trip,{
    waterContact:contacts.add,
    particles:graphicsPort.particles,
    prepare(reject=toast){
      if(missions?.active){reject('End the mission first','prompt');return false}
      if(patrol.active)return false;
      if(trip.phase!=='idle'){reject('Finish your throw first','prompt');return false}
      if(trip.active){trip.toggle(boat);showTrip()}
      guide.cancel();
      return true;
    },
    steer(p,jump,reject){
      atlas.selectRescue(p);
      return navigate(jump,reject);
    },
    steering:()=>guide.target?.rescue&&guide.route.length,
    cancel(){atlas.endRescue()},
    stop(){
      missions?.end();
      release();atlas.close();atlas.endRescue();guide.cancel();
    },
    reframe(){
      held.drag=null;
      setCrew(0);mode=0;zoom=zoomTarget=1;
    },
    repaired(){
      release();setCrew(0);mode=0;zoom=zoomTarget=1;
      yaw=boat.yaw;yawVelocity=motion=lift=0;
    },
    home(){
      if(patrol.active)return;
      // A tow repairs only the rig. Cooler, cans, trip time and previous
      // bait poles belong to this outing and survive the ride back.
      const {cans,pantry}=boat;
      resetAtPort();Object.assign(boat,{cans,pantry});
      atlas.reset();release();resetWater();vapor.reset();hud.reset();
      wildlife.reset(time);atmosphere(true);
      setCrew(0);mode=0;arrival(starts[boat.port||0]);
      zoom=zoomTarget=1;yawVelocity=motion=lift=0;
      toast(starts[boat.port||0].name+' · Motor repaired','result');
    }
  });
  const fire=fireEffects(scene,mobile,traffic,graphicsPort);
  sea.bind(boat,trip,weather,world);
  const surface=waterInputs(trip,traffic,wildlife,fishing.splash,lighting,model,contacts);
  if(firstLight)await boot.stage('water');
  const water=makeWater(scene,sea,surface,coast,{mobile,lamp:sun.lamp,cloudShade:sun.moving?.local,bed:plants.bed,skyline:plants.skyline,port:graphicsPort.ocean});
  let carrying=false;
  function resetWater(){
    // The wake behind the film's boat is still the player's wake.
    if(carrying)return;
    water.resetTrails();
    sea.rollers.reset();
    water.resetField();
  }
  const launching=Object.assign(Object.create(boat),{towed:true});
  const hud=makeHud(basin,traffic,sea.bed.cellBottom);
  const paper=!!firstLight;
  let previewMode;
  // Fleet seats, clocks and poles belong to the room. Keep solo trips only.
  const tripRecord=()=>paper&&!benchmark&&!services.fleet?tripSave(window,{ports:starts.length,snacks:flavors.length}):null;
  const fleetPage=services.fleet;
  let keeper=tripRecord();
  if(paper)boot.tripKept=()=>!!keeper?.offer;
  // Change the loaded game between the fleet and a solo trip. False means it
  // can't, and the cover loads the other page.
  function alone(on){
    if(!on&&!fleetPage||fleet.begun)return false;
    sailAlone(on);fleet.alone(on);
    keeper=tripRecord();
    return true;
  }
  const sounder=makeSounder(el('game'),reduceMotion,graphicsPort.built?.finder&&{camera,instruments},!benchmark);
  const guide=pilot(boat,traffic.courseWater(basin),trip,reason=>toast(reason,'warning'),p=>{
    if(p.rescue||p.mission)return;
    if(p.course)return missions?.arrive(p.course);
    if(p.pad){
      const corner=innerWidth<=600&&innerHeight>innerWidth&&el('game').classList.contains('slimHelm');
      const go=corner?'Hold bottom right':'Push throttle up';
      return toast((mobile?go:'Hold W')+' · Line up with the cans');
    }
    toast(p.crewLine?(mobile?'Tap Shrimp':'Press B')+' to work '+p.name:grounds.includes(p)?p.name+' · '+(mobile?'Tap Shrimp':'Press B')+' to set poles':'Arrived · '+p.name);
  });
  function navigate(jump,reject){
    if(missions?.active){reject?.('End the mission first');return false}
    if(!travel(jump,reject))return false;
    release();atlas.bearing.clear();
    return true;
  }
  // A mission waits at its start, with the picture moving, until its marks are in.
  // One that starts with a throw waits only for its pole, net and crew. After eight
  // seconds it starts anyway, and they still come first.
  let gearing=null;
  function gearUp(cast){
    const batch=previewMode?.active?null:graphicsPort.gather?.();
    if(!batch)return;
    gearing={batch,cast,since:performance.now(),frames:0};
    if(cast){cast.rigging=true;batch.throwFirst()}
  }
  function geared(){
    // Each view, the water's reflection too, has to ask once first.
    if(!gearing||++gearing.frames<4||(gearing.cast?gearing.batch.arming:gearing.batch.aiming)&&!gearing.batch.lost&&performance.now()-gearing.since<8000)return;
    if(gearing.cast)gearing.cast.rigging=false;
    gearing=null;
  }
  function travel(jump,reject){
    if(patrol.active||boat.disabled||!guide.go(jump,reject))return false;
    dropping.cancel();
    showTrip();setCrew(0);mode=0;orbit=tilt=0;
    if(jump){
      // Everything at the new place that was never drawn would link in the next
      // frame. That held an iPhone 13 mini for up to 24 s. Let it arrive instead.
      if(!previewMode?.active)graphicsPort.gather?.()?.leaveOut(undefined,true);
      gearing=null;
      fleet.leaveScene();
      traffic.idleWatch.pass=0;
      boot.record('travel');
      patrol.endVictory();
      working.interrupt();
      titles?.clear();
      boat.dropIn(reduceMotion.matches);
      boat.mud=boat.silt=boat.shoalWear=0;
      resetWater();vapor.reset();wildlife.reset(time);atmosphere(true);
      // Discard the previous destination's zoom and tracking lag.
      zoom=zoomTarget=1;motion=lift=fishingView=0;
      arrival(guide.target);hud.reset();
    }
    return true;
  }
  const redraw=()=>render(0);
  let gaugesAsked=false;
  const instrument=sounder.mountInstrument({audio,redraw,openChart:()=>atlas.toggle()});
  function enterChart(live){overhead=live;panels.chart(live)}
  const atlas=makeAtlas(basin,traffic,boat,trip,enterChart,guide,navigate,hud.here,graphicsPort,redraw,instrument,
    name=>toast('Arrived · '+name));
  const lensKit=wildlifeCamera({canvas,reduceMotion,landmarks,display:()=>canvas,resize:()=>video.resize(),camera,boat,wildlife,time:()=>clock.ms,location:()=>hud.here.name||hud.here.detail,
    leave(){release();el('hud').inert=panels.paused}});
  const lensButton=el('openLens'),rodButton=el('openRod');
  function activitiesBlocked(){
    return !!missions?.active||patrol.active||!!launchFlow.stage||boat.disabled||trip.phase!=='idle'||boat.airborne;
  }
  function enterActivity(){
    // Neither the viewfinder nor the rod provides a mute button. Stop a
    // pending prompt too. Incoming audio remains independent of capture.
    fleet.quiet();helmMessages.clear();
    guide.cancel();atlas.close();release();setCrew(0);pause(false);
    el('hud').inert=true;
  }
  function photos(){
    if(missions?.active)return;
    if(patrol.active||launchFlow.stage||boat.disabled)return;
    if(trip.phase!=='idle')return toast('Finish your throw first','prompt');
    if(boat.airborne)return toast('Land first','prompt');
    enterActivity();lensKit.open();
  }
  lensButton.onclick=photos;
  let pending='';
  const rodView=makeRodView({roll:rolls.rod,scene,camera,model,boat,trip,splash:fishing.splash,basin,audio,wildlife,
    leave(){
      atlas.close();
      release();el('hud').inert=panels.paused;
      if(pending)dispatch();
    },
    land(item){
      boot.record('rod',item.kind+' · '+item.size+' in');
      pending=offense(trip.creel,'rod');
      if(trip.creel.rodCount>=limit.rod)working.report(pending?'over':'third',fleet.tuned,'Deckhand');
    }});
  function goAngling(){
    if(missions?.active)return;
    if(patrol.active)return;
    if(launchFlow.stage||boat.disabled)return;
    if(trip.phase!=='idle')return toast('Finish your throw first','prompt');
    if(boat.airborne||boat.riding)return toast('Land first','prompt');
    if(trip.active){trip.toggle(boat);showTrip()}
    enterActivity();rodView.open();
  }
  rodButton.onclick=goAngling;
  let time=0,mode=0,overhead=false,started=0,lastShot=0;
  let crew=0,crewZoom=1;
  // The first resize asks whether the trip is paused, so make this before the display.
  const panels=makeScreens({el,boat,trip,record:(...args)=>boot.record(...args),instrument,clearHelm:()=>helmMessages.clear(),now:{
    release:()=>release(),menuSound:()=>menuSound(),
    atlas,lens:lensKit,rod:rodView,
    get fleet(){return fleet},
    get patrol(){return patrol},
    get missions(){return missions},
    get club(){return club},
    get crew(){return crew},
    get overhead(){return overhead}
  }});
  const {pause,menuVisible,holdTrip,openPanel}=panels;
  const openWater=(x,z)=>basin.clearance(x,z)>1.6;
  let fishingView=0,aimSide=0,approach=0,yawVelocity=0,motion=0,lift=0,zoomTarget=1;
  let yaw=launch.yaw,orbit=0,tilt=0,zoom=1;
  // At a landing the benchmark looks at the waterfront until its first
  // throttle. Keep that view, so older saved timings still compare.
  let opening=null,openingLens=0,driveStart=false;
  function arrival(place){
    previewMode?.release();
    opening=null;
    if(benchmark&&weather.mode!=='spout'&&!drift.requested){
      if(place===starts[0])opening=landingView(boat,camera.aspect);
      else if(place.lookYaw!==undefined)opening={yaw:place.lookYaw,fov:0};
    }
    driveStart=!opening;
    yaw=opening?.yaw??boat.yaw;
    openingLens=yawVelocity=0;
  }
  arrival(starts[0]);
  if(nightRun)mode=1;
  const night=graphicsPort.nightWatch?.(model,coast,water.lamp,
    nightRun?{lcd:'amber',glow:true,air:'rays'}:benchmark?plainNight:readNight());
  const deckhand=model.getObjectByName('Angler');
  function departure(stage,first){
    water.prepare(stage);
    tow.prepare(stage,first);
    snacks.prepare(stage,first);
  }
  function landingSurfaces(stage){
    launchFlow.prepare(stage);
    buildings.prepare(stage);
    const passing=traffic.fleet.find(v=>v.name==='Recreational');
    if(passing)stage(passing.g);
  }
  bodycam.on=!boot.benchmark&&readBodycam();
  let waiting;
  const video=manageDisplay({renderer,mobile,camera,water,fitFinder:lensKit.fitFinder,metrics:el('metrics'),boot,
    preview:()=>paper&&!previewMode?.launched,
    advance:advanceFrame,device,listen:device.listen,soften:graphicsPort.soften,night,built:graphicsPort.built,film:graphicsPort.film,still:()=>reduceMotion.matches,
    detail({shadows,rain}){
      lightDetail=shadows<1;
      sun.shadowScale(shadows);storm.rainScale(rain);
    },
    prepare:()=>graphicsPort.warm?.(scene,coast,(stage,first,reserve)=>{
      // The first creek view includes floats and a pickup 18 m away.
      buildings.restart();
      departure(stage,first);
      atlas.prepare(stage);
      // A direct helm view can turn past Live Oak before the idle queue
      // runs. The first full net exposes three shell finishes at once.
      fishing.prepare(stage,crewStudy?reserve:undefined);
      if(crewStudy){
        if(reserve&&!launchFlow.stage&&!boat.port&&!nightRun)launchFlow.prepare(reserve);
        // The first throttle input and seat changes reveal surfaces that
        // weren't visible at the dock. Keep them in the same one-job queue.
        vapor.prepare(stage);
        // The two crew members share most surfaces. Only prepare the
        // extra layouts exposed by the chase view and standing angler.
        const portrait=deckhand?.getObjectByName('Portrait');
        for(const part of [scene.getObjectByName('Prop spray'),model.getObjectByName('Deck gear'),
          deckhand?.getObjectByName('Work shirt'),deckhand?.getObjectByName('Line fingers'),
          portrait?.getObjectByName('Cap'),portrait?.getObjectByName('Cheeks')]){
          if(part)stage(part);
        }
      }
      // Leaving the menu changes the camera from the trailer to the creek.
      if(launchFlow.stage)landingSurfaces(first);
      wildlife.prepare(stage);
      missions?.prepareMarks?.(scene,stage);
    },{
      // The open cooler holds the trip but still moves. Treat it as parked,
      // so slow shore jobs can't stutter the pour.
      inMenu:()=>panels.paused&&el('viewer').hidden||previewMode?.launched===false||previewMode?.active||
        launchFlow.stage==='setup',
      // Its draw has just emptied the screen, and a paused trip has no next frame.
      repaint(){if(tick.mode==='paused')redraw();else previewMode?.repaint()},
      underway:()=>Math.abs(boat.throttle)>.01||Math.abs(boat.speed)>=1,
      towing:()=>launchFlow.stage==='tow',
      held:()=>!!previewMode?.held,
      filming:()=>!!previewMode?.filming,
      restful:()=>video.resting,
      choosing:()=>!!missions?.modal,
      filter:()=>video.prime(),
      gauges:()=>sounder.prime(),
      // The cooler waits for a quiet moment on the water. A throw or a fish
      // on the line is timed, and the cover film may be using the chest.
      // A radio call is dropped if its clip loads late, so let it finish.
      // A shrimp mission ends at the cooler, so its first throw waits on this.
      last:{sooner:()=>!!trip.contest&&!trip.contest.started&&!audio.calling&&el('viewer').hidden,parts:()=>viewer.rehearsal.parts(),show:(part,draw)=>viewer.rehearsal.show(part,draw),
        get over(){return viewer.rehearsal.over},
        settled:()=>!launchFlow.stage&&previewMode?.launched!==false&&!previewMode?.active&&
          !trip.active&&trip.phase==='idle'&&!rodView.active&&!lensKit.active&&!audio.calling&&el('viewer').hidden}
    }),
    interrupt(lost){
      waiting?.interrupt();
      if(lost){lensKit.close();rodView.close()}
      release();fleet.quiet();audio.interrupt(true);
    },
    refresh(){
      if(canvas!==renderer.domElement){
        canvas=renderer.domElement;
        held.drag=null;orbitControls();
        fire.refresh();
      }
      storm.refresh();
      atmosphere(true);
    },
    gather:()=>graphicsPort.programs,
    redraw(restoring){
      // Rotating clears the canvas. The mission picker can hold the next
      // simulation frame even when the chart pause button is off. A covered
      // view that is still loading draws itself on the new canvas.
      if(previewMode?.filling)return;
      if((restoring||panels.paused||missions?.modal)&&el('viewer').hidden)render(0);
    },
    resume(){last=tick.wall();audio.interrupt(false)}
  });
  const {edges,graphics,resize}=video;
  const aim=new T.Vector3(),view=new T.Vector3();
  const jumpShot=jumpCamera(boat);
  const dropping=plunge(boat,{reduced:()=>reduceMotion.matches,landed(){
    fishing.splash.set(boat.x,boat.z,1.32,1.05);
    audio.jump(1.5,true);
    pad.rumble(.8,220);
  }});
  // A held glance temporarily overrides the selected boat view, including
  // the cooler's separate renderer. Release restores the same view and zoom.
  function lookingBack(){
    return !overhead&&patrol.lookingBack(held.keys.has('space'));
  }
  function chase(dt,rampPitch){
    const rear=lookingBack();
    const follow=mode===0&&!crew&&!reduceMotion.matches&&!held.drag&&time>held.until&&!launchFlow.stage&&!rear;
    motion=damp(motion,Math.min(1.11,Math.abs(boat.speed)/boat.top),5.2,dt);
    zoom=damp(zoom,zoomTarget,11,dt);
    const lens=boostLens(boat,reduceMotion.matches)+(rocket?.lens()??0);
    const k=motion;
    if(!crew&&!boat.disabled&&!held.drag&&time>held.until){
      orbit=damp(orbit,0,3.4,dt);tilt=damp(tilt,0,3,dt);
    }
    fishingView=damp(fishingView,trip.active?1:0,4.5,dt);
    if(trip.active){
      const {side}=trip.guidance(boat,time);
      aimSide=damp(aimSide,Math.sign(side),3,dt);
      approach=damp(approach,trip.phase==='idle'?clamp(Math.abs(boat.speed)/1.55):0,2.2,dt);
    }
    // The canvas gets its shape after the first arrival.
    if(!driveStart&&opening.aspect!==undefined&&(opening.aspect!==camera.aspect||
      Math.abs(boat.x-opening.x)>.5||Math.abs(boat.z-opening.z)>.5)){
      opening=landingView(boat,camera.aspect);
      yaw=opening.yaw;yawVelocity=0;
    }
    const offset=driveStart?0:angle(boat.yaw-opening.yaw);
    const desired=boat.yaw-offset*(1-fishingView)-(.975-.57*approach)*fishingView*aimSide;
    // Exact critically damped spring step with angle wrapping.
    const omega=8.45, error=angle(yaw-desired);
    const impulse=(yawVelocity+omega*error)*dt;
    const decay=Math.exp(-omega*dt);
    yaw=desired+(error+impulse)*decay;
    yawVelocity=(yawVelocity-omega*impulse)*decay;
    const facing=(mode===1?boat.yaw:yaw)+orbit, cs=Math.cos(facing),sn=Math.sin(facing);
    const narrow=Math.max(0,1.33-camera.aspect);
    // At 360 m a 6.5 cm near plane rounds adjacent panes and siding
    // to the same depth. Reserve that close focus for the crew camera.
    camera.near=overhead?2:rear?1.25:crew?.065:mode===1?.22:1.25;
    if(boat.disabled&&!launchFlow.stage&&!patrol.caught){
      tow.compose(camera,orbit,tilt,zoom,reduceMotion.matches);
    }else if(crew&&!overhead&&!rear){
      const riding=crew===2&&!trip.active&&!rodView.active;
      const bow=crew===2&&!riding;
      const seated=riding&&trip.ride==='forward';
      // A wide screen can see the wheel from the port side. Aim
      // between the hands on a phone in portrait to include the lever.
      const fitted=crewStudy?.label(crew);
      const wide=T.MathUtils.smoothstep(camera.aspect,.83,1.52);
      const helm=fitted?mix(2.711,3.633,wide):2.77;
      let az=(riding?(seated?2.74:2.16):bow?(aimSide<0?-1:1)*1.96:helm)+orbit;
      // In portrait the lead hand otherwise exits the frame as the
      // shoulders turn. Ease out through the release and back as the
      // net comes aboard. Keep manual orbit/zoom and reduced motion.
      let cast=0;
      if(bow&&narrow&&!reduceMotion.matches){
        const t=trip.elapsed;
        if(trip.phase==='bait')cast=.53*Math.sin(Math.PI*clamp(t/TOSS))**2;
        if(trip.phase==='net')cast=T.MathUtils.smoothstep(t,0,.35);
        if(trip.phase==='hauling')cast=T.MathUtils.smoothstep(HAUL-t,0,.85);
        cast*=clamp(narrow*1.38);
      }
      const brace=bow?deckhand.userData.castCue:undefined;
      const still=bow&&fitted&&trip.active&&reduceMotion.matches;
      const plant=still?1:brace?.blend||0;
      const distance=bow?mix(1.46+.52*cast,(still?2.32:1.95)+.11*cast,plant):riding?1.2:1.33;
      let radius=distance*crewZoom;
      let elevation=(fitted&&crew===1?mix(.126,.176,wide):.154)+tilt;
      // Widen the lens on portrait screens. Pulling the camera back
      // would put it on the far side of the console windscreen.
      const crewLens=fitted&&crew===1?28.5:26;
      const room=fitted&&!riding?1.075:.77;
      const tan=Math.tan(crewLens*Math.PI/180)*(1+room*narrow);
      camera.fov=2*Math.atan(tan)*180/Math.PI;
      // The same crewman sits up front or stands behind the leaning post.
      if(riding){
        aim.copy(deckhand.position);
        aim.y+=seated?.54:1.27;
        aim.z-=.085;
      }else if(bow){
        aim.set((trip.side||0)*.26*cast,1.902-.061*cast,-1.86+.142*cast);
        // The fitted angler braces on the step, half a metre farther
        // toward the bow. Keep manual orbit and zoom about that stance.
        if(plant){
          const lunge=still?.5:T.MathUtils.smoothstep(brace.balance.frame,48,100);
          aim.lerp(view.set(0,1.54,-1.832-.574*lunge),plant);
        }
        if(trip.active&&crewStudy?.frameCast){
          const shot=crewStudy.frameCast(aim,trip,boat,az-orbit,elevation-tilt,distance,tan,camera.aspect,openWater,still);
          if(shot){
            az=shot.az+orbit;
            elevation=shot.elevation+tilt;
            radius=shot.radius*crewZoom;
          }
        }
      }
      else aim.set(-.113,(fitted?1.613:1.679),.895).add(view.fromArray(fittings(model).helm.at));
      camera.position.set(Math.sin(az)*Math.cos(elevation),Math.sin(elevation),Math.cos(az)*Math.cos(elevation))
        .multiplyScalar(radius).add(aim).applyMatrix4(model.matrixWorld);
      camera.lookAt(aim.applyMatrix4(model.matrixWorld));
    }else if(overhead){
      const {x,z,altitude}=atlas.frame();
      camera.fov=52;
      camera.position.set(x,altitude,z);
      camera.rotation.set(-Math.PI/2,0,0);
    }else if(mode===1&&!rear){
      const chest=bodycam.on&&landscape(camera.aspect)&&!lensKit.active&&!rodView.active&&!launchFlow.stage;
      if(chest)clipOn();
      camera.fov=chest?chestLens(narrow,reduceMotion.matches?0:k):69+10*narrow+lens*.75;
      camera.position.set(-.176,1.956,chest?1.05:1.191).add(view.fromArray(fittings(model).helm.at)).applyMatrix4(model.matrixWorld);
      const look=facing+aimSide*fishingView*.64;
      view.set(Math.sin(look),-(chest?.125:.205)-fishingView*.14-tilt*.36+(boat.pitch+boat.climbing)*.39+(boat.airPitch+rampPitch)*.74+boat.surge*.56,-Math.cos(look)).add(camera.position);
      camera.lookAt(view);camera.rotateZ((boat.roll+boat.rock+boat.bank)*.46);
      instruments.frame?.(look-boat.yaw);
    }else{
      camera.fov=(mode===0?43:48)+k*10+narrow*14+fishingView*6+lens;
      if(mode===0&&opening){
        if(!driveStart)openingLens=Math.max(0,opening.fov-camera.fov)*(1-fishingView);
        else{
          openingLens=damp(openingLens,0,6,dt);
          if(openingLens<.01||Math.abs(angle(boat.yaw-yaw))<.001){opening=null;openingLens=0}
        }
        camera.fov+=openingLens;
      }
      const d=(mode===0?10.65:15.7)*(1+narrow*.44+fishingView*(.092+.87*narrow*narrow))*zoom+k*1.88+lens*.17;
      const height=(mode===0?3.96:6.85)+k*2.37+narrow*.78+(2.04+.36*narrow)*fishingView;
      const vertical=clamp(height*zoom+d*tilt,1.15,16)+boat.swell*.4+boat.air*.77;
      const anticipation=boat.speed*.072;
      aim.set(boat.x+Math.sin(boat.yaw)*anticipation,1.84+k*.49+boat.heave*.37+boat.swell*.5+boat.air*.84+tilt*.53,boat.z-Math.cos(boat.yaw)*anticipation);
      const side=fishingView*aimSide*(2.53-.11*narrow);
      aim.x+=cs*side+sn*fishingView;
      aim.z+=sn*side-cs*fishingView;
      aim.y-=fishingView*.44;
      aim.y+=weather.cover*.47*(1.-fishingView);
      // Follow some of the keel stroke without a separate screen shake.
      const followDip=follow?boat.dip:0;
      aim.y+=followDip*.72;
      const obstacle=clearDocks(boat,sn,cs,d);
      lift=damp(lift,obstacle,obstacle>lift?11:4,dt);
      const reach=d*(1-.915*lift);
      const elevated=aim.y+Math.sqrt((vertical-aim.y)**2+d*d-reach*reach);
      const y=lift>.001?elevated:vertical+followDip*.35;
      camera.position.set(boat.x-sn*reach,y+boat.heave*.27+boat.impact*.36,boat.z+cs*reach);
      if(y<3.25){
        const {x,z}=camera.position;
        camera.position.y=Math.max(camera.position.y,.91+surfaceAt(x,z,world.seconds,waterGap(x,z),weather.sea,trip.depthAt));
      }
      traffic.response.compose(camera,aim,dt,!reduceMotion.matches&&!held.drag&&time>held.until&&!launchFlow.stage);
      patrol.compose(camera,aim,dt,mode===0&&!crew&&!held.drag&&time>held.until,reduceMotion.matches,rear);
      if(follow)missions?.framePhoto?.(camera,aim);
      dropping.compose(camera,aim);
      camera.lookAt(aim);camera.rotateZ(boat.roll*.078+boat.bank*.092);
    }
    jumpShot(camera,aim,time,follow&&!overhead&&!boat.disabled&&!trip.active&&!rodView.active&&
      !lensKit.active&&!patrol.caught&&zoomTarget===1&&(!patrol.active||boat.launchRamp==='Marina jump'));
    if(!overhead)rocket?.shake(camera,time);
    camera.updateProjectionMatrix();
    camera.getWorldDirection(view);
    return Math.atan2(view.x,-view.z);
  }
  function render(dt){
    const bearing=prepareCamera(dt,world.seconds);
    present(dt,world.seconds,bearing);
  }
  function present(dt,seaTime,bearing,priming=false){
    // The paper menu draws the rig itself while the game loop is frozen.
    if(launchFlow.stage)graphicsPort.wear?.(boat,weather,0,launchFlow.stage);
    graphicsPort.turnTrees?.();
    const hull=prepareScene(dt,seaTime,bearing,priming);
    // The chart stays readable, and the wildlife camera has a tape of its own.
    // Of the paper's scenes, only the film gets the look.
    const clean=overhead||lensKit.active||priming||!!previewMode?.active&&!previewMode.reel;
    video.shoot(()=>drawScene(dt,seaTime,hull),clean);
  }
  const noPickups=[];
  function placeTraffic(hull,seaTime){
    contacts.reset?.(hull,seaTime);
    traffic.update(hull,seaTime,waterGap,weather.sea,trip.depthAt);
  }
  function placeGear(dt,seaTime){
    if(previewMode?.reel)previewMode.reel.pose(fishing,seaTime);
    else fishing.update(trip,time,dt,boat,seaTime,false,reduceMotion.matches?0:patrol.victory,reduceMotion.matches);
    tow.render(seaTime,weather.sea,!launchFlow.stage,missions?.pots);
  }
  function prepareCamera(dt,seaTime){
    bodycam.bend=0;
    const nextBank=atlas.nextBank;
    if(nextBank)traffic.prepare(nextBank);
    const towing=launchFlow.stage==='tow',parked=launchFlow.stage==='setup';
    const onTrailer=towing||parked;
    // Under way, the jump ramps must move before the hull can sit on one.
    // On a trailer the rig places the hull while composing the camera.
    const rig=onTrailer||previewMode?.staged;
    if(!rig)placeTraffic(boat,seaTime);
    model.position.set(boat.x,boat.heave+boat.swell+boat.air+boat.dip-fittings(model).sink,boat.z);
    model.rotation.set(boat.pitch+boat.climbing+boat.surge+boat.airPitch+boat.nod+.137*boat.settleY,-boat.yaw,boat.roll+boat.rock+boat.bank+boat.tip+.09*boat.settleY,'YXZ');
    const freePitch=model.rotation.x;
    const raised=rampPose(model,boat,!launchFlow.stage&&!trip.active&&!rodView.active,previewMode?.reel);
    const rampPitch=model.rotation.x-freePitch;
    model.updateMatrixWorld();
    const tiltAngle=boat.disabled?-.48:mix((.41-boat.trim)*.29,-.64,launchFlow.tilt);
    const revs=onTrailer||trip.active||boat.disabled?0:clamp(boat.speed*8+boat.throttle*17,-87,171)*dt;
    steer(mix(tiltAngle,rampTrim(boat.model),raised),boat.steer*.446*(1-raised),revs,trip.own.length);
    setHidden(el('trim'),boat.autoTrim||trip.active);
    if(!boat.autoTrim){
      const text='Trim '+Math.round(boat.trim*100)+'%'+(boat.plow>.25?' · Plowing ↑':boat.highBow>.18?' · Bow high ↓':'');
      const gauge=el('trim').querySelector('b');
      if(gauge.textContent!==text)gauge.textContent=text;
    }
    windOverDeck(seaTime,boat);

    if(!rig)placeGear(dt,seaTime);
    let bearing=previewMode?.compose(camera)??chase(dt,rampPitch);
    if(!previewMode?.staged)launchFlow.compose();
    if(rig){
      // The free-drive pose is still waiting off the dock. Centre the grid
      // before any marker, pot or passing boat can be culled against it.
      launching.x=model.position.x;launching.z=model.position.z;
      launching.yaw=-model.rotation.y;launching.swell=model.position.y+fittings(model).sink;
      launching.speed=launchFlow.slip;launching.slam=launchFlow.impact;
      placeTraffic(launching,seaTime);
      placeGear(dt,seaTime);
    }
    // The trailer has its own camera. Frame the launch only after both
    // the driving camera and the trailer have placed the actual hull.
    const landing=previewMode?.landing;
    if(landing){
      const moving=towing?launchFlow.backing:boat.throttle||boat.speed||orbit||tilt||zoomTarget!==1;
      const changed=mode||crew||overhead||trip.active&&!landing.rides||lensKit.active||rodView.active||landing.ramp!==towing;
      const facing=changed||moving&&reduceMotion.matches?undefined:landing.hold(camera,model.position,dt,moving);
      if(facing===undefined)previewMode.release();
      else bearing=facing;
    }
    patrol.render(seaTime,weather.sea,bearing,reduceMotion.matches,missions?.drawPoles,previewMode?.reel?.pursuit);
    flag(seaTime,-model.rotation.y,onTrailer?launchFlow.slip:boat.speed,!rocket?.aboard&&!viewer.furled,ensign);
    vapor.update(boat,dt,trip.active,trip.flow);
    if(!launchFlow.stage&&!boat.disabled){
      // Stage only the scene. Collectibles and their rings belong at the helm.
      if(previewMode?.reel)snacks.update(boat,seaTime,weather.sea,trip.depthAt,noPickups);
      else snacks.update(boat,seaTime,weather.sea,trip.depthAt,missions?.pickups,missions?.index,missions?.loose);
    }
    return bearing;
  }
  function prepareScene(dt,seaTime,bearing,priming){
    const towing=launchFlow.stage==='tow',parked=launchFlow.stage==='setup';
    const onTrailer=towing||parked;
    landmarks(boat,seaTime,land.position.y,weather.sea,trip.depthAt,trip.flow);
    const dock=missions?.dock;
    const playing=!paper||previewMode?.filming||previewMode?.launched&&!previewMode.active;
    wildlife.display(boat,seaTime,weather.sea,trip.depthAt,land.position.y,
      // The film brings its own gator to the dock.
      previewMode?.reel?undefined:missions?.swimmers,!!previewMode?.reel,
      playing&&!priming?dt:0);
    // The net is stowed on these courses. Reuse its splash and hiss
    // for a diving gator or the pole kicked over by the outboard.
    const course=dock??missions?.poleLine;
    if(course?.splash){
      const {x,z,divedAt}=course.splash,age=course.elapsed-divedAt;
      if(age<1.32)fishing.splash.set(x,z,1.32-age,.83);
    }
    if(lensKit.active){if(boat.disabled)lensKit.close();else lensKit.compose(dt,land.position.y)}
    if(rodView.active)rodView.compose(time);
    fleet.display(seaTime,dt);atlas.update(time);
    fire.update(boat,tick.wall(),!launchFlow.stage,reduceMotion.matches);
    rocket?.render(dt,time,!launchFlow.stage,previewMode?.reel?.pouring);
    const blocked=activitiesBlocked(),rodBlocked=blocked||!!boat.riding;
    if(lensButton.disabled!==blocked)lensButton.disabled=blocked;
    if(rodButton.disabled!==rodBlocked)rodButton.disabled=rodBlocked;
    const driving=!overhead&&!blocked&&!trip.active&&!rodView.active&&!lensKit.active&&!traffic.calls.aid;
    const waypoint=atlas.bearing.display(time,bearing,driving,missions?.waypoint);
    hud.update(boat,time,bearing,trip,guide.route,missions?.remaining??missions?.destination??waypoint,sounder.mapHeight());
    if(!overhead&&missions?.active)missions.display(bearing);
    const trouble=overhead||onTrailer||!!launchFlow.stage||!!previewMode?.active||rodView.active||lensKit.active||
      boat.disabled||patrol.pursuing&&!patrol.caught;
    const port=driving&&!trouble&&!boat.rampExit&&market.hidden?pickupPort():undefined;
    setHidden(landingRig,port===undefined);
    if(port!==undefined)setText(landingRig.firstElementChild,port?'Bennett’s Point':'Live Oak');
    missions?.drawMarks(scene,camera,(x,z)=>surfaceAt(x,z,seaTime,waterGap(x,z),weather.sea,trip.depthAt),waypoint,
      driving&&!trouble&&!patrol.active,locker);
    titles?.tick(dt,{name:hud.here.name,time,trouble,blocked:trouble||patrol.caught||trip.active||trip.phase!=='idle'||
      boat.mud>.055||traffic.calls.aid||traffic.rescue?.active||missions?.active||missions?.showing});
    // Nobody sees the first gauges under the cover. Ask for their shaders
    // without waiting, and leave out what isn't linked yet.
    if(firstLight&&!gaugesAsked)gaugesAsked=!!sounder.prime();
    if(!benchmark&&!previewMode?.active&&!overhead&&!onTrailer&&!rodView.active&&!lensKit.active)
      sounder.update(boat,model,trip.flow,hud.here,lighting.sun.value,dt,time,!!traffic.idleWatch.warning,mode===1&&!crew&&!lookingBack());
    // Keep the skipper at the controls while the bow angler works a pole.
    const crewTime=previewMode?.reel?.crewTime??time;
    instruments(boat,crewTime,el('map'),!!crew||overhead||mode!==1||lookingBack(),trip.active?aimSide:0);
    crewStudy?.update(crewTime,camera,renderer.domElement.height,previewMode?.filling);
    lighting.seaState.value.set(seaTime,trip.flow.level,weather.sea);
    if(towing&&launchFlow.splash)fishing.splash.set(launching.x-.94,launching.z,launchFlow.splash,1.05);
    // Reuse the warm working lamp for the rescue crew once they pull in.
    // No additional lights or shader variants on mobile.
    const pickup=!launchFlow.stage&&traffic.rescue.active&&boat.flareAge>5;
    const focus=parked?launching:towing?{x:model.position.x+3.86,z:model.position.z,yaw:Math.PI/2}:pickup?traffic.rescue:boat;
    marshWeather(lighting,solar,clock.ms,trip.flow,weather,reduceMotion.matches,!!sun.moving);
    ibis(boat,seaTime,clock.ms,solar,weather,lightDetail,
      reduceMotion.matches||onTrailer||overhead);
    midges?.(boat,seaTime,dt,solar,trip.flow,weather,reduceMotion.matches||!!launchFlow.stage||overhead);
    // Hidden object draws can reuse the current shoreline. The next
    // visible bank is assembled during the preceding shot.
    const shade=priming?1:plants(onTrailer?launching:boat,time,lensKit.bank,atlas.nextBank,previewMode?.reel?.nextBank);
    sun.update(focus,shade*bridgeShadow(boat,lighting.sun.value),
      weather,onTrailer,pickup||parked||previewMode?.reel?camera.position:null,previewMode?.reel?.pourLight,focus===boat?model:null);
    lighting.wetDeck.value=Math.max(lighting.wetDeck.value,boat.deckWet);
    storm.update(weather,camera,boat,seaTime,overhead,onTrailer);
    // The storm pass draws the sky in both eyes except on the trailer. Keep the
    // softer one up until it can, or the sky and the water go black.
    if(sun.moving)scene.background=storm.covers?null:scene.environment;
    buildings(parked?launching:boat,seaTime,land.position.y,camera);
    // The film can't wait, and it has its own places to be.
    if(!onTrailer&&!previewMode?.reel)buildings.approach(boat);
    wreckage(boat,land.position.y);
    return onTrailer||previewMode?.staged?launching:boat;
  }
  // A title rod needs the same linear background as a live cast. Let the
  // world pass draw it so the second lens doesn't clear the water.
  const rodLens={
    get active(){return rodView.active||!!previewMode?.reel?.rod},
    draw(...args){(previewMode?.reel?.rod??rodView).draw(...args)}
  };
  const drawWorld=worldPasses({renderer,scene,camera,water,edges,lensKit,rodView:rodLens,snacks,atlas,reduceMotion});
  // The end of a shrimp mission pours its catch on the ice. Any other view,
  // Drive or a touch of throttle goes straight back to the boat.
  let pourEnds=0;
  const pourOver=()=>time>=pourEnds||!missions?.showing||overhead||crew||mode===3||trip.active||missions?.active||Math.abs(boat.throttle)>.05||
    launchFlow.stage||previewMode?.active||boat.disabled||rodView.active||lensKit.active;
  function drawScene(dt,seaTime,hull){
    if(viewer.pouring&&!pourOver()){
      video.warm();
      viewer.missionCamera(dt,orbit,tilt);
      return;
    }
    if(mode===3&&!crew&&!overhead&&!lookingBack()&&!previewMode?.active&&!launchFlow.stage&&!boat.disabled&&!rodView.active&&!lensKit.active){
      video.warm();
      viewer.deckCamera(trip,boat.pantry,dt,orbit,tilt,zoom);
      return;
    }
    viewer.leaveDeck();
    const clean=el('game').classList.contains('clean');
    const frame=surface.sample(hull,previewMode?.active?seaTime:time,dt,overhead&&!clean,atlas.opaque(),seaTime,previewMode?.reel?.pursuit);
    video.warm();
    if(launchFlow.stage==='tow')launchFlow.drawRear(renderer,previewMode?.filling);
    if(previewMode?.reel)drawWorld(frame,false,true);
    else drawWorld(frame,overhead,launchFlow.stage||clean||boat.disabled);
  }
  const patrol=marinePatrol({traffic,scene:coast,particles:graphicsPort.particles,basin,boat,trip,audio,record:boot.record,
    report:id=>working.report(id,fleet.tuned),
    prepare(){
      missions?.end('interrupted','Stopped by DNR');
      atlas.close();guide.cancel();traffic.calls.dismiss();traffic.response.hide();
      lensKit.close();rodView.close();
      if(trip.active){trip.cancelWork();showTrip()}
      el('game').classList.remove('clean');
      held.keys.delete('space');
      // Leaving a crew view resets the orbit. Keep a driver's active look.
      if(crew||(!held.drag&&time>held.until))setCrew(0);
      mode=0;
      checkMarket();
    },
    cite(reason){
      atlas.close();release();fleet.quiet();guide.cancel();tow.reset();
      const ride=trip.ride;
      trip.reset();trip.ride=ride;
      keeper?.clear();
      showTrip();setCrew(0);mode=0;held.drag=null;held.until=0;
      el('hud').inert=true;
      // The button below has the fine and the way home.
      titles?.show({text:'Busted!',sub:reason,critter:'gull',color:'#0f47ee',alone:true},5.4);
    },
    // The same painted win as a mission chase. The helm line has what you kept.
    escape(){
      const won=titles?.show({text:'Got Away!',critter:'redfish',color:'#dc2032',beside:true},4.2);
      toast((won?'':'Got away · ')+kept(trip),'result');
    },
    home(){
      el('hud').inert=false;reset();
    }
  });
  function dispatch(){
    const offense=pending;
    pending='';
    patrol.start(offense);
  }
  const held=heldControls({sounder,patrol}),{release}=held;
  function menuSound(){
    audio.update(boat,time,true,trip.active,0,launchFlow.stage?null:weather);
  }
  const pages=instrument.pages;
  const viewer=makeViewer(renderer,menu=>{
    if(menu){pause(true);el('inspect').focus();return}
    pause(false);
    if(pending)dispatch();
  },scene.environment,audio.cheer,{scene,model,locker,reduceMotion,lightCatch:sun.lightCatch,
    impact:(kind,hits)=>audio.net(kind,hits),stopPour:audio.stopPour});
  const launchFlow=sendoff({paper,shore:land.position,say:audio.say,trailer:audio.trailer,scene,camera,model,boat,drift,trip,preview,
    parked(){
      boot.record('loadout');
      holdTrip();
      previewMode.edit(false);
    },
    onRamp(result){boot.record('ramp',result)},
    begin(port){
      boat.port=port;
      if(!port)boat.home=slip(traffic.seat||1);
      reset();el('game').classList.remove('clean');
    },
    leave(menu){pause(menu)},
    launch(skipped,besideTrailer){
      if(skipped)boat.dropIn(reduceMotion.matches);
      joinAlerts();void lensKit.load();
      release();resetWater();arrival(starts[boat.port||0]);
      if(besideTrailer&&paper)toast('Reverse to clear the ramp');
      else if(!drift.enabled||boat.port)toast(boat.port&&skipped?starts[boat.port].name+' · Start afloat':'Tap the minimap to find shrimp spots');
    }
  });
  const fleet=makeFleet({visitors:crewStudy?.visitors,particles:graphicsPort.particles,record:boot.record,scene,parts,model,roof,camera,boat,trip,traffic,audio,menuSound,release,world,waterGap,receiver:!benchmark,
    underway:()=>!launchFlow.stage&&(!paper||previewMode?.launched),
    stopped:()=>panels.paused||missions?.modal||previewMode?.frozen||video.blocked()||el('screenGuide').open});
  let alertsStarted=false;
  function joinAlerts(){
    if(alertsStarted||!services.alerts)return;
    alertsStarted=true;
    // Only the live fleet offers these. A failed load tries again next launch.
    import('./fleet/alerts.js').then(m=>m.alerts(),()=>{alertsStarted=false});
  }
  if(!paper){
    if(!benchmark&&!nightRun)drift.startTrip();
    joinAlerts();void lensKit.load();
  }
  function pickupPort(){
    if(!paper||activitiesBlocked()||trip.active||guide.route.length||missions?.showing||
      rodView.active||lensKit.active||traffic.calls.aid||traffic.rescue?.active||pending)return;
    return trailerPort(boat);
  }
  function quickRig(){
    if(!atlas.visible())atlas.toggle();
    const button=el('trailerRig');
    button.disabled=pickupPort()===undefined;
    setText(button.firstElementChild,button.disabled?'Full rig at a ramp':'Apply & trailer up');
    setText(button.lastElementChild,button.disabled?'Idle at Live Oak or Bennett’s Point':'Decals · Flag · Cooler');
    openPanel('quick',el('rig'));
  }
  function trailerUp(){
    const port=pickupPort();
    if(port===undefined)return;
    keepTrip();
    pause(false);fleet.quiet();helmMessages.clear();release();
    mode=0;setCrew(0,false);orbit=tilt=0;
    previewMode.release();
    launchFlow.retrieve(port);
  }
  function loadout(){
    if(missions?.active||patrol.active||boat.disabled)return;
    if(pickupPort()!==undefined)return trailerUp();
    quickRig();
  }
  // First Light has its own New trip. Without it, load the page again.
  if(!paper){
    const ask=tripConfirmation(el,'the landing');
    el('relaunch').onclick=()=>ask(true,()=>location.reload());
  }
  function inspect(afterHaul=false,showSnacks=false){
    boot.record('cooler',trip.total+'/'+trip.capacity);
    const menu=menuVisible();
    if(!afterHaul&&!showSnacks){
      if(!atlas.visible())atlas.toggle();
      return openPanel('cooler',el('inspect'));
    }
    holdTrip(false);
    viewer.open(trip,afterHaul,boat.pantry,menu);
  }
  el('snackCount').onclick=()=>inspect(false,true);
  el('cooler').onclick=el('inspect').onclick=()=>inspect();
  const club=makeClub(trip,clock,world,graphics,(menu,restart,tune)=>{
    if(tune==='quick'){
      preview(trip.skipper,trip.rig);
      previewMode?.syncRig();
    }else if(tune==='dev'){
      boat.rigUp(trip.rig);
      video.configure();
    }else if(tune==='graphics')video.configure();
    if(pages.active)panels.returnToDevice();
    else pause(menu);
    atmosphere(true);
    panels.refocus(menu&&paper);
    if(restart)reset();
  },drift,boot.crewUnavailable,()=>!!keeper);
  const market=el('market'),landingRig=el('landingRig');
  landingRig.onclick=trailerUp;
  const supper=()=>!benchmark&&!services.fleet&&new URLSearchParams(location.search).has('solo');
  const canSell=()=>!patrol.active&&trip.total>0&&!trip.active&&!boat.disabled&&!launchFlow.stage&&atWharf(boat)&&!guide.route.length;
  let toldFull=false,tellAt=0;
  function checkMarket(){
    // A mission and a new result come first. The fish house will wait.
    const show=canSell()&&!missions?.active&&!missions?.fresh;
    // Back at the helm with no room left. Say where it goes, once. Another
    // message can have the line, so try again until this one has been up.
    if(!trip.won){toldFull=false;tellAt=0}
    else if(!toldFull&&time>=tellAt&&!canSell()&&!trip.active&&!patrol.active&&!boat.disabled&&!launchFlow.stage&&
      !missions?.active&&!missions?.showing&&!panels.paused&&el('viewer').hidden){
      toldFull=toast('Cooler full · Sell at B&B Seafood','prompt');
      tellAt=time+1;
    }
    if(market.hidden===show)market.hidden=!show;
    if(!show)return;
    market.disabled=Math.abs(boat.speed)>2.5;
    const copy=market.disabled?'Slow below 5 kt':'Sell '+aboard(trip)+' shrimp · $'+price(aboard(trip));
    if(market.lastElementChild.textContent!==copy){
      market.lastElementChild.textContent=copy;
      market.lastElementChild.dataset.price=market.disabled?'Under 5 kt':'Sell · $'+price(aboard(trip));
      market.setAttribute('aria-label','B&B Seafood · '+copy);
    }
  }
  market.onclick=()=>{
    if(patrol.active)return;
    const before=trip.creel.supper;
    const paid=sell(boat,trip,supper());
    if(!paid)return;
    boot.record('sold',paid);checkMarket();
    // The wallet has the money now. Never keep an older record that still
    // holds the catch, even when this moment cannot be saved.
    if(!keepTrip())keeper?.clear();
    if(trip.creel.supper!==before)supperToast(trip.creel.supper);
    else toast('B&B Seafood · +$'+paid+' · $'+trip.earnings+' earned','result');
  };
  function setCrew(next,announce=true){
    crew=next;crewZoom=1;orbit=tilt=0;
    el('crew').setAttribute('aria-pressed',!!crew);
    if(crew&&announce)toast(crewStudy?.label(crew)||(crew===1?trip.skipper.name+' · '+trip.skipper.shirt:'Slick · Net Flixx'),'view');
  }
  function crewView(){
    if(boat.disabled)return;
    const next=crew===0?1:crew===1?2:0;
    mode=0;
    setCrew(next);
  }
  el('crew').onclick=()=>{pause(false);crewView()};
  el('logbook').onclick=()=>openPanel('time');
  el('rig').onclick=quickRig;
  el('trailerRig').onclick=()=>{
    club.close(true);
    trailerUp();
  };
  function showTrip(){
    el('line').hidden=!trip.active;
    el('fish').setAttribute('aria-pressed',trip.active);
    el('activity').textContent=trip.active?'Free drive':'Shrimping';
    el('fish').setAttribute('aria-label',trip.active?'Drive with outboard':'Start shrimping');
    cameraWord(el('fishLabel'),trip.active?'Drive':'Shrimp');
  }
  function resetAtPort(){
    // A tow or a restart can land at a different tide from departure.
    if(boat.port)boat.home=startPosition(boat.port,traffic.seat||1,tideAt(clock.ms).level);
    boat.reset();
    fleet.leaveScene();
  }
  function reset(){
    if(patrol.active||pending)return;
    missions?.end();
    lensKit.close();rodView.close();
    helmMessages.clear();patrol.clear();working.reset();
    boot.record('reset',starts[boat.port||0].name);
    if(!tripKeeper.resuming)keeper?.clear();
    dropping.cancel();rocket?.reset();tow.reset();atlas.reset();snacks.reset();vapor.reset();wildlife.reset(time);release();resetAtPort();resetWater();hud.reset();titles?.reset();trip.reset();showTrip();fishingView=aimSide=approach=0;
    if(!world.live)weather.recenter();
    mode=0;started=time;setCrew(0);orbit=tilt=0;arrival(starts[boat.port||0]);zoom=zoomTarget=1;motion=lift=0;
    if(panels.paused)pause(false);
    toast(starts[boat.port||0].name);
  }
  function dropAt(spot){
    Object.assign(boat,spot);
    boat.dropIn(reduceMotion.matches);
    resetWater();vapor.reset();wildlife.reset(time);atmosphere(true);
    arrival({});hud.reset();
  }
  // The trip keeper reads the game through this one object, so a save
  // allocates nothing until a record is written. The record comes and goes
  // when the loaded game changes between the fleet and a solo trip.
  const tripKeeper=keepTrips(()=>keeper,{
    trip,boat,clock,world,weather,drift,atmosphere,dropAt,
    get time(){return time},
    get started(){return started},
    set started(at){started=at},
    get place(){return hud.here.name||hud.here.detail||'Open water'},
    // Only a plain moment on the water can be saved.
    get busy(){
      return !previewMode?.launched||previewMode.active||launchFlow.stage||missions?.active||patrol.active||pending||
        boat.disabled||boat.airborne;
    },
    get stopped(){return video.blocked()},
    announce:text=>toast(text,'result')
  });
  const keepTrip=tripKeeper.keep;
  const resumeTrip=tripKeeper.resume;
  // Launch from the nearest landing so every system starts as usual, then put
  // the boat, the hour and the sea back to the shot the visitor touched.
  function takeOver(shot,depart){
    patrol.clear();
    carrying=true;
    try{depart()}finally{carrying=false}
    fleet.keepScene();
    drift.startTrip(drift.preference==='on'?'on':'');
    // The film drew its waves this far ahead of the world.
    world.seconds=shot.waterTime??world.seconds+shot.seconds;
    // The live collision field treats a ramp as solid until the keel
    // rides it. Check the chart for coasting room on the staged approach
    // so the ramp itself doesn't move the boat back or cut its throttle.
    const pose=giveRoom(shot.boat,shot.jump?sea.clearance:boat.clearance);
    Object.assign(boat,pose,{arrival:-1,settleY:0,linedUp:!!shot.jump});
    joinRamp(boat,boat.ramps);
    world.change({ms:shot.ms,mode:shot.storm?'thunder':'clear'});
    weather.arrive(shot.storm?.84:0,shot.sea);
    wildlife.reset(time);atmosphere(true);arrival({});hud.reset();
    if(shot.fishing){shrimping();trip.offered=trip.active}
    if(shot.rod)goAngling();
    if(shot.chase)patrol.start(wakeOffense,alongside(shot.chase,shot.boat,pose));
    traffic.idleWatch.overlook();
    if(!shot.rod)toast(shot.fishing?'Your throw':'You’ve got the wheel','result');
  }
  const guidePanel=el('screenGuide');
  const fullscreen=screenControls({
    game:el('game'),buttons:[el('expand'),el('wideView')],resize,
    toast:message=>overhead&&!guidePanel.open?instrument.picker.feedback(message):toast(message),
    help(apple,clear){
      release();fleet.quiet();menuSound();
      el('safariSteps').hidden=!apple;el('noFullscreen').hidden=apple;
      el('dismissGuide').onclick=()=>guidePanel.close();
      el('clearHere').onclick=()=>{
        guidePanel.close();
        if(!el('sheet').hidden||overhead)pause(false);
        clear();
      };
      guidePanel.showModal();
    }
  });
  if(!benchmark)boot.attach=releases(()=>[
    hud.here.name||hud.here.detail||'Open water',
    boat.disabled?'Crab pot rescue':trip.active?'Shrimping':'Driving',weather.label||weatherModes[weather.mode],eastern(clock.ms).slice(-5)+' ET',
    boat.hp+' hp',graphics.quality+' graphics',el('fleetCount').textContent,
    document.fullscreenElement||document.webkitFullscreenElement?'Full screen':
      homeScreen()?'Home Screen':'Browser tab'
  ].join(' · '),fleet.quiet,boot.tripKept);
  function captionLabel(){
    const button=el('captions');
    button.setAttribute('aria-pressed',audio.captions);
    button.title=(audio.captions?'Hide':'Show')+' recorded radio and ramp captions';
  }
  el('captions').onclick=()=>{audio.toggleCaptions();captionLabel()};
  function soundLabel(on){
    captionLabel();
    el('audio').setAttribute('aria-pressed',on);
    el('audio').title=(on?'Mute':'Enable')+' game sound (M)';
  }
  soundLabel(audio.enabled);
  function mute(){
    soundLabel(audio.toggle());
    boot.record('sound',audio.enabled?'On':'Off');
    if(panels.paused)menuSound();
  }
  for(const shortcut of /** @type {NodeListOf<HTMLElement>} */(document.querySelectorAll('[data-go]'))){
    shortcut.onclick=()=>openPanel(shortcut.dataset.go,shortcut);
  }
  el('pause').onclick=panels.pressPause;
  el('resume').onclick=()=>pause(false);
  el('audio').onclick=mute;
  el('touchView').onclick=()=>{input('c',true);input('c',false)};
  function cycle(){
    clock.cycle();world.change({ms:clock.ms});atmosphere(true);toast(period);
  }
  function shrimping(single=false){
    if(missions?.active||patrol.active)return;
    if(boat.airborne||boat.riding)return toast('Land first','prompt');
    if(boat.disabled)return;
    const message=single?trip.plant(boat):trip.toggle(boat);
    if(trip.active&&traffic.calls.aid){
      traffic.calls.dismiss();atlas.endRescue();traffic.response.hide();
      toast('Back to shrimping · Rescue released');
    }
    if(single&&!message)toast('Pole '+trip.poles.length+' set');
    if(message)toast(message);
    checkMarket();
    showTrip();
  }
  el('fish').onclick=()=>shrimping();
  el('plant').onclick=()=>shrimping(true);
  function workNet(){
    const retry=trip.act(boat,time);
    if(retry)toast(retry,'prompt');
  }
  netControl(el('net'),workNet);
  const input=helmKeys({el,held,paper,
    live:{
      get charted(){return atlas.visible()},
      get sounding(){return overhead},
      get paused(){return panels.paused},
      get disabled(){return boat.disabled}
    },
    act:{
      closeChart:atlas.close,photos,angling:goAngling,pause,loadout,mute,fullscreen,inspect,shrimping,crewView,
      reset(){return paper?previewMode.askReset(panels.paused):reset()},
      tow:()=>tow.act(),
      respond:()=>traffic.response.act(),
      // Guests share the fleet's sky and clock.
      guest(){
        if(!world.guest)return false;
        toast('Fleet conditions set by #'+world.owner+' '+world.name);
        return true;
      },
      cycle,
      weather(){
        const modes=Object.keys(weatherModes);
        world.change({mode:modes[(modes.indexOf(weather.mode)+1)%modes.length]});
        toast(weatherModes[weather.mode]);
      },
      space(){
        if(trip.active)workNet();
        else if(!patrol.active&&!missions?.active)toast('Press B to start shrimping');
      },
      clean(){if(el('game').classList.toggle('clean'))fleet.quiet()},
      nextView(){
        const next=nextBoatView(mode,crew);
        mode=next.mode;
        setCrew(next.crew);
        if(next.label)toast(next.label,'view');
      },
      trim(change){if(!trip.active&&!boat.autoTrim)boat.trim=clamp(boat.trim+change)},
    }});
  const {key,menuOpen}=controlFocus({el,patrol,club,viewer,fleet,input,launch:launchFlow,lens:lensKit,rod:rodView,
    blocked:video.blocked,launched:()=>!paper||previewMode?.launched});
  waiting=benchmark?null:heldBehind({blocked:video.blocked,key});
  if(waiting)window.addEventListener('blur',waiting.clear);
  const pad=watchControls({gamepads,key,release,menuOpen,keyboard:!benchmark,
    onRamp:()=>launchFlow.stage==='tow',
    announce:id=>{if(id)toast('Controller ready · RT throttle · Left stick steers')},
    // While a pad is in use its button hints replace the thumb controls.
    engage:on=>el('game').classList.toggle('gamepad',on)
  });
  window.addEventListener('pagehide',()=>tripKeeper.leave());
  // A phone may never show what was drawn as the page went away, or let go of
  // it meanwhile. Draw a held picture a few times more on return.
  let repaints=0;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)tripKeeper.leave();else repaints=5;
    // Nothing has been drawn yet while the page still loads.
    if(document.hidden&&solar&&!previewMode?.frozen&&!panels.paused&&!launchFlow.stage&&!missions?.modal&&
      (missions?.active||boat.speed!==0||el('audio').getAttribute('aria-pressed')==='true'))pause(true);
  });
  pressButtons(document.querySelectorAll('.touch button,#trim button'),input);
  orbitControls();
  // A graphics restart replaces the canvas, so its handlers move with it.
  function orbitControls(){
    dragToLook(canvas,held,{
      ignore:()=>launchFlow.stage||patrol.caught,
      parked:()=>launchFlow.stage,
      grab:e=>sounder.grabWater?.(e),
      look(x,y){
        orbit=angle(orbit-x*.0057);
        tilt=clamp(tilt+y*.0027,-.23,.76);
      },
      until:()=>time+1.15,
      zoom(change){
        if(crew&&!overhead)crewZoom=clamp(crewZoom*change,.54,1.75);
        else zoomTarget=clamp(zoomTarget*change,.79,1.63);
      }
    });
  }
  function atmosphere(force=false){
    const skyTick=!sun.moving&&world.live&&clock.rate?Math.floor(clock.ms/45000)*45000:clock.ms;
    if(sun.moving||force||(world.live?skyTick!==skyTime:Math.abs(skyTick-skyTime)>=45000)){
      skyTime=skyTick;
      const {lat,lon}=locationOf(boat.x,boat.z);
      solar=skyAt(skyTime,lat,lon);
      // Twilight starts and ends inside Evening and Sunrise.
      const previous=period,lit=lighting.night.value>0;
      period=sun.select(solar,skyTime);
      if(!sun.moving||previous!==period||lit!==lighting.night.value>0||force)night?.updateLights();
      sun.moving?.forecast(force,clock,world.seconds,boat,solar,lat,lon);
    }
    const p=tideAt(clock.ms);
    // Publish one tide before the sounder, drift and scenery sample it.
    setElevation(land,sea.setTide(p.level));
    graphicsPort.tide?.(clock.ms,land.position.y);
    trip.flow=conditions(world.seconds,boat.x,boat.z,basin.distance,sun.index,p,basin.band(boat.x,boat.z),clock.ms,sea.depthAt);
    drift.update(!!launchFlow.stage);
    weather.apply(trip.flow,world.seconds);
    sun.moving?.drift(clock.ms,trip.flow,weather.cover,boat,solar.elevation,lighting.sun.value);
    const {windX,windZ,travelX,travelZ}=trip.flow;
    lighting.breeze.value.set(windX,windZ,travelX,travelZ);
    const bite=activity(boat.x,boat.z);
    trip.flow.feed=clamp(trip.flow.feed+(.1+.12*(1-trip.flow.feed))*bite);
    if(force||time>=display){
      display=time+.21;
      const hour=eastern(clock.ms).slice(-5),depth=(trip.flow.depth*3.28084).toFixed(1)+' ft';
      const sky=weather.strength>.08?weather.label:clock.rate?clock.rate+'×':'Held';
      const tide='Tide '+(p.level*3.28084).toFixed(1)+' ft '+(p.high?'↑':'↓');
      el('tripClock').textContent=hour+' ET · '+sky;
      el('tideDepth').textContent=tide+' · '+depth+' deep';
      el('shortTime').textContent=hour;
      el('shortDepth').textContent=depth;
      sounder.updateTide(missions?.iceOffer||tide,rodView.active);
      const motion=updateCurrentMeter(el('currentMeter'),boat,drift.enabled,trip.active||rodView.active,
        !!trip.contest||missions?.ready);
      el('logbook').setAttribute('aria-label','Weather and tides, '+hour+' ET, '+sky+', '+tide+', '+depth+' deep'+motion);
    }
  }
  let last=tick.wall();
  if(!benchmark){
    // This is a second try if the boot couldn't fetch missions. Go boating
    // without them if they still don't load.
    const mountMissions=boot.mountMissions??(await import('./finder/missions.js').catch(e=>{console.warn('Missions didn’t load',e)}))?.mountMissions;
    const {mountTitles}=await import('./finder/titles.js');
    titles=mountTitles(el('game'),el('hud'),()=>reduceMotion.matches,
      id=>working.region(id,fleet.tuned,fleet.blocked()||!!guide.route.length),helmFrame);
    const unready=()=>
      patrol.active||pending||boat.disabled||launchFlow.stage||traffic.calls.aid?'Finish the current activity first':
      trip.active||trip.phase!=='idle'?'Finish shrimping first':
      guide.route.length?'Cancel Auto Drive first':'';
    if(mountMissions)missions=instrument.missions=mountMissions({
      boat,changed:atlas.missionsChanged,
      track:(run,again)=>boot.mission?.(run,again,boat.hp),
      tripCode:()=>boot.missionCode?.(),
      pickup(flavor){snacks.coursePop(flavor);audio.can(flavor===vintage)},
      soundBench:()=>audio.bench,
      recovered(cooler){if(cooler)snacks.coursePop('cooler');audio.chirp()},
      showChase:patrol.showChase,
      landed(count){
        orbit=tilt=0;
        // Long enough to see a big one come to rest on the deck.
        pourEnds=time+(trip.creel.spare?5.6:4.6);
        boot.record('catch',count);
        viewer.missionPour(trip,boat.pantry);
        // Seconds until the last of them has landed.
        return trip.creel.spare?3.1:2.6;
      },
      clearPop:snacks.clearPop,
      titles:()=>titles,
      hold(){release();menuSound()},
      // A mission can start or end under way. Let go of the helm only if
      // something covered it. A start then takes back the keys still down.
      resume(){
        if(panels.paused||atlas.visible()||el('hud').inert)pause(false);
        if(missions?.active)waiting?.regrip();
      },
      interrupted:()=>patrol.active?'Stopped by DNR':boat.disabled&&'Boat broke down',
      missionAudio(state,line){
        working.scene(state,line);
        if(state!=='cast')audio.mission(state,line);
      },
      notify:toast,
      introduce:graphicsPort.introduce&&((root,meshes)=>graphicsPort.introduce(root,meshes,()=>previewMode?.repaint())),
      leavePole(){
        if(!trip.contest)return;
        trip.cancelWork();
        showTrip();
      },
      plunge:then=>dropping.begin(then),
      sail(to,score,arrive,reject){
        const reason=unready();
        if(reason)reject(reason);
        else{
          release();
          // The splash can be the first spray of the visit. Its shader froze
          // an iPhone 13 mini for up to 0.8 seconds as the boat landed.
          atlas.sail(to,score,arrive,graphicsPort.introduce?.(scene,[water.spray],()=>previewMode?.repaint())
            .catch(error=>console.warn('The spray will compile on demand',error)));
        }
      },
      readying:()=>!!gearing,
      // A boat that crossed the flag stays where it is, under way.
      place(course,reject,findRoom,afloat){
        const origin=afloat?boat:findRoom?.(course.start,[...traffic.peers.values()].map(p=>p.target),basin.clearance)??course.start;
        const reason=unready();
        if(reason){reject(reason);return false}
        // Network samples keep arriving while the picker holds the local
        // simulation. Check the latest report, not the frozen replica.
        if(!afloat)for(const {target} of traffic.peers.values()){
          if(Math.hypot(target.x-origin.x,target.z-origin.z)<10){
            reject('Boat at the start. Try again in a moment.');return false;
          }
        }
        const cast=course.schoolSize&&trip.prepareThrow(origin,course.schoolSize,time,course.kind==='ice');
        if(course.schoolSize&&!cast){reject('No room for a bait pole here');return false}
        // Leave the chart selection alone. Only start and retry get this
        // checked relocation, before the first movement sample is taken.
        const previous=guide.target;
        if(!afloat)guide.select({...origin,mission:true});
        const moved=afloat||travel(true,reject);
        if(!afloat)guide.select(previous);
        if(moved&&previous.course===course)atlas.bearing.clear();
        gearing=null;if(moved&&!afloat)gearUp(cast);
        if(moved&&cast){
          boat.settleAtAnchor();
          trip.contest=cast;trip.active=true;
          showTrip();
        }
        return moved;
      }
    });
  }
  const screens={
    launch:launchFlow,fleet,
    get inCooler(){return !el('viewer').hidden},
    get paused(){return panels.paused||!!missions?.modal||guidePanel.open||overhead&&pages.dialogOpen}
  };
  // Prime the initial collision sample before the first local step.
  patrol.placeWatch(world.seconds);
  const outing=makeOuting({
    world,boat,traffic,trip,weather,basin,rollers:sea.rollers,keys:held.keys,guide,
    launch:launchFlow,rod:rodView,lens:lensKit,tow,patrol,snacks,missions,plunge:dropping,atmosphere,wildlife,
    look(stick,dt){
      if(stick.throttle)driveStart=true;
      if(stick.look){orbit=angle(orbit-stick.look*dt*2.4);held.until=time+.6}
    },
    jump(kind){
      if(kind==='launch'){
        if(!missions?.jumping)toast(mobile?'‹   Steer in the air   ›':'A / D · Steer in the air');
        return;
      }
      // Use the same close water impact as the arrival, pitched down on
      // a hard landing. The outing calls this once per scored jump.
      audio.jump(1+boat.landKick,true);
      pad.rumble(clamp(boat.landKick*1.4,.25,1),220);
      boot.record('jump',Math.round(boat.lastJump)+' m · '+boat.lastKind);
      if(missions?.jumping)return;
      if(boat.lastKind==='ramp'||boat.lastJump===boat.record||boat.lastKind==='wake'){
        toast(Math.round(boat.lastJump)+' m '+(boat.lastKind==='ramp'?'':boat.lastKind+' ')+'jump'+(boat.lastJump===boat.record?' · Trip best':''),'result');
      }
    },
    observe(delta){
      boot.observer?.(delta,boat,trip,hud.here.name||hud.here.detail,
        weather.label||weatherModes[weather.mode],graphics.quality,
        lensKit.active?'Photos':rodView.active?'Fishing':overhead?'Chart':crew?(crew===1?'Skipper':crewStudy?.label(2)?'Crew':'Slick'):mode===1?'Helm':mode===2?'Wide':mode===3?'Cooler':'Chase',fire);
    },
    activity(changed,message){
      if(trip.active)audio.net(netCue(trip,tick.dt));
      if(changed)showTrip();
      checkMarket();
      if(message)toast(message);
    },
    haul(){
      boot.record('catch',trip.latestHaul.caught);
      if(trip.creel.lastNet)boot.record('find',trip.creel.lastNet.kind);
      const {caught}=trip.latestHaul;
      if(caught){
        pending=offense(trip.creel,'net');
        const count=netCount(trip.creel),near=limit.shrimp-48;
        if(pending)working.report('over',fleet.tuned,'Deckhand');
        else if(count>=near&&count-caught<near)working.report('fullnet',fleet.tuned,'Deckhand');
      }
      if(trip.topped){
        boot.record('full');
        trip.toggle(boat);showTrip();
      }
    }
  });
  let chartAt=0;
  function advanceFrame(now){
    if(previewMode?.frozen)return;
    tick.begin(now,last);last=now;
    waiting?.resume();
    let stick=benchmark?.stick??pad.poll(video.blocked()||document.hidden);
    tick.mode=selectMode(screens);
    const {delta,dt}=tick;
    if(tick.mode==='cooler'||tick.mode==='paused'||tick.mode==='waiting')rocket?.quiet();
    switch(tick.mode){
      case 'cooler':video.shoot(()=>viewer.render(clamp(delta,0,.06)));return;
      case 'preview':launchFlow.frame(dt);render(0);return;
      case 'paused':
        if(!el('club').hidden){
          if(world.live)world.sample(tick.wall());
          club.refresh();
        }
        // Nothing else draws a held chart again once its shader is ready, or once
        // the page is back.
        if((atlas.unready||repaints)&&now-chartAt>=100){chartAt=now;repaints=Math.max(0,repaints-1);redraw()}
        return;
      case 'waiting':
        if(!el('loading').hidden)render(0);
        if(!el('loading').hidden)boot.hide();
        return;
      case 'launch':
        if(launchFlow.frame(dt,pad.connected?stick:null)){
          if(!el('loading').hidden)boot.hide();
          return;
        }
        break;
    }
    time+=dt;tick.time=time;
    if(overhead||launchFlow.stage||rodView.active||lensKit.active||boat.disabled||patrol.caught||el('hud').inert){
      sounder.reset();
      if(overhead)stick={...stick,steer:0,throttle:0};
    }else if(!benchmark)stick=sounder.apply(stick,held.keys,mired(boat)>0);
    rocket?.advance(dt);
    const outcome=outing.advance(tick,stick);
    if(outcome==='driving'&&!launchFlow.stage){
      // The ramp hides the helm, including its timed warnings.
      if(!overhead&&!rodView.active&&!lensKit.active&&drift.takeFailure())
        toast('Currents unavailable · Retry in Weather','warning');
      atlas.advance(dt);
      const busy=overhead||rodView.active||lensKit.active||fleet.blocked();
      missions?.tick(dt,busy||trip.active||trip.phase!=='idle'||pending||
        guide.route.length||traffic.calls.aid||traffic.rescue?.active,
        atlas.bearing.marked&&guide.target,audio.celebrating,canSell());
      working.tick(dt,fleet.tuned,busy||trip.active&&!trip.contest,missions);
    }
    // The watch sample belongs to the next clearance test. The rod has
    // already read the last bite. Sample crossings at the current bearing,
    // before the lens or fishing camera takes over.
    patrol.placeWatch(world.seconds);
    tow.sample(world.seconds,weather.sea,!launchFlow.stage);
    tick.bearing=prepareCamera(dt,world.seconds);
    outing.encounters(tick,overhead);
    // Navigation, tow and wake history read the preceding smoothed peers.
    // This sample supplies the replica hulls, labels, rescue line and lamps.
    fleet.advance(world.seconds,dt,tick.wall());
    boat.deckWet=Math.max((boat.deckWet||0)*Math.exp(-dt*.32),boat.slam*.78);
    graphicsPort.wear?.(boat,weather,dt,launchFlow.stage);
    // Shaders still on their way are slow for a reason.
    const calm=!launchFlow.stage&&!trip.active&&trip.phase==='idle'&&!boat.airborne&&!graphicsPort.programs?.linkingNow;
    // The chart or another camera replaces the whole picture.
    const shot=overhead?-1:mode*4+crew;
    if(shot!==lastShot){lastShot=shot;if(calm&&!benchmark)video.change()}
    let drawing=!video.resting;
    // Changing the drawing buffer size clears its contents. Let the current
    // draw fill the new buffer before the browser presents it.
    if(outcome==='driving'&&!benchmark&&!overhead&&!lensKit.active){
      // Tune the actual world view, including time at the dock. The chart
      // and fixed-size photo finder do not establish a driving budget.
      const underway=tick.mode==='trip'&&!overhead&&!rodView.active&&!lensKit.active&&Math.abs(boat.speed)>=1;
      const quiet=calm&&!underway&&tick.mode==='trip'&&!rodView.active;
      drawing=video.sample(underway,quiet);
    }
    if(drawing)present(dt,world.seconds,tick.bearing);
    geared();
    shrimpJumps(world.seconds,boat,trip.active&&!overhead&&trip.phase==='idle'?surface.uniforms.feeding.value:null);
    fleet.launch();
    // The just-caught frame precedes the cooler, and a new ticket stops
    // the motor this step. The following ticket frames still have audio.
    if(outcome==='haul'){
      keepTrip();
      if(!benchmark)inspect(true);
      return;
    }
    if(outcome==='driving')tripKeeper.tick();
    if(missions?.modal)return;
    if(outcome==='stopped')return;
    if(outcome==='ticket'){audio.update(boat,time,false,false,0,weather);return}
    audio.update(boat,time,false,trip.active||rodView.active,clamp((fishing.splash.z-.81)*2),launchFlow.stage?null:weather,lighting.night.value);
    if(!el('loading').hidden)boot.hide();
  }
  if(study){
    boat.port=starts.findIndex(place=>place.site===roost);
    reset();
  }
  if(seat){
    if(seat===2)shrimping();
    if(seat===1||trip.active){
      yaw=boat.yaw;
      setCrew(seat,false);
    }
  }
  // Original and fitted crews share the same first-use stalls on a cold
  // WebGL link. The patrol skiff can appear before the coast queue runs.
  if(sun.moving){
    // Otherwise the first close grass patch links in the mirror underway.
    const blades=scene.getObjectByName('Near cordgrass');
    if(blades)graphicsPort.introduce?.(scene,[blades]).catch(error=>console.warn('Grass will compile on demand',error));
  }
  if(graphicsPort.prepareCrew){
    await graphicsPort.prepareCrew(scene,stage=>{
      stage(model);
      stage(patrol.station);
      fishing.prepare(stage,stage);
      vapor.prepare(stage);
      landingSurfaces(stage);
      water.prepare(stage);
    },!!boot.opening&&!reduceMotion.matches);
  }
  /* before-first-frame */
  if(paper)previewMode=firstLight({
    programs:()=>graphicsPort.programs,gather:()=>graphicsPort.gather?.(),
    drawHelm(){present(0,world.seconds,prepareCamera(0,world.seconds))},
    redrawWater:()=>water.invalidate(),
    // What the shore needs during the tow.
    linkAhead:left=>graphicsPort.linkAhead?.(left),
    primeGauges:()=>!sounder||sounder.prime(),
    // Spray and passing birds come and go, so no one frame is sure to have them.
    introduceStrays(early){
      const samples=[water.spray,scene.getObjectByName('White ibis')];
      if(early){
        wildlife.prepareFilm(early.flats);
        samples.push(scene.getObjectByName('Edisto Beach · granite armour'),...plants.filmSamples());
      }
      return introduce(samples.filter(Boolean));
    },
    crewStudy,dress,
    el,boat,model,video,trip,clock,world,weather,viewer,boot,launchFlow,drift,atmosphere,prepareCamera,filmSwing:()=>swing(camera,model.position),present,pause,resetBoat:reset,audio,mute,waterGap,keeper:()=>keeper,alone,resumeTrip,takeOver,
    missions:()=>missions,
    makeRod:()=>tackle(scene,model,boat,camera,fishing.splash,basin,audio.jump),
    preview,prepareRocket,stageShore:()=>plants.stage(boat.home,previewMode.reel.light),motor:()=>rocket,
    async rocketFitted(){await rocketParts;await rocket?.built},
    lineUp:()=>dropAt(openRun(0,[...traffic.peers.values()].map(p=>p.target))),
    focusCrew(){if(!services.fleet&&crewStudy?.entry)setCrew(crewStudy.entry,false)},
    freeze(){release();fleet.quiet();audio.interrupt(true)},
    shown:()=>drawn(),
    // The second callback follows the first live frame.
    resume(){last=tick.wall();audio.interrupt(false);requestAnimationFrame(()=>requestAnimationFrame(()=>{drawn();wheeled()}))},
    reset(){boat.reset();resetWater();vapor.reset();hud.reset();atmosphere(true)}
  });
  if(firstLight)await boot.stage('draw');
  if(benchmark){
    benchmark.run({video,renderer,clock,weather,
      // Only the opt-in solo course drives the actual crew controls.
      deck:{reset,setCrew,shrimping,workNet,trip,cue:()=>trip.guidance(boat,time)},
      jump(name){
        guide.select(destinations.find(p=>p.name===name));
        return navigate(true);
      },
      interrupted:()=>patrol.active||boat.disabled||panels.paused
    });
  }else if(boot.opening&&!reduceMotion.matches){
    // The title stays covered until its preview shots draw everything
    // again. Request the first frame's programs along with theirs.
    // Gathering draws each view twice, so quick links only pay for it when a
    // choice is already waiting and the film won't be drawn.
    const tapped=()=>window.frameElement?.hasAttribute('data-tapped');
    let covered=true;
    video.start(now=>{
      covered&&=!previewMode.frozen;
      const programs=covered&&(graphicsPort.programs??(tapped()?graphicsPort.gather?.():null));
      // Drawing now would wait behind every link that is still out.
      if(programs?.busy)return;
      if(programs)programs.collect(()=>video.frame(now));
      else video.frame(now);
    });
  }else video.start();
}
