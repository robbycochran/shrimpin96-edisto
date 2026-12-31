import {echogram,sounding} from './echo.js';
import {makeBinnacle} from './binnacle.js';
import {KNOTS,FEET} from './drive.js';
import {makeHelmOverlay} from './helm-overlay.js';
import {setupActivities} from './helm-labels.js';
import {mountInstrument} from './unit.js';

// A damped fraction of the actual boat pose, in CSS degrees and pixels.
// A hard landing or a fast turn must never displace a control by a thumb.
export function mountPose(pose,roll,pitch,heave,dt,still){
  const rate=1-Math.exp(-9*Math.min(dt,.1));
  const follow=(value,target)=>still?0:value+(target-value)*rate;
  pose.roll=follow(pose.roll,-.62*Math.tanh(roll*7));
  pose.pitch=follow(pose.pitch,.95*Math.tanh(pitch*6));
  pose.lift=follow(pose.lift,-1.25*Math.tanh(heave*3.8));
  return pose;
}

// 0 is clear, 1 is under 5 feet and 2 is under 2 feet, by the number on the
// box. Easing off takes a little extra depth, so ripples in the bed don't
// make it stutter.
export function depthAlarm(){
  return {level:0,since:0,update(feet,time){
    const slack=limit=>feet<limit+.15;
    const next=feet<2||this.level===2&&slack(2)?2:feet<5||this.level&&slack(5)?1:0;
    if(next!==this.level){this.level=next;this.since=time}
    return next;
  }};
}
const pale=[202,229,233],yellow=[255,208,36],red=[255,84,66];
// Breathe once a second, pale to yellow or yellow to red. Reduced motion
// holds the full color.
export function depthGlow(level,age,still=false){
  if(!level)return '';
  const [low,high]=level>1?[yellow,red]:[pale,yellow];
  const k=still?1:.5-.5*Math.cos(age*Math.PI*2);
  return 'rgb('+low.map((c,i)=>Math.round(c+(high[i]-c)*k)).join(',')+')';
}
export function makeSounder(game,reduced,boatScreen,models=true){
  const params=new URLSearchParams(location.search);
  const fixed=params.has('steady');
  const compact=!params.has('original');
  game.classList.add('portHelm');
  game.classList.toggle('compactHelm',compact);
  const lever=makeBinnacle(game,compact);
  const unit=document.createElement('div');
  unit.id='portUnit';
  unit.innerHTML=`
    <div class="housing" aria-hidden="true">
      <div class="lens">
        <div class="mini"><strong></strong><canvas width="104" height="74"></canvas><span id="finderTide"></span></div>
        <div class="numbers">
          <div><strong>Depth</strong><b>0.0</b><small>FT</small></div>
          <div><strong>Speed</strong><b>0.0</b><small>KT</small></div>
        </div>
        <canvas class="bed" width="96" height="180"></canvas>
        <i class="glint"></i>
      </div>
    </div>
    <button id="toggleTrace" aria-pressed="false" type="button" title="Toggle bottom history and current"></button>`;
  // The existing chart button keeps its click, keyboard and focus handling.
  const overhead=document.getElementById('overhead'),source=document.getElementById('map');
  overhead.classList.remove('chart');
  // Marks the map as the way into the menu, and stands in for it when it's hidden.
  overhead.insertAdjacentHTML('beforeend','<b id="menuTag" aria-hidden="true">Menu</b>');
  unit.append(overhead);
  document.getElementById('hud').append(unit);
  const trace=unit.querySelector('#toggleTrace'),bed=unit.querySelector('.bed');
  const housing=unit.querySelector('.housing'),glint=unit.querySelector('.glint');
  const name=unit.querySelector('.mini strong'),chart=unit.querySelector('.mini canvas');
  // Both instrument faces use the trip's tide, even with drift off.
  // The fishing header borrows the live current reading while casting.
  const tide=unit.querySelector('#finderTide'),meter=document.getElementById('currentMeter');
  const rod=document.querySelector('.rodPlace');
  meter.setAttribute('role','img');
  housing.append(meter);
  function updateTide(label,casting){
    if(tide.textContent!==label)tide.textContent=label;
    const parent=casting?rod:housing;
    if(meter.parentNode!==parent)parent.append(meter);
  }
  const heading=document.getElementById('mapHeading');
  chart.after(heading);
  const ctx=chart.getContext('2d');
  const [depth,speed]=unit.querySelectorAll('.numbers b');
  const layout=params.has('floating')?'floating':params.has('console')?'console':'slim';
  let overlay,mini,aboard,mounted=false;
  // The viewfinder, menus and input preference also work with the CSS helm.
  if(compact&&layout==='slim'&&!params.has('slide')){
    game.classList.add('slimHelm');
    setupActivities(game);
  }
  const pose={roll:0,pitch:0,lift:0},bottom=depthAlarm();
  // Direct links can wait for the real chart to replace the landing preview.
  let expanded=false,nextMap=-1,shownMotion='',shownGlint='';
  // The tide and current rows change the visible map area. Cache the
  // fallback geometry without forcing a layout read on each chart tick.
  let mapAspect=chart.height/chart.width;
  new ResizeObserver(([{contentRect:{width,height}}])=>{
    if(!width||!height)return;
    mapAspect=height/width;
    nextMap=-1;
  }).observe(chart);
  // Keep the HUD's edge markers and the map crop in the same coordinates.
  const modeled=()=>overlay&&game.classList.contains('helmModels');
  function mapHeight(){
    // The boat's own plotter shows the whole map.
    if(mounted)return source.height;
    const aspect=modeled()?overlay.chartAspect(expanded,expanded&&!meter.hidden):mapAspect;
    return Math.round(source.width*aspect);
  }
  // Start with the live chart and HTML controls. A late instrument
  // download must preserve the player's depth trace and touch targets.
  if(models&&compact&&!params.has('slide'))void mountStrip();
  // Only Fidelity reads the depth on the boat's own screens.
  if(boatScreen)void import('./boat-finder.js').then(({boatFinder})=>{aboard=boatFinder({...boatScreen,game,unit})}).catch(()=>{});
  async function mountStrip(){
    let renderer;
    const canvas=document.createElement('canvas');
    try{
      const {openHelm,paintHelm,gatherPrograms}=await import('./gpu/panel.js');
      if(!unit.isConnected)return;
      canvas.id='helmModels';
      canvas.setAttribute('aria-hidden','true');
      renderer=await openHelm(canvas);
      if(!renderer)return;
      if(!unit.isConnected||renderer.getContext().isContextLost()){
        renderer.dispose();
        return;
      }
      overlay=makeHelmOverlay(game,{canvas,renderer,openHelm,paintHelm,gatherPrograms},layout);
      if(layout!=='floating'){
        mini=document.createElement('canvas');
        mini.width=96;mini.height=80;
        if(layout==='console')game.classList.add('mountedHelm');
      }
      nextMap=-1;
    }catch{
      canvas.remove();
      game.classList.remove('helmModels');
      renderer?.dispose();
    }
  }
  trace.onclick=()=>{
    expanded=!expanded;
    nextMap=-1;
    unit.classList.toggle('expanded',expanded);
    trace.setAttribute('aria-pressed',String(expanded));
    if(expanded)echogram(bed);
  };
  function update(boat,model,flow,place,sun,dt,time,warning=false,atHelm=false){
    const still=fixed||reduced.matches;
    const {roll,pitch,lift}=mountPose(pose,model.rotation.z,model.rotation.x,model.position.y,dt,still);
    const onBoat=!!aboard?.follow(atHelm);
    if(onBoat!==mounted){mounted=onBoat;nextMap=-1}
    overlay?.stow(onBoat);
    // One physical motion for both instruments. No independent sway clock
    // or device permissions. Touch surfaces sit outside both transforms.
    const motion='translate3d(0,'+lift.toFixed(2)+'px,0) rotateZ('+roll.toFixed(2)+'deg) rotateX('+pitch.toFixed(2)+'deg)';
    if(motion!==shownMotion)housing.style.transform=lever.face.style.transform=shownMotion=motion;
    const light=sun.x*Math.cos(boat.yaw)+sun.z*Math.sin(boat.yaw);
    const sweep=still?89:50+light*59+roll*8+pitch*4+3.5*Math.sin(time*.67);
    const shine='translate3d('+(sweep-50).toFixed(1)+'%,0,0) rotate(-19deg)';
    if(shine!==shownGlint)glint.style.transform=shownGlint=shine;
    const feet=Math.max(0,flow.depth*FEET);
    if(sounding(time,boat,feet)||nextMap<0){
      if(expanded)echogram(bed);
      if(mini)echogram(mini,true);
    }
    if(time<nextMap){
      overlay?.draw(pose,dt,lever.steer,lever.throttle,still,false,boat.yaw);
      return;
    }
    nextMap=time+.09;
    glint.style.opacity=(.07+.33*Math.max(0,sun.y)).toFixed(2);
    // Crop a heading-up window of the live chart, keeping its aspect and
    // geometry. The physical plotter in first-person still uses all 440px.
    const details=expanded&&!meter.hidden;
    const height=mapHeight();
    ctx.drawImage(source,0,(source.height-height)/2,source.width,height,0,0,chart.width,chart.height);
    const locationName=place.name||place.detail||'Open water';
    const title=expanded&&compact?locationName.replace(/ Creek$/i,' Ck').replace(/ River$/i,' R').replace(/ Island$/i,' Is'):locationName;
    if(name.textContent!==title)name.textContent=title;
    const d=feet.toFixed(1),v=(Math.abs(boat.speed)*KNOTS).toFixed(1);
    const level=bottom.update(+d,time),glow=depthGlow(level,time-bottom.since,still);
    aboard?.read({depth:d,speed:v,glow,warning,expanded,tide:tide.textContent,current:details?meter.textContent:''});
    if(modeled()){
      overlay.paint(chart,heading.textContent,title,d,v,expanded?bed:mini,expanded,sweep,.07+.33*Math.max(0,sun.y),
        tide.textContent,details?meter.textContent:'',warning,glow);
      overlay.draw(pose,dt,lever.steer,lever.throttle,still,true,boat.yaw);
    }else{
      speed.parentElement.classList.toggle('easeOff',warning);
      depth.parentElement.style.background=glow;
    }
    if(depth.textContent!==d)depth.textContent=d;
    if(speed.textContent!==v)speed.textContent=v;
    const label='Bottom history and current. '+['','Shallow water. ','Very shallow water. '][level]+'Depth '+d+' feet, speed '+v+' knots. '+
      tide.textContent.replace('↑','rising').replace('↓','falling')+(details?'. '+meter.ariaLabel:'');
    if(trace.ariaLabel!==label)trace.ariaLabel=label;
  }
  return {update,prime:()=>!compact||(overlay?.prime()??false),mapHeight,updateTide,mountInstrument,apply:lever.apply,reset:lever.reset,grabWater:lever.grabWater};
}
