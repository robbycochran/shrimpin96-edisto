import {enterPlot,leavePlot} from './panel.js';
import {crossing} from './missions/passage.js';
import {echogram,sounding} from './echo.js';
import {fishingBerth} from './fleet/lines.js';
import {chartSites,showWrecks,basinExcursion} from './site-chart.js';
import {excursions,wrecks,wreckApproach} from './sites.js';
import {groins,oceanFront} from './strand.js';
import {waterfrontShade} from './shore/quays.js';
import {plotter} from './plotter.js';
import {atMarina,walkways} from './shore/marina.js';
import {atOak,landingPier} from './shore/live-oak.js';
import {atPoint,jetties} from './shore/point.js';
import {grounds,destinations,places,alongside} from './pilot.js';
import {jumps,jumpMark} from './jumps.js';
import {crabRun} from './fishing/pots.js';
import {clamp} from './math.js';
import {SIZE} from './shore-grid.js';
import {locationOf,placeName,docks} from './basin.js';
import {UNIT,worldLine,tracks,idleReach,landmarks} from './channel.js';
import {aids} from './traffic.js';
import {waterText,landText} from './place-data.js';
import {regionText} from './locality.js';
import {radar} from './squall-radar.js';
import {drawSpout} from './weather.js';
import {KNOTS,FEET} from './drive.js';
import {el,distressMark} from './hud.js';
import {isCall} from './missions/distress.js';
import {helmBearing,rangeText,waypointMark} from './bearing.js';
import {patrolContact} from './missions/patrol.js';

// Let course, destination and crew labels win collisions. Reserve
// the smaller creeks and points for the detailed chart.
const large=new Set(['Edisto Island','Hutchinson Island','Morgan Island','Harbor Island',
  'Hunting Island','Ashe Island','Fenwick Island','Bailey Island','Musselboro Island','Warren Island']);
const islands=worldLine(landText).sort((a,b)=>Number(large.has(b[2]))-Number(large.has(a[2])));
const waters=worldLine(waterText);
// Above ordinary landmarks (2), below the selected destination (3).
const regionPriority=2.5;
// A region can slide between pennants on the small plot. Point labels
// need to stay a full line away from their own symbol.
const regionOffsets=[0],pointOffsets=[0,-18,18,-36,36];
for(let d=2;d<=36;d+=2)regionOffsets.push(-d,d);
const flagOffsets=[[10,-20],[-12,-20],[21,-5],[-21,-5],[10,20],[-12,20],[0,-35]];

const chartNames=[...landmarks,...islands,...waters,...excursions.map(({site,name})=>[site.x,site.z,name])];
// The chart is north-up, with positive Z pointing south. Describe the
// nearest labels relative to the boat, even when viewing another creek.
export function nearbyPlaces({x,z},names=chartNames){
  const nearest=new Map();
  for(const [east,south,name] of names){
    const distance=Math.hypot(east-x,south-z);
    if(nearest.has(name)&&nearest.get(name).distance<=distance)continue;
    const bearing=(Math.round(Math.atan2(east-x,z-south)*180/Math.PI)+360)%360;
    nearest.set(name,{name,bearing,distance});
  }
  return [...nearest.values()].sort((a,b)=>a.distance-b.distance).slice(0,5).map(({name,bearing,distance})=>{
    if(distance<1)return name+' at the boat.';
    const range=distance>=1000?(distance/1000).toFixed(1)+' km':Math.round(distance)+' m';
    return name+', '+range+', bearing '+bearing+'°.';
  });
}

// Zoom is CSS pixels per metre. At the water surface the camera and
// the north-up chart share one projection, even during a pinch.
export function framing(width,height,zoom){
  const span=height/zoom;
  const mix=clamp((span-128)/202);
  const blend=mix*mix*(3-2*mix);
  return {altitude:Math.min(span,330)/(2*Math.tan(26*Math.PI/180)),blend,
    min:Math.min(width,height)*.95/SIZE,max:Math.min(width,height)/14};
}

// The instrument case can take up much of a phone in landscape. Use the
// actual plot area to show about a sixth of the basin on any screen.
export function openingZoom(width,height){
  return Math.sqrt(6*width*height)/SIZE;
}

// A live search takes priority. Leave room around the outermost bucket
// and keep chart symbols visible above the 3D water.
export function searchArea(boat,marks,width,height){
  if(!marks?.length||width<=52||height<=56)return;
  let west=boat.x,east=west,north=boat.z,south=north;
  for(const p of marks){
    west=Math.min(p.x,west);east=Math.max(p.x,east);
    north=Math.min(p.z,north);south=Math.max(p.z,south);
  }
  const zoom=Math.min((width-52)/Math.max(1,east-west),(height-56)/Math.max(1,south-north),height/330);
  return {x:(west+east)/2,z:(north+south)/2,zoom};
}

// ---------------------------------------------------------------------------
// Painting the chart. draw() in makeAtlas lists the layers from the bottom up.
// Each layer takes the frame's view and sets the pen it needs. Moving a layer
// changes what covers what, and which names get room.
// ---------------------------------------------------------------------------

// The basin view keeps the shrimp line, destinations and hazards first.
const keyPlace=label=>label.startsWith('B&B')||label==='Edisto Beach';

// Reserve label space in priority order, so small screens keep the crew and
// the course legible at the widest scale. Layers ask for names as they paint.
// letter() writes them last, over every symbol.
function nameplates(ctx,w,h){
  const occupied=[],later=[];
  const reserve=(x,y,half)=>{occupied.push({x,y,half})};
  function caption(x,y,s,c='#fffce0',priority=0,size=priority>=4?20:16){
    if(x<0||x>w||y<0||y>h)return;
    // Keep the fade of the layer that asked.
    later.push({x,y,s,c,size,priority,opacity:ctx.globalAlpha});
  }
  // `footer` is the strip along the bottom that names stay out of.
  function letter(footer){
    ctx.textAlign='center';ctx.lineJoin='round';
    for(const {x,y,s,c,size,priority,opacity} of later.sort((a,b)=>b.priority-a.priority)){
      ctx.font=size+'px "Basin Panel",Arial';
      const half=ctx.measureText(s).width/2+5;
      const cx=clamp(x,half+3,w-half-3);
      const offsets=priority===regionPriority?regionOffsets:pointOffsets;
      const dy=offsets.find(d=>{
        // Minor names are dropped rather than moved off their own water.
        if(d&&priority<2)return false;
        if(y+d<13||y+d>h-footer)return false;
        return !occupied.some(o=>Math.abs(o.x-cx)<o.half+half&&Math.abs(o.y-y-d)<16);
      });
      if(dy===undefined)continue;
      reserve(cx,y+dy,half);
      ctx.globalAlpha=opacity;
      ctx.strokeStyle='#09121eef';ctx.lineWidth=4;ctx.strokeText(s,cx,y+dy);
      ctx.fillStyle=c;ctx.fillText(s,cx,y+dy);
    }
    ctx.globalAlpha=1;
  }
  return {caption,reserve,letter};
}

// One frame's projection and level of detail. X and Y turn world metres into
// CSS pixels. `scale` is the zoom in pixels per chart unit.
function chartView(ctx,{w,h,px,pz,zoom,blend,compact,wholeBasin}){
  return {ctx,w,h,px,pz,zoom,scale:zoom*UNIT,
    X:x=>(x-px)*zoom+w/2,Y:z=>(z-pz)*zoom+h/2,
    // At phone overview scale several docks and boats share a few pixels.
    // Keep the player and chosen destination readable. The other layers
    // return as soon as the zoom gives them room.
    compact,
    // Wide enough to name whole regions instead of each river and sound.
    regional:compact&&(wholeBasin||zoom*SIZE<1.45*Math.min(w,h)),
    // Avoid marking over visible 3D objects as the camera comes down to the deck.
    symbols:clamp((blend-.16)/.84),
    ...nameplates(ctx,w,h)};
}

