import {species} from '../fishing/creel.js'
import {fishNotes} from '../fishing/fish-notes.js'

const other={
  shrimp:'Sell the shrimp on ice at B&B Seafood for $3 each.',
  crab:'Blue crabs in these nets measure 2–6 inches across.',
  whelk:'The knobs run along the shoulder of this spiral shell.',
  conch:'Shells from the net take up no shrimp space on the ice.',
  coin:'The doubloon is the rarest of the seven net finds.'
}
const name=kind=>kind==='shrimp'?'Shrimp':species[kind].name
const label=(tag,value)=>{
  const item=document.createElement(tag)
  item.textContent=value
  return item
}

// Sold shrimp still count toward the trip catch. Never add a guide entry
// to the player's creel. Draw the guide and log from the same plates.
export function catchLog(root,trip){
  const {creel,total,capacity}=trip
  const rows=new Map(creel.items)
  if(creel.shrimp)rows.set('shrimp',{count:creel.shrimp})
  const all=['shrimp',...Object.keys(species)]
  let selected=creel.lastNet?.kind||creel.lastRod?.kind||rows.keys().next().value||'shrimp'
  root.innerHTML=`
    <div class="catchStats">
      <span>ON ICE<b>${total} / ${capacity}</b></span>
      <span>ROD FISH<b>${creel.rodCount}</b></span>
      <span>NET FINDS<b>${creel.finds}</b></span>
    </div>
    <div class="specimen" aria-live="polite"></div>
    <div class="catchTabs">
      <button type="button" id="tripLog">This trip</button>
      <button type="button" id="fieldBook">Field guide</button>
    </div>
    <div class="catchRows"></div>`
  const card=root.querySelector('.specimen'),list=root.querySelector('.catchRows')
  const log=root.querySelector('#tripLog'),book=root.querySelector('#fieldBook')
  function choose(kind){
    selected=kind
    const note=fishNotes[kind]
    const text=document.createElement('div')
    text.append(label('strong',name(kind)))
    if(note)text.append(label('em',note.scientific))
    text.append(label('span',note?.behavior||other[kind]))
    if(note)text.append(label('span',note.flavor))
    card.replaceChildren(sprite(kind),text)
    for(const button of list.querySelectorAll('button'))
      button.setAttribute('aria-pressed',String(button.dataset.kind===kind))
  }
  function render(guide){
    log.setAttribute('aria-pressed',String(!guide))
    book.setAttribute('aria-pressed',String(guide))
    list.replaceChildren()
    if(!guide&&!rows.size){
      const empty=document.createElement('div')
      empty.append(label('strong','No catches yet'),label('span','Catch a fish or throw the net to start your log.'))
      list.append(empty)
    }
    for(const kind of guide?all:rows.keys()){
      const row=document.createElement('button')
      row.type='button'
      row.dataset.kind=kind
      const item=rows.get(kind)
      const size=item?.best?'Best '+item.best+' in':''
      const detail=kind==='shrimp'&&creel.spare?creel.spare+' on deck':size
      row.append(sprite(kind),label('span',name(kind)),label('small',detail),label('b',item?'×'+item.count:'›'))
      row.onclick=()=>choose(kind)
      list.append(row)
    }
    list.scrollTop=0
    choose(guide||rows.has(selected)?selected:rows.keys().next().value||'shrimp')
  }
  log.onclick=()=>render(false)
  book.onclick=()=>render(true)
  render(false)
}

// Sprites. Only the log draws these, so they live here instead of being one
// more script to fetch before the title.

