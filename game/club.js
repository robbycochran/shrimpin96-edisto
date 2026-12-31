import {catchLog} from './finder/catch-log.js';
import {runoff} from './tide.js';
import {eastern,toUTC,tideAt,skyAt,timeAtAltitude,lightTime,first,last} from './almanac.js';
import {KNOTS,FEET} from './drive.js';
import {defaults} from './fishing/shrimp.js';
import {el} from './hud.js';
import {weatherModes} from './weather.js';
import {bodycam,saveBodycam} from './bodycam.js';
import {look,lookAvailable,looks,lookWanted,nightFor,pictureWanted,plainNight,saveData,saveLooks,saveNight,savePicture,saveQuality} from './governor.js';
import {crewNames,crewChoice,colors} from './crew/skipper.js';
import {boats,allows,lengthOf,rated} from './boats.js';

const hourMs=3600000;
const feet=meters=>meters*3.28084;
const time=t=>eastern(t).slice(-5);

// A twelve-hour slice of the same Edisto prediction used by the boat.
// Put the selected time one quarter of the way across the display.
export function tideWindow(ms){
  const start=ms-3*hourMs;
  return Array.from({length:97},(_,i)=>feet(tideAt(start+i*hourMs/8).level));
}
export function tidePreview(element,ms,tide){
  const points=tideWindow(ms);
  const low=Math.floor(Math.min(...points))-1;
  const high=Math.ceil(Math.max(...points))+1;
  const y=n=>Math.round(64*(high-n)/(high-low))+3;
  const curve=points.map((n,i)=>i*3+','+y(n)).join(' ');
  const dot=y(points[24]);
  const next=72+(tide.next-ms)/hourMs*24;
  element.innerHTML=`
    <div class="tideReadings">
      <span>${time(ms)} ET<b>${feet(tide.level).toFixed(1)} <small>FT</small> ${tide.high?'↑':'↓'}</b></span>
      <span>NEXT ${tide.high?'HIGH':'LOW'}<b>${time(tide.next)} <small>ET</small></b></span>
    </div>
    <svg viewBox="0 0 288 70" preserveAspectRatio="none" role="img" aria-label="Edisto tide, ${tide.high?'rising':'falling'}. Next ${tide.high?'high':'low'} at ${time(tide.next)}.">
      <polygon points="0,70 ${curve} 288,70" fill="#1195ab"/>
      <path d="M0 17H288M0 35H288M0 53H288M144 0V70M216 0V70" stroke="#b7efff" stroke-opacity=".65" stroke-dasharray="2 3"/>
      <polyline points="${curve}" fill="none" stroke="#a2ffdf" stroke-width="2"/>
      <path d="M72 0V70" stroke="#ffdc73" stroke-width="1.5"/>
      <rect x="68" y="${dot-4}" width="8" height="8" fill="#ffdc73" stroke="#101b37"/>
      <rect x="${next-3}" y="${y(feet(tide.nextLevel))-3}" width="6" height="6" fill="white" stroke="#101b37"/>
    </svg>
    <div class="tideHours">${[-3,0,3,6,9].map(i=>'<span>'+time(ms+i*hourMs)+'</span>').join('')}</div>`;
}

// The full trailer form owns the valid choices. No setup, skipper reroll,
// cooler resize or launch happens when a player changes these fields.
export function loadChoices(trip){
  const choices=el('quickStart').elements;
  for(const [id,name,value] of [
    ['quickModel','model',trip.rig.model],['quickHull','hull',trip.skipper.hull],['quickPower','hp',trip.rig.hp],
    ['quickTop','canopy',trip.rig.boat==='open'?'None':trip.rig.canopy]
  ]){
    const select=el(id);
    const options=name==='hull'
      ?Object.keys(colors.hull).map(hull=>new Option(hull,hull))
      :Array.from(choices[name].options,o=>new Option(o.text,o.value));
    select.replaceChildren(...options);
    select.value=value;
    select.onchange=preview;
  }
  function preview(){
    const model=el('quickModel').value,power=el('quickPower'),top=el('quickTop');
    top.disabled=top.parentNode.hidden=!boats[model].tops;
    for(const o of power.options)o.hidden=o.disabled=!allows(model,o.value);
    power.value=rated(model,power.value);
    el('rigSpecs').textContent=lengthOf(model)+' FT  ·  '+power.value+' HP  ·  '+trip.rig.cooler+' SHRIMP';
    el('quickBoat').style.setProperty('--hull',colors.hull[el('quickHull').value]);
  }
  preview();
}
export function applyChoices(trip){
  const top=el('quickTop').value;
  trip.skipper.hull=el('quickHull').value;
  trip.rig.model=el('quickModel').value;
  trip.rig.hp=rated(trip.rig.model,el('quickPower').value);
  trip.rig.boat=top==='None'?'open':'montauk';
  trip.rig.canopy=top==='None'?'Navy':top;
}

