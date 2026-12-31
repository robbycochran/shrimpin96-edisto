// One time series for both chart scales. Index marks run left as the hull moves.
// Keep untaken soundings blank and discard the trace after a jump.
const samples=[]
let at=-1,lastX,lastZ,phase=0
export function sounding(time,boat,feet){
  if(Math.hypot(boat.x-lastX,boat.z-lastZ)>60||time<at){
    samples.length=0
    at=-1
  }
  if(time-at<.25)return false
  lastX=boat.x;lastZ=boat.z;at=time;phase++
  if(samples.length>=96)samples.shift()
  samples.push(Math.max(0,feet))
  return true
}
// A held page takes one snapshot. Live updates use the shared history.
export function depthSnapshot(){return samples.slice()}
export function autoRange(data=samples){
  return Math.max(6,Math.ceil(Math.max(...data)*1.25/6)*6)
}
// The depth scale and camcorder share the same dot grid and hard shadow.
export function panelType(ctx,size){
  ctx.font=size+'px "Basin Panel",monospace'
  ctx.fillStyle='#f5fdf5'
  ctx.textAlign='right'
  ctx.shadowColor='#001337'
  ctx.shadowOffsetY=ctx.shadowOffsetX=size/16
}
export function echogram(canvas,mini=false,{history=samples,range,large=false}={}){
  const ctx=canvas.getContext('2d'),{width:w,height:h}=canvas
  const plotWidth=large?w-40:w
  const dx=mini?4:plotWidth/96
  const data=mini?history.slice(-Math.ceil(plotWidth/dx)):history
  range??=autoRange(data)
  const sea=ctx.createLinearGradient(0,0,0,h)
  sea.addColorStop(0,'#086ec0');sea.addColorStop(.68,'#064797');sea.addColorStop(1,'#092860')
  ctx.fillStyle=sea;ctx.fillRect(0,0,w,h)
  ctx.fillStyle='#33d6e6';ctx.fillRect(0,0,w,3)
  const step=Math.max(1,Math.round(h/74))
  for(let i=0;i<data.length;i++){
    const y=Math.round(data[i]/range*(h-2))
    const x=Math.round(plotWidth-dx*(data.length-i))
    const width=Math.max(1,Math.round(plotWidth-dx*(data.length-i-1))-x)
    // A narrow hot return, then weaker colors under the bottom.
    const scatter=((phase-data.length+i)*197%13)%4
    for(const [color,k,d] of [['#34dec9',-2,2],['#fcf170',-1,2],['#fd4339',1,3],['#ffac32',4,1],['#d5ef5c',5,2],['#3ec685',7,2+scatter],['#009abb',9+scatter,2+scatter]]){
      ctx.fillStyle=color;ctx.fillRect(x,y+step*k,width,step*d)
    }
    ctx.fillStyle='#1194a5'
    ctx.fillRect(x,y+step*(15+scatter*2),width,step*(scatter%2))
  }
  for(let j=1;j<4;j++){
    ctx.fillStyle='#b7f4ff8c'
    for(let x=0;x<w;x+=10)ctx.fillRect(x,j*h/4,4,1)
    ctx.fillRect(0,j*h/4,mini?6:9,2)
  }
  if(mini)return
  if(large){
    ctx.fillStyle='#081c44ab'
    ctx.fillRect(w-40,0,40,h)
    ctx.textAlign='right'
    ctx.font='20px "Basin Panel",monospace'
    ctx.fillStyle='#edffff'
    for(let i=0;i<=4;i++){
      const n=range*i/4
      ctx.fillText(n.toFixed(Number.isInteger(n)?0:1),w-5,Math.min(h-5,Math.max(16,h*i/4+6)))
    }
    return
  }
  panelType(ctx,16)
  for(let j=0;j<=2;j++)ctx.fillText(j*range/2,w-4,13+(h-17)*j/2)
  ctx.shadowOffsetX=ctx.shadowOffsetY=0
}
