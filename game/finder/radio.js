
// Five columns of seven LCD cells per character. Keep unfamiliar callsigns
// intact with the system font instead of substituting missing glyphs.
const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .-+#\''
const cells=[
  '7e0909097e','7f49494936','3e41414122','7f4141221c','7f49494941','7f09090901',
  '3e41495132','7f0808087f','00417f4100','2040413f01','7f08142241','7f40404040',
  '7f020c027f','7f0408107f','3e4141413e','7f09090906','3e4151215e','7f09192946',
  '4649494931','01017f0101','3f4040403f','1f2040201f','7f2018207f','6314081463',
  '0708700807','6151494543','3e5149453e','00427f4000','4261514946','2141454b31',
  '1814127f10','2745454539','3c4a494930','0109710503','3649494936','064949291e',
  '0000000000','0060600000','0808080808','08083e0808','147f147f14','0005030000'
]
const ns='http://www.w3.org/2000/svg'
export function displayName(node,text){
  if(node.textContent===text)return
  node.textContent=text
  const line=text.toUpperCase().replaceAll('’',"'")
  if(!line||[...line].some(c=>!letters.includes(c)))return
  const screen=document.createElementNS(ns,'svg')
  screen.setAttribute('viewBox','0 0 '+(line.length*6-1)+' 7')
  screen.setAttribute('preserveAspectRatio','xMinYMid meet')
  screen.setAttribute('role','img')
  screen.setAttribute('aria-label',text)
  const title=document.createElementNS(ns,'title')
  title.textContent=text
  const ink=document.createElementNS(ns,'path')
  let path=''
  for(let i=0;i<line.length;i++){
    const bits=cells[letters.indexOf(line[i])]
    for(let x=0;x<5;x++){
      const col=parseInt(bits.slice(x*2,x*2+2),16)
      for(let y=0;y<7;y++)if(col&(1<<y))path+='M'+(6*i+x)+' '+y+'h.86v.87h-.86Z'
    }
  }
  ink.setAttribute('d',path)
  screen.append(title,ink)
  node.replaceChildren(screen)
}

// One screen, three hard keys. Keep the simulation's original buttons,
// including their native keyboard actions, focus and permission gates.
const by=id=>document.getElementById(id)
export function mountRadioFace(button,card){
  by('toast').before(by('alertPrompt'))
  const count=by('fleetCount')
  button.replaceChildren()
  button.classList.add('handset')
  button.title='Fleet radio (Q)'
  document.querySelector('.touchHelp [data-fleet-help]').textContent=
    ' Tap the grille to join or manage the fleet. With voice on, hold the side key to talk. Release to mute. X toggles the microphone.'

  const station=document.createElement('div')
  station.id='vhf'
  station.innerHTML=`
    <header><strong>EDISTO</strong><span>MARINE VHF</span><i></i>
      <button id="radioBack" type="button">Back</button></header>
    <div class="glass">
      <div class="lamps"><b>TX</b><b>RX</b><span id="airState"></span><span id="boatCount"></span></div>
      <div id="watch">
        <div id="signalName"></div>
        <div id="level"></div>
      </div>
      <div id="directory"><small id="directoryIndex"></small></div>
      <div id="stationInfo">
        <strong id="stationName"></strong>
        <p>Hold TALK or toggle with X.</p>
        <p>Boats see your name, outfit, position and catch. Voice can reveal your IP address.</p>
      </div>
      <div id="admission"></div>
    </div>
    <div class="vhfKeys">
      <button type="button" id="radioBoats">Boats</button>
      <button type="button" id="radioSetup">Setup</button>
      <button type="button" id="previousBoat" aria-label="Previous boat">◀</button>
      <button type="button" id="nextBoat" aria-label="Next boat">▶</button>
      <span id="voiceUnavailable">No voice</span>
    </div>`
  const slot=id=>station.querySelector('#'+id)
  const keys=station.querySelector('.vhfKeys')
  station.querySelector('header').append(by('radioClose'))
  station.querySelector('.glass').append(by('radioNotice'))
  slot('admission').append(by('radioTitle'),by('radioInfo'))
  slot('directory').append(by('roster'))
  slot('watch').append(by('received'))
  slot('level').append(by('ownVoice'),by('meters'))
  slot('boatCount').append(count)
  keys.prepend(by('speak'),by('listen'),by('tune'))
  keys.append(by('joinRoom'),by('leaveRoom'),by('radioFeedback'))
  // Keep the group used to enable or disable voice on fleet changes.
  const tx=by('transmit')
  tx.replaceChildren(slot('watch'),slot('directory'),slot('stationInfo'))
  station.querySelector('.glass').append(tx)
  card.replaceChildren(station)
  by('radioClose').textContent='Exit'
  by('listen').textContent='Listen'
  by('leaveRoom').textContent='Solo'
  by('meters').replaceChildren(...by('meters').querySelectorAll('.vu'))
  by('radioBack').onclick=()=>page('watch')
  by('radioSetup').onclick=()=>page('setup')
  by('radioBoats').onclick=()=>page('boats')
  const roster=by('roster')
  let selected
  function directory(step=0){
    const entries=Array.from(roster.children)
    const current=entries.findIndex(n=>n.dataset.berth===selected)
    const i=Math.max(0,Math.min(entries.length-1,Math.max(0,current)+step))
    selected=entries[i]?.dataset.berth
    for(const [index,row] of entries.entries())row.hidden=index!==i
    const line=entries.length?'Boat '+(i+1)+' / '+entries.length:'Fleet'
    if(by('directoryIndex').textContent!==line)by('directoryIndex').textContent=line
    by('previousBoat').disabled=i===0
    by('nextBoat').disabled=i>=entries.length-1
    by('voiceUnavailable').hidden=!entries.length||!entries[i].lastChild.hidden
  }
  by('previousBoat').onclick=()=>directory(-1)
  by('nextBoat').onclick=()=>directory(1)
  function page(name,focus=true){
    station.dataset.page=name
    if(name==='boats')directory()
    if(focus)by(name==='watch'?'radioClose':'radioBack').focus({preventScroll:true})
  }
  return {
    open(){page('watch',false)},
    nameBoat:displayName,
    update(){
      displayName(by('stationName'),by('radioInfo').textContent)
      if(tx.hidden)page('watch',false)
      else if(station.dataset.page==='boats')directory()
    },
    back(){
      if(station.dataset.page==='watch')return false
      page('watch')
      return true
    },
    signal(text,mode){
      if(station.dataset.signal!==mode)station.dataset.signal=button.dataset.signal=mode
      displayName(by('signalName'),text)
      const state=mode==='tx'?'Transmit':mode==='rx'?'Receive':mode==='wait'?'Mic…':''
      if(by('airState').textContent!==state)by('airState').textContent=state
    }
  }
}