function drawShip({ctx,X,Y},b,size,color){
  ctx.save();ctx.translate(X(b.x),Y(b.z));ctx.rotate(b.yaw);
  ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(size*.59,size*.71);
  ctx.lineTo(0,size*.41);ctx.lineTo(-size*.59,size*.71);ctx.closePath();
  ctx.lineWidth=3;ctx.strokeStyle='#091f29';ctx.stroke();ctx.fillStyle=color;ctx.fill();ctx.restore();
}

function nameWaters({w,h,X,Y,scale,compact,regional,caption}){
  if(regional){
    const size=clamp(Math.round(Math.min(w,h)/26),15,20);
    for(const [x,z,s] of regionText)
      caption(X(x),Y(z),s.toUpperCase(),'#a2f6e1',regionPriority,size);
    return;
  }
  for(const [x,z,s] of waters){
    const major=s.endsWith('Ocean')||s.endsWith('Sound');
    // Rivers wait for a closer view than the open water, and creeks longer still.
    if(scale<.46&&!(major||s.endsWith('River')&&scale>.22))continue;
    if(compact&&!s.endsWith('Sound'))continue;
    caption(X(x),Y(z),major?s.toUpperCase():s,'#c5e5fe',major?1:0);
  }
}

function nameIslands({X,Y,scale,compact,caption}){
  if(compact)return;
  for(const [x,z,s] of islands){
    // These two already have a landmark or a landing with the same name.
    if(scale<(large.has(s)?.24:.49)||s==='Edisto Beach'||s==='Otter Island')continue;
    caption(X(x),Y(z),s.toUpperCase(),'#fffbe6');
  }
}

function drawBeachfront({ctx,w,h,px,pz,X,Y,zoom,scale},road,buildings){
  if(scale<=.93)return;
  ctx.lineJoin='round';ctx.beginPath();
  for(const [x,z] of road)ctx.lineTo(X(x),Y(z));
  ctx.lineWidth=Math.max(1.74,zoom*10);ctx.strokeStyle='#e2d6b7cc';ctx.stroke();
  ctx.lineWidth=Math.max(.96,zoom*6);ctx.strokeStyle='#76776e';ctx.stroke();
  // Use the same coordinates as the shadows in the 3D scene.
  buildings((x,z,c,s,u,v,height)=>{
    if(height<4||Math.abs(x-px)*zoom>w*.5+56*zoom||Math.abs(z-pz)*zoom>h*.5+56*zoom)return;
    ctx.save();ctx.translate(X(x),Y(z));
    ctx.transform(c*zoom,s*zoom,-s*zoom,c*zoom,0,0);
    // A shadow, the roof, then the lit half of the roof.
    ctx.fillStyle='#12272a79';ctx.fillRect(-u+2,-v+3,u*2,v*2);
    ctx.fillStyle=height>9?'#414f53':'#a59a87';ctx.fillRect(-u,-v,2*u,2*v);
    ctx.fillStyle=height>9?'#7c8b8d':'#c9c2ac';ctx.fillRect(-u,-v,u*2,v);
    ctx.restore();
  });
}

function drawDocks({ctx,X,Y,zoom,scale},piers){
  if(scale<=.74)return;
  ctx.strokeStyle='#fff5e9';ctx.lineWidth=1.7;ctx.beginPath();
  for(const {x,z,dx,dz,length} of piers){
    ctx.moveTo(X(x),Y(z));ctx.lineTo(X(x-dx*length),Y(z-dz*length));
  }
  ctx.stroke();
  ctx.strokeStyle='#393b3d';ctx.beginPath();
  for(const {x,z,dx,dz,span} of groins){
    ctx.moveTo(X(x+dx*14),Y(z+dz*14));ctx.lineTo(X(x-dx*span),Y(z-dz*span));
  }
  ctx.lineWidth=Math.max(1.45,3.2*zoom);ctx.stroke();
  ctx.strokeStyle='#a69378';ctx.lineWidth=3;
  for(const [a,b,z] of docks){
    ctx.beginPath();ctx.moveTo(X(a),Y(z));ctx.lineTo(X(b),Y(z));ctx.stroke();
  }
  // Each waterfront lays out its walkways in its own turned coordinates.
  for(const [local,walks] of [[atMarina,walkways],[atPoint,jetties],[atOak,landingPier]]){
    for(const [u,v,a,b,width] of walks){
      const [x,z]=local(u,v),[xx,zz]=local(a,b);
      ctx.beginPath();ctx.moveTo(X(x),Y(z));ctx.lineTo(X(xx),Y(zz));
      ctx.lineWidth=Math.max(1.25,width*zoom);ctx.stroke();
    }
  }
}

