// The viewfinder lettering is decorative. Keep the full game verb for
// screen readers and the standard HUD, including early-haul and retry cues.
const short={
  'Drop bait':'Bait','Cast net':'Cast','Haul early':'Haul','Haul net':'Haul',
  Casting:'Cast','Hold to reel':'Reel',Reeling:'Reel','Let it run':'Ease',
  'Try again':'Retry','Fish again':'Again','Take helm':'Drive'
};

const alphabet={
  A:[28,62,119,99,99,127,127,99,99],
  B:[126,127,99,99,126,99,99,127,126],
  C:[62,127,99,96,96,96,99,127,62],
  D:[124,126,103,99,99,99,103,126,124],
  E:[127,127,96,96,126,96,96,127,127],
  F:[127,127,96,96,126,96,96,96,96],
  G:[62,127,99,96,111,99,99,127,62],
  H:[99,99,99,99,127,99,99,99,99],
  I:[63,63,12,12,12,12,12,63,63],
  K:[99,103,110,124,120,124,110,103,99],
  L:[96,96,96,96,96,96,96,127,127],
  M:[99,119,127,127,107,99,99,99,99],
  N:[99,115,115,123,107,111,103,103,99],
  O:[62,127,99,99,99,99,99,127,62],
  P:[126,127,99,99,127,126,96,96,96],
  R:[126,127,99,99,126,124,110,103,99],
  S:[62,127,99,112,62,7,99,127,62],
  T:[63,63,12,12,12,12,12,12,12],
  U:[99,99,99,99,99,99,99,127,62],
  V:[99,99,99,99,99,119,54,62,28],
  W:[99,99,99,99,107,107,127,119,99],
  Y:[99,99,99,119,62,28,28,28,28],
  '+':[0,0,12,12,63,63,12,12,0],
  ' ':[0,0,0,0,0,0,0,0,0]
};
function setLetters(node,word){
  if(!word){node.replaceChildren();return}
  let path='',cursor=0;
  for(const ch of word.toUpperCase()){
    const rows=alphabet[ch],width=ch===' '?3:'IT+'.includes(ch)?6:7;
    if(!rows){node.textContent=word;return}
    rows.forEach((row,y)=>{
      for(let x=0;x<width;){
        if(!(row&(1<<(width-x-1)))){x++;continue}
        const from=x++;
        while(x<width&&row&(1<<(width-x-1)))x++;
        path+='M'+(cursor+from)+' '+y+'h'+(x-from)+'v1H'+(cursor+from)+'Z';
      }
    });
    cursor+=width+1;
  }
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 '+(cursor-1)+' 9');
  svg.setAttribute('width',(cursor-1)*2);
  svg.setAttribute('height',18);
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('shape-rendering','crispEdges');
  svg.setAttribute('class','letters');
  const full=document.createElement('span');
  full.className='fullVerb';
  full.textContent=node.textContent;
  p.setAttribute('d',path);svg.append(p);node.replaceChildren(full,svg);
}

export function cameraWord(node,label){
  if(node.textContent===label)return;
  node.textContent=label;
  if(label&&node.classList.contains('cameraKey'))setLetters(node,short[label]||label);
}