// The launch preview owns the player-facing loadout. Tuning is optional
// and only committed on Apply. Closing a subpage discards its draft.
export const driving={
  trim:['Trim',['auto','Automatic'],['manual','Manual · [ and ]']],
  helm:['Steering',['0.75','Relaxed · 75%'],['1','Standard · 100%'],['1.25','Sport · 125%'],['1.5','Quick · 150%']],
  troll:['Trolling',...[.5,1,1.55,2.05].map(n=>[String(n),(n*KNOTS).toFixed(1)+' knots'])]
};
export const fishing={
  net:['Net radius',['1.52','5 ft · fast sink'],['1.83','6 ft · light'],['2.09','7 ft · standard'],['2.44','8 ft · wide']],
  bait:['Bait',['quick','Loose meal · 4s'],['meal','Fish meal · 8s'],['clay','Firm clay · 12s']],
  poles:['Poles',['cane','Five cane · 16 m'],['glow','Ten glow · 10 m'],['hand','Hand set']],
  gap:['Spacing',['auto','Pole default'],...[8,10,12,16,20,25].map(n=>[String(n),n+' m'])],
  nav:['Navigation',['paper','Basic chart'],['plotter','Plotter · trails'],['sounder','Sounder · depth']]
};
const pages={cooler:['catchLog','Cooler'],quick:['dev','Quick rig'],time:['schedule','Weather & tides'],dev:['dev','Dev settings'],controls:['howTo','How to play'],
  outfits:['dev','Crew'],graphics:['dev','Graphics'],alerts:['joinAlerts','Join alerts']};

// Load picker portraits only when the player opens the crew page.
function crewPicker(){
  const params=new URLSearchParams(location.search),list=el('crewList');
  const seats=['skipper','angler'];
  function show(){
    if(list.childElementCount)return;
    for(const id of ['',...crewNames]){
      const row=document.createElement('div'),image=document.createElement('img');
      const name=id?id[0].toUpperCase()+id.slice(1):'Original';
      image.alt='';image.src=id?'castaways/'+id+'-face.webp':'captain.svg';
      row.append(image,name);
      for(const seat of seats){
        const label=document.createElement('label'),button=document.createElement('input');
        const role=seat==='skipper'?'Helm':'Bow';
        button.type='radio';button.name=seat;button.value=id;button.autocomplete='off';
        button.setAttribute('aria-label',role+' · '+name);
        label.append(button,role);row.append(label);
      }
      list.append(row);
    }
    reset();
  }
  function reset(){
    for(const button of list.querySelectorAll('input'))button.checked=button.value===crewChoice(params,button.name);
  }
  function write(target){
    for(const seat of seats){
      const choice=list.querySelector('input[name='+seat+']:checked')?.value??crewChoice(params,seat);
      target.set(seat,choice||'original');
    }
    for(const key of ['cap','shades'])if(params.has(key))target.set(key,params.get(key));
  }
  return {show,reset,write,changed:()=>Array.from(list.querySelectorAll('input:checked')).some(b=>b.value!==crewChoice(params,b.name))};
}