// The marked channels, the idle zone and the water this boat has covered.
function drawChannels({ctx,X,Y,scale,compact,caption},plotted,history){
  ctx.setLineDash([7,6]);ctx.lineWidth=2;ctx.strokeStyle='#62d7b0';
  // A plotted route is easier to follow without the channel dashes beside it.
  if(!compact&&!plotted)for(const lane of tracks){
    ctx.beginPath();
    for(const [x,z] of lane)ctx.lineTo(X(x),Y(z));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.beginPath();ctx.lineWidth=Math.max(3,Math.min(14,11*scale));ctx.strokeStyle='#fd7498c7';
  if(!compact)for(const [x,z] of idleReach)ctx.lineTo(X(x),Y(z));
  ctx.stroke();
  if(scale>.42)caption(X(254*UNIT),Y(111*UNIT),'IDLE ZONE','#ffe476');
  ctx.setLineDash([5,5]);ctx.lineWidth=2;ctx.strokeStyle='#fff0bc';
  ctx.beginPath();
  if(!compact)for(const p of history)ctx.lineTo(X(p.x),Y(p.z));
  ctx.stroke();ctx.setLineDash([]);
}

function drawAids({ctx,X,Y,scale,compact,caption}){
  if(compact)return;
  for(const a of aids){
    if(scale<.35||a.game&&scale<.51)continue;
    const x=X(a.x),y=Y(a.z);
    // Buoys are round, red daymarks are triangles and green ones square.
    ctx.beginPath();
    if(a.buoy)ctx.arc(x,y,5,0,Math.PI*2);
    else if(a.red){ctx.moveTo(x,y-7);ctx.lineTo(x+6,y+4);ctx.lineTo(x-6,y+4);ctx.closePath()}
    else ctx.rect(x-4,y-4,8,8);
    ctx.fillStyle=a.red?'#f44c33':'#13bb79';ctx.fill();ctx.lineWidth=1.4;ctx.strokeStyle='#fff';ctx.stroke();
    if(scale>1)caption(x+12,y-7,a.label);
  }
}

// Boats with a radio call are shrimpers, which can be picked as a destination.
function drawFleet(view,fleet,target,boat){
  const {X,Y,zoom,scale,compact,caption}=view;
  for(const b of fleet){
    if(b.call){
      const chosen=b===target.trawler;
      if(compact&&!chosen)continue;
      const tint=chosen?'#ffdc72':'#baf1a6';
      drawShip(view,b,chosen?14:scale<.35?7:11,tint);
      if(chosen||scale>.23)caption(X(b.x),Y(b.z)+23,b.call,tint,chosen?4:2);
    }else if(!compact&&scale>.35){
      drawShip(view,b,10,b.pad?'#fe976b':'#ecf8f6');
      // Leave the water around the player clear for their own name.
      if(scale>.59&&Math.hypot(b.x-boat.x,b.z-boat.z)*zoom>62)caption(X(b.x),Y(b.z)+22,b.name,'#ffffff');
    }
  }
}

function drawRamps({ctx,X,Y,scale,compact,caption},ramps,target){
  if(compact)return;
  for(const p of ramps){
    jumpMark(ctx,X(p.x),Y(p.z),p.yaw,1.08);
    if(scale>.25||target.pad===p)caption(X(p.x),Y(p.z)-18,p.towed?'Tow ramp':'Ramp','#ffce74',2);
  }
}

function nameOwnPoles({X,Y,compact,caption},poles){
  if(!compact)for(const p of poles)caption(X(p.x),Y(p.z),'●'+p.number,'#ffcf56');
}

function drawLandmarks({ctx,w,h,X,Y,scale,compact,caption},target){
  const shoreTarget=places.includes(target);
  for(const [x,z,name] of landmarks){
    if(compact&&!keyPlace(name))continue;
    ctx.beginPath();ctx.arc(X(x),Y(z),4.5,0,Math.PI*2);
    ctx.fillStyle='#ffde71';ctx.fill();
    // The chosen destination writes this name itself.
    if(shoreTarget&&name.startsWith(target.name))continue;
    const bennetts=name.startsWith('B&B'),landing=name.startsWith('Live Oak');
    if(bennetts||name==='Edisto Beach'||scale>.44||(!landing&&!compact&&w>580)){
      const label=compact&&bennetts?(w<300&&h<360?'B&B':'Bennett’s Point'):name;
      caption(X(x),Y(z)+(bennetts||landing?-14:21),label,'#ffea98',2);
    }
  }
}

function drawCrewLines({ctx,X,Y,zoom,caption},lines){
  for(const line of lines){
    for(const [i,p] of line.poles.entries()){
      // From far off the first pole stands for the whole line.
      if(i&&zoom<.19)continue;
      const x=X(p.x),y=Y(p.z);
      ctx.fillStyle='#5ce4db';ctx.strokeStyle='#14354d';ctx.lineWidth=1.5;
      ctx.fillRect(x-3.5,y-3.5,7,7);ctx.strokeRect(x-3.5,y-3.5,7,7);
      if(!i)caption(x,y+20,'#'+line.seat+' poles','#8df6ed',3);
    }
  }
}

function drawWaterspout({ctx,X,Y,compact,caption},vortex,boat){
  const x=X(vortex.x),y=Y(vortex.z);
  drawSpout(ctx,x,y,compact?8:11,vortex.power);
  // On a wide view the name would cover a boat this close to the spout.
  if(vortex.power>.4&&(!compact||Math.hypot(x-X(boat.x),y-Y(boat.z))>58))
    caption(x,y+22,'Waterspout','#ffb588',3);
}

// Other players. On a wide view those beside the boat share its label, so
// return how many there are.
function drawPeers(view,peers,boat){
  const {ctx,w,X,Y,zoom,compact,symbols,caption}=view;
  let nearby=0;
  for(const v of peers){
    // drawCalls() puts these on top of everything else.
    if(isCall(v))continue;
    const range=Math.hypot(v.x-boat.x,v.z-boat.z),beside=range*zoom<62;
    // Low over the deck the real hull is already in the picture.
    if(symbols>.4||range>220)drawShip(view,v,compact?9:15,'#53ffef');
    if(compact&&beside){nearby++;continue}
    // Fan the names of close boats out to the side with more room, each on
    // the end of a line back to its hull.
    const labelY=Y(v.z)-(beside?40+v.seat*14:20+Math.min(45,zoom*2));
    const labelX=beside?X(boat.x)+(X(boat.x)>w*.6?-65:65):X(v.x);
    if(beside){
      ctx.beginPath();ctx.moveTo(X(v.x),Y(v.z));ctx.lineTo(labelX,labelY+6);
      ctx.strokeStyle='#62ffed';ctx.lineWidth=1.6;ctx.stroke();
    }
    caption(labelX,labelY,'#'+v.seat+' '+v.target.badge.name,'#82fff4',4);
  }
  return nearby;
}

function drawRoute({ctx,X,Y},boat,route){
  if(!route.length)return;
  ctx.beginPath();ctx.moveTo(X(boat.x),Y(boat.z));
  for(const p of route)ctx.lineTo(X(p.x),Y(p.z));
  ctx.strokeStyle='#6df6bd';ctx.lineWidth=2;ctx.stroke();
}

// The shrimp spots, plus the chosen destination. Rescues, trawlers and
// missions have symbols of their own. `barUp` means the bar under the plot
// already names the choice.
function drawSpots({ctx,X,Y,zoom,scale,compact,caption,reserve},selected,boat,barUp){
  const ownSymbol=!selected||grounds.includes(selected)||selected.rescue||selected.trawler;
  for(const p of (ownSymbol?grounds:[...grounds,selected])){
    const x=X(p.x),y=Y(p.z),chosen=p===selected;
    if(chosen)reserve(x,y+4,11);
    const tint=chosen?'#70ffcc':'#ff865e';
    ctx.beginPath();ctx.arc(x,y,compact?(chosen?7:5):(chosen?10:7),0,Math.PI*2);ctx.fillStyle=tint;ctx.fill();
    ctx.lineWidth=2;ctx.strokeStyle='#051b29';ctx.stroke();
    const nameDue=chosen?!compact||Math.hypot(p.x-boat.x,p.z-boat.z)*zoom>36:!compact&&scale>.26;
    if(!nameDue||chosen&&barUp)continue;
    // The crab run's name goes below, and so does any other whose sight is
    // drawn above this approach.
    const below=p===crabRun||p.site&&Y(p.site.z)<y;
    caption(x,y+(below?26:compact?-22:-16),p.name+(!compact&&grounds.includes(p)?' · shrimp':''),tint,3);
  }
}

// A few races and casts share their coordinates with shrimp grounds. Keep
// each flag above its start with a separate tap target. At basin scale
// stagger adjacent pennants and label just the chosen one. Green ones are won.
// Returns where the flags went, from the middle of the plot, for taps.
function drawFlags({ctx,w,h,X,Y,compact,caption,reserve},starts,boat,isChosen,barUp){
  const flags=[],pins=[...grounds,...starts,boat];
  for(const point of starts){
    const x=X(point.x),y=Y(point.z);
    if(x<0||x>w||y<0||y>h)continue;
    const chosen=isChosen(point);
    const [u,v]=flagOffsets.find(([a,b])=>{
      const fx=x+a,fy=y+b;
      return fx>8&&fx<w-8&&fy>8&&fy<h-8&&
        !pins.some(p=>Math.hypot(X(p.x)-fx,Y(p.z)-fy)<15)&&
        !flags.some(f=>Math.hypot(f.dx+w/2-fx,f.dy+h/2-fy)<19);
    })??flagOffsets[0];
    const fx=x+u,fy=y+v;
    flags.push({dx:fx-w/2,dy:fy-h/2,point});
    reserve(fx,fy,9);
    drawPennant(ctx,x,y,fx,fy,chosen?'#fff687':point.won?'#8fd9b6':'#ffb73e');
    if(chosen){
      reserve(x,y+4,11);
      waypointMark(ctx,x,y,compact?7:9);
    }
    if((chosen||!compact)&&!barUp)caption(fx,fy-13,point.name,'#ffe269',chosen?6:3);
  }
  return flags;
}

// A pole from the start at (x, y) up to a flag around (fx, fy).
function drawPennant(ctx,x,y,fx,fy,color){
  ctx.save();ctx.lineJoin='round';
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(fx-6,fy+7);ctx.lineTo(fx-6,fy-6);
  ctx.lineTo(fx+8,fy-1);ctx.lineTo(fx-6,fy+4);
  ctx.lineWidth=4;ctx.strokeStyle='#09213a';ctx.stroke();
  ctx.lineWidth=1.5;ctx.strokeStyle=ctx.fillStyle=color;ctx.stroke();
  ctx.beginPath();ctx.moveTo(fx-6,fy-6);ctx.lineTo(fx+8,fy-1);ctx.lineTo(fx-6,fy+4);ctx.fill();
  ctx.restore();
}

function drawFinish({ctx,X,Y,compact,caption},finish){
  const x=X(finish.x),y=Y(finish.z);
  waypointMark(ctx,x,y,compact?7:9);
  caption(x,y-20,finish.name??'Finish','#ffe269',6);
}

// The way to the next mission. Dash the whole way across, then fill it in
// behind the boat. Returns where the boat is along it, facing down the line.
function drawHop({ctx,X,Y,reserve},{along,at}){
  const now=at(along),ahead=at(Math.min(1,along+.02)),behind=at(Math.max(0,along-.02));
  const line=(from,to)=>{
    ctx.beginPath();
    for(let i=0;i<=24;i++){const p=at(from+(to-from)*i/24);ctx.lineTo(X(p.x),Y(p.z))}
  };
  ctx.save();ctx.lineJoin=ctx.lineCap='round';
  // Reserve the route like a row of symbols. Place names should not
  // hide the connection between the boat and the next flag.
  for(let i=0;i<=20;i++){
    const p=at(i/20);
    reserve(X(p.x),Y(p.z),9);
  }
  line(0,1);ctx.lineWidth=7;ctx.strokeStyle='#08273b';ctx.stroke();
  ctx.setLineDash([2,8]);ctx.lineWidth=3;ctx.strokeStyle='#ffe269';ctx.stroke();
  ctx.setLineDash([]);line(0,along);ctx.lineWidth=4;ctx.stroke();
  ctx.restore();
  return {...now,yaw:Math.atan2(ahead.x-behind.x,behind.z-ahead.z)};
}

function drawPlayer(view,at,label){
  const {ctx,X,Y,compact,symbols,caption,reserve}=view;
  const x=X(at.x),y=Y(at.z),size=compact?14:19;
  ctx.globalAlpha=symbols;drawShip(view,at,size,'#ff5e54');
  // A nearby destination can push the player label back over the bow.
  reserve(x,y+5,size);
  if(label)caption(x,y+(compact?27:32),label,'#fff9e0',5);
  ctx.globalAlpha=1;
}

function drawCalls({ctx,X,Y,compact,caption},peers){
  for(const p of peers)if(isCall(p)){
    const s=p.target.signal,x=X(p.x),y=Y(p.z);
    distressMark(ctx,x,y,compact?9:11,s.other);
    caption(x,y-23,'SOS · '+p.target.badge.name,s.other?'#ffd194':'#ffad98',7);
  }
}

// Resolve a pointer against the plot window, in its own pixels from the middle.
// The box is measured each time because the case zooms to full size as it opens.
function plotOffset(canvas,event){
  if(!event)return [0,0];
  const b=canvas.getBoundingClientRect();
  return [((event.clientX-b.left)/b.width-.5)*canvas.clientWidth,
          ((event.clientY-b.top)/b.height-.5)*canvas.clientHeight];
}

// Where the chart looks. Buttons, wheel, fingers, the list and a mission trip all
// change this one view, so it can't drift apart between them.
// `overview` is false, 'basin' or 'america'. `tracking` is a moving thing to hold in
// the middle. `hop` is the mission trip on show, whose route sets the view until
// the player moves it.
function chartCamera({boat,trip,canvas,picker}){
  const camera={x:0,z:0,zoom:1,blend:0,follow:true,overview:false,tracking:undefined,hop:undefined,
    center,wholeBasin,aim,followBoat,frame,setZoom,drag,wide};
  // Once the player moves the view, stop fitting it to the whole trip.
  function takeOver(){
    if(camera.hop)camera.hop.framed=false;
  }
  function center(){
    takeOver();
    camera.tracking=null;camera.follow=true;camera.overview=false;
    camera.x=boat.x;camera.z=boat.z;
    camera.zoom=Math.max(innerHeight/120,Math.min(innerHeight,innerWidth)/(trip.active?24:48));
  }
  // Fit the visible plot without changing the world camera projection.
  function limitsForScreen(){
    const f=framing(innerWidth,innerHeight,camera.zoom);
    f.min=Math.min(f.min,.965*Math.min(canvas.clientWidth,canvas.clientHeight)/SIZE);
    return f;
  }
  function wholeBasin(){
    takeOver();
    camera.tracking=null;camera.follow=false;camera.overview='basin';
    camera.x=camera.z=0;
    camera.zoom=limitsForScreen().min;
  }
  // Leaves `tracking` to the caller, since tows and trawlers keep it.
  function aim(point,zoom=camera.zoom){
    camera.follow=camera.overview=false;
    camera.x=point.x;camera.z=point.z;camera.zoom=zoom;
  }
  function followBoat(){
    if(camera.follow){camera.x=boat.x;camera.z=boat.z}
  }
  function frameHop(hop){
    if(hop.going){
      ({x:camera.x,z:camera.z,zoom:camera.zoom}=hop.view(innerHeight/330));
      return;
    }
    if(!hop.framed)return;
    // Refitting also covers rotating the phone before committing to Jump.
    const {clientWidth:w,clientHeight:h}=canvas;
    if(hop.width===w&&hop.height===h)return;
    hop.width=w;hop.height=h;
    ({x:camera.x,z:camera.z,zoom:camera.zoom}=hop.fit(w,h,innerHeight/330,56));
  }
  function frame(){
    const {hop,tracking}=camera;
    if(hop)frameHop(hop);
    followBoat();
    if(tracking){camera.x=tracking.x;camera.z=tracking.z}
    const limits=limitsForScreen();
    camera.zoom=camera.overview?limits.min:clamp(camera.zoom,limits.min,limits.max);
    const {x,z}=camera,f=framing(innerWidth,innerHeight,camera.zoom);
    // Keep the distant scene inside the streamed area. When panning
    // farther afield transition to the live depth plot and symbols.
    camera.blend=Math.max(f.blend,clamp((Math.hypot(x-boat.x,z-boat.z)-108)/100));
    return {x,z,altitude:f.altitude,blend:camera.blend};
  }
  function setZoom(value,event){
    takeOver();
    const {zoom,overview}=camera;
    // The continental chart is a separate scale. Keep the live camera
    // at the basin limit and never interpret continent pixels as metres.
    if(overview==='america'){
      if(value>zoom)wholeBasin();
      return;
    }
    if(overview==='basin'&&value<zoom){
      picker.dismiss();
      camera.overview='america';
      return;
    }
    const f=limitsForScreen();
    if(value<=f.min)return wholeBasin();
    const next=clamp(value,f.min,f.max);
    if(next===zoom)return;
    camera.overview=false;
    // Zooming over the boat keeps it in the middle. Anywhere else, the water
    // under the pointer stays put.
    const [x,y]=plotOffset(canvas,event);
    if(camera.follow&&Math.hypot(x,y)>18)camera.follow=false;
    if(!camera.follow){
      camera.x+=x*(1/zoom-1/next);
      camera.z+=y*(1/zoom-1/next);
    }
    camera.zoom=next;
  }
  function drag(dx,dy){
    takeOver();
    camera.tracking=null;camera.follow=camera.overview=false;
    camera.x=clamp(camera.x+dx/camera.zoom,-(SIZE/2),(SIZE/2));
    camera.z=clamp(camera.z+dy/camera.zoom,-(SIZE/2),(SIZE/2));
  }
  // One rule for drawing and hit testing, so a tap only finds markers on show.
  // The list can still focus any sight, ramp or boat at low zoom.
  function wide(){
    return camera.overview||camera.zoom*SIZE<1030;
  }
  return camera;
}

// The list is narrow on a phone, so the longest names get a short form there.
const SHORT_NAMES={'North Edisto wrecks':'N. Edisto wrecks','Hunting Island Light':'Hunting Light',
  'Edisto Forty Reef':'Edisto Forty','Submerged wreck':'Sunken wreck'};
const TOW_NAMES=['River tow','Inlet tow'];

function optionGroup(label,options=[]){
  const group=document.createElement('optgroup');
  group.label=label;
  group.append(...options);
  return group;
}

// The places that never change. An option's value is what selectListed() reads:
// an index into `destinations`, 'tow' and its number, or a trawler's call.
function listPlaces(list,tows,shrimpers){
  const spots=points=>points.map(p=>new Option(SHORT_NAMES[p.name]||p.name,destinations.indexOf(p)));
  list.add(optionGroup('Shrimp spots',spots(grounds)));
  list.add(optionGroup('Waterfront',spots(places)));
  list.add(optionGroup('Sights',spots(excursions)));
  list.add(optionGroup('Challenges',[...spots([crabRun,...jumps]),
    ...tows.map((_,i)=>new Option(TOW_NAMES[i],'tow'+i))]));
  list.add(optionGroup('Shrimp boats',shrimpers.map(v=>new Option(v.call,v.call))));
}

// What the player has picked. Each kind of target sets the list, the hint, the pilot
// and the view together, whether it came from the list, a tap or a mission.
// Functions return false when nothing was picked, so the caller leaves the view alone.
function chartChoices({basin,traffic,boat,trip,pilot,navigation,instrument,picker,camera}){
  const list=el('destination'),hint=el('routeHint');
  const tows=traffic.fleet.filter(v=>v.pad),shrimpers=traffic.fleet.filter(v=>v.call);
  listPlaces(list,tows,shrimpers);
  const missions=optionGroup('Missions'),calls=optionGroup('Distress calls'),poles=optionGroup('Crew poles');
  let callsShown='',polesShown='',savedPin,beforeRescue;
  // `target` is the fixed spot picked on this visit. Moving targets, calls and
  // defaults leave it alone or clear it, and only it loads its bank early.
  const choices={target:undefined,starts:undefined,list,hint,tows,shrimpers,
    pinned,pickTow,track,crew,selectSpot,markMission,answerCall,dropPin,selectListed,
    selectRescue,endRescue,distress,refreshMissions,refreshLines,refreshCalls,
    forgetRescue(){beforeRescue=null}};
  const across=metres=>Math.min(innerWidth,innerHeight)/metres;
  function refuse(message){
    hint.textContent=message;
    picker.feedback(hint.textContent);
    return false;
  }
  function distress(){
    return [...traffic.peers.values()].find(p=>isCall(p)&&list.value==='sos'+p.target.signal.key);
  }
  function pinned(){
    return distress()||camera.tracking||pilot.target;
  }

  function pickTow(i){
    const {pad}=tows[i];
    const mark=()=>({x:pad.x-91*Math.sin(pad.yaw),z:pad.z+91*Math.cos(pad.yaw),yaw:pad.yaw});
    pilot.select({name:TOW_NAMES[i],pad,track:mark,near:traffic.pots.near,...mark()});
    camera.tracking=pad;
    list.value='tow'+i;hint.textContent='Line up with the moving ramp';
    camera.aim(pad,across(338));
  }
  function track(v){
    // Players already alongside may have drifted into another berth.
    function gap(x,z){
      let d=boat.clearance(x,z);
      for(const p of traffic.peers.values())d=Math.min(d,Math.hypot(x-p.x,z-p.z),Math.hypot(x-p.target.x,z-p.target.z));
      return d;
    }
    const mark=from=>alongside(v,traffic.seat||1,gap,traffic.pots.all,from);
    pilot.select({name:v.call,trawler:v,track:mark,near:traffic.pots.near,x:v.x,z:v.z});
    camera.tracking=v;
    list.value=v.call;hint.textContent='Meet alongside · '+(v.speed*KNOTS).toFixed(1)+' kt';
    camera.aim(v,across(340));
  }
  function crew(line){
    const point=line&&fishingBerth(line,boat.clearance,traffic.peers,traffic.seat);
    if(!point){
      selectSpot(0);
      return refuse('No free pole here');
    }
    camera.tracking=null;
    pilot.select(point);
    list.value='line'+line.seat;hint.textContent='Shared line · '+line.count+' poles';
    camera.aim(point,across(128));
  }
  function spotHint(spot){
    if(spot.pad)return 'Follow the two cans';
    if(spot===crabRun)return 'Avoid the orange floats';
    if(grounds.includes(spot))return 'Shrimp spot · tap map';
    return excursions.includes(spot)?spot.site.label:'Waterfront · tap map';
  }
  function selectSpot(index,explicit=false){
    camera.tracking=null;
    list.value=String(index);
    pilot.select(destinations[index]);
    // Selecting a default when a shared target disappears isn't a jump request.
    choices.target=explicit?pilot.target:null;
    navigation.select(choices.target);
    hint.textContent=spotHint(pilot.target);
  }
  function selectPoint(point){
    camera.tracking=null;
    pilot.select(point);choices.target=point;
    navigation.select(point);
  }
  function markMission(point){
    list.value='mission-'+point.course.id;
    selectPoint(point);
    hint.textContent='Mission start · Drive through the flag';
  }
  function showCall(p){
    camera.tracking=null;
    list.value='sos'+p.target.signal.key;hint.textContent='Rescue · stop alongside';
    camera.aim(p,across(480));
  }
  function answerCall(p){
    const {signal}=p.target;
    if(signal.other&&traffic.calls.aid?.key!==signal.key)return refuse('Help is on the way');
    return showCall(p);
  }

  // The list keeps one pin, and only names it: a tap on the water is what moves it.
  function listPin(name){
    let pin=list.querySelector('[value=pin]');
    if(!pin){
      pin=new Option('My waypoint','pin');pin.disabled=true;list.add(pin);
    }
    pin.textContent=name;
    list.value='pin';
  }
  // Put the pin on open water, or on the safe approach to a wreck.
  function dropPin(x,z,wreck){
    // Tapping the pin again picks it, rather than moving it a few metres.
    if(savedPin&&list.value==='pin'&&Math.hypot(x-savedPin.x,z-savedPin.z)*camera.zoom<=15){
      navigation.select(savedPin);
      return;
    }
    const point=wreck?wreckApproach(wreck):{name:'Waypoint',x,z};
    if(basin.clearance(point.x,point.z)<8)return refuse('Tap deeper water');
    selectPoint(point);
    savedPin=point;
    listPin(wreck?(SHORT_NAMES[point.name]||point.name):'My waypoint');
    hint.textContent=(wreck?'Wreck approach':'Waypoint')+' · '+Math.round(Math.hypot(point.x-boat.x,point.z-boat.z))+' m';
  }
  function returnToPin(){
    if(!savedPin)return false;
    selectPoint(savedPin);
    camera.aim(savedPin);
  }

  // Pick whatever the list now shows and look at it.
  function selectListed(){
    const {value}=list;
    if(value==='pin')return returnToPin();
    if(value.startsWith('sos')){
      const call=distress();
      return call?showCall(call):selectSpot(0);
    }
    if(value.startsWith('tow'))return pickTow(+value.slice(3));
    if(value.startsWith('line'))return crew(trip.lines.live.get(+value.slice(4)));
    const trawler=shrimpers.find(v=>value===v.call);
    if(trawler)return track(trawler);
    const start=choices.starts?.find(p=>value==='mission-'+p.course.id);
    if(start)markMission(start);
    else selectSpot(Number(value),true);
    camera.aim(pilot.target,across(730));
  }

  // The helm starts a rescue, not the chart, so leave the view where it is.
  function selectRescue(p){
    camera.tracking=null;
    // A second rescue mustn't replace the spot to go back to.
    if(!pilot.target.rescue)beforeRescue=pilot.target;
    pilot.select(p);
    refreshCalls();
    list.value='sos'+p.rescue;hint.textContent='Rescue · stop alongside';
  }
  function restoreTarget(target){
    const index=destinations.indexOf(target);
    if(index>=0)selectSpot(index);
    else if(target?.pad?.towed)pickTow(tows.findIndex(v=>v.pad===target.pad));
    else if(target?.trawler)track(target.trawler);
    else{
      pilot.select(target);
      list.value='pin';hint.textContent='Waypoint';
    }
  }
  function endRescue(){
    if(pilot.target.rescue)restoreTarget(beforeRescue);
    beforeRescue=null;
  }

  // Swap a group's options and keep the player's choice. A choice that has gone
  // reads back empty, so fall back to the first spot.
  function regroup(group,options,first){
    const selected=list.value;
    group.replaceChildren(...options);
    if(!options.length)group.remove();
    else if(first)list.prepend(group);
    else list.add(group);
    list.value=selected;
    if(!list.value)selectSpot(0);
  }
  function refreshMissions(){
    const points=instrument.missions?.locations;
    if(choices.starts===points)return;
    choices.starts=points;
    regroup(missions,points.map(p=>new Option(p.name,'mission-'+p.course.id)));
  }
  // These two run on every draw, so rebuild the list only when it would read differently.
  function refreshLines(){
    if(!trip.lines)return;
    if(!trip.lines.live.size&&polesShown==='[]')return;
    const lines=[...trip.lines.live.values()].filter(isWholeLine);
    const shown=JSON.stringify(lines.map(l=>[l.seat,l.id,l.name]));
    if(polesShown===shown)return;
    polesShown=shown;
    regroup(poles,lines.map(l=>new Option('#'+l.seat+' '+l.name+' · poles','line'+l.seat)),true);
  }
  function refreshCalls(){
    if(!traffic.peers.size&&callsShown==='')return;
    const active=[...traffic.peers.values()].filter(p=>isCall(p)&&
      (!p.target.signal.other||traffic.calls.aid?.key===p.target.signal.key));
    const shown=active.length?JSON.stringify(active.map(p=>[p.target.signal.key,p.target.badge.name])):'';
    if(shown===callsShown)return;
    callsShown=shown;
    regroup(calls,active.map(p=>new Option('SOS · '+p.target.badge.name,'sos'+p.target.signal.key)),true);
  }
  return choices;
}

// Offer a crew's line only once every pole it counts is known.
function isWholeLine(line){
  return line.count===line.poles.length;
}

// Turn a tap on the live chart into a choice. Touch only markers the player can see.
function tapTargets({traffic,trip,pilot,camera},choices,flags){
  // A landmark on the buildings leads to the approach in open water,
  // even when those are far apart.
  const shorePins=landmarks.map(([x,z,label])=>({x,z,wide:keyPlace(label),index:destinations.findIndex(p=>label.startsWith(p.name))}));
  for(const p of excursions)shorePins.push({x:p.site.x,z:p.site.z,wide:basinExcursion(p),index:destinations.indexOf(p)});

  function callAt(pixels){
    return [...traffic.peers.values()].find(p=>isCall(p)&&pixels(p)<18);
  }
  // Zoomed out, a line is drawn as its first pole alone.
  function lineAt(pixels){
    if(!trip.lines)return;
    return [...trip.lines.live.values()].find(line=>isWholeLine(line)&&
      line.poles.some((p,i)=>(!i||camera.zoom>=.19)&&pixels(p)<14));
  }
  // Find the closest marker and return how to pick it. The first tow or trawler
  // closer than the marks checked so far wins at once, ahead of any marks left.
  function markerAt(x,z,pixels){
    let nearest=19,choose=null;
    function check(p,pick){
      const d=pixels(p);
      if(d<nearest){nearest=d;choose=pick}
    }
    const spot=index=>()=>choices.selectSpot(index,true);
    for(const [i,p] of destinations.entries()){
      if(p===pilot.target||grounds.includes(p))check(p,spot(i));
    }
    // The other symbols fade in with the chart. Close to the boat, none are drawn.
    if(camera.blend<=.16)return choose;
    const wide=camera.wide();
    if(!wide){
      for(const p of jumps)check(p.pad,spot(destinations.indexOf(p)));
      for(const [i,{pad}] of choices.tows.entries())if(pixels(pad)<nearest)return ()=>choices.pickTow(i);
    }
    for(const p of shorePins)if(p.index>=0&&(!wide||p.wide))check(p,spot(p.index));
    if(!wide)for(const v of choices.shrimpers)if(pixels(v)<nearest)return ()=>choices.track(v);
    if(showWrecks(camera.zoom))for(const w of wrecks)check(w,()=>choices.dropPin(x,z,w));
    return choose;
  }
  // Someone in trouble comes first, then crew, missions and places. Any other tap
  // drops a pin.
  return function pick(dx,dy){
    const {zoom}=camera,x=camera.x+dx/zoom,z=camera.z+dy/zoom;
    const pixels=p=>Math.hypot(x-p.x,z-p.z)*zoom;
    const call=callAt(pixels);
    if(call)return choices.answerCall(call);
    const line=lineAt(pixels);
    if(line)return choices.crew(line);
    const flag=flags().find(f=>Math.hypot(f.dx-dx,f.dy-dy)<11);
    if(flag)return choices.markMission(flag.point);
    const choose=markerAt(x,z,pixels);
    return choose?choose():choices.dropPin(x,z);
  };
}

// One finger taps or drags, two pinch.
function chartTouch(canvas,camera,onTap){
  const touches=new Map();
  let tap=null;
  canvas.onpointerdown=e=>{
    // A second finger makes it a pinch, so neither finger is a tap.
    tap=touches.size?null:e;
    document.activeElement.blur();
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,e);
  };
  canvas.onpointerup=e=>{
    if(!tap||touches.size!==1)return;
    tap=null;
    onTap(e);
  };
  // This follows a cancelled touch as well as a lifted one.
  canvas.onlostpointercapture=e=>touches.delete(e.pointerId);
  canvas.onpointermove=e=>{
    const old=touches.get(e.pointerId);
    if(!old)return;
    // A finger never lands quite still. Ignore the wobble until it's a drag.
    if(tap&&Math.hypot(tap.clientX-e.clientX,tap.clientY-e.clientY)<=6)return;
    tap=null;
    touches.set(e.pointerId,e);
    const other=[...touches.values()].find(p=>p!==e);
    if(other)pinch(old,e,other);
    else if(camera.overview!=='america')camera.drag(old.clientX-e.clientX,old.clientY-e.clientY);
  };
  function pinch(old,e,other){
    const span=p=>Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
    // The finger that didn't move stays over the same patch of water.
    camera.setZoom(camera.zoom*span(e)/Math.max(1,span(old)),other);
  }
  return touches;
}