// A 52 × 30 palette drawing. All pixels are integer fills, including the
// outline. Use the identical plate in the log row and specimen window.
const ink='#061931',cream='#fff4c9',white='#f6ffff',gold='#ffc64d',coral='#fb7441',rust='#b53e30'
const fish={
  // back, side, fin, body height, length of the head
  whiting:['#627f83','#dce1bc','#c29247',6,9],
  flounder:['#775339','#c29650','#916339',10,8],
  trout:['#34655b','#b5d6bf','#e3993b',6,10],
  red:['#934732','#ec9a53','#d56735',8,9],
  king:['#285777','#94ced9','#78969f',5,12],
  mahi:['#087669','#c6e342','#ffe55a',7,5],
  drum:['#42546b','#a4bdcc','#465367',9,8],
  tarpon:['#346677','#c3e7de','#89929a',7,9],
  cobia:['#695744','#c7aa77','#5e4b41',6,9],
  spot:['#657e73','#dfdb97',gold,9,7],
  mullet:['#397687','#bacfca','#789998',6,7],
  pin:['#446d80','#cdd68b',gold,10,7]
}
function sprite(kind){
  const canvas=document.createElement('canvas')
  canvas.width=52;canvas.height=30;canvas.setAttribute('aria-hidden','true')
  const ctx=canvas.getContext('2d')
  function bar(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
  function dot(x,y,c=ink){bar(x,y,1,1,c)}
  function oval(x,y,rx,ry,c){
    for(let j=-ry;j<=ry;j++){
      const r=Math.round(rx*Math.sqrt(1-j*j/(ry*ry)))
      bar(x-r,y+j,r*2+1,1,c)
    }
  }
  function line(x,y,u,v,c){
    const n=Math.max(Math.abs(u-x),Math.abs(v-y),1)
    for(let i=0;i<=n;i++)dot(Math.round(x+(u-x)*i/n),Math.round(y+(v-y)*i/n),c)
  }
  function eye(x,y){
    oval(x,y,2,2,ink);bar(x-1,y-1,3,3,cream);bar(x,y,2,2,ink);dot(x,y,white)
  }
  if(kind==='shrimp'){
    line(13,10,4,5,gold);line(4,5,1,8,gold);line(13,10,21,2,coral);line(21,2,37,2,coral);line(37,2,47,5,coral)
    for(let i=0;i<6;i++){
      const x=14+i*3
      line(x,15,x-3,20,coral);line(x-3,20,x-7,21,gold)
    }
    oval(33,25,5,2,coral);oval(30,22,4,2,rust);line(28,22,35,24,gold)
    for(const [x,y,r] of [[37,23,3],[40,20,4],[41,16,4],[39,12,5],[35,10,5],[30,10,6],[24,11,6],[17,12,7]]){
      oval(x,y,r,r,ink);oval(x,y,r-1,r-1,rust);oval(x,y-1,r-1,r-2,coral)
      bar(x-1,y-r+1,3,1,cream);line(x+1,y-r+2,x+r-2,y,gold)
    }
    line(3,10,16,11,coral);line(5,11,16,13,gold);eye(13,10);line(11,14,16,15,cream)
  }else if(kind==='crab'){
    for(const s of [-1,1]){
      for(let j=0;j<4;j++){
        const x=26+s*(21-j*2),y=13+j*3
        line(26+s*8,15+j,x,y,'#57cdf8');line(x,y,x+s*3,y+4,cream)
      }
      const x=26+s*17
      line(26+s*10,16,x,10,'#50cfe9');oval(x,9,5,3,'#339bd5')
      line(x-4*s,8,x-6*s,3,coral);line(x+4*s,9,x-1*s,4,coral)
    }
    oval(26,16,13,7,ink);oval(26,16,12,6,'#1b98a9');oval(26,15,10,4,'#66dbc0')
    line(18,19,34,19,cream);eye(20,10);eye(32,10)
    for(let i=0;i<10;i++)dot(19+(i*7)%14,13+i%5,ink)
  }else if(kind==='coin'){
    oval(26,15,13,13,ink);oval(26,15,12,12,'#ad5617');oval(26,14,12,11,gold)
    oval(26,14,10,9,'#b15717');oval(26,14,9,8,'#ffdc6a')
    bar(25,8,3,13,'#b45323');bar(21,11,11,3,'#b45323');line(19,6,25,4,white)
  }else if(kind==='conch'||kind==='whelk'){
    const pink=kind==='conch'
    for(let i=0;i<6;i++){
      const x=12+i*3,y=5+i*3,r=2+i
      oval(x,y,r+2,r,ink);oval(x,y,r+1,r-1,pink?'#ffaf9b':'#de984a')
      line(x-r,y,x+r,y-2,cream)
    }
    oval(30,18,10,7,pink?'#f97772':'#a3572b');oval(31,18,8,6,cream)
    oval(33,18,6,4,pink?'#ef7b75':'#df9146');line(30,23,44,26,cream)
    if(pink)for(let i=0;i<5;i++)line(24+i*3,15,24+i*3,8-i%2*2,cream)
  }else{
    const [back,side,fin,h,head]=fish[kind]
    const flat=kind==='flounder'
    for(let i=0;i<9;i++){
      const r=flat?3:3+Math.floor(i*.73)
      bar(40+i,15-r,1,2*r+1,ink)
      bar(40+i,16-r,1,2*r-1,fin)
    }
    if(!flat)for(let i=0;i<4;i++)ctx.clearRect(45+i,14-i,1,3+i*2)
    for(let x=16;x<(kind==='mahi'?41:31);x++){
      const r=Math.max(2,Math.round((x-16)*.25))
      bar(x,Math.max(1,11-h+r),1,h,kind==='mahi'?'#2ba0c1':fin)
    }
    for(let x=3;x<=41;x++){
      const u=(x-3)/38
      const r=Math.max(1,Math.round(h*Math.min(1,Math.sqrt((x-2)/head))*(u<.46?1:1-(u-.46)*1.43)))
      bar(x,15-r,1,2*r+1,ink);bar(x,16-r,1,2*r-1,back)
      bar(x,16-Math.floor(.55*r),1,Math.floor(1.4*r),side)
      if(!flat)bar(x,14+r-Math.floor(r*.34),1,Math.max(1,Math.floor(r*.34)),cream)
      if(x%2===0&&r>4)dot(x,17-x%3,flat?back:white)
      if(kind==='drum'&&x>12&&x%5<2)bar(x,16-r,1,2*r-2,back)
    }
    if(['mahi','trout','flounder'].includes(kind))for(let i=0;i<25;i++)dot(13+(i*13)%22,11+(i*7)%5,i%3?ink:cream)
    if(kind==='red')oval(37,15,2,2,ink)
    if(kind==='spot'||kind==='pin')oval(15,12,2,2,ink)
    if(kind==='cobia'||kind==='mullet')bar(12,14,27,2,back)
    if(kind==='king')for(let i=0;i<8;i++)dot(14+3*i,13,gold)
    if(kind==='tarpon')line(22,10,37,4,cream)
    line(12,14,14,17,back);line(14,17,12,20,back)
    for(let j=0;j<4;j++)line(16,16+j,23,19,fin)
    eye(9,13);if(flat)eye(14,10)
    line(4,16,9,17,ink)
  }
  return canvas
}
