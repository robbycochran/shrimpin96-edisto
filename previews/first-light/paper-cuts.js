import {ports, titles, kitWord, kitRows} from './windows-ink.js?cover=14'

// Optional full-bleed artwork. The plain menu works without these images.
export function createCutouts(illustration=()=>undefined){
 return {
  skiff(ctx,art,x,y,width){
   boat(ctx,art,illustration('wake'),x,y,width)
  },
  portrait(ctx,dim,[,y,w,h]){
   const reach=Math.min(dim.h*.046,w*.074)
   return windowCut(ctx,[-10,y-reach,dim.w+20,h+reach*1.55])
  },
  draw(p){
   if(p.view.screen==='landing')return landingLine(p)
   if(p.sw/p.sh<.72)return
   if(p.view.screen!=='title')return spread(p)
   return spread(p,illustration('wake'))
  }
 }
}

// Use the same fixed grain at any aspect ratio. Updating a kit option
// should never make the torn edges flicker.
function tear(path,x,y,w,dy,reverse=false){
 const count=Math.ceil(w/1.45)
 for(let n=0;n<=count;n++){
  const f=reverse?1-n/count:n/count
  const u=f*w
  const rough=Math.sin(u*2.71)*.95+Math.sin(u*.71)*.84+Math.sin(u*.193)*1.36+Math.cos(u*.053)*1.8+Math.cos(u*.022)*1.3
  path.lineTo(x+u,y+f*dy+rough)
 }
}
function windowCut(ctx,[x,y,w,h]){
 const path=new Path2D()
 const slant=Math.min(h*.071,w*.045)
 if(y===0){path.moveTo(x,-12);path.lineTo(x+w,-12)}
 else{path.moveTo(x,y+slant);tear(path,x,y+slant,w,-slant)}
 tear(path,x,y+h,w,-slant*.86,true);path.closePath()
 ctx.save()
 ctx.globalCompositeOperation='destination-out'
 ctx.fill(path);ctx.restore()
 // Extra pixels for the paper shader's small movement and antialiasing.
 return {x:x-12,y:y-h*.05-12,w:w+24,h:h*1.10+24}
}