// Leaving from the chart: Jump, Auto Drive, and the trip that shows the way to a mission.
// `screen` opens, closes and draws the chart.
function chartTrips({traffic,boat,trip,pilot,navigate,navigation,picker,camera},choices,screen){
  const {list,hint}=choices;
  // Show the way to a mission and pick it, like a tap on its flag. The player
  // can look around until Jump. Closing the chart leaves the boat where it is.
  // The world keeps drawing under the chart until `ready`, so what the arrival
  // needs can have its first draw there.
  function sail(to,score,done,ready){
    if(!screen.visible())screen.toggle();
    const still=globalThis.matchMedia?.('(prefers-reduced-motion:reduce)').matches;
    const hop=camera.hop=Object.assign(crossing(boat,to,still),{score,done,
      before:{target:pilot.target,value:list.value,marked:navigation.marked,text:hint.textContent}});
    if(ready){
      hop.loading=true;
      ready.finally(()=>{hop.loading=false});
    }
    choices.markMission(to);
    camera.follow=camera.overview=false;
    hop.framed=true;
    camera.frame();picker.choose(to,true);screen.draw();
  }
  function onWay(){
    return !!camera.hop&&pilot.target.course===camera.hop.to.course;
  }
  function depart(){
    camera.follow=camera.overview=false;camera.tracking=null;
    picker.dismiss();
    const {x,z,zoom}=camera;
    camera.hop.depart({x,z,zoom});
  }
  // Give back the spot that was picked before, unless the player chose another.
  function callOff(){
    if(!camera.hop)return;
    const {before}=camera.hop,mine=onWay();
    camera.hop=null;
    if(!mine)return;
    picker.dismiss();
    pilot.select(before.target);
    list.value=before.value;hint.textContent=before.text;
    navigation.select(before.marked?before.target:null);
  }
  // A tap hurries the boat along.
  function hurry(event){
    if(!camera.hop?.going||el('chartClose').contains(event.target))return;
    event.stopPropagation();
    if(event.type==='pointerdown')camera.hop.hurry();
    else event.preventDefault();
  }
  // The last step moves the boat, so take it before the frame is composed.
  function advance(dt){
    const {hop}=camera;
    if(!hop)return;
    if(!hop.going&&!onWay()){camera.hop=null;return}
    if(!hop.advance(dt))return;
    // Closing clears the trip, so finish from our own copy.
    screen.close();hop.done();
  }

  // Each of these says why it can't leave, or returns nothing once under way.
  const excuse=(reason,otherwise)=>reason||(trip.phase!=='idle'?'Finish your throw first':otherwise);
  function steerToCall(jump){
    let reason;
    const peer=choices.distress();
    if(peer&&traffic.response.go(peer,jump,message=>{reason=message}))return screen.close();
    hint.textContent=excuse(reason,'Rescue unavailable');
  }
  // Poles fill up while the player looks at the chart, so find a free one again.
  function claimPole(){
    const line=trip.lines.live.get(pilot.target.crewLine.seat);
    const point=line&&fishingBerth(line,boat.clearance,traffic.peers,traffic.seat);
    if(point)pilot.select(point);
    else hint.textContent='No free pole here';
    return !!point;
  }
  function steer(jump){
    if(traffic.patrol?.active)return;
    if(list.value.startsWith('sos'))return steerToCall(jump);
    if(pilot.target.crewLine&&!claimPole())return;
    let reason;
    if(navigate(jump,message=>{reason=message}))screen.close();
    else hint.textContent=excuse(reason,'Blocked · try again');
  }
  function travel(jump){
    if(!picker.selected)return;
    if(jump&&onWay())return depart();
    // Auto Drive keeps the flag as its own destination, so closing the chart
    // mustn't call the trip off. Put it back if the boat couldn't leave.
    const {hop}=camera;
    camera.hop=null;
    steer(jump);
    if(!screen.visible())return;
    camera.hop=hop;
    picker.feedback(boat.disabled?'Motor disabled':hint.textContent);
  }
  return {sail,onWay,callOff,hurry,advance,travel};
}

