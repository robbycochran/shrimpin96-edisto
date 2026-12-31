// Loaded independently so a missing game module can be reported here
// and a missing journal can never prevent a launch.
import {
  playHistory,observePlay,events,isIssue,faultSite,historySlots,
  statusOf,duration,line,summaryOf,rendererContext,playMode,
} from './journal.js';
import {services,onServices} from './fleet/services.js';
import {saveFile} from './platform.js';

const SHARE_PLAY_KEY='shrimpin96.share-play.v1';
const TIMELINE_PAGE_SIZE=12;
const ISSUE_REPORT_BUDGET=3;

const $=id=>document.getElementById(id);
const plural=(n,unit)=>n+' '+unit+(n===1?'':'s');

function tag(name,text){
  const node=document.createElement(name);
  node.textContent=text;
  return node;
}

function downloadRun(run){
  saveFile(
    new Blob([JSON.stringify(run,null,2)],{type:'application/json'}),
    'shrimpin96-'+run.build+'-'+run.start+'.json',
  );
}

// ---------------------------------------------------------------------------
// Pure session formatting helpers
// ---------------------------------------------------------------------------

export function formatActivitySummary(run,fallbackMembership){
  const mode=run.scene.fleet??fallbackMembership;
  return [
    playMode(mode,run.log),
    plural(run.hauls,'haul'),
    plural(run.cans,'snack'),
    plural(run.jumps,'jump'),
    plural(run.impacts,'impact'),
    run.sales?'$'+run.sales+' sold':'',
  ].filter(Boolean).join(' · ');
}

export function formatMeasureRows(run,formatTime=ms=>new Date(ms).toLocaleTimeString()){
  return [
    ['Screen at launch',run.screen||'—'],
    ['First frame',run.startup?run.startup+' ms':'—'],
    ['Frames sampled',run.frames],
    ['95th percentile',run.frames?run.p95+(run.p95===250?'+':'')+' ms':'—'],
    ['Longest frame',run.peak?run.peak+' ms':'—'],
    ['Frames over 35 ms',run.slow],
    ['Stalls of 250 ms or more',run.stalls],
    ['Graphics restores',run.recoveries+' / '+run.losses],
    ['Last update',formatTime(run.last)],
  ];
}

// ---------------------------------------------------------------------------
// History panel & optional play-reporting setup
// ---------------------------------------------------------------------------