export function setupActivities(game){
  const el=id=>game.querySelector('#'+id);
  // Keep tab order in step with the left-hand toolbar. The sounder later
  // moves Pause into the chart, so the bar starts with View.
  const views=el('touchView').parentElement;
  views.append(el('patrolSignal'));
  views.parentElement.prepend(views);
  el('stowRod').textContent='Drive';
  for(const id of ['fishLabel','openRod','plant','verb','rodAction','stowRod']){
    const node=el(id);
    node.classList.add('cameraKey');
    if(node.textContent)setLetters(node,node.textContent);
  }
  const skiff=`<svg class="mode-icon skiff" viewBox="0 0 17 14" aria-hidden="true" shape-rendering="crispEdges">
    <path d="M5 1h7v2h-1v3h3V5h3v2h-1v1h-1v1h-1v1H3V9H2V8H0V5h2v2h4V3H5ZM7 3v3h3V3ZM0 12h3v-1h2v1h4v-1h2v1h4v1h-5v-1H9v1H4v-1H3v1H0Z" fill-rule="evenodd"/>
  </svg>`;
  el('fish').insertAdjacentHTML('afterbegin',skiff);
  el('stowRod').insertAdjacentHTML('afterbegin',skiff);
  el('fish').insertAdjacentHTML('afterbegin',`<svg class="mode-icon" viewBox="0 0 17 14" aria-hidden="true" shape-rendering="crispEdges">
        <path d="M0 1h5v1h2v1H5V2H0ZM6 0h3v1h2v1H8V1H6ZM2 5h3V4h2V3h5v1h2v1h1v1h1v4h-1v2h-2v1h-3v-2h2v-1h1V7h-2v2H9V7H8v2H6V7H4V6H2Zm5-1v1h1V4Zm5 0v2h1V4Zm2 3v1h2V7Zm0 3h1V9h-1Z" fill-rule="evenodd"/>
        <path d="M9 12H7v-1H4v1h1v1H4v1h4v-1h1Z"/>
      </svg>`);
  el('openRod').insertAdjacentHTML('afterbegin',`<svg class="mode-icon" viewBox="0 0 17 14" aria-hidden="true" shape-rendering="crispEdges">
        <path d="M0 3h1v1h2v1h1V4h2V3h2V1h3v1h1v1h2v1h1v1h1v1h1v2h-1v1h-2v1h-3v1H8v-1H6V9H4v1H2v1H0V9h1V5H0Zm12 2v2h2V5ZM10 4v1H9v3h1v1h1V8h-1V5h1V4Z" fill-rule="evenodd"/>
      </svg>`);
  // Fullscreen is beside Sound in the preview menu.
  el('wideView').hidden=true;
  el('openRod').setAttribute('aria-label','Fish');
  function tool(id,label,name,key,path){
    const button=el(id);
    button.setAttribute('aria-label',name);
    button.setAttribute('aria-keyshortcuts',key);
    button.title=name+' ('+key+')';
    button.textContent=label;
    setLetters(button,label);
    button.insertAdjacentHTML('afterbegin',`<svg aria-hidden="true" class="mode-icon"
      viewBox="0 0 24 18" shape-rendering="crispEdges"><path d="${path}" fill-rule="evenodd"/></svg>`);
  }
  // Shoulder camcorder in profile, with viewfinder, handle, cassette and lens hood.
  tool('openLens','Camera','Camera','K',
    'M4 5h2V2h1V1h8v1h1v3h2v2h2v-1h2V5h2v10h-2v-1h-2v-1h-2v2h-2v1H5v-1H3V8H1V7H0V4h3v1ZM8 3v2h6V3ZM6 8v5h8V8ZM7 9h6v3H7ZM16 8v5h1V8Z');
  tool('touchView','View','Switch boat view','C',
    'M1 8h2V6h2V4h3V3h8v1h3v2h2v2h2v2h-2v2h-2v2h-3v1H8v-1H5v-2H3v-2H1ZM4 9l3 3h2v1h6v-1h2l3-3-3-3h-2V5H9v1H7ZM9 7h1V6h4v1h1v4h-1v1h-4v-1H9ZM10 7v2h2V7Z');
  el('pause').setAttribute('aria-keyshortcuts','P');
  const play=el('resume').querySelector('span');
  setLetters(play,'Resume');

  const toggle=el('minimalHelm'),key='shrimpin96.minimalHelm';
  function apply(minimal){
    game.classList.toggle('minimalHelm',minimal);
    toggle.setAttribute('aria-checked',String(minimal));
  }
  toggle.hidden=false;
  try{apply(localStorage.getItem(key)==='1')}catch{/* Session only when storage is unavailable. */}
  toggle.onclick=()=>{
    const minimal=!game.classList.contains('minimalHelm');
    apply(minimal);
    try{localStorage.setItem(key,minimal?'1':'0')}catch{/* Keep the current session. */}
  };
}