function bottomArt(ctx,art,x,y,w,rig=false){
 const top=rig?.503:.67,ratio=art.naturalHeight/art.naturalWidth
 const h=w*ratio*(1-top)
 ctx.save()
 if(!rig){
  // Carry the white water into the paper, losing the square sprite seam.
  const path=new Path2D()
  path.moveTo(x-1,y-h-1);path.lineTo(x+w+1,y-h-1)
  tear(path,x-1,y-Math.max(5,w*.021),w+2,0,true)
  path.closePath();ctx.clip(path)
 }
 ctx.drawImage(art,0,art.naturalHeight*top,art.naturalWidth,art.naturalHeight*(1-top),x,y-h,w,h)
 ctx.restore()
}
function titleArt({view,headline,logo},cx,y,width){
 if(view.screen==='title'){
  logo(cx-width/2,y,width)
 }else{
  const h=width*(view.screen==='loadout'?.225:.149)
  headline(titles[view.screen],cx,y+h*.765,width,h)
 }
}
// The old vertical plate ended at either gunwale. Continue the wake
// outward while keeping the people and skiff at their original proportions.
function boat(ctx,art,spray,x,y,width,corner=false){
 if(!spray)return bottomArt(ctx,art,x,y,width)
 const reach=width*(corner?1.68:1.9)
 const height=width*.297
 const left=x+(width-reach)*.5
 const base=y+width*.019
 ctx.drawImage(spray,left,base-height,reach,height)
 ctx.save()
 ctx.translate(x,y);ctx.scale(width,width)
 ctx.beginPath()
 ctx.moveTo(.03,-.42);ctx.lineTo(.97,-.42)
 ctx.lineTo(.937,-.208);ctx.lineTo(.985,-.19)
 ctx.lineTo(.958,-.113);ctx.lineTo(.94,-.08)
 ctx.lineTo(.97,-.006);ctx.lineTo(.053,-.006)
 ctx.lineTo(.02,-.076);ctx.lineTo(.032,-.205);ctx.closePath()
 ctx.clip()
 ctx.scale(1/width,1/width)
 bottomArt(ctx,art,0,0,width)
 ctx.restore()
 // Overlap only the spray at the waterline. Keep the flying cooler visible.
 ctx.save()
 ctx.beginPath()
 ctx.moveTo(left,base-height)
 ctx.lineTo(x,base-height)
 ctx.lineTo(x+width*.042,base-height*.214)
 ctx.lineTo(x+width*.891,base-height*.214)
 ctx.lineTo(x+width*.975,base-height)
 ctx.lineTo(left+reach,base-height);ctx.lineTo(left+reach,base)
 ctx.lineTo(left,base);ctx.clip()
 ctx.drawImage(spray,left,base-height,reach,height)
 ctx.restore()
}
function spread(p,spray){
 const {ctx,view,art,sw,sh,l,t,dim}=p
 const {w}=dim,cx=l+sw*.5
 const cover=view.screen==='title',rig=view.screen==='loadout'
 const tall=sw/sh<1.17
 const foot=rig?Math.max(100,Math.min(sh*(tall?.235:.20),sw*.267)):p.footHeight
 const base=t+sh-foot
 const top=t+Math.max(3,sh*.011)
 const room=base-top
 const titleW=Math.min(sw*(rig?.58:cover?.775:.856),room*(rig?.86:cover?.834:1.29),sh*(rig?.65:cover?.68:.89))
 const cutTop=top+sh*.013
 const low=rig?base-room*.038:base
 const aperture=windowCut(ctx,[-12,cutTop,w+24,low-cutTop])
 let boatTop=base
 // The wake may cross the torn edge, but never the missions below it.
 const lip=Math.min(foot,16)

 if(rig){
  const width=tall?Math.min(sw*.47,room*.627):Math.min(room*.82,sw*.268)
  bottomArt(ctx,art,tall?cx-width*.5:l+sw-width,tall?base:base-width*.012,width,true)
 }else if(cover){
  // Keep the center of a wide frame clear for the flying net and the pour.
  if(tall){
   const width=Math.min(sw*.54,room*.777)*p.skiffScale
   boat(ctx,art,spray,cx-width*.5,base-width*.025,width)
   boatTop=base-width*.405
  }else{
   const skiff=Math.min(sw*.287,room*.961)
   const y=base+Math.min(lip*.51,skiff*.163)
   boat(ctx,art,spray,l-skiff*.016,y,skiff,true)
   boatTop=y-skiff*.38
  }
 }
 if(cover&&!tall)titleArt(p,Math.max(dim.l+51,l+sw*.025)+titleW*.44,top,titleW*.88)
 else titleArt(p,cx,top,titleW)
 if(cover)p.startLine(cx,base,boatTop,!tall)
 else rigLine(p,cx,base,foot,tall)
 return aperture
}
// Hold the controls still when a long place name follows a short one.
function landingLine({ctx,view,dim,l,t,sw,sh,sign,subtitle,type,hot,ink,zones}){
 const [name,place]=ports[view.n]
 const cx=l+sw*.5,foot=Math.max(86,Math.min(172,sw*.348,sh*.233))
 const base=t+sh-foot
 const aperture=windowCut(ctx,[-12,0,dim.w+24,base])
 hot('titleBack','Back',l,t,48,48)
 const space=Math.min(sw*.985,foot*4.48)
 const hit=Math.max(44,Math.min(space*.145,foot*.65))
 const cap=Math.min(foot*.348,space*.114)
 const width=Math.min((space-2*hit)*.943,name.length*cap*.66)
 const y=base+foot*.348
 const offset=(space-hit)/2
 zones.name=sign(name,cx,y-foot*.015,space-2*hit,foot*.66)
 if(!zones.name)type(name,cx,y,width,cap,ink,.33,-2.3)
 for(const d of [-1,1]){
  const x=cx+d*offset
  hot(d<0?'prev':'next',d<0?'Previous location':'Next location',x-hit/2,y-d*space*.013-hit/2,hit,hit)
  zones.at(-1).disabled=!ports[view.n+d]
 }
 hot('launch','Launch at '+name+', '+place,cx-space/2+hit,base,space-hit*2,foot)
 subtitle(place,cx,base+foot*.79,space-hit*2,foot*.28)
 return aperture
}
function rigLine({view,sw,type,rule,local,pennant,hot,blue,red,ink,colors},cx,base,foot,tall){
 const editing=view.returnTo==='pause'
 const width=Math.min(sw*.985,foot*(tall?5.6:8.07))
 const step=width/3
 const rh=foot*.557
 const size=Math.min(step*.14,rh*.41)
 // Three or four choices above, three buttons below.
 const rows=kitRows(view.kit),col=width/rows.length
 let i=(1-rows.length)/2
 for(const [key,label] of rows){
  const x=cx+col*i,v=view.kit[key]
  const word=kitWord(key,v)
  const vw=Math.min(size*.75*word.length,Math.min(col,width/4)*.715)
  type(label,x,base+rh*.258,size*.46*label.length,size*.60,ink,.32,-2)
  type(word,x,base+rh*.718,vw,size,colors[v]||ink,.33,-2)
  pennant(x+vw*.5+size*.41,base+rh*.694,size*.331,1)
  hot(key,'Change '+label+', '+word,x-col*.5,base,col,rh)
  i++
 }
 const y=base+foot*.795
 const cap=Math.min(foot*.241,step*.215)
 const vx=cx+step
 const confirm=editing?'Save':'Next'
 type(confirm,vx,y,cap*2.85,cap,blue,.335,-2)
 rule(vx,y+cap*.705,cap*3.04,red,cap*.09,-2)
 if(!editing)pennant(vx+cap*1.87,y,cap*.38,1)
 local(editing?'Cancel':'Back',cx-step,y,step)
 local('Details',cx,y,step)
 hot('cancel',editing?'Cancel changes':'Back',cx-step*1.5,base+rh,step,foot-rh)
 hot('details','Rig details',cx-step*.5,base+rh,step,foot-rh)
 hot('save',editing?'Save and resume':confirm+', '+titles.landing,cx+step*.5,base+rh,step,foot-rh)
}