export function setupHistory(boot){
  let storage,channel;
  const rendererParam=new URLSearchParams(location.search).get('renderer');
  // The independent history module can load before the player adapter.
  const requestedRenderer=()=>
    rendererParam==='webgpu'?'g':rendererParam==='webgl2'?'f':document.documentElement.dataset.autoFirst;

  try{storage=window.localStorage}catch{}
  const history=playHistory({
    storage,
    onEvent(item){
      channel?.note(item);
      // The cover counts the first net and the first jump of a visit.
      const step={cast:'net',jump:'jump'}[item[1]];
      if(step)window.frameElement?.dispatchEvent(new CustomEvent('tripstep',{detail:step,bubbles:true}));
    },
    start:Math.round(performance.timeOrigin)||Date.now(),
    build:document.querySelector('meta[name=build]')?.content,
    screen:innerWidth+'×'+innerHeight,
  });

  if(services.reporting&&history.current.build!=='local'){
    boot.mission=(run,again,hp)=>channel?.mission(run,again,hp);
    boot.missionCode=()=>channel?.code;
    // Keep the history panel and launch recovery usable if network code fails
    // to load. Sharing preference is independent of local session retention.
    const control=$('reportPlay');
    const budget={remaining:ISSUE_REPORT_BUDGET};
    let revision=0;
    const optedIn=()=>{
      try{return !!storage&&storage.getItem(SHARE_PLAY_KEY)!=='off'}catch{return false}
    };
    function applySharing(enabled,initial=false){
      control.checked=enabled;
      const version=++revision;
      channel?.stop();
      channel=null;
      if(!enabled||!services.reporting)return;
      if(!initial){
        history.split();
        rendererContext(history.current.scene,document.documentElement.dataset.renderer,requestedRenderer());
      }
      import('./fleet/reporting.js').then(({reporting})=>{
        if(version!==revision||!control.checked)return;
        channel=reporting(history,{
          budget,
          form:matchMedia('(pointer:coarse)').matches?'touch':'desktop',
          allowed:()=>services.reporting&&control.checked&&optedIn(),
        });
      }).catch(()=>{});
    }
    control.onchange=()=>{
      const enabled=control.checked;
      try{storage.setItem(SHARE_PLAY_KEY,enabled?'on':'off')}catch{}
      applySharing(enabled&&optedIn());
    };
    window.addEventListener('storage',e=>{
      if(e.storageArea===storage&&(e.key===SHARE_PLAY_KEY||e.key===null)&&control.checked!==optedIn()){
        applySharing(optedIn());
      }
    });
    applySharing(optedIn(),true);
    $('reportControl').hidden=false;
    // A solo trip sends nothing.
    onServices(()=>{
      $('reportControl').hidden=!services.reporting;
      applySharing(optedIn(),true);
    });
  }

  const dialog=$('historyPanel');
  const select=$('sessionPick');
  const filter=$('issuesOnly');
  const save=$('saveHistory');
  const badge=$('historyBadge');
  const incident=$('lastIncident');
  const hint=$('logPrivacy');
  const more=$('moreEvents');
  const timeline=$('logTimeline');

  let selected,rows=[],issuesOnly=false,shown=0,membership;

  function record(type,value,time,api){
    if(type==='fleet'&&value!=='away')membership=value;
    rendererContext(history.current.scene,api,requestedRenderer());
    if(type==='error')value=faultSite(value.error,location.origin,value.filename,value.lineno,value.colno);
    else if(isIssue(type)&&type!=='lost')value=faultSite(value,location.origin);

    const prevLatest=history.current.latest;
    history.event(type,value,time);
    if(history.current.latest!==prevLatest||type==='restored'){
      updateBadge();
      if(dialog.open&&selected===history.current)showSession();
    }else if(type==='fleet'&&dialog.open&&selected===history.current){
      showActivity(selected);
    }
  }

  function updateBadge(){
    const issueCount=history.list().filter(session=>session.issues>0).length;
    badge.textContent=issueCount?plural(issueCount,'report'):history.persistent?'On device':'This tab';
    badge.toggleAttribute('data-issue',!!issueCount);
  }

  function showMore(){
    const entries=selected.log;
    const end=Math.min(shown+TIMELINE_PAGE_SIZE,entries.length);
    for(;shown<end;shown++){
      const [t,kind,value]=entries[entries.length-1-shown];
      const row=tag('li','');
      const label=tag('div','');
      row.toggleAttribute('data-fault',isIssue(kind));
      label.append(tag('span',events[kind]));
      if(value)label.append(' · '+value);
      row.append(tag('time',duration(t)),label);
      timeline.append(row);
    }
    more.hidden=shown===entries.length;
    more.textContent='Show earlier events ('+(entries.length-shown)+')';
    $('earlierEvents').hidden=!more.hidden||!selected.dropped;
    $('earlierEvents').textContent=plural(selected.dropped,'earlier event')+' omitted.';
  }

  function renderPaceGraph(trace){
    const pace=$('logPace');
    const note=$('logPaceNote');
    pace.replaceChildren();
    pace.hidden=note.hidden=!trace.length;
    if(!trace.length)return;

    let minFps=Infinity,maxFps=0;
    for(const {fps} of trace){
      const bar=document.createElement('i');
      bar.style.height=Math.max(3,Math.min(100,fps/60*100))+'%';
      bar.style.background=fps>=50?'var(--reef)':fps>=30?'var(--mustard)':'#ff916e';
      pace.append(bar);
      minFps=Math.min(minFps,fps);
      maxFps=Math.max(maxFps,fps);
    }
    const range=minFps===maxFps?minFps:minFps+'–'+maxFps;
    note.textContent=range+' fps · '+plural(trace.length,'second')+' shown · 60 fps scale';
  }

  function showActivity(run){
    $('logActivity').textContent=formatActivitySummary(run,run===history.current?membership:undefined);
  }

  function showSession(){
    selected=rows[select.selectedIndex];
    select.disabled=$('logContent').hidden=!selected;
    $('noReports').hidden=!!selected;
    if(!selected)return;

    const run=selected;
    $('sessionState').textContent=statusOf(run,run===history.current);
    $('sessionBuild').textContent=run.build==='local'?'Local build':'Build '+run.build;
    $('logTime').textContent=duration(run.duration);
    $('logCatch').textContent=run.shrimp;
    $('logSpeed').textContent=run.top+' kt';
    showActivity(run);

    incident.hidden=!run.latest;
    if(run.latest){
      const resolved=run.latest[1]==='lost'&&run.recoveries>=run.losses;
      incident.textContent=plural(run.issues,'issue')+' · '+line(run.latest)+(resolved?' · Restored':'');
    }
    renderPaceGraph(run.trace);

    const measures=$('logMeasures');
    measures.replaceChildren();
    for(const [title,value] of formatMeasureRows(run)){
      measures.append(tag('dt',title),tag('dd',value));
    }

    timeline.replaceChildren();
    shown=0;
    showMore();

    const canReport=!!boot.attach&&$('loading').hidden;
    $('reportSession').hidden=!canReport;
    if($('sessionState').textContent==='No closing event'){
      hint.textContent='The browser stopped reporting. This can happen when a tab closes unexpectedly.';
    }else{
      hint.textContent=canReport?'Review the summary in Feedback before sharing.':'Save a report on this device.';
    }
  }

  function refresh(){
    rows=history.list().filter(run=>!issuesOnly||run.issues>0);
    select.replaceChildren();
    for(const run of rows){
      const date=new Date(run.start);
      const day=run===history.current?'Current':date.toLocaleDateString(undefined,{month:'short',day:'numeric'});
      select.append(new Option(day+' · '+date.toLocaleTimeString(undefined,{hour12:false})));
    }
    if(!rows.length)select.append(new Option('No issues'));

    filter.setAttribute('aria-pressed',String(issuesOnly));
    save.checked=history.enabled&&history.writable;
    save.disabled=!history.writable;
    const retentionNote=history.persistent
      ?'Last '+historySlots+' sessions on this device. '
      :history.enabled
        ?'Storage unavailable. This tab only. '
        :'History off. This tab only. ';
    $('storageNote').textContent=retentionNote+
      'No audio, names or coordinates recorded.'+(services.reporting?'':' Nothing is sent automatically.');
    updateBadge();
    showSession();
  }

  function open(){
    issuesOnly=false;
    $('logMetrics').open=false;
    refresh();
    dialog.showModal();
    dialog.scrollTop=0;
  }

  $('openHistory').onclick=$('startHistory').onclick=open;
  $('devMenu').addEventListener('click',updateBadge);
  $('closeHistory').onclick=()=>dialog.close();
  filter.onclick=()=>{
    issuesOnly=!issuesOnly;
    refresh();
  };
  select.onchange=showSession;
  more.onclick=showMore;
  $('saveSession').onclick=()=>{
    try{downloadRun(selected)}catch{hint.textContent='Couldn’t save the file in this browser.'}
  };
  $('reportSession').onclick=()=>{
    if(boot.attach(summaryOf(selected)))dialog.close();
    else hint.textContent='Your draft is still there. Shorten it or save the JSON report.';
  };
  save.onchange=()=>{
    if(save.checked||confirm('Stop saving sessions and clear play history on this device?')){
      history.retain(save.checked);
    }
    refresh();
  };
  $('clearHistory').onclick=()=>{
    if(!confirm('Clear saved sessions and restart this log? Your game and settings will stay the same.'))return;
    history.forget();
    issuesOnly=false;
    refresh();
    dialog.scrollTop=0;
  };
  window.addEventListener('storage',e=>{
    if(e.storageArea===storage&&history.changed(e.key,e.newValue)){
      if(dialog.open)refresh();
      else updateBadge();
    }
  });
  $('startHistory').hidden=$('openHistory').hidden=false;
  return {record,observer:observePlay(history,()=>membership)};
}
