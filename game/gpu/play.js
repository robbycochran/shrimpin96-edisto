// Only the full game imports this adapter. It shares scene setup and
// gameplay with the reference and owns the replaceable graphics device.
import {ACESFilmicToneMapping,PCFShadowMap} from 'three/webgpu';
import {openRenderer} from './device.js';
import {supervise} from './recovery.js';
import {autoRenderer} from './auto.js';
import {plumeFields} from './targets.js';
import {paintScene,prepareDeck,prepareReflection} from './surfaces.js';
import {groupLots} from './houses.js';
import {warmCrew,warmPasses} from './warm.js';
import {gatherPrograms} from './gather.js';
import {sky} from './daylight.js';
import {weather} from './weather.js';
import {ocean} from './ocean.js';
import {plants} from './plants.js';
import {particles} from './particles.js';
import {fire} from './fire.js';
import {chartSurface} from './plot.js';
import {daylightCurve,drawDisplay} from './display.js';
import {soften} from './edges.js';
import {nightWatch} from './night.js';
import {rollingWith} from './wash.js';
import {look,readQuality,failedLookStart,watchLookStart} from '../governor.js';
import {repaintRested} from '../shapes.js';

// Scene owners keep one handle for the whole outing. Device changes
// replace only its destination. Bind calls to the actual Three renderer
// so a mesh, node builder or shadow pass never sees this forwarding layer.
function connection(){
  let current;
  const methods=new Map();
  const renderer=/** @type {import('../../types/graphics.js').Renderer} */(new Proxy({},{
    get(_,name){
      const value=current[name];
      if(typeof value!=='function')return value;
      if(!methods.has(name))methods.set(name,value.bind(current));
      return methods.get(name);
    },
    set(_,name,value){current[name]=value;methods.delete(name);return true}
  }));
  return {renderer,attach(next){current=next;methods.clear()}};
}

