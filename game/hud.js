import {notices} from './messages.js';
import {limit,netCount,patrolContact} from './missions/patrol.js';
import {cameraWord} from './helm-labels.js';
import {minimapSites} from './site-chart.js';
import {chartBase,dialReach} from './chart-base.js';
import {idleReach,inMarina} from './channel.js';
import {jumpMark} from './jumps.js';
import {aids} from './traffic.js';
import {radar} from './squall-radar.js';
import {drawSpout} from './weather.js';
import {clamp} from './math.js';
import {TARGET_WIDTH} from './fishing/shrimp.js';
import {makeLocality} from './locality.js';
import {KNOTS,boostTop,groundSpeed} from './drive.js';
import {slackKnots} from './boat-drift.js';
import {isCall} from './missions/distress.js';
import {waypointMark,waypointRadius} from './bearing.js';

export function distressMark(g,x,y,r,assigned){
  g.save();g.translate(x,y);g.scale(r,r);
  g.beginPath();g.arc(0,0,1.45,0,Math.PI*2);
  g.fillStyle='#fe493b52';g.fill();
  g.beginPath();g.arc(0,0,1,0,Math.PI*2);
  g.fillStyle=assigned?'#b9551d':'#db362c';g.fill();
  g.lineWidth=.17;g.strokeStyle='#fff6d9';g.stroke();
  g.fillStyle='#fff6d9';g.fillRect(-.61,-.16,1.22,.32);g.fillRect(-.16,-.61,.32,1.22);
  g.restore();
}

export const el=id=>document.getElementById(id);
export function setHidden(node,hidden){
  if(node.hidden!==hidden)node.hidden=hidden;
}
export function setText(node,text){
  if(node.textContent!==text)node.textContent=text;
}

export function currentLabel(p,compact=false){
  if(!p)return compact?'No flow data':'No current data';
  if(p.knots<slackKnots)return compact?'Slack':'Near slack';
  const phase=p.phase==='ebb'?'Ebb':'Flood';
  const bearing=Math.round(p.bearing)%360;
  const speed=p.knots.toFixed(1)+' kt';
  return compact?phase+' '+speed+' '+String(bearing).padStart(3,'0')+'°':
    phase+' · '+speed+' · '+bearing+'°';
}

// The compact gauge can say Hold. Keep speed available to screen readers.
export function updateCurrentMeter(meter,boat,enabled,fishing,missionReady=false){
  meter.hidden=!enabled;
  if(!enabled)return '';
  // The outing pins a mission start until throttle, or through a net throw.
  // Water still flows past the stationary hull.
  const speed=missionReady?'0.0':(groundSpeed(boat)*KNOTS).toFixed(1);
  const hold=fishing&&boat.setScale<.01;
  const current=currentLabel(boat.tidal,true);
  const text=current+'\nSOG '+speed+' kt'+(hold?' · Hold':'');
  setText(meter,text);
  const description=currentLabel(boat.tidal)+', '+speed+' knots over ground'+(hold?', Hold':'');
  if(meter.ariaLabel!==description)meter.ariaLabel=description;
  return ', '+description;
}

