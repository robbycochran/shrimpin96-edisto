// The CRT and its playback readouts live above the photo. Save links
// always point straight to the shutter's JPEG, even during playback.
export function tapeDeck(roll){
  const el=id=>document.getElementById(id);
  const print=el('photoPrint'),strip=el('negatives'),play=el('playTape'),save=el('savePrint');
  const shots=[];
  let current=0,timer;
  function state(){
    play.textContent=timer?'Ⅱ Pause':'▶ Play';
    el('tapeState').textContent=timer?'▶ PLAY':'Ⅱ STILL';
  }
  function stop(){
    clearInterval(timer);timer=null;
    state();
  }
  function pick(i){
    current=i;
    const shot=shots[i];
    print.src=shot.url;print.alt=shot.description;
    el('photoCaption').textContent=shot.name;
    const digits=n=>String(n).padStart(2,'0');
    el('frameCount').textContent=digits(shots.length-i)+' / '+digits(shots.length);
    save.href=shot.url;save.download='shrimpin-96-'+shot.taken+'.jpg';
    for(const [j,b] of Array.from(strip.children).entries())b.setAttribute('aria-pressed',String(i===j));
    reveal();
  }
  function reveal(){
    if(!roll.open||!shots.length)return;
    const thumb=strip.children[current];
    strip.scrollLeft=thumb.offsetLeft-(strip.clientWidth-thumb.offsetWidth)/2;
  }
  // Rotating to landscape moves the strip into the narrower side panel.
  new ResizeObserver(reveal).observe(strip);
  function select(i){
    stop();pick((i+shots.length)%shots.length);
  }
  function review(){
    el('photoReview').hidden=!shots.length;
    el('filmHelp').textContent=shots.length?shots.length+' / 36 · Save favorites before closing this tab.':'Use the white shutter to record your first frame.';
    if(!shots.length)return;
    for(const b of [el('previousPrint'),play,el('nextPrint')])b.disabled=shots.length<2;
    select(0);
  }
  el('openRoll').onclick=()=>{roll.showModal();review()};
  el('closeRoll').onclick=()=>roll.close();
  roll.onclose=()=>{stop();print.removeAttribute('src')};
  el('previousPrint').onclick=()=>select(current+1);
  el('nextPrint').onclick=()=>select(current-1);
  play.onclick=()=>{
    if(timer){stop();return}
    // The strip is newest first. Run the tape in shooting order.
    if(!current)pick(shots.length-1);
    timer=setInterval(()=>{
      if(!current){stop();return}
      pick(current-1);
    },3000);
    state();
  };
  save.onclick=stop;
  roll.onkeydown=e=>{
    if(!shots.length)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();select(current+(e.key==='ArrowLeft'?1:-1));
    }
  };
  return {
    get full(){return shots.length>=36},
    add(shot,thumb){
      shots.unshift(shot);
      const b=document.createElement('button');
      b.type='button';b.onclick=()=>select(shots.indexOf(shot));
      b.setAttribute('aria-label',shot.description);b.append(thumb);strip.prepend(b);
      el('rollCount').textContent=shots.length;
      if(roll.open)review();
      return shots.length;
    }
  };
}
