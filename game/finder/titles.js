// Painted titles over the live helm: a new region, a mission or a citation.
// They never ask for anything and never cover trouble.
import {markerPen} from './marker.js';
import {inks,shapeOf} from '../logo-lettering.js';
import {ARRIVE} from '../letter-show.js';

const river=inks.face,creek='#187a4c',open='#0c7f86',land='#c2500f';
const cream='#fff6d8',gold='#ffd92e';
// The chart names about ninety waters. Only these get a title. The rest
// change the name on the depthfinder. After the color comes a nearby place
// and the radio call that may go with it.
export const regions=new Map([
  ['Big Bay Creek',[creek,'Live Oak Landing','live-oak-shirt']],
  ['Mosquito Creek',[creek,'Bennett’s Point','creek-plates']],
  ['Fenwick Cut',[creek,'South Edisto to the Ashepoo','fenwick']],
  ['South Edisto River',[river,undefined,'south']],
  ['North Edisto River',[river,'Steamboat Landing','steamboat']],
  ['Ashepoo River',[river,undefined,'ash']],
  ['Dawhoo River',[river,'Dawhoo Bridge','dawhoo-road']],
  ['Coosaw River',[river,undefined,'coosaw']],
  ['St. Helena Sound',[open,'Otter Island','helena']],
  ['Atlantic Ocean',[open,undefined,'forty']],
  ['Edisto Beach',[land,undefined,'pinball']],
  ['Botany Bay',[land,'Boneyard beach','bay']],
  ['Deveaux Bank',[land,'Seabird colony','birds']],
  ['Hunting Island',[land,'Hunting Island Light','light']]
]);
export const wins={
  ticket:'Local Catch!',wedding:'For Luck!',butter:'Cake Delivered!',stern:'Backed In!',
  paper:'Front Page!',pinball:'High Score!',bridge:'All Clear!',tow:'Home Safe!',
  radio:'Loud and Clear!',photo:'Got It!',
  'edisto-beans':'Bean There!','sound-pots':'Pot Luck!','fenwick-bend':'Beat It!',
  'inlet-buckets':'All Aboard!','edisto-jump':'Stuck It!','ashepoo-throw':'Good Throw!',
  'mosquito-bonanza':'Bonanza!','ice-run':'Still Cold!','four-at-the-dock':'Later, Gators!',
  'blue-cooler':'Special Delivery!','cut-the-line':'Cut Loose!'
};

// Each region gets one title a trip, with a rest between them. Arriving at a
// bad moment drops the title until the boat comes back another time.
export function regionTitles(rest=120){
  const seen=new Set(),finished=new Set();
  let supper=false;
  let last='',until=-Infinity;
  return {
    completed:id=>finished.has(id),
    complete(id){finished.add(id)},
    enter(name,time,blocked){
      if(!name||name===last)return;
      const first=!last;
      last=name;
      // The landing already has the port's name on it.
      // Coming back to a landing after two different runs earns one
      // invitation, even if the creek already had a title on the way out.
      // A direct chart jump to B&B actually lands on Bennett’s Point.
      const home=!supper&&finished.size>=2&&
        (name==='Big Bay Creek'||name==='Mosquito Creek'||name==='Bennett’s Point');
      if(first||blocked)return;
      if(!home&&(!regions.has(name)||time<until||seen.has(name)))return;
      seen.add(name);
      until=time+rest;
      const [color,sub,call]=regions.get(name)??[creek];
      if(home){
        supper=true;
        return {text:name,color,sub,call:'foil'};
      }
      // Don't ask somebody to invite Earl once he's already been asked, or
      // count plates after supper.
      const settled=name==='Big Bay Creek'?supper||finished.has('four-at-the-dock'):name==='Mosquito Creek'&&supper;
      return {text:name,color,sub,call:settled?undefined:call};
    },
    reset(){seen.clear();finished.clear();supper=false;last='';until=-Infinity}
  };
}

// Put a long name on two lines where the screen is taller than it is wide.
export function titleLines(text,tall){
  const cut=text.lastIndexOf(' ');
  return tall&&cut>0&&text.length>11?[text.slice(0,cut),text.slice(cut+1)]:[text];
}

// Above the letters on a tall screen. A wide one has no height to spare, so
// they lean out from the left side instead.
const critters={
  gull:{image:'gull.webp',width:.5,left:.27,room:.2,rise:.215,side:-.27},
  redfish:{image:'redfish.webp',width:.4,left:.5,room:.13,rise:.15,side:-.26}
};
const asset=name=>new URL(name,import.meta.url).href;