const gold='#ffc26b';
function point(a,r) {
  const t=(a*266-133)*Math.PI/180;
  return [90+Math.sin(t)*r,90-Math.cos(t)*r];
}
// Layout owns which instruments are visible. Keep the latest value while
// hidden and draw it when the box returns, even if the game is paused.
function paintInstrument(node,paint){
  let visible=typeof ResizeObserver==='undefined',latest,painted;
  function update(value){
    latest=value;
    if(!visible||value===painted)return;
    paint(value);
    painted=value;
  }
  if(!visible)new ResizeObserver(([{contentRect}])=>{
    visible=contentRect.width>0&&contentRect.height>0;
    if(visible&&latest!==undefined)update(latest);
  }).observe(node);
  return update;
}
function scale(){
  const arc=(r,a,b)=>'M'+point(a,r)+' A'+r+','+r+' 0 '+((b-a)*266>180?1:0)+' 1 '+point(b,r);
  let svg='<g fill="none" stroke="white">';
  svg+='<path opacity=".35" stroke-width="3" d="'+arc(86,0,1)+'"/>';
  for(let i=0;i<=48;i++){
    svg+='<path stroke-width="'+(i%6?1.34:2.25)+'" opacity="'+(i%6?.71:1)+'" d="M'+point(i/48,81)+'L'+point(i/48,i%6?74:68)+'"/>';
  }
  svg+='<path id="reading" stroke="'+gold+'" stroke-width="4" stroke-linecap="round"/><path id="needle" stroke="'+gold+'" stroke-width="4"/></g>';
  const face=el('scale');
  face.innerHTML=svg;
  const reading=el('reading'),needle=el('needle');
  return paintInstrument(face,fraction=>{
    reading.setAttribute('d',arc(86,0,Math.max(.0001,fraction)));
    needle.setAttribute('d','M'+point(fraction,87)+'L'+point(fraction,64));
  });
}
const cardinals=['N','NE','E','SE','S','SW','W','NW'];
const cardinal=i=>cardinals[(i%8+8)%8];
function tape(ctx,heading){
  ctx.clearRect(0,0,800,86);
  ctx.textAlign='center';ctx.fillStyle='#fff';
  for(let i=Math.floor(heading/5)-11;i<=Math.ceil(heading/5)+11;i++){
    const x=Math.round(400+(i*5-heading)*8.25);
    if(i%9===0){
      ctx.font='bold 29px "Avenir Next",Arial';ctx.fillText(cardinal(i/9),x,36);
    }
    ctx.globalAlpha=i%3?.63:.93;
    ctx.fillRect(x-1,i%3?63:52,i%3?2:3,i%3?11:22);
    ctx.globalAlpha=1;
  }
}
function makeChart(basin,traffic,cellBottom){
  const atlas=chartBase(basin,cellBottom);
  const m=el('map').getContext('2d'),heading=el('mapHeading');
  const history=[],markerHalf=56;
  let fullMarker,compactMarker;
  function bakeMarker(compact){
    if(typeof document==='undefined'||typeof m.createPattern!=='function')return null;
    const c=document.createElement('canvas');
    c.width=c.height=markerHalf*2;
    const g=c.getContext('2d');
    if(!g||g===m)return null;
    g.translate(markerHalf,markerHalf);
    if(compact)g.scale(.72,.72);
    g.shadowBlur=13;g.shadowColor='#061a22';
    g.fillStyle='#f14440';g.lineWidth=5;g.lineJoin='round';g.strokeStyle='white';
    g.beginPath();g.moveTo(0,-30);g.lineTo(20,22);g.lineTo(0,13);g.lineTo(-20,22);g.closePath();
    g.fill();g.stroke();
    return m.createPattern(c,'no-repeat')||null;
  }
  function draw(b,trip,time,route,waypoint,mapHeight){
    const direction=cardinal(Math.round(b.yaw*4/Math.PI));
    setText(heading,direction);
    // Rotate all world geometry about the hull, independently of camera
    // orbit, reverse gear and drift. Keep text upright at its rotated fix.
    function label(text,x,y,dx,dy){
      m.save();m.translate(x,y);m.rotate(b.yaw);m.fillText(text,dx,dy);m.restore();
    }
    m.clearRect(0,0,440,440);
    m.save();m.translate(220,220);
    m.save();m.rotate(-b.yaw);
    const scale=trip.active?4.75:.45;
    atlas(m,b.x,b.z,scale,trip.flow.level);
    const cell=trip.weather.cell;
    if(cell&&!trip.active)radar(m,cell,(cell.x-b.x)*scale,(cell.z-b.z)*scale,scale,true);
    m.lineWidth=1.4;m.strokeStyle='#9dced34b';m.beginPath();
    const steps=Math.ceil(dialReach/(80*scale));
    for(let i=-steps;i<=steps;i++){
      const x=(i*80-b.x%80)*scale,z=(i*80-b.z%80)*scale;
      m.moveTo(x,-dialReach);m.lineTo(x,dialReach);m.moveTo(-dialReach,z);m.lineTo(dialReach,z);
    }
    m.stroke();
    for(const r of [107,205]){m.beginPath();m.arc(0,0,r,0,Math.PI*2);m.stroke()}
    if(!trip.active){
      m.setLineDash([10,6]);
      m.strokeStyle='#fb719c';m.lineWidth=5;m.beginPath();
      for(const [x,z] of idleReach)m.lineTo((x-b.x)*scale,(z-b.z)*scale);
      m.stroke();
      m.setLineDash([]);minimapSites(m,b,scale);
      if(route.length){
        m.strokeStyle='#a4ff9b';m.lineWidth=5;m.beginPath();m.moveTo(0,0);
        for(const p of route)m.lineTo((p.x-b.x)*scale,(p.z-b.z)*scale);
        m.stroke();
      }
    }
    const moved=history.length?Math.hypot(history.at(-1).x-b.x,history.at(-1).z-b.z):0;
    if(moved>120)history.length=0;
    if(!history.length||moved>4.5)history.push({x:b.x,z:b.z});
    if(history.length>100)history.shift();
    m.strokeStyle='#f9f3d8ca';m.lineWidth=3;m.setLineDash([6,7]);m.beginPath();
    history.forEach(pt=>m.lineTo((pt.x-b.x)*scale,(pt.z-b.z)*scale));m.stroke();
    m.setLineDash([]);
    if(trip.active && trip.rig.nav==='plotter'){
      // A feathering plume leads away from each patty with the tidal flow.
      for(const p of trip.poles){
        if(p.dropped===null)continue;
        const x=(p.bait.x-b.x)*scale,y=(p.bait.z-b.z)*scale;
        const plume=trip.plume(p,time);
        const dx=plume.x*scale,dy=plume.z*scale;
        if(Math.hypot(dx,dy)<.01)continue;
        const fade=m.createLinearGradient(x,y,x+dx,y+dy);
        fade.addColorStop(0,'#afff9deb');fade.addColorStop(1,'#49ffc400');
        m.fillStyle=fade;m.beginPath();m.moveTo(x,y);
        m.lineTo(x+dx-dy*.34,y+dy+dx*.34);m.lineTo(x+dx+dy*.34,y+dy-dx*.34);
        m.closePath();m.fill();
        m.fillStyle='#e3ffca';m.beginPath();m.arc(x,y,4,0,Math.PI*2);m.fill();
      }
    }
    if(trip.lines)for(const line of trip.lines.live.values()){
      if(line===trip.borrowed)continue;
      for(const p of line.poles){
        const x=(p.x-b.x)*scale,z=(p.z-b.z)*scale;
        if(x*x+z*z>dialReach**2)continue;
        m.fillStyle='#5ce4db';m.strokeStyle='#142b40';m.lineWidth=2;
        m.fillRect(x-4,z-4,8,8);m.strokeRect(x-4,z-4,8,8);
      }
    }
    for(const p of trip.poles){
      m.fillStyle=p.dropped!==null?'#8de8ce':gold;
      m.strokeStyle='#18313c';m.lineWidth=2;
      const px=(p.x-b.x)*scale,pz=(p.z-b.z)*scale;
      m.beginPath();m.arc(px,pz,trip.active?8:4,0,Math.PI*2);m.fill();m.stroke();
      if(trip.active){
        m.fillStyle='#fff8d7';m.font='bold 20px Arial';label(p.number,px,pz,10,6);
      }
    }
    for(const a of aids){
      const x=(a.x-b.x)*scale,y=(a.z-b.z)*scale;
      if(x*x+y*y>dialReach**2)continue;
      m.fillStyle=a.red?'#ff563c':'#40dd9a';
      if(a.buoy){m.beginPath();m.arc(x,y,7,0,Math.PI*2);m.fill()}
      else m.fillRect(x-5,y-5,10,10);
      if(a.label==='B5'&&!trip.active){
        m.fillStyle='#ffdf91';m.font='bold 25px Arial';label('B5',x,y,-34,-8);
      }
    }
    for(const v of traffic.fleet){
      m.save();m.translate((v.x-b.x)*scale,(v.z-b.z)*scale);m.rotate(v.yaw);
      m.fillStyle=v.call?'#baf1a6':v.pad?'#ef9758':'white';
      m.beginPath();m.moveTo(0,-12);m.lineTo(-7,8);m.lineTo(7,8);m.closePath();m.fill();
      m.restore();
    }
    for(const p of traffic.ramps)jumpMark(m,(p.x-b.x)*scale,(p.z-b.z)*scale,p.yaw,1.85);
    // The sounder crops the square chart above and below the boat. Limit
    // only the projection on that axis, preserving bearing and side range.
    const halfHeight=Math.min(220,mapHeight/2);
    const sin=Math.sin(b.yaw),cos=Math.cos(b.yaw);
    function cue(x,z,range,padding){
      if(!x&&!z){x=sin;z=-cos}
      const vertical=Math.abs(z*cos-x*sin);
      const k=Math.min(range/Math.hypot(x,z),(halfHeight-padding)/vertical);
      return [x*k,z*k];
    }
    const vortex=trip.weather.vortex;
    if(vortex&&!trip.active&&Math.hypot(vortex.x-b.x,vortex.z-b.z)<1850){
      const x=(vortex.x-b.x)*scale,y=(vortex.z-b.z)*scale;
      drawSpout(m,...cue(x,y,Math.min(153,Math.hypot(x,y)),23),17,vortex.power);
    }
    for(const v of traffic.peers.values()){
      let dx=(v.x-b.x)*scale,dz=(v.z-b.z)*scale;
      const near=Math.hypot(dx,dz);
      if(isCall(v)){
        distressMark(m,...cue(dx,dz,clamp(near,58,183),34),21,v.target.signal.other);
        continue;
      }
      if(near>0&&near<38){dx*=38/near;dz*=38/near}
      if(Math.hypot(dx,dz)>220)continue;
      m.beginPath();m.arc(dx,dz,10,0,Math.PI*2);
      m.fillStyle='#55ffff';m.fill();m.strokeStyle='#082638';m.lineWidth=3;m.stroke();
    }
    const patrol=patrolContact(traffic);
    if(patrol?.active){
      const [x,y]=cue(patrol.x-b.x,patrol.z-b.z,clamp(scale*patrol.range,52,184),25);
      m.beginPath();m.arc(x,y,19,0,Math.PI*2);
      const owner=patrol.station?.owner;
      m.fillStyle=owner?'#ad490b':'#126bff';m.fill();m.strokeStyle=owner?'#ffdeb0':'#daedff';m.lineWidth=5;m.stroke();
      m.fillStyle='#fff';m.font=owner?'900 12px Arial':'900 15px Arial';m.textAlign='center';
      label(owner?owner.toUpperCase():'DNR',x,y,0,owner?4:5);
    }
    // Reserve 30 px for the ring at the edge, even on the short face.
    const multiple=Array.isArray(waypoint);
    const count=multiple?waypoint.length:waypoint?1:0;
    for(let i=0;i<count;i++){
      const p=multiple?waypoint[i]:waypoint;
      const x=(p.x-b.x)*scale,z=(p.z-b.z)*scale;
      waypointMark(m,...cue(x,z,waypointRadius(Math.hypot(x,z)),30),multiple?16:19);
    }
    m.restore();
    if(trip.active){if(compactMarker===undefined)compactMarker=bakeMarker(true)}
    else if(fullMarker===undefined)fullMarker=bakeMarker(false);
    const icon=trip.active?compactMarker:fullMarker;
    if(icon){
      m.translate(-markerHalf,-markerHalf);
      m.fillStyle=icon;m.fillRect(0,0,markerHalf*2,markerHalf*2);
    }else{
      if(trip.active)m.scale(.72,.72);
      m.shadowBlur=13;m.shadowColor='#061a22';
      m.fillStyle='#f14440';m.lineWidth=5;m.lineJoin='round';m.strokeStyle='white';
      m.beginPath();m.moveTo(0,-30);m.lineTo(20,22);m.lineTo(0,13);m.lineTo(-20,22);m.closePath();
      m.fill();m.stroke();
    }
    m.restore();
  }
  return {draw,reset(){history.length=0}};
}
// Keep the original buttons and their handlers. The short messages flow
// below the active control. Captions follow recorded speech, including
// the spotter on the ramp where the entire driving HUD is hidden.
export function mountNotices(){
  const caption=el('callCaption'),home=caption.parentNode;
  const stack=document.createElement('div');
  stack.id='helmMessages';
  el('hud').append(stack);
  stack.append(el('aidCard'),el('pilotStatus'),el('toast'));
  return (name,words)=>{
    // The deckhand and a boarding officer can speak with the helm hidden.
    const deck=name==='Deckhand'||name==='Marine Patrol'&&
      ['liveChart','detained'].some(state=>el('game').classList.contains(state));
    const target=!deck&&el('ramp').hidden?stack:home;
    caption.classList.toggle('onDeck',deck);
    if(caption.parentNode!==target)target.append(caption);
    el('callFrom').textContent=name;
    el('callWords').textContent=words;
  };
}

