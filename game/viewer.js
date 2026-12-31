import {iceChest} from './fishing/cooler.js';
import {fitted} from './boats.js';
import {limit,netCount} from './missions/patrol.js';
import {supperNote} from './shore/wharf.js';
import {species,describe,fishImpact} from './fishing/creel.js';
import {showFishNotes} from './fishing/fish-notes.js';
import {clamp} from './basin.js';
import {el} from './hud.js';
import {specials} from './missions/tins.js';
import {flavors,firstSnack,snackNote} from './missions/provisions.js';

// This view borrows the game renderer while the boat and trip clock pause.
export function makeViewer(renderer,onExit,environment,cheer,deck){
  const dialog=el('viewer'),tank=el('tank'),next=el('continueTrip');
  const pointers=new Map();
  let chest,yaw,tilt,zoom,wonAt,returnToMenu;
  const party=el('hootenanny');
  for(let i=0;i<54;i++){
    const flag=document.createElement('i');
    flag.style.cssText='--x:'+((i*61)%100)+'vw;--tilt:'+((i*37)%50-25)+'vw;--delay:'+((i*19)%50)/40+'s';
    party.append(flag);
  }
  function refresh(){el('scaleText').textContent=Number(zoom.toFixed(1))+'×'}
  function reset(){
    pointers.clear();
    yaw=-.087;tilt=.937;zoom=1;
    refresh();
  }
  const canCount=el('canCount'),list=el('canList');
  const bag=el('bagCount'),kinds=el('bagList'),find=el('findNotice');
  function showFind(kind,label,quantity=0,best=0){
    const name=el('findName');
    name.textContent=label;
    if(quantity){
      const record=document.createElement('span');
      record.textContent='× '+quantity+(best?' · Best '+best+' in':'');
      name.append(' ',record);
    }
    showFishNotes(el('coolerFish'),kind);
    find.hidden=!label;
  }
  function showBag(visible){
    if(visible)inventory(false);
    bag.setAttribute('aria-expanded',visible);
    kinds.hidden=!visible;
    if(visible)kinds.scrollTop=0;
  }
  bag.onclick=()=>showBag(kinds.hidden);
  function catches(creel,afterHaul){
    showBag(false);kinds.replaceChildren();showFind(null,'');
    const total=creel?creel.rodCount+creel.finds:0;
    bag.hidden=!total;
    if(!total)return;
    bag.textContent='Catch · '+total+' ▾';
    const current=afterHaul?creel.lastNet:creel.lastRod||creel.lastNet;
    if(current){
      const row=creel.items.get(current.kind);
      chest.display(current.kind,afterHaul,current.size,fishImpact(creel,current.kind));
      showFind(current.kind,(afterHaul?'Also in the net · ':'')+describe(current),row.count>1?row.count:0);
    }
    const title=document.createElement('small');
    title.textContent=creel.rodCount+' on rod · '+creel.finds+' net finds';
    kinds.append(title);
    for(const [kind,{count,best}] of creel.items){
      const row=document.createElement('button'),qty=document.createElement('b');
      const name=species[kind].name;
      row.type='button';row.textContent=name;
      qty.textContent='× '+count;row.append(qty);
      row.onclick=()=>{
        chest.display(kind,false,best,fishImpact(creel,kind));
        showFind(kind,name,count,best);
        showBag(false);bag.focus();
      };
      kinds.append(row);
    }
  }
  function inventory(visible){
    if(visible)showBag(false);
    canCount.setAttribute('aria-expanded',visible);
    list.hidden=!visible;
  }
  canCount.onclick=e=>{
    inventory(list.hidden);
    if(!list.hidden&&!e.detail)list.querySelector('button:enabled')?.focus();
  };
  // What didn't fit, split into what was there and what just came aboard.
  function surplus(trip,haul=trip.latestHaul){
    const spare=trip.creel?.spare||0,falling=spare?Math.min(spare,haul?haul.caught-haul.stored:0):0;
    return {falling,lying:spare-falling};
  }
  // Keep the helm live while the new catch lands on the existing ice.
  function missionPour(trip,cans){
    leaveDeck();
    chest??=iceChest(renderer,environment);
    chest.load(trip.latestHaul,true,cans,surplus(trip));
    chest.lift(deck);
    aboard=pouring=true;spilling=!!trip.creel.spare;lastHaul=undefined;
  }
  function missionCamera(dt,orbit,pitch){
    // A wide screen cuts off the deck in front, and an upright one the deck
    // beside it, so stand back for a spill that lands there.
    const wide=innerWidth>innerHeight||fitted(deck.model).cooler.endwise;
    chest.render(Math.min(dt,.06),clamp(-.087+orbit,-1.32,1.32),clamp(.937+pitch,.5,1.53),spilling&&wide?.76:1,deck.impact);
  }
  // A fourth real boat camera shares the physical stern mount. It has
  // no dialog, audio event or game-clock pause. Refill only on a change.
  let aboard=false,pouring=false,spilling=false,lastHaul,lastFind,lastCans
  function leaveDeck(){
    if(!aboard)return
    if(pouring)deck.stopPour()
    chest.stow()
    aboard=pouring=false
  }
  function deckCamera(trip,cans,dt,orbit,pitch,magnification){
    const specimen=trip.creel?.lastRod||trip.creel?.lastNet
    if(!aboard||lastHaul!==trip.latestHaul||lastFind!==specimen||lastCans!==cans.length){
      chest??=iceChest(renderer,environment)
      chest.load(trip.latestHaul,false,cans,surplus(trip))
      if(!aboard)chest.lift(deck)
      if(specimen)chest.display(specimen.kind,false,specimen.size)
      aboard=true;lastHaul=trip.latestHaul;lastFind=specimen;lastCans=cans.length
    }
    chest.render(Math.min(dt,.06),clamp(-.087+orbit,-1.32,1.32),
      clamp(.96+pitch,.5,1.53),clamp(.93/magnification,.78,2.1))
  }
  function open(trip,afterHaul,cans=[],fromMenu=false){
    leaveDeck();
    returnToMenu=fromMenu&&!afterHaul;
    const back=el('back'),label=returnToMenu?'Back to menu':'Close cooler';
    back.title=label+' (Esc)';back.setAttribute('aria-label',label);
    inventory(false);canCount.hidden=!cans.length;
    canCount.textContent=cans.length+(cans.length===1?' snack':' snacks')+' · '+new Set(cans).size+'/'+flavors.length+' ▾';
    list.replaceChildren();
    // Show the newest pickup's section first, within reach on short screens.
    const sections=[[0,specials,'Bean cans'],[specials,firstSnack,'Edisto specials'],
      [firstSnack,flavors.length,'Bait shop snacks']];
    const newest=sections.findIndex(([start,end])=>cans.at(-1)>=start&&cans.at(-1)<end);
    if(newest>0)sections.unshift(...sections.splice(newest,1));
    for(const [start,end,heading] of sections){
      const title=document.createElement('small');
      title.textContent=heading;list.append(title);
      for(let i=start;i<end;i++){
        const name=flavors[i],qty=cans.reduce((n,j)=>n+(i===j),0);
        const row=document.createElement('button'),amount=document.createElement('strong');
        row.type='button';row.disabled=!qty;
        amount.textContent=qty||'–';
        row.textContent=name;row.append(amount);list.append(row);
        row.onclick=()=>{
          chest.display(i);
          const note=snackNote(i),item=qty>1?name+' × '+qty:name;
          showFind(null,note?item+' · '+note:item);
          inventory(false);canCount.focus();
        };
      }
    }
    list.scrollTop=0;
    const haul=trip.latestHaul;
    const shrimp=netCount(trip.creel);
    const over=afterHaul&&haul?.caught>0&&shrimp>limit.shrimp;
    const notice=el('limitNote');
    notice.hidden=shrimp<limit.shrimp-112;
    if(!notice.hidden)notice.textContent='Trip limit · '+shrimp+' / '+limit.shrimp+' shrimp';
    const celebrate=trip.topped&&afterHaul&&!over;
    party.hidden=true;
    wonAt=celebrate?.85+1.86*(haul.stored-1)/Math.max(12,haul.stored):Infinity;
    if(!chest)chest=iceChest(renderer,environment);
    chest.load(haul,afterHaul,cans,surplus(trip));
    chest.lift(deck);
    catches(trip.creel,afterHaul);
    reset();
    el('haulId').textContent=haul?'Haul '+String(haul.number).padStart(2,'0')+(trip.report?' · '+trip.report:''):'Ice chest';
    el('landed').textContent=!haul?(bag.hidden?'Fresh ice':'Trip catch'):haul.caught?'+'+haul.caught+' shrimp':'Empty net';
    const stub=el('previous'),ticket=!afterHaul&&trip.creel?.supper;
    stub.classList.toggle('scaleStub',!!ticket);
    stub.textContent=ticket?'B&B · $'+ticket.paid+' paid\n'+supperNote(trip):
      haul?haul.before+' already on ice':bag.hidden?'Ready for the first haul':'Tap Catch to inspect a find';
    const overflow=trip.creel?.spare||0;
    el('fact').textContent=trip.total+' / '+trip.capacity+' shrimp'+(overflow?'  ·  '+overflow+' on deck':'');
    el('dump').hidden=!haul?.caught;
    next.textContent=over?'Take helm':'Back to boat';
    dialog.hidden=false;el('hud').inert=true;
    next.focus();
  }
  function close(back=false){
    deck.stopPour();
    pointers.clear();chest.stow();dialog.hidden=true;
    el('hud').inert=false;
    onExit(back&&returnToMenu);
  }
  function magnify(factor){
    zoom=clamp(zoom*factor,.78,2.1);refresh();
  }
  el('less').onclick=()=>magnify(.8);el('more').onclick=()=>magnify(1.25);
  el('scaleText').onclick=reset;
  // Dismiss returns to the opener. The primary action resumes the trip.
  el('back').onclick=()=>close(true);
  next.onclick=()=>close();
  el('dump').onclick=()=>{deck.stopPour();chest.replay();reset();next.focus()};
  tank.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0018))};
  let lastTap=0;
  tank.ondblclick=reset;
  tank.onpointerdown=e=>{
    if(e.pointerType==='touch'){
      if(!pointers.size && e.timeStamp-lastTap<280)reset();
      lastTap=pointers.size?0:e.timeStamp;
    }
    tank.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  };
  tank.onlostpointercapture=e=>pointers.delete(e.pointerId);
  tank.onpointermove=e=>{
    const a=pointers.get(e.pointerId);if(!a)return;
    pointers.set(e.pointerId,e);
    if(pointers.size===2){
      const b=Array.from(pointers.values()).find(p=>p!==e);
      const dist=p=>Math.hypot(p.clientX-b.clientX,p.clientY-b.clientY);
      magnify(dist(e)/Math.max(1,dist(a)));
      return;
    }
    const dx=e.clientX-a.clientX,dy=e.clientY-a.clientY;
    yaw=clamp(yaw-dx*.009,-1.32,1.32);
    tilt=clamp(tilt+dy*.009,.5,1.53);
  };
  function key(e){
    if(e.type!=='keydown')return;
    if(e.key==='Escape'&&!kinds.hidden){showBag(false);bag.focus();return}
    if(e.key==='Escape'&&!list.hidden){inventory(false);canCount.focus();return}
    if(e.key===' '&&(e.target===el('back')||e.target===canCount||e.target===bag||e.target.id==='iceMic'||kinds.contains(e.target)||list.contains(e.target)))return;
    if(e.key==='Escape'||e.key.toLowerCase()==='i'||e.key===' '){
      e.preventDefault();
      if(!e.repeat)close(e.key!==' ');
      return;
    }
    if(e.key==='+'||e.key==='=')magnify(1.25);
    if(e.key==='-')magnify(.8);
    if(e.key==='0')reset();
    if(e.key==='Tab'){
      const buttons=Array.from(dialog.querySelectorAll('button:enabled')).filter(b=>b.offsetWidth);
      const step=e.shiftKey?-1:1;
      buttons[(buttons.indexOf(document.activeElement)+step+buttons.length)%buttons.length].focus();
      e.preventDefault();
    }
  }
  // Use the regular deck mount, ice and shrimp. The title camera stays
  // in the game scene and this demonstration never enters the trip log.
  function titlePour(){
    leaveDeck();
    chest??=iceChest(renderer,environment);
    chest.load(null);
    chest.lift(deck);
    return chest;
  }
  // Build the chest and its shaders before anyone asks for the cooler.
  const rehearsal={
    parts(){
      if(!chest){chest=iceChest(renderer,environment);chest.load(null)}
      return chest.parts();
    },
    show(part,draw){chest.rehearse(part,deck,draw)},
    get over(){return !!chest?.shown}
  };
  return {get furled(){return !!chest?.furled},open,key,titlePour,deckCamera,missionPour,missionCamera,leaveDeck,
    get pouring(){return pouring},rehearsal,render(dt){
    chest.render(dt,yaw,tilt,zoom,deck.impact);
    if((wonAt-=dt)<=0){
      wonAt=Infinity;
      party.hidden=false;
      cheer();
    }
  }};
}