// Seconds a title takes to leave.
const LEAVE=.42;
const clamp01=x=>Math.min(1,Math.max(0,x));

export function mountTitles(game,hud,reduced,onRegion,soon){
  const box=document.createElement('div'),pal=document.createElement('img');
  box.id='lettering';box.hidden=true;box.setAttribute('aria-hidden','true');
  pal.alt='';pal.hidden=true;
  box.append(pal);
  game.insertBefore(box,hud);
  const waters=regionTitles();
  let canvas,pen,title,age=0,ends=0,drawn='',width=0,height=0,sky={top:0,right:0},ready=false,aside=false;
  const brush=new FontFace('Surf Brush','url("'+asset('knewave.woff2')+'")');
  brush.load().then(()=>{document.fonts.add(brush);ready=true},()=>{});
  // The animals come with a win or a citation, never with the first frame.
  Promise.resolve(soon).then(()=>{for(const {image} of Object.values(critters))new Image().src=asset(image)});

  function getPen(){
    if(pen)return pen;
    canvas?.remove();
    canvas=document.createElement('canvas');
    // iOS can take the context back in the background. Start over next time.
    canvas.addEventListener('webglcontextlost',()=>{pen=undefined;clear()});
    box.append(canvas);
    return pen=markerPen(canvas);
  }
  function clear(){
    title=undefined;box.hidden=true;box.style.transform='';pal.hidden=true;drawn='';
    pen?.clear();
  }
  // Letters start below the keys, the mission bar and any words on the radio.
  // A sideways phone puts those words by the mic, so stay left of them.
  function openSky(){
    const frame=game.getBoundingClientRect(),area={top:8,right:frame.width};
    if(title.alone)return area;
    // You're still at the wheel. On a wide screen, leave the middle to the
    // boat and the water ahead.
    if(title.beside&&frame.width>frame.height)area.right=frame.width*.42;
    for(const node of hud.querySelectorAll('.tools button,.compass,#courseBar,#toast,#pilotStatus,#callCaption')){
      const r=node.getBoundingClientRect(),left=r.left-frame.left;
      if(r.height<2||r.top-frame.top>frame.height*.45)continue;
      if(node.id==='callCaption'&&left>frame.width*.55)area.right=Math.min(area.right,left-8);
      else area.top=Math.max(area.top,r.bottom-frame.top);
    }
    return area;
  }
  const crowded=()=>{
    const {top,right}=openSky();
    return top>sky.top+2||right<sky.right-2;
  };
  function compose(){
    width=game.clientWidth;height=game.clientHeight;
    const critter=critters[title.critter],tall=height>width,lines=titleLines(title.text,tall);
    const room=tall?critter?.room??0:0,two=lines.length>1;
    // An upright phone is as wide as the title. Leave room to zoom.
    const wide=tall?.84:.96;
    // Measure in widths of the lettering, then scale the lot to fit the sky.
    // Two lines share one letter size, so a short word isn't blown up.
    const shapes=lines.map(shapeOf),deep=two?Math.min(.92,wide)/Math.max(...shapes):Math.min(title.critter==='gull'?.25:.29,wide/shapes[0]);
    const row=two?Math.min(.3,deep):deep,step=row*(two?.84:1);
    const notes=[title.sub&&[title.sub,.066,cream],title.note&&[title.note,.078,gold]].filter(Boolean);
    const depth=.03+room+step*(lines.length-1)+row+notes.reduce((sum,n)=>sum+n[1]*1.42,0)+.03;
    sky=openSky();
    // During a pour, keep the words on the raised lid and the ice clear.
    const top=sky.top+4,space=title.pour&&tall?Math.max(72,height*.36-top):Math.max(height*.3,height*.45-top);
    // Room to spare keeps the letters modest. They would fill a phone's sky.
    const u=Math.min(width,560,space/(depth+(title.spare??0)),sky.right*.8);
    // The grain keeps its size, so small letters need a steadier hand.
    const rough=Math.min(1,u/380);
    let y=.03+room;
    const edge=y,list=[];
    lines.forEach((text,i)=>{
      const w=Math.min(wide,row*shapes[i]),x=two?i?Math.min(.98-w/2,.6):Math.max(.02+w/2,.4):.5;
      list.push({text,box:{x:x*u,y:(y+row/2)*u,w:w*u,h:row*u},color:title.color,late:i*.16});
      y+=i<lines.length-1?step:row;
    });
    for(const [text,scale,color] of notes){
      list.push({text,font:'"Surf Brush"',size:scale*u,x:.52*u,y:(y+scale*.6)*u,max:.88*u,color,
        seed:2+list.length,rough:.45*rough,late:.3+list.length*.08});
      y+=scale*1.42;
    }
    Object.assign(box.style,{width:u+'px',height:depth*u+'px',left:Math.min((width-u)/2,sky.right-u)+'px',top:top+'px'});
    // The keys on a win hang under the letters and stay when they leave.
    game.style.setProperty('--title-end',game.getBoundingClientRect().top+top+depth*u+'px');
    // Letters fly a little outside their box.
    const air=.09*u;
    for(const line of list){
      if(line.box){line.box.x+=air;line.box.y+=air}else{line.x+=air;line.y+=air}
    }
    Object.assign(canvas.style,{left:-air+'px',top:-air+'px',width:u+air*2+'px',height:depth*u+air*2+'px'});
    pen.set(list,u+air*2,depth*u+air*2,Math.min(2,Math.max(1.5,devicePixelRatio||1)));
    pal.hidden=!critter;
    if(critter){
      pal.src=asset(critter.image);
      pal.className=title.critter;
      Object.assign(pal.style,{width:critter.width*u+'px',left:(tall?critter.left:critter.side+.5-row*shapes[0]/2)*u+'px',
        top:(tall?edge-critter.rise:edge+row*.5-critter.width*.46)*u+'px'});
      aside=!tall;
      pal.classList.toggle('aside',aside);
    }
  }
  // A phone's keys and radio sit right against the title.
  const tight=()=>Math.min(width,height)<600;
  // Drift closer, then carry on past the camera where there is room to.
  function zoom(){
    if(reduced()){box.style.transform='';return}
    const out=clamp01(1-(ends-age)/LEAVE);
    box.style.transform='scale('+((.9+.1*clamp01(age/.6)+.012*Math.max(0,age-.6))*(1+(tight()?0:.55)*out*out)).toFixed(4)+')';
  }
  // The letters move on every frame as they come and go. In between, hold each
  // pose like a cartoon shot a few frames at a time.
  function paint(){
    const still=reduced(),pose=still?0:Math.floor(age*3)%3,left=ends-age;
    const reveal=still?2:Math.min(2,Math.floor(age*12)/12/.5);
    const fade=left>.24?1:left>.12?.66:.33;
    const hop=still?6:Math.min(6,Math.floor((age-.45)*10));
    const busy=age<ARRIVE+.2||left<LEAVE,shown=still?undefined:busy?age:Math.floor(age*15)/15;
    const key=[shown,pose,reveal,fade,hop].join();
    if(key===drawn)return;
    drawn=key;
    pen.draw({age:shown,out:still?0:clamp01(1-left/LEAVE),tight:tight(),pose,show:reveal});
    box.style.opacity=fade;
    if(pal.hidden)return;
    const down=[1,.62,-.08,-.03,.03,0,0][Math.max(0,hop)];
    const tip=still||hop<6?0:[-1.6,0,1.4][pose];
    pal.style.opacity=hop<1?0:1;
    pal.style.transform=(aside?'translateX(':'translateY(')+down*70+'%) rotate('+tip+'deg)';
  }
  // Returns false when the plain card has to do the job.
  function show(next,seconds=2.6){
    if(!ready||game.matches('.clean,.liveChart')||!getPen()){clear();return false}
    title=next;age=0;ends=seconds;drawn='';
    box.hidden=false;
    compose();
    zoom();paint();
    return true;
  }
  return {show,clear,complete:waters.complete,completed:waters.completed,
    // Wipe a title off early, after leaving time to read it.
    finish(){if(title)ends=Math.min(ends,Math.max(age+LEAVE,1.1))},
    tick(dt,{name,time,blocked,trouble}){
      const region=waters.enter(name,time,blocked||!!title||!ready);
      if(region&&show({...region,region:true,spare:.11},3.6))onRegion?.(region.call);
      if(!title)return;
      if(trouble||title.region&&blocked){clear();return}
      age+=dt;
      if(age>=ends){clear();return}
      // Keys and captions can arrive after the title. Look on each frame of
      // the entrance, then once a pose.
      const look=age<.5||Math.floor(age*3)!==Math.floor((age-dt)*3);
      if(width!==game.clientWidth||height!==game.clientHeight||look&&crowded()){compose();drawn=''}
      zoom();paint();
    },
    reset(){waters.reset();clear()},
    get active(){return !!title}};
}