// The only status line at the helm. Grounding, damage, the idle zone and
// a chase hold a condition here. Everything else posts and expires.
export const helmMessages=notices(message=>{
  const banner=el('toast');
  banner.toggleAttribute('data-standing',!!message?.standing);
  if(message){
    // Announce a chase once. The gap changes several times a second.
    banner.ariaLive=message.kind==='chase'&&banner.dataset.kind==='chase'?'off':'polite';
    banner.dataset.kind=message.kind;
    banner.replaceChildren(message.value);
    banner.classList.add('visible');
  }else{
    delete banner.dataset.kind;
    banner.classList.remove('visible');
    banner.replaceChildren();
  }
});
export const toast=helmMessages.post;
export function supperToast({paid,left,first}){
  const ticket=document.createElement('span'),line=document.createElement('b');
  ticket.className='scaleTicket';
  line.textContent='B&B Seafood · $'+paid+' paid';
  const words=first?'We’re six short for supper. You going back out?':
    left?'Much obliged. Just '+left+' short for supper.':'Well, there’s supper. Knew you’d come back.';
  ticket.append(line,' ',words);
  toast(ticket,'result',5600);
}
export function makeHud(basin,traffic,cellBottom){
  const updateScale=scale(),chart=makeChart(basin,traffic,cellBottom);
  const place=makeLocality(aids),here=el('here'),title=el('areaName'),near=el('nearName'),locationNode=el('location');
  const meter=el('meter'),needle=meter.firstElementChild,line=el('line');
  const guideNode=el('guide'),netNode=el('net'),verbNode=el('verb'),soakNode=el('soak'),plantNode=el('plant'),intelNode=el('intel');
  const conditionsNode=el('conditions'),spreadNode=el('spread'),countNode=el('count'),marksNode=el('marks'),speedNode=el('speed'),hudNode=el('hud');
  meter.style.setProperty('--target',TARGET_WIDTH*100+'%');
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  const compass=el('tape'),ctx=compass.getContext('2d'),gear=el('gear');
  const updateTape=paintInstrument(compass,yaw=>tape(ctx,yaw*180/Math.PI));
  let flash,last=-1,previous='',lastHeight;
  // The film's boat can still be speeding through the marina when a trip starts
  // elsewhere. Its line would take the place of the trip's first message.
  const reset=()=>{chart.reset();helmMessages.hold('zone')};
  return {here:place.here,reset,update(b,time,yaw,trip,route,waypoint,mapHeight=440){
    const refresh=time-last>=1/30||mapHeight!==lastHeight;
    if(!refresh&&!trip.active)return;
    if(trip.active){
      const g=trip.guidance(b,time);
      const ordinary=netCount(trip.creel),limitNear=ordinary>=limit.shrimp-28;
      const cue=limitNear&&trip.phase==='idle'&&g.action==='Drop bait'&&!g.retry?
        ordinary+'/'+limit.shrimp+' shrimp':g.label;
      setText(guideNode,cue);
      setHidden(netNode,!g.action);
      if(verbNode.textContent!==g.action){
        cameraWord(verbNode,g.action);
        line.classList.toggle('sinking',g.action==='Haul early');
      }
      setHidden(meter,!g.meter);
      setHidden(soakNode,!!g.meter||!g.progress);
      if(g.meter)needle.style.transform='translateX('+g.meter.position*100+'%)';
      else soakNode.style.transform='scaleX('+g.progress+')';
      const state=g.retry?'retry':g.meter?.green?'hit':g.meter?'aim':g.action==='Drop bait'?'bait':'';
      if(line.dataset.state!==state)line.dataset.state=state;
      setHidden(plantNode,!!trip.contest||!!trip.borrowed||trip.phase!=='idle'||trip.poles.length>=10);
      setHidden(intelNode,trip.phase!=='idle'||!!g.meter);
      if(!refresh)return;
      const f=trip.flow;
      const tide=Math.abs(f.tide)<.075?'Slack':f.tide>0?'Ebb':'Flood';
      const extra=trip.rig.nav==='sounder'?f.depth.toFixed(1)+' m':f.clarity>.59?'Clear':'Murky';
      const status=trip.borrowed?'#'+trip.borrowed.seat+' '+trip.borrowed.name+' · Shared line':tide+' · '+Math.round(2+f.wind*11)+' kt wind · '+extra;
      if(conditionsNode.textContent!==status)conditionsNode.textContent=status;
      const quality=(trip.borrowed?'#'+trip.borrowed.seat+' · ':'')+'Pole '+g.pole.number;
      if(spreadNode.textContent!==quality)spreadNode.textContent=quality;
      const count=trip.total+' / '+trip.capacity;
      if(countNode.textContent!==count)countNode.textContent=count;
      if(marksNode.childElementCount!==trip.poles.length)
        marksNode.replaceChildren(...trip.poles.map(()=>document.createElement('i')));
      trip.poles.forEach((p,i)=>{
        const mark=(p.dropped!==null?'baited ':p.casts?'fished ':'')+(p===g.pole?'current':'');
        if(marksNode.children[i].className!==mark)marksNode.children[i].className=mark;
      });
    }
    last=time;
    lastHeight=mapHeight;
    chart.draw(b,trip,time,route,waypoint,mapHeight);
    updateTape(yaw);
    const v=Math.abs(b.speed);
    hudNode.classList.toggle('underway',v>2);
    if(traffic.idleWatch?.pass||!inMarina(b.x,b.z))helmMessages.hold('zone');
    else if(v*KNOTS>4)helmMessages.hold('zone','slow','Idle zone · Slow down');
    else helmMessages.hold('zone','idle','Idle zone');
    speedNode.classList.toggle('easeOff',!!traffic.idleWatch?.warning);
    updateScale(clamp(v/(b.top+(boostTop(b.top)-b.top)*clamp(b.boost))));
    const speed=String(Math.round(v*KNOTS));
    if(previous!==speed)speedNode.textContent=previous=speed;
    const letter=v<.15?'N':b.speed<0?'R':'F';
    setText(gear,letter);
    const {name,detail,color,entered}=place.update(b.x,b.z,time);
    if(title.textContent!==name||near.textContent!==detail||near.dataset.color!==color){
      title.textContent=name;
      near.textContent=detail;
      near.dataset.color=color;
      here.hidden=!name&&!detail;
      locationNode.textContent=name||detail||'Unnamed water';
    }
    if(entered&&!still.matches){
      flash?.cancel();
      flash=here.animate([
        {background:'#ffda38',color:'#071d2a',offset:0},
        {background:'#ffda38',color:'#071d2a',offset:.44},
        {background:'#062333de',color:'#fff6d6'}
      ],{duration:1800,easing:'ease-out'});
    }
  }};
}