// Draws the chart and its readings from the bottom layer up.
function chartPainter({basin,traffic,boat,trip,pilot,here,navigation,instrument,picker,canvas,camera,history},choices,onWay){
  const ctx=canvas.getContext('2d');
  const chartLabel=canvas.getAttribute('aria-label');
  const buildings=waterfrontShade(basin.shore);
  // Approximate the bend of Palmetto Boulevard between the two rows.
  const road=Array.from({length:216},(_,i)=>{
    const {x,z,dx,dz}=oceanFront(250+i*30);
    const r=79+clamp((176*UNIT-x)/154)*12;
    return [x+dx*r,z+dz*r];
  });
  // Set while North America is on the canvas. Says whether a tap hit Edisto.
  let hitEdisto,flags=[],barWidth;
  function clearLocator(){
    if(!hitEdisto)return;
    hitEdisto=null;
    canvas.setAttribute('aria-label',chartLabel);
    el('outward').disabled=false;
  }
  // Most readings are the same as last frame. Leave those nodes alone.
  const put=(node,text)=>{if(node.textContent!==text)node.textContent=text};
  function updateReadings(){
    const {hop,overview}=camera;
    const {lat,lon}=locationOf(boat.x,boat.z);
    const location=(here?here.name||here.detail:placeName(boat.x,boat.z))||'Unnamed water';
    const locator=overview==='america'&&!instrument.depthActive;
    put(el('waterway'),hop?hop.to.name:locator?'North America':location);
    put(el('fix'),hop?hop.score:'≈ '+lat.toFixed(4)+'°N '+(-lon).toFixed(4)+'°W');
    const bearing=String((Math.round(boat.yaw*180/Math.PI)%360+360)%360).padStart(3,'0')+'°';
    const speed=(Math.abs(boat.speed)*KNOTS).toFixed(1),depth=Math.max(0,trip.flow.depth*FEET).toFixed(1);
    put(el('track'),hop?rangeText(hop.distance*(1-hop.along)):'HDG '+bearing);
    put(el('vLive'),speed);put(el('zLive'),depth);
  }
  // Match the canvas to its box. Resizing one also clears it.
  function fitCanvas(w,h,ratio){
    const width=Math.round(w*ratio),height=Math.round(h*ratio);
    if(canvas.width===width&&canvas.height===height)return false;
    canvas.width=width;canvas.height=height;
    return true;
  }
  // The continent never moves, so paint it once and leave it up.
  function drawAmerica(w,h,ratio,resized){
    if(hitEdisto&&!resized)return;
    canvas.setAttribute('aria-label','North America. Edisto Island is on the Atlantic coast of South Carolina, USA. Zoom in for the ACE Basin.');
    el('outward').disabled=true;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    hitEdisto=instrument.drawLocator(ctx,w,h);
  }
  // Use the longest round distance (1, 2 or 5 times a power of ten) that fits.
  function updateScaleBar(){
    const {zoom}=camera;
    const bar=10**Math.floor(Math.log10(Math.max(1,85/zoom)));
    const distance=bar*(bar*5*zoom<=95?5:bar*2*zoom<=95?2:1);
    if(distance*zoom!==barWidth)el('scaleBar').style.width=(barWidth=distance*zoom)+'px';
    put(el('scaleBar'),distance>=1000?distance/1000+' km':distance+' m');
  }
  // The water, its names and everything moored or moving on it. These fade
  // out together as the camera comes down.
  function drawSurroundings(view){
    const {X,Y,compact,symbols,caption,reserve}=view;
    ctx.save();ctx.globalAlpha=symbols;
    if(symbols>0){
      const cell=trip.weather?.cell;
      if(cell)radar(ctx,cell,X(cell.x),Y(cell.z),view.zoom);
      nameWaters(view);
      nameIslands(view);
      drawBeachfront(view,road,buildings);
      drawDocks(view,basin.shore.piers);
      drawChannels(view,pilot.route.length>0,history);
      chartSites(ctx,X,Y,view.zoom,compact,pilot.target,caption,(x,y)=>reserve(x,y+4,14));
      drawAids(view);
      drawFleet(view,traffic.fleet,pilot.target,boat);
      drawRamps(view,traffic.ramps,pilot.target);
      nameOwnPoles(view,trip.own);
      drawLandmarks(view,pilot.target);
    }
    ctx.restore();
  }
  // The officer or rival skiff, in the chase now or waiting along a pole line.
  function drawPatrol(view){
    const patrol=patrolContact(traffic);
    const skiff=patrol??instrument.missions?.poleLine?.course.skiff;
    if(skiff)drawShip(view,skiff,view.compact?13:17,skiff.owner||patrol?.station?.owner?'#ff912f':'#348aff');
  }
  // Where the player is going: the course, the spots to pick from and any mission.
  function drawPlans(view){
    const {hop}=camera,{missions}=instrument,finish=missions?.destination;
    drawRoute(view,boat,pilot.route);
    // A mission under way hides the old destination until the player picks one.
    const selected=hop||pilot.target.course||(finish||missions?.remaining)&&!picker.selected?null:pilot.target;
    drawSpots(view,selected,boat,picker.selected);
    const isChosen=point=>hop?point.course===hop.to.course:
      point===missions.waypoint||point===pilot.target&&(navigation.marked||picker.selected);
    flags=choices.starts&&!missions.active?drawFlags(view,choices.starts,boat,isChosen,picker.selected):[];
    if(finish)drawFinish(view,finish);
    else missions?.plot(ctx,view.X,view.Y);
  }
  // `nearby` boats are too close to label apart, so count them in this one.
  function drawSelf(view,nearby){
    if(view.symbols<=.1)return;
    const {hop}=camera,now=hop&&drawHop(view,hop);
    const label=nearby?'YOU + '+nearby+' nearby':view.compact?'YOU':trip.skipper.name+' · YOU';
    // During a search the marks left to reach matter more than this name.
    const named=nearby||!instrument.missions?.remaining?.length;
    drawPlayer(view,hop?.going?now:boat,named?label:'');
  }
  function draw(){
    updateReadings();
    if(instrument.depthActive)return;
    choices.refreshCalls();choices.refreshLines();
    const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio,1.65);
    const resized=fitCanvas(w,h,ratio);
    if(camera.overview==='america')return drawAmerica(w,h,ratio,resized);
    clearLocator();
    camera.followBoat();
    const {x:px,z:pz,zoom,blend,overview,hop}=camera;
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    updateScaleBar();
    const view=chartView(ctx,{w,h,px,pz,zoom,blend,compact:camera.wide(),wholeBasin:overview==='basin'});
    drawSurroundings(view);
    if(trip.lines)drawCrewLines(view,trip.lines.live.values());
    const vortex=trip.weather?.vortex;
    if(vortex)drawWaterspout(view,vortex,boat);
    drawPatrol(view);
    const nearby=drawPeers(view,traffic.peers.values(),boat);
    drawPlans(view);
    drawSelf(view,nearby);
    drawCalls(view,traffic.peers.values());
    // Keep names clear of the Jump bar while a mission trip shows it.
    view.letter(hop&&picker.selected?59:3);
    picker.project(view.X,view.Y,onWay());
  }
  return {draw,clearLocator,flags:()=>flags,hitsEdisto:(x,y)=>hitEdisto?.(x,y)};
}

