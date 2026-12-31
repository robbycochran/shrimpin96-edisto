// The sounder uses a fixed housing. Only its LCD windows change pages.
const by=id=>document.getElementById(id)
function reading(label,id,units){
  return '<div class="reading"><strong>'+label+'</strong><div><b id="'+id+'"></b><sup>'+units+'</sup></div></div>'
}

export function pairScreens(game,chart){
  game.classList.add('paired')
  chart.classList.add('framed')
  const box=document.createElement('section')
  box.className='instrument'
  box.setAttribute('aria-label','Chart plotter')
  box.innerHTML=`
    <div class="readout">
      <div class="machineTitle"><div class="place"></div><strong>CHART</strong></div>
      <div id="plotGrid">
        <div id="echoPane"><canvas id="echoFull" width="120" height="360" aria-label="Recent depth readings in feet"></canvas></div>
        <div class="soundings">${reading('Speed','vLive','KT')}${reading('Depth','zLive','FT')}</div>
        <div class="plotStrip"><span class="orientation">N UP</span></div>
        <div id="plotWell"></div>
      </div>
    </div>`
  box.querySelector('.place').append(by('waterway'))
  box.querySelector('.plotStrip').prepend(by('fix'),by('track'))
  const grid=box.querySelector('#plotGrid')
  grid.append(by('chartTools'),by('routeBar'))
  box.querySelector('#plotWell').append(by('region'))
  const backdrop=document.createElement('canvas')
  backdrop.id='chartBehind'
  backdrop.setAttribute('aria-hidden','true')
  chart.append(backdrop,box)
  return box
}

// Keep the existing WebGL canvas and its camera projection. Center-crop it
// under the touch canvas, so a map pixel and a terrain pixel always coincide.
// Capture the soft background once, before switching cameras.
export function enterPlot(redraw){
  const well=by('plotWell')
  if(!well)return
  const view=by('view'),back=by('chartBehind')
  back.width=Math.ceil(innerWidth/4)
  back.height=Math.ceil(innerHeight/4)
  redraw()
  back.getContext('2d').drawImage(view,0,0,back.width,back.height)
  well.prepend(view)
}
export function leavePlot(){
  const well=by('plotWell')
  if(!well)return
  by('game').prepend(by('view'))
}