export function makeClub(trip,clock,world,graphics,onClose,drift,crewUnavailable=false,resumable=()=>false){
  const weather=el('weather'),light=el('lightPreset'),date=el('tripDate'),hour=el('tripHour'),rate=el('rate');
  const dialog=el('club'),apply=el('apply');
  const log=document.createElement('div');
  log.id='catchLog';log.hidden=true;
  dialog.querySelector('.scrollPanel').append(log);
  let page,fromMenu;
  const embedded=()=>dialog.hasAttribute('data-screen');
  const applyLabel=()=>embedded()?'Apply':'Apply & resume';
  const tidal=el('tidalDrift'),info=el('driftInfo');
  const hold=el('holdTide'),holdField=el('holdField');
  const driftHint='SOG is speed over ground in knots. The dial shows speed through water. Hold uses spare trolling power to counter the tide.';
  let request=0,driftChanged=false;
  tidal.onchange=async()=>{
    driftChanged=true;
    const id=++request;
    holdField.hidden=!tidal.checked;
    info.textContent=driftHint;
    apply.disabled=false;
    if(!tidal.checked||drift.ready)return;
    apply.disabled=true;info.textContent='Loading currents…';
    try{
      await drift.prepare();
      if(id===request)info.textContent=driftHint;
    }catch{
      if(id===request){driftChanged=false;tidal.checked=false;holdField.hidden=true;info.textContent='Current data unavailable. Try again.'}
    }finally{
      if(id===request)apply.disabled=false;
    }
  };
  for(const [key,name] of Object.entries(weatherModes))weather.add(new Option(name,key));
  weather.onchange=()=>{
    el('weatherHint').textContent={
      auto:'Passing showers and squalls. Find the rain on the map.',
      clear:'Sheltered creeks and long swells out at sea.',
      shower:'Light chop and a little drizzle.',
      rain:'Look for rain on the map. Steer clear to find calmer water.',
      thunder:'Heavy rain shows up orange on the map. Listen for thunder.',
      spout:'The spiral marks the funnel. Drive out of the rain to escape.'
    }[weather.value];
  };
  const fields={};
  for(const [id,group] of Object.entries({driving,fishing})){
    for(const [key,[title,...choices]] of Object.entries(group)){
      const label=document.createElement('label'),select=document.createElement('select');
      label.textContent=title;
      for(const [value,text] of choices)select.add(new Option(text,value));
      select.name=key;label.append(select);el(id).append(label);fields[key]=select;
    }
  }
  fields.poles.onchange=fields.gap.onchange=()=>{
    fields.gap.disabled=fields.poles.value==='hand';
    el('poleNote').hidden=!trip.poles.length||(fields.poles.value===trip.rig.poles&&fields.gap.value===trip.rig.gap);
  };
  // The renderer belongs to the document. Only an explicit selection
  // and restart can leave the trip. Automatic recovery can change the
  // live renderer while this form is open.
  const v2=location.pathname.startsWith('/v2/');
  const solo=location.pathname.startsWith('/v2/water/')||new URLSearchParams(location.search).has('solo');
  const benchmark=el('goBenchmark');
  if(benchmark)benchmark.href=(v2?'/':location.pathname)+'?benchmark&menu'+(solo?'&solo':'');
  const renderer=el('rendererChoice'),note=el('rendererNote');
  // Safari ignores a hidden option. Keep WebGPU listed only on a phone that
  // opened it from an explicit link.
  if(matchMedia('(pointer:coarse)').matches&&document.documentElement.dataset.renderer!=='g')
    renderer.querySelector('option[value=g]')?.remove();
  const priority=el('quality');
  const tips={
    auto:'Aim for a smooth 60 fps, then add all the detail that fits.',
    fidelity:'Full resolution with every effect. Accepts 24 fps and uses more battery.'
  };
  // These looks are built into the shaders, so a change restarts the game.
  const root=document.documentElement.dataset;
  let retry=false;
  const relook=()=>retry||priority.value!==graphics.quality||rowsMoved();
  // Three facts can differ for each look: what the player asked for, what
  // this quality allows and what this page built.
  // Haze and native have no part in the shaders that load for Fidelity.
  const own={haze:look('haze'),native:lookWanted('native')};
  const built=id=>own[id]??!!graphics.built?.[id];
  const rows=Object.fromEntries(Object.entries(looks).map(([id,name])=>{
    const label=document.createElement('label'),state=document.createElement('small'),box=document.createElement('input');
    box.type='checkbox';box.id='look-'+id;box.autocomplete='off';
    label.append(name,state,box);el('lookRows').append(label);
    box.onchange=()=>{rowTouched=true;renderer.onchange()};
    return [id,{box,state}];
  }));
  let rowTouched=false;
  const rowsMoved=()=>rowTouched&&Object.entries(rows).some(([id,{box}])=>lookAvailable(id,priority.value)&&box.checked!==built(id));
  function paintRows(){
    const restarting=!!pendingRenderer||relook();
    for(const [id,{box,state}] of Object.entries(rows)){
      box.disabled=!lookAvailable(id,priority.value);
      state.textContent=box.disabled?'Fidelity only':box.checked===built(id)?box.checked?'On':'Off':
        restarting?(box.checked?'On':'Off')+' after restart':root.looks?'Off, failed start':'Did not load';
    }
  }
  // These can change on the water. Remember only what the player touched, so
  // the rest keeps following the quality.
  const nightNow=()=>({lcd:el('nightLCD').value,glow:el('nightGlow').checked,air:el('nightAir').value});
  const showNight=({lcd,glow,air})=>{el('nightLCD').value=lcd;el('nightGlow').checked=glow;el('nightAir').value=air};
  const touched=new Set();
  for(const [id,key] of [['nightLCD','lcd'],['nightGlow','glow'],['nightAir','air']])el(id).onchange=()=>touched.add(key);
  const nightPicks=()=>Object.fromEntries(Object.entries(nightNow()).filter(([key])=>touched.has(key)));
  // So can the film and tape looks, in Fidelity.
  const reel=el('picture');
  reel.onchange=()=>touched.add('picture');
  function setPicture(){
    if(!touched.has('picture'))return;
    savePicture(reel.value);
    graphics.picture=graphics.quality==='fidelity'?reel.value:'off';
  }
  priority.onchange=event=>{
    reel.disabled=priority.value!=='fidelity';
    el('pictureNote').textContent=reel.disabled?'Film and tape looks need Fidelity.':'Works right away. Start a new trip to see it on the movie.';
    // Re-selecting the current quality after a failed start retries its looks.
    retry=!!event&&!!root.looks&&priority.value===graphics.quality;
    if(event){
      // Show what the new quality brings. Going back to this one undoes it.
      // The screen color is the player's either way.
      touched.delete('glow');touched.delete('air');
      const same=priority.value===graphics.quality&&!retry,{lcd}=nightNow();
      showNight({...(same?graphics.night??plainNight:nightFor(priority.value==='fidelity')),lcd});
    }
    el('qualityNote').textContent=tips[priority.value]+(root.looks?' Effects are off after a failed start. Switch quality and back to retry.':'');
    renderer.onchange();
  };
  const rendererNames={a:'auto',g:'webgpu',f:'webgl2'};
  const outfits=crewPicker(),crewNote=el('crewNote');
  let initialRenderer,pendingRenderer,pendingCrew;
  el('crewSettings').ontoggle=el('videoSettings').ontoggle=event=>{
    if(!event.target.open)return;
    if(event.target.id==='crewSettings')outfits.show();
    event.target.scrollIntoView({block:'start'});
  };
  renderer.onchange=()=>{
    pendingRenderer=renderer.value===initialRenderer?null:renderer.value;
    pendingCrew=outfits.changed();
    crewNote.textContent=pendingCrew?resumable()?'Restart ends this trip unless you resume it. Your saved rig stays.':'Restart ends this trip and clears the cooler. Your saved rig stays.':
      crewUnavailable?'Models unavailable. The original crew is aboard.':
      'Helm drives the boat. Bow throws the net. Your picks stay in this link.';
    apply.textContent=pendingRenderer?'Restart in '+renderer.selectedOptions[0].textContent:pendingCrew?'Restart with crew':relook()?'Restart in '+priority.selectedOptions[0].textContent:applyLabel();
    note.textContent=pendingRenderer||relook()?(pendingRenderer==='g'&&!window.isSecureContext?'WebGPU needs an https link. ':'')+(resumable()?'Restart ends this trip unless you resume it.':'Restart ends this trip.')+' Quality is saved locally when available.':
      graphics.explain?.()??(initialRenderer==='a'?'Auto chooses the renderer for this device.':
      resumable()?'Changing renderer restarts the game. You can resume the trip. This choice stays in the link.':
      'Changing renderer starts a new trip. This choice stays in the link.');
    paintRows();
    // Back keeps everything else on the Graphics page.
    if(page==='graphics')apply.hidden=!pendingRenderer&&!relook();
  };
  el('crewList').onchange=renderer.onchange;
  function populate(rig,quality,stats){
    initialRenderer=document.documentElement.dataset.autoRenderer?'a':document.documentElement.dataset.renderer;
    renderer.value=initialRenderer;
    outfits.reset();
    touched.clear();rowTouched=false;retry=false;
    for(const [id,{box}] of Object.entries(rows))box.checked=lookWanted(id);
    renderer.onchange();
    for(const k in fields)fields[k].value=rig[k];
    fields.poles.onchange();priority.value=quality;priority.onchange();el('showStats').checked=stats;el('bodycam').checked=rig===defaults||bodycam.on;
    el('nightSettings').hidden=!graphics.night;
    reel.value=rig===defaults?'off':graphics.quality==='fidelity'&&graphics.picture||pictureWanted();
    showNight(rig===defaults?plainNight:graphics.night??plainNight);
  }
  el('defaults').onclick=()=>{
    if(!embedded()){
      populate(defaults,'auto',false);
      for(const key of [...Object.keys(plainNight),'picture'])touched.add(key);
      return;
    }
    // The depthfinder keeps picture settings on their own page.
    for(const k in fields)fields[k].value=defaults[k];
    fields.poles.onchange();
  };
  el('adPreview').ontoggle=event=>{
    if(event.target.open)event.target.scrollIntoView({block:'nearest'});
  };
  function preview(){
    const day=date.value;
    const show=el('forecast');
    if(day<first||day>last||!hour.value){
      show.textContent='Choose a time from Jan 2, 2025 to Dec 30, 2028.';return;
    }
    el('dateSummary').textContent=day+'  ·  '+hour.value+' ET';
    const ms=toUTC(day+'T'+hour.value),p=tideAt(ms);
    light.value=String(skyAt(ms).index);
    if(embedded())tidePreview(el('tidePreview'),ms,p);
    const hh=t=>eastern(t).slice(-5);
    const height=n=>(n*FEET).toFixed(1)+' ft';
    const lastRain=runoff(ms);
    show.textContent=(embedded()?'':'Tide  '+height(p.level)+'  ·  '+(p.high?'Rising':'Falling')+
      '  ·  '+(p.high?'High':'Low')+' at '+hh(p.next)+'\n')+'Sunrise  '+hh(timeAtAltitude(day,true,-.833))+
      '    Sunset  '+hh(timeAtAltitude(day,false,-.833))+'\nMoon  '+Math.round(skyAt(ms).lit*100)+'% lit  ·  '+
      (lastRain>.47?'Recent rain':lastRain<.22?'Dry spell':'Scattered showers');
  }
  date.onchange=hour.onchange=preview;
  function set(ms){
    [date.value,hour.value]=eastern(ms).split('T');preview();
  }
  light.onchange=()=>set(lightTime(date.validity.valid?date.value:eastern(clock.ms).slice(0,10),Number(light.value)));
  el('now').onclick=()=>set(Date.now());
  // Guests see a live forecast. Leave the host's draft alone while the
  // fleet clock ticks, even if a handoff occurs with this panel open.
  let shown,initialTime;
  function refresh(force=false){
    if(page!=='time')return;
    const snapshot=world.notice+(world.guest?[Math.floor(clock.ms/60000),clock.rate,trip.weather.mode].join('/'):'');
    if(!force&&shown===snapshot)return;
    shown=snapshot;
    const notice=el('fleetWeather');
    notice.hidden=!world.live;notice.textContent=world.notice;
    for(const field of [weather,light,date,hour,rate,el('now')])field.disabled=world.guest;
    apply.textContent=world.guest?'Back to boat':applyLabel();
    weather.value=trip.weather.mode;weather.onchange();
    set(clock.ms);initialTime=eastern(clock.ms);rate.value=String(clock.rate);
  }
  function open(which,menu){
    page=which;fromMenu=menu;
    const [content,title]=pages[which];
    for(const [id] of Object.values(pages))el(id).hidden=id!==content;
    el('headline').textContent=which==='cooler'?el('inspectLabel').textContent:title;
    if(which==='time'){
      driftChanged=false;
      tidal.checked=drift.requested;info.textContent=driftHint;
      hold.checked=drift.hold;holdField.hidden=!tidal.checked;
      refresh(true);
      el('dateSettings').open=false;
    }else if(which==='cooler'){
      catchLog(log,trip);
    }else if(which==='quick'){
      loadChoices(trip);
      for(const k in fields)fields[k].value=trip.rig[k];
      fields.poles.onchange();
      apply.textContent='Apply';
    }else if(['dev','outfits','graphics'].includes(which))populate(trip.rig,graphics.quality,graphics.stats);
    const editable=['time','dev','quick','outfits'].includes(which);
    apply.hidden=embedded()&&!editable;
    if(which==='graphics')renderer.onchange();
    else if(!editable)apply.textContent='Back to boat';
    dialog.hidden=false;
    dialog.querySelector('.scrollPanel').scrollTop=0;
    (embedded()?el('closeRig'):apply).focus({preventScroll:true});
  }
  function close(keep=false,restart=false){
    if(keep&&apply.disabled)return;
    const picture=page==='graphics',fresh=retry||priority.value!==graphics.quality;
    const night=nightPicks(),stats=el('showStats').checked,chest=el('bodycam').checked;
    if(picture&&!keep&&fresh){delete night.glow;delete night.air}
    const retune=picture&&(Object.keys(night).length>0||stats!==graphics.stats||chest!==bodycam.on);
    // Back keeps what can change on the water. A restart left unconfirmed is
    // dropped, along with the night settings its quality would have brought.
    if(picture&&!keep){
      setPicture();
      saveNight(night);saveData(stats);saveBodycam(chest);
      graphics.stats=stats;bodycam.on=chest;
      if(graphics.night)Object.assign(graphics.night,night);
    }
    if(keep&&page==='time'&&!world.guest){
      if(!date.validity.valid||!hour.validity.valid){
        el('dateSettings').open=true;date.reportValidity();hour.reportValidity();return;
      }
      const local=date.value+'T'+hour.value;
      world.change({ms:local===initialTime?undefined:toUTC(local),rate:Number(rate.value),mode:weather.value});
    }else if(keep&&page==='quick'){
      applyChoices(trip);
      for(const k in fields)trip.rig[k]=fields[k].value;
    }else if(keep&&(page==='dev'||picture||page==='outfits'&&pendingCrew)){
      // Both restart paths navigate before normal Apply can reach configure().
      // Without storage a restart would forget the quality. Apply it here.
      const moved=priority.value!==graphics.quality,again=relook();
      const saved=again&&saveQuality(priority.value);
      if(page!=='outfits'){saveNight(night,fresh);saveData(stats);saveBodycam(chest)}
      // Leaving the page packs this tackle for a trip that can be resumed.
      for(const k in fields)trip.rig[k]=fields[k].value;
      if(touched.has('picture'))savePicture(reel.value);
      if(pendingRenderer||pendingCrew||saved||again&&!moved){
        const target=new URL(location.href);
        if(touched.has('picture'))target.searchParams.delete('picture');
        if(again)saveLooks(target,Object.fromEntries(Object.entries(rows).map(([id,{box}])=>[id,box.checked])));
        if(pendingRenderer)target.searchParams.set('renderer',rendererNames[pendingRenderer]);
        if(pendingCrew)outfits.write(target.searchParams);
        if(target.href===location.href)location.reload();
        else location.replace(target.href);
        return;
      }
      graphics.quality=priority.value;graphics.stats=stats;bodycam.on=chest;setPicture();
      if(graphics.night)Object.assign(graphics.night,nightNow());
    }
    if(keep&&page==='time'){
      if(driftChanged)drift.remember(tidal.checked?'on':'');
      drift.setEnabled(driftChanged?tidal.checked:drift.requested,hold.checked);
    }
    request++;apply.disabled=false;
    dialog.hidden=true;
    onClose(!keep&&fromMenu,restart,retune||keep&&['dev','quick','graphics'].includes(page)?page:null);
  }
  apply.onclick=()=>close(true);
  el('restart').onclick=()=>close(true,true);
  el('closeRig').onclick=()=>close();
  return {open,close,refresh};
}