export function makeAtlas(basin,traffic,boat,trip,changeView,pilot,navigate,here,port,redraw,instrument,arrived){
  const panel=el('chartroom'),canvas=el('region'),echo=el('echoFull');
  const {picker}=instrument;
  const navigation=helmBearing(boat,pilot,el('pilotStatus'),arrived,()=>instrument.missions?.clearOffer(),
    course=>instrument.missions?.go(course));
  const base=plotter(basin,port),history=[];
  const camera=chartCamera({boat,trip,canvas,picker});
  // Everything the parts below share. Each takes only what it needs.
  const chart={basin,traffic,boat,trip,pilot,navigate,here,navigation,instrument,picker,canvas,camera,history};
  const choices=chartChoices(chart);
  const trips=chartTrips(chart,choices,{visible,toggle,close,draw:()=>painter.draw()});
  const painter=chartPainter(chart,choices,trips.onWay);
  const pick=tapTargets(chart,choices,painter.flags);
  const touches=chartTouch(canvas,camera,tapped);
  // Leaving the page pauses the trip, which opens the chart. A phone's window can
  // measure nothing by then, so lay the chart out again on return.
  let last=-1,unseen=false;

  function visible(){
    return !panel.hidden;
  }
  function close(){
    if(!visible())return;
    picker.dismiss();leavePlot();
    trips.callOff();
    panel.hidden=true;choices.target=null;touches.clear();
    el('game').classList.remove('liveChart');
    el('hud').inert=false;el('overhead').setAttribute('aria-expanded','false');
    document.activeElement.blur();
    changeView(false);
  }
  // Open on the marks left to search for, or on the boat.
  function openingView(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const area=searchArea(boat,instrument.missions?.remaining,w,h);
    camera.tracking=null;
    camera.aim(area??boat,area?.zoom??openingZoom(w,h));
    camera.follow=!area;
  }
  // Announce once on open. Panning and the per-frame fix must stay quiet.
  function announcePlaces(){
    el('nearPlaces').replaceChildren(...nearbyPlaces(boat).map(text=>{
      const line=document.createElement('li');
      line.textContent=text;
      return line;
    }));
  }
  function toggle(){
    if(visible())return close();
    enterPlot(redraw);
    panel.hidden=false;el('overhead').setAttribute('aria-expanded','true');
    el('game').classList.add('liveChart');
    el('game').classList.remove('clean');
    changeView(true);
    unseen=document.hidden;
    openingView();
    camera.frame();painter.draw();updateEcho();
    announcePlaces();
    panel.focus({preventScroll:true});
  }
  function tapped(e){
    if(instrument.closeSettings())return;
    const [dx,dy]=plotOffset(canvas,e);
    if(camera.overview==='america'){
      if(painter.hitsEdisto(dx+canvas.clientWidth/2,dy+canvas.clientHeight/2))camera.wholeBasin();
      return;
    }
    if(picker.tap(e,dx,dy))return;
    if(pick(dx,dy)===false)return;
    picker.choose(choices.pinned(),false,e);painter.draw();
  }

  // A restored 2D context has an empty bitmap even at the same size.
  // Repaint immediately when paused, or on return from the sonar page.
  canvas.addEventListener('contextrestored',()=>{
    painter.clearLocator();
    if(visible())painter.draw();
  });
  // Capture these before the chart's own controls see them.
  for(const type of ['pointerdown','pointerup','click'])panel.addEventListener(type,trips.hurry,true);
  el('overhead').onclick=toggle;
  el('chartClose').onclick=close;
  el('extent').onclick=()=>{picker.dismiss();camera.wholeBasin()};
  el('follow').onclick=()=>{picker.dismiss();camera.center()};
  el('inward').onclick=()=>{
    // Zoom in from the whole basin toward the boat, not its empty middle.
    if(camera.overview){camera.x=boat.x;camera.z=boat.z}
    camera.setZoom(camera.zoom*2);
  };
  el('outward').onclick=()=>camera.setZoom(camera.zoom/2);
  // Scroll over the boat to stay locked.
  canvas.onwheel=e=>{e.preventDefault();camera.setZoom(camera.zoom*Math.exp(-e.deltaY*.002),e)};
  choices.list.onchange=()=>{
    if(choices.selectListed()===false)return;
    camera.frame();picker.choose(choices.pinned(),true);painter.draw();
  };
  el('autoDrive').onclick=()=>trips.travel(false);
  el('jump').onclick=()=>trips.travel(true);

  function updateEcho(){
    const w=echo.clientWidth,h=echo.clientHeight;
    if(!w||!h)return;
    if(echo.width!==w||echo.height!==h){echo.width=w;echo.height=h}
    echogram(echo,h<64);
    instrument.sample();
  }
  // Keep the track the chart draws behind the boat. A long gap is a jump, not a run.
  function recordTrack(){
    const moved=history.length?Math.hypot(history.at(-1).x-boat.x,history.at(-1).z-boat.z):0;
    if(moved>120)history.length=0;
    if(!history.length||moved>5){
      history.push({x:boat.x,z:boat.z});if(history.length>1600)history.shift();
    }
  }
  function update(time){
    // The helm stops sampling while the rod is out. Keep its depth history
    // current without painting a hidden instrument.
    if((visible()||trip.angling)&&sounding(time,boat,trip.flow.depth*FEET)&&visible())updateEcho();
    recordTrack();
    if(unseen&&!document.hidden&&innerWidth){
      unseen=false;
      if(visible()){openingView();camera.frame();updateEcho()}
    }
    if(visible()&&(time-last>.016||time===last)){painter.draw();last=time}
  }
  const plotted=()=>visible()&&!instrument.depthActive&&camera.overview!=='america';
  function render(renderer){
    const {x,z,zoom,blend}=camera;
    if(plotted())base(renderer,x,z,zoom,blend,trip.flow.level);
  }
  // The world is hidden once the chart has fully faded in.
  const covered=()=>visible()&&camera.blend===1;
  return {bearing:navigation,prepare:base.prepare,frame:camera.frame,update,render,close,toggle,visible,
    sail:trips.sail,advance:trips.advance,callOff:trips.callOff,
    selectRescue:choices.selectRescue,endRescue:choices.endRescue,
    get sailing(){return !!camera.hop},
    // Something is missing that a paused trip won't draw by itself.
    get unready(){return visible()&&unseen||plotted()&&base.unready},
    opaque:()=>covered()&&!camera.hop?.loading,
    missionsChanged(){choices.refreshMissions();if(visible())painter.draw()},
    // The bank at the far end gets ready while the chart covers the water.
    get nextBank(){
      if(camera.hop)return camera.blend===1?camera.hop.to:null;
      return covered()&&choices.target===pilot.target?pilot.approach:null;
    },
    reset(){choices.forgetRescue();history.length=0;choices.selectSpot(0);close()}};
}