/** @returns {Promise<import('../../types/graphics.js').SharedPort>} */
export async function openGame(choice,onFault){
  const mobile=matchMedia('(pointer:coarse)').matches;
  const auto=choice==='a'?autoRenderer(window,mobile):null;
  const requested=auto?.requested??choice;
  // Auto can start on either backend. Keep the first one across device
  // changes so play history can distinguish a preference from a fallback.
  if(auto)document.documentElement.dataset.autoFirst=requested;
  const together=new URLSearchParams(location.search).get('programs')==='together';
  let canvas=document.getElementById('view'),handlers,cancelWarm,mounted=false;
  const link=connection();
  let missed;
  /** @type {import('../../types/graphics.js').Device} */
  const device={renderer:link.renderer,multisampled:false,explain:auto?.explain??(()=>missed),crashed:auto?.crashed,listen:h=>{handlers=h}};
  /** @type {import('../../types/graphics.js').SharedPort} */
  const port={device,groupLots,prepareDeck,prepareReflection,sky,weather,ocean,plants,particles,fire,chartSurface,drawDisplay,soften,nightWatch,
    film:()=>import('./stock.js').then(m=>m.stock(link.renderer))};
  // Fetch the shared sky alongside any Fidelity looks. A failed start
  // leaves both out. ?sky=classic compares the previous game in each mode.
  const classic=new URLSearchParams(location.search).get('sky')==='classic';
  const timeout=new Promise(done=>setTimeout(done,8000));
  const wanted=!classic&&look('cumulus');
  const moving=wanted&&!failedLookStart()?Promise.race([import('./sky-light.js'),timeout]).catch(()=>null):null;
  // The wake can run alone in Performance. Fetch only when requested,
  // in parallel with the sky and without bringing the Fidelity bundle.
  const raised=look('rolling')&&!failedLookStart();
  const wake=raised?Promise.race([import('./rolling.js'),timeout]).catch(()=>null):null;
  const late=[
    'salt',
    'reflections',
    'tracks',
    'plankton',
    'ripples',
    'gusts',
    'splash',
    'backlight',
    'spraylight',
    'foam',
    'swash',
    'squall',
    'sheet',
    'midges',
    'age',
    'finder',
    'plotter',
    'mud',
    'sand',
    'reef',
    'lap',
    'slap',
    'waterline',
    'floatwake',
    'foliage',
    'crowns',
    'lights',
    'patrol',
    'docks',
    'helmwear',
    'windshield',
    'cockpit',
    'fiberglass',
    'relief',
    'hull',
    'castfocus',
    'wildfocus',
    'lens',
    'contact',
    'sunlight',
    'steady',
    'mist'
  ].some(id=>look(id))?await Promise.race([import('./fidelity.js'),timeout]).catch(()=>{}):null;
  let guard;
  if(late)late.furnish(port);
  else{
    // Check the previous start before the shared sky marks this one.
    if(!failedLookStart())port.develop=daylightCurve(window);
    guard=(wanted||raised)&&watchLookStart('sky');
    port.built={cumulus:wanted&&!!guard};
    if(guard)port.wear=(_boat,_weather,dt)=>guard.advance(dt);
  }
  const waves=await wake;
  if(port.built&&waves){
    rollingWith(waves.rolling(readQuality()==='fidelity'));
    port.built.rolling=true;
  }
  const clouds=await moving;
  const enabled=!!(port.built?.cumulus&&clouds);
  if(enabled)clouds.install(port);
  else if(!late)port.built.cumulus=false;
  // Phone and browser runs check which sky they timed.
  document.documentElement.dataset.sky=enabled?'moving':port.built?.cumulus?'classic':'plain';
  function rest(failed=false){
    rollingWith();
    if(port.built)port.built.rolling=false;
    if(late)late.rest(failed);
    else if(guard)guard.stop(failed);
    // Recovery keeps the existing sky mesh and refreshes both targets.
    if(enabled)port.built.cumulus=true;
  }
  return new Promise((resolve,reject)=>{
    const driver=supervise({
      requested,onFault,automatic:!!auto&&!mobile,
      async open(api,lost,valid){
        if(mounted){
          late?.uproot();
          await repaintRested();
        }
        return valid()?openRenderer(canvas.cloneNode(false),api,lost,valid,!mobile):undefined;
      },
      notice(){},
      stop(){
        // Keep the old program table until its last link has been read.
        const linking=port.programs?.linking,warming=cancelWarm?.();
        const compiling=linking?Promise.all([linking,warming]):warming;
        cancelWarm=port.programs=port.linkAhead=null;
        if(mounted)handlers?.lost();
        return compiling;
      },
      fail(error){
        rest(true);
        if(mounted)handlers?.failed(error);
        else reject(error);
      },
      mount(active,reason){
        const {renderer,actual}=active;
        renderer.toneMapping=ACESFilmicToneMapping;
        renderer.toneMappingExposure=.91;
        renderer.shadowMap.enabled=true;
        renderer.shadowMap.type=PCFShadowMap;
        // A lost device may have run short of memory.
        if(mounted){rest();port.develop=undefined}
        port.develop?.(renderer);
        const materialFor=paintScene(renderer);
        port.introduce=(scene,parts,repaint)=>import('./introduce.js').then(m=>m.introduce(renderer,scene,materialFor,parts,repaint));
        port.prepareCrew=mobile&&actual==='f'&&renderer.backend.parallel?async(scene,prepare,opening)=>{
          const {ready,stop}=warmCrew(renderer,scene,materialFor,prepare,undefined,()=>{
            if(opening)port.programs??=gatherPrograms(renderer);
            return !!opening;
          });
          cancelWarm=stop;
          await ready;
          if(cancelWarm===stop)cancelWarm=null;
        }:undefined;
        // A phone turns this on for the title, see warmCrew. Compare phone startup
        // with ?programs=together before making it the default everywhere.
        // Only a driver that links in parallel can gain. A replacement starts with
        // no programs at all, so it always gathers.
        // WebGPU can always build in the background, and a computer's first visit
        // needs about 180 shaders before the film. Built on the spot they held the
        // page for 12 s or more, and with it the loading screen.
        // It draws everything at once, though. The old renderer is let go in the
        // meantime, and what was first drawn after that came back black.
        const links=actual==='g'||renderer.backend.parallel;
        // A computer builds many at a time, and a phone's page stops for a big group.
        const crowd=mobile?8:32;
        port.programs=(together||mounted||!mobile)&&links?
          gatherPrograms(renderer,{most:crowd,...mounted&&{share:Infinity}}):undefined;
        // A choice tapped on the cover needs its first view in one go whatever
        // the speed of the first link, so it can turn this on as well.
        port.gather=links?()=>port.programs??=gatherPrograms(renderer,{most:crowd}):undefined;
        port.warm=(scene,coast,prepare,availability)=>{
          cancelWarm=warmPasses(renderer,scene,coast,materialFor,prepare,
            {...availability,linking(){
              const {programs}=port,film=availability?.held?.()||availability?.filming?.();
              return !!programs&&(programs.busy||programs.aiming||!!film&&programs.behind);
            }});
          port.linkAhead=cancelWarm.ahead;
        };
        link.attach(renderer);
        port.fields=plumeFields(renderer);
        device.multisampled=!mobile;
        // A canvas can only have one context type. Swap it after the
        // attachment and depth probes, and reattach the same controls.
        canvas.replaceWith(active.canvas);
        canvas=active.canvas;
        const label=actual==='g'?'WebGPU':'WebGL 2';
        device.label=label;
        device.motionKey=actual;
        // Browsers hide WebGPU from a plain http page, such as a Wi-Fi test link.
        missed=actual===requested?undefined:mounted?missed??label+' took over after a graphics fault.':
          window.isSecureContext?label+' is running because '+(requested==='g'?'WebGPU':'WebGL 2')+' could not start here.':'WebGPU needs an https link. Using WebGL 2.';
        device.compare=auto?.mount(actual);
        document.documentElement.dataset.renderer=actual;
        document.getElementById('graphicsApi').textContent=(auto?'Auto · ':'')+label+(actual!==requested?' · fallback':'');
        if(reason)console.info('Graphics recovery',reason);
        if(mounted)handlers?.restored();
        else{mounted=true;resolve(port)}
      }
    });
    port.close=()=>{
      handlers=null;
      driver.close();
    };
    driver.start();
  });
}
