import {land,lakes,borders,states,carolina,edisto} from './locator-data.js'

// Static final stop on the depthfinder. Fit Alaska, Greenland and the
// isthmus into the LCD, independently of the boat's heading or position.
export function drawLocator(ctx,w,h){
  const scale=Math.min(w/(w<310?1080:975),h/930)
  const size=Math.max(14,Math.min(21,scale*40))
  const label=Math.max(15,Math.min(26,scale*48))
  const width=5*label+10,height=label*2.25
  // Reserve enough of the Atlantic for the caption on portrait phones.
  const left=Math.min(w/2-500*scale,w-edisto[0]*scale-width-28),top=h/2-465*scale
  const X=x=>left+scale*x,Y=y=>top+scale*y
  const ink='#0b1830',sea='#102c54'
  ctx.save()
  ctx.fillStyle=sea
  ctx.fillRect(0,0,w,h)
  ctx.fillStyle='#204c71'
  const step=100*scale
  for(let x=left%step;x<w;x+=step)ctx.fillRect(Math.round(x),0,1,h)
  for(let y=top%step;y<h;y+=step)ctx.fillRect(0,Math.round(y),w,1)

  ctx.save()
  ctx.translate(left,top)
  ctx.scale(scale,scale)
  ctx.lineJoin='round'
  ctx.lineCap='round'
  function stroke(shape,color,weight){
    ctx.strokeStyle=color
    ctx.lineWidth=weight/scale
    ctx.stroke(shape)
  }
  const coast=new Path2D(land)
  stroke(coast,'#105077',10)
  stroke(coast,'#279caa',5)
  ctx.fillStyle='#ffe488'
  ctx.fill(coast)
  stroke(coast,ink,1)
  stroke(new Path2D(states),'#a47f47',.65)
  stroke(new Path2D(borders),'#573f2b',1.35)
  ctx.fillStyle='#fb753e'
  ctx.fill(new Path2D(carolina))
  ctx.fillStyle=sea
  ctx.fill(new Path2D(lakes))
  ctx.restore()

  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.lineJoin='round'
  function name(text,x,y,color,outline,px=size){
    ctx.font=px+'px "Basin Panel",monospace'
    ctx.lineWidth=3
    if(outline){
      ctx.strokeStyle=outline
      ctx.strokeText(text,x,y)
    }
    ctx.fillStyle=color
    ctx.fillText(text,x,y,outline?w:width-6)
  }
  name('CANADA',X(451),Y(366),ink,'#ffe488')
  name('USA',X(475),Y(566),ink,'#ffe488',size*1.2)
  if(scale>.2)name('MEXICO',X(478),Y(720),ink,'#ffe488')
  if(scale>.22){
    name('PACIFIC',Math.max(23,X(159)),Y(547),'#96d8ee',sea)
    name('ATLANTIC',X(907),Y(470),'#96d8ee',sea)
  }

  const x=X(edisto[0]),y=Y(edisto[1])
  const tx=Math.min(w-width-8,x+80*scale),ty=y-height*.4
  ctx.beginPath()
  ctx.moveTo(x,y)
  ctx.lineTo(tx,ty+height/2)
  ctx.lineWidth=4
  ctx.strokeStyle=ink
  ctx.stroke()
  ctx.lineWidth=2
  ctx.strokeStyle='#fffcef'
  ctx.stroke()
  const radius=Math.max(6,Math.min(10,scale*22))
  for(const [r,color] of [[radius,ink],[radius-1.5,'#fffcef'],[radius-3.5,'#ed3320']]){
    ctx.beginPath()
    ctx.arc(x,y,r,0,Math.PI*2)
    ctx.fillStyle=color
    ctx.fill()
  }
  ctx.fillStyle=ink
  ctx.fillRect(tx,ty,width,height)
  ctx.strokeStyle='#fffcef'
  ctx.lineWidth=1
  ctx.strokeRect(tx,ty,width,height)
  name('Edisto Island',tx+width/2,ty+label*.66,'#fffcef',null,label*1.2)
  name('South Carolina',tx+width/2,ty+label*1.66,'#ffdf70',null,label)
  ctx.restore()
  return (u,v)=>Math.hypot(u-x,v-y)<=22||u>=tx&&u<=tx+width&&v>=ty&&v<=ty+height
}
