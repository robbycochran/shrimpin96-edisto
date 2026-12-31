// Draw type, art and a through-cut in the same printable page coordinates.
const ink='#102855',blue='#0b4785',red='#dc2032',green='#156142'
const flags=['#133f78','#12a094','#eb4653','#ffcb27']
export const titles={title:'Shrimpin’ ’96',loadout:'Rig It Up',landing:'Where We Headed?'}
// Where each letter of the logo is in windows/title.webp, and where it goes on
// the 1122 by 680 picture above them: x, y, width, height, left, top. The
// pelican's head comes last, because it stands in front of the S.
export const titleSheet=[1122,1262,680]
export const titleCuts=[
 [0,684,196,313,2,37],[200,684,176,263,126,28],[380,684,147,243,237,18],[531,684,112,240,336,8],
 [647,684,182,233,388,6],[833,684,136,224,514,5],[973,684,113,228,593,5],[0,1001,151,219,653,7],
 [155,1001,65,110,778,7],[224,1001,67,114,850,4],[295,1001,161,261,857,3],[460,1001,153,259,969,4],
 [617,1001,90,71,60,281]
]
// What a visitor can start straight from the cover. Each borrows the light and
// tide of a nearby landing. A mission's own name appears at the helm. Chase is a
// boat instead: the Rocket 17, lined up on the Sound jump. Nobody chases yet.
export const quickPlays=[
 {id:'ashepoo-throw',title:'Cast',port:3},
 {id:'rocket',title:'Chase',port:1,boat:'17r'}
]
// Every choice on the cover and its color. scripts/bake-words.mjs letters them
// into words/, so run it again after a change here.
export const coverWords={Cast:'#0f47ee',Chase:'#d92b35','Free Roam':'#12a0a8'}
export const coverFile=(kind,word)=>kind+'/'+word.toLowerCase().replace(' ','-')+'.webp'
export const ports=[
 ['Live Oak Landing','Big Bay Creek',0],['Bennett’s Point','Mosquito Creek',2],
 ['Pressley’s','Edisto Marina',1],['Edisto Beach','Atlantic Ocean',5],
 ['Dawhoo Bridge','North Edisto River',4],['Fenwick Cut','South Edisto River',3],
 ['St. Helena Sound','Otter Island',6],['Deveaux Bank','Seabird colony',7]
]
// The same colors as the titles over the water: rivers, creeks, open water
// and land.
export const portColors={
 'Live Oak Landing':'#187a4c','Bennett’s Point':'#c2500f','Pressley’s':'#187a4c','Edisto Beach':'#c2500f',
 'Dawhoo Bridge':'#0f47ee','Fenwick Cut':'#187a4c','St. Helena Sound':'#0c7f86','Deveaux Bank':'#c2500f'
}
// The menu is published and cached apart from the game, so it carries its
// own short copy of game/boats.js. A test keeps the two in step.
export const firstBoat='19',original='190'
export const kitBoats={
 '17':{word:'Whaler 17',tops:false,ratings:[75,90],stock:{hull:'White',power:90}},
 '19':{word:'Outrage 19',tops:true,ratings:[150,175,200,225],stock:{hull:'White',power:200}},
 '161':{word:'Mako 161 Flats',tops:false,ratings:[75,90],stock:{hull:'White',power:90}},
 '190':{word:'Whaler 190',tops:true,ratings:null,stock:{hull:'Seafoam',power:175}},
 '204c':{word:'Overnighter 204C',tops:false,ratings:[150,175,200,225],stock:{hull:'Ivory',power:175}},
 '17r':{word:'Rocket 17',tops:false,ratings:[90],stock:{hull:'Ivory',power:90}}
}
export const kitChoices={model:Object.keys(kitBoats),hull:['White','Seafoam','Red','Ice','Navy','Ivory'],power:[175,250,400,800,1200,1600,75,90,115,150,200,225],top:['Navy','Forest','Red','Canvas','None']}
// Offer only the motors a hull is rated for.
export const choicesFor=(id,kit)=>id==='power'&&kitBoats[kit.model].ratings||kitChoices[id]
// Trade an oversized motor for the largest the hull may carry.
export function fitPower(kit){
 const all=choicesFor('power',kit)
 if(!all.includes(kit.power))kit.power=all.findLast(n=>n<=kit.power)??all[0]
}
export const kitWord=(key,v)=>key==='model'?kitBoats[v].word:key==='power'?v>400?v/400+' × 400':v+' HP':v
// A boat that takes no top keeps the last canopy for the next one.
export const kitRows=kit=>Object.entries({model:'Boat',hull:'Hull',power:'Power',...kitBoats[kit.model].tops&&{top:'T-top'}})
const colors={Red:'#b7242d',Seafoam:'#237167',Ice:'#3984b2',Ivory:'#a67028',Navy:ink,Canvas:'#976720',Forest:green}
const radians=Math.PI/180
// Use one dynamic plate on both sizes. Tall screens allow extra daylight
// between the headline and the spray. Wide screens make a facing panel.
export function layout(ctx,assets,view,dim){
 const {w,h}=dim
 const pad=Math.min(18,Math.max(6,Math.min(w,h)*.019))
 const l=dim.l+pad*1.17,r=dim.r+pad,b=dim.b+pad*.25
 const cutouts=dim.cutouts
 const {screen,n,kit,returnTo}=view
 const cover=screen==='title'
 const header=screen!=='loadout'?0:cutouts?Math.max(36,Math.min(50,h*.057)):Math.max(23,Math.min(41,h*.038))
 const t=dim.t+header
 const [name,place]=ports[n]
 const rig=screen==='loadout',wide=(w-l-r)/(h-t-b)>=1.02
 const zones=[]
 let aperture
 function hot(id,label,x,y,width,height){zones.push({id,label,x,y,w:width,h:height})}
 const art=assets[screen]
 const sw=w-l-r,sh=h-t-b
 const startHeight=Math.max(44,Math.min(60,sh*.069,sw*.142))
 // The cover's missions sit on the paper below the film.
 const footHeight=Math.max(16,dim.quick??0)
 ctx.save()
 ctx.translate(23,19)
 ctx.fillStyle='white';ctx.fillRect(-23,-19,w+46,h+44)
 ctx.imageSmoothingQuality='high'
 // Running head and rules live inside the trim, including in landscape.
 ctx.save()
 const left=l+pad,right=w-r-pad,head=dim.t+header*.53
 const fs=Math.max(12,Math.min(16,header*.43,sw*.035))
 if(rig&&cutouts){
  const label='Edisto Island, South Carolina'
  const size=Math.min(19,Math.max(14,w*.0399),sw/13.7)
  ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.font='bold italic '+size+'px Georgia,serif'
  const cx=l+sw/2,span=ctx.measureText(label).width/2+12
  ctx.fillText(label,cx,head)
  for(const [a,z] of [[left,cx-span],[cx+span,right]]){
   if(z-a<5)continue
   ctx.fillStyle='#b1282c';ctx.fillRect(a,head-2,z-a,1.8)
   ctx.fillStyle=ink;ctx.fillRect(a,head+1.8,z-a,.7)
  }
 }else if(rig){
 ctx.fillStyle=ink;ctx.textAlign='left';ctx.textBaseline='middle'
 ctx.font='bold '+fs+'px Georgia,serif'
 let end=left
 for(const ch of 'SOUTH CAROLINA'){
   ctx.fillText(ch,end,head)
   end+=ctx.measureText(ch).width+fs*.098
 }
 ctx.textAlign='right'
 ctx.font='bold italic '+(fs+1)+'px Georgia,serif'
 ctx.fillText('Summer 1996',right,head)
 const gap=right-ctx.measureText('Summer 1996').width-end-19
 if(gap>0){
  ctx.fillStyle='#b1282c';ctx.fillRect(end+9,head-1.5,gap,1.8)
  ctx.fillStyle=ink;ctx.fillRect(end+9,head+1.8,gap,.7)
 }
 }
 ctx.restore()
 function mask(x,y,iw,ih){
  ctx.save()
  ctx.fillStyle='#132d4b';ctx.fillRect(x-2.8,y-2.8,iw+5.6,ih+5.6)
  ctx.globalCompositeOperation='destination-out';ctx.fillRect(x,y,iw,ih)
  ctx.restore()
  const margin=12
  const top=y-ih*.05-margin
  aperture={x:x-margin,y:top,w:iw+margin*2,h:ih*1.1+margin*2}
 }
 // Place names and headlines share the game's own logo letters. Without
 // that module they fall back to the plain type below.
 function sign(text,x,y,width,height){
  const drawn=dim.lettering?.(text,width,height)
  if(!drawn)return false
  // The interactive location title sits on the launch button.
  if(screen!=='landing'||text!==name)ctx.drawImage(drawn,x-width/2,y-height/2,width,height)
  return {text,image:drawn,x:x-width/2,y:y-height/2,w:width,h:height}
 }
 function subtitle(text,x,y,width,height){
  const label=dim.lettering?.subtitle(text)
  if(!label)return type(text,x,y,Math.min(width,text.length*height*.3),height*.52,ink)
  const scale=Math.min(width/label.width,height/label.height)
  ctx.save()
  ctx.translate(x,y);ctx.rotate(-.045);ctx.scale(scale,scale)
  ctx.drawImage(label,-label.width/2,-label.height/2)
  ctx.restore()
 }
 function type(word,x,y,width,height,color,lean=.31,angle=-2,align='center'){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle*radians);ctx.transform(1,0,-lean,1,0,0)
  // The logo's letters stay smooth this large. The panel font shows its steps.
  const line=dim.lettering?.line?.(word)
  if(line){
   ctx.scale(width/line.width,height/100)
   ctx.translate(align==='center'?-line.width/2:align==='right'?-line.width:0,-50)
   // A little ink spread gives the plain words their old weight.
   ctx.fillStyle=ctx.strokeStyle=color;ctx.lineWidth=3;ctx.lineJoin='round'
   for(const path of line.paths){ctx.fill(path,'evenodd');ctx.stroke(path)}
   ctx.restore()
   return
  }
  ctx.font='100px "Basin Panel",sans-serif';ctx.textAlign=align;ctx.textBaseline='alphabetic'
  const text=word.toUpperCase(),m=ctx.measureText(text)
  const cap=ctx.measureText('H').actualBoundingBoxAscent||85
  ctx.scale(width/m.width,height/cap)
  ctx.fillStyle=color;ctx.fillText(text,0,cap*.5);ctx.restore()
 }
 function rule(x,y,width,color,weight,angle=-2){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle*radians)
  ctx.beginPath();ctx.moveTo(-width*.5,0);ctx.quadraticCurveTo(-width*.16,-weight*.98,width*.5,0)
  ctx.quadraticCurveTo(width*.14,weight*.5,-width*.5,weight*.51);ctx.fillStyle=color;ctx.fill();ctx.restore()
 }
 function pennant(x,y,width,d){
  ctx.save();ctx.translate(x,y);ctx.scale(d*width,width)
  ctx.beginPath();ctx.moveTo(.55,-.04);ctx.lineTo(-.48,-.64);ctx.lineTo(-.37,.66);ctx.closePath()
  ctx.lineJoin='round';ctx.lineWidth=.064;ctx.strokeStyle='#251e36';ctx.fillStyle=red;ctx.fill();ctx.stroke();ctx.restore()
 }
 function local(word,c,y,width){
  ctx.save()
  ctx.font='bold '+Math.max(12,Math.min(20,width*.039))+'px Georgia,serif'
  ctx.fillStyle='#173d63';ctx.textAlign='center';ctx.textBaseline='middle'
  const len=Math.min(ctx.measureText(word).width,width*.82)
  ctx.fillText(word,c,y,width*.82)
  for(const side of [-1,1]){
   const u=width*.0108
   ctx.save()
   ctx.translate(c+side*(len/2+u*3.9),y)
   ctx.transform(1,0,-.32,1,0,0)
   flags.forEach((color,i)=>{ctx.fillStyle=color;ctx.fillRect((i-2)*u,-u*.95,u*.88,u*1.9)})
   ctx.restore()
  }
  ctx.restore()
 }
 // Draw the two new headlines as type so the composition can change at
 // any aspect ratio. A stepped yellow extrusion follows the navy keyline.
 function headline(word,x,y,width,height){
  if(sign(word,x,y+height*.12,width,height*1.55))return
  ctx.save()
  ctx.translate(x,y)
  ctx.rotate(-.053)
  ctx.transform(1,0,-.235,1,0,0)
  ctx.font='100px "Basin Panel",sans-serif'
  ctx.letterSpacing='4px'
  ctx.textBaseline='alphabetic'
  ctx.textAlign='center'
  const text=word.toUpperCase()
  const w0=ctx.measureText(text).width
  const cap=ctx.measureText('H').actualBoundingBoxAscent||85
  ctx.scale(width/w0,height/cap)
  ctx.lineJoin='round'
  const depth=cap*.149
  ctx.strokeStyle='#07162f'
  ctx.lineWidth=6.7
  ctx.fillStyle='#ffdf14'
  for(const outline of [true,false]){
   for(let i=7;i>=0;i--){
    const dy=depth*i/7,x0=.59*dy*height/width*w0/cap
    if(outline)ctx.strokeText(text,x0,cap*.44+dy)
    else ctx.fillText(text,x0,cap*.44+dy)
   }
  }
  ctx.lineWidth=4.6;ctx.strokeText(text,0,cap*.44)
  ctx.fillStyle='#0b50b2';ctx.fillText(text,0,cap*.44)
  ctx.restore()
 }
 // The logo's letters move on their own, above the sheet. Print the still one
 // if they didn't load.
 function logo(x,y,width){
  if(assets.logo)zones.logo={x,y,w:width,h:width*titleSheet[2]/titleSheet[0]}
  else ctx.drawImage(art,0,0,art.naturalWidth,art.naturalHeight*.49,x,y,width,width*art.naturalHeight/art.naturalWidth*.49)
 }
 // Scale the print smoothly between a small window and a tablet.
 const tablet=Math.min(1,Math.max(0,(w-590)/180))
 const skiffScale=.8+.2*tablet
 function startLine(cx,base,boatTop,corner=false){
  const width=Math.min(210,sw*.46)
  // Leave the height of the old row of shortcuts out, or this sinks.
  const room=sh-68
  const y=Math.max(t+room*.5,Math.min(t+room*.69,boatTop-(room<500?6:28)))
  if(dim.readyCue&&!dim.loading)hot('readyCue','Ready?',0,0,w,h)
  // What is loading goes in the middle. Both choices come once they work.
  // Under the recorded film it keeps low, out of the picture.
  const low=corner?base-.031*sh-6:boatTop-10
  if(dim.loading)hot('start','Loading',cx-width/2,(dim.recorded?low:y)-startHeight,width,startHeight)
  else if(dim.holding&&!dim.readyCue){
   // A single row, centered above the crew in portrait. On a wide
   // sheet follow the torn edge, just overlapping the white paper.
   const usable=w-dim.l-dim.r
   const unit=corner?Math.min(1.06,Math.max(.72,Math.min(usable/1480,h/890))):
     Math.min(skiffScale,Math.max(.58,usable/585))
   const height=Math.max(44,Math.round(50*unit))
   const gap=Math.round(12*unit)
   const choice=Math.min(Math.round(184*unit)+24,(sw-gap)/2)
   const span=2*choice+gap
   const rowRight=w-dim.r-Math.round(Math.min(usable*.032,h*.055))
   const rowLeft=corner?Math.max(l,rowRight-span):dim.l+(usable-span)/2
   const edge=base-.061*sh*(rowLeft+span/2)/w
   const bottom=corner?Math.min(base+footHeight-18,Math.round(edge+height*.26)):boatTop-10
   const rise=corner?Math.round((choice+gap)*.026):0
   hot('start','Play Now',rowLeft,bottom-height,choice,height)
   hot('plan','Plan a Trip',rowLeft+choice+gap,bottom-height-rise,choice,height)
  }
  hot('introAudio','Mute audio',dim.l+5,dim.t+1,44,44)
  // Leave a finger-sized link without using that much paper below the boat.
  hot('credits','Credits',cx-28,base+footHeight-14,56,24)
 }
 if(cutouts){
  const custom=cutouts.draw({ctx,view,dim,art,sw,sh,l,t,hot,zones,
   headline,sign,subtitle,type,pennant,local,rule,ink,blue,red,colors,logo,startLine,footHeight,skiffScale})
  if(custom){ctx.restore();return {zones,aperture:custom,name:zones.name,logo:zones.logo}}
 }
 let cx,footY,fw,fh,boatTop
 const aw=art.naturalWidth,ah=art.naturalHeight,ar=ah/aw
 if(!wide){
  const awidth=Math.min(sw,sh*(rig?.65:.704),cover?(sh-footHeight)*.86:sw)
  const ax=l+(sw-awidth)/2
  fw=awidth
  cx=ax+fw/2
  const natural=awidth*ar
  fh=cover?footHeight:Math.min((rig?.76:.49)*fw,sh*(rig?.42:.284))
  // Four 44 pixel rows and two rows of buttons.
  if(rig)fh=Math.max(267,fh)
  const headRoom=Math.max(0,sh-fh-natural)
  const edge=cover?Math.max(6,sh*.01):Math.max(9,sh*.025)
  const gap=cover?0:Math.min(12,fw*.018)
  const room=sh-fh-natural-gap
  const air=cover?room-edge:Math.min(headRoom*.61,fw*.42,room-2*edge)
  const margin=Math.max(edge,(room-air)*.47)
  const artTop=t+margin
  const base=cover?t+sh-fh:artTop+air+natural
  footY=base+gap
  // Let the camera reach right under both inked edges.
  const openLeft=ax+.023*awidth
  const cut=cover?.085:rig?.157:.119
  const opening=cover?[openLeft,artTop+natural*cut,.954*awidth,base-artTop-natural*(cut+.041)]:
   [openLeft,artTop+natural*cut,.954*awidth,air+natural*((rig?.924:.884)-cut)]
  if(cutouts)aperture=cutouts.portrait(ctx,dim,opening)
  else mask(...opening)
  if(cover){
   // On tall phones let the logo sit in the sky, keeping the window high.
   const titleY=Math.max(artTop,dim.t+40,Math.min(h*.08,h*.25-w*.36))
   logo(ax,titleY,awidth)
  }else if(rig)headline(titles.loadout,cx,artTop+natural*.113,fw*.874,fw*.231)
  if(rig)ctx.drawImage(art,0,ah*.502,aw,ah*.498,ax,base-natural*.498,awidth,natural*.498)
  if(cover){
   // When the boat no longer runs off the page, use the same extended
   // wake as the wide cover so the straight edges of the plate stay hidden.
   if(cutouts&&skiffScale<1){
    // Use available height after the browser bars and safe areas.
    // Keep the crew recognizable even with the address bar expanded.
    const size=Math.min(sw*(.6+.4*tablet),Math.max(sw*.5,sh*.32))
    cutouts.skiff(ctx,art,cx-size/2,base,size)
    boatTop=base-size*.38
   }else{
    const print=sw/.94,bh=print*ar*.498
    ctx.drawImage(art,0,ah*.502,aw,ah*.498,cx-print/2,base+print*.032-bh,print,bh)
    boatTop=base-print*.357
   }
   ctx.save();ctx.translate(0,base-4)
   ctx.beginPath();ctx.moveTo(-2,0)
   for(let x=0;x<=w+2;x+=1.5)ctx.lineTo(x,-2.6+Math.sin(.31*x)*2+Math.sin(.73*x)*1.62)
   ctx.lineTo(w+2,h-base+6);ctx.lineTo(-2,h-base+6);ctx.closePath()
   ctx.fillStyle='#fff';ctx.fill();ctx.restore()
  }
 }else{
  const side=Math.max(sw*.38,Math.min(sw*.475,sh*.65))
  fw=Math.min(sh*(rig?.83:.965),side*.94)
  cx=l+sw-side/2
  fh=cover?footHeight:Math.min(fw*(rig?.72:.59),sh*(rig?.63:.52))
  const tw=Math.min(fw*1.04,sh*1.11),th=tw*ar*.492
  const ay=t+(sh-fh-th*.75)*.46
  if(cover){
   logo(cx-tw/2,ay,tw)
   footY=t+sh-fh
   boatTop=footY
  }else{
   const titleH=Math.min(fw*(rig?.221:.365),sh-fh-sh*.12)
   const gap=Math.min(sh*.067,fw*.103)
   const ty=t+(sh-fh-titleH-gap)*.60
   if(rig)headline(titles.loadout,cx,ty+titleH*.5,fw*.904,titleH)
   footY=ty+titleH+gap
  }
  const rw=sw-side,rx=l
  // Without the optional cutouts the boat shares a panel with the film.
  // Keep its tap area below the middle of that panel on rotation.
  const bh=Math.min(rw*ar*.498,sh*(cover?.60:.72))
  const bw=Math.min(rw,(cover?1:1.175)*bh/(ar*.498))
  const bottom=t+sh*.985
  const air=sh-(rig?.1:.14)*sh
  mask(rx+rw*.024,t+.032*sh,rw*.952,air)
  if(cover||rig)ctx.drawImage(art,0,ah*.502,aw,ah*.498,rx+(rw-bw)/2,bottom-bh,bw,bh)
 }
 const x=cx-fw/2
 if(cover){
  startLine(cx,footY,boatTop,wide)
 }else if(!rig){
  const y=footY+fh*.225
  const titleWidth=Math.min(.766,.058*name.length)*fw
  zones.name=sign(name,cx,y,.74*fw,fh*.42)
  if(!zones.name)type(name,cx,y,titleWidth,fh*.223,ink,.33,-2.65)
  for(const side of [-1,1]){
   const px=cx+side*fw*.438
   pennant(px,y-side*fw*.018,.061*fw,side)
   hot(side<0?'prev':'next',side<0?'Previous location':'Next location',px-fw*.063,footY,.126*fw,.447*fh)
  }
  hot('launch','Launch at '+name+', '+place,x+.126*fw,footY,.748*fw,.596*fh)
  subtitle(place,cx,footY+.477*fh,.71*fw,fh*.209)
  const ly=footY+.794*fh
  type('Back',cx,ly,.24*fw,.156*fh,green,.41,-2)
  rule(cx,ly+fh*.12,fw*.25,green,fw*.009,-2)
  hot('titleBack','Back to title',cx-.35*fw,footY+.596*fh,.7*fw,.404*fh)
 }else{
  const rh=Math.max(44,fh*.155)
  const inset=fw*.095
  let i=0
  for(const [key,label] of kitRows(kit)){
   const v=kit[key],word=kitWord(key,v)
   const y=footY+rh*(i+.5)
   const start=x+inset,end=x+fw-inset
   const lw=(.029+.052*label.length)*fw,vw=Math.min(fw*.436,fw*(.056*word.length+.048))
   type(label,start,y+fw*.011,lw,rh*.63,ink,.33,-1.6,'left')
   type(word,end,y-fw*.011,vw,rh*.635,colors[v]||ink,.34,-1.6,'right')
   rule((start+lw+end-vw)/2,y,end-vw-start-lw-fw*.06,ink,fw*.005,-1.6)
   pennant(end+fw*.046,y-fw*.009,fw*.028,1)
   hot(key,'Change '+label+', '+word,x+fw*.025,y-rh*.5,.95*fw,rh)
   i++
  }
  const buttonTop=footY+rh*4
  const row=(fh-rh*4)/2
  const sy=buttonTop+row*.45
  const editing=returnTo==='pause'
  const confirm=editing?'Save':'Next'
  type(confirm,cx,sy,fw*.308,fh*.143,blue,.34,-2)
  rule(cx,sy+fh*.104,fw*.348,red,fw*.012,-2)
  rule(cx,sy+fh*.124,fw*.28,red,fw*.007,-2)
  if(!editing)pennant(cx+fw*.207,sy-fw*.006,.045*fw,1)
  hot('save',editing?'Save and resume':confirm+', '+titles.landing,x+fw*.04,buttonTop,fw*.92,row)
  const bottom=buttonTop+row*1.5
  local(editing?'Cancel':'Back',cx-fw*.225,bottom,fw*.42)
  local('Details',cx+fw*.225,bottom,fw*.42)
  hot('cancel',editing?'Cancel changes':'Back',cx-fw*.45,buttonTop+row,fw*.45,row)
  hot('details','Rig details',cx,buttonTop+row,fw*.45,row)
 }
 ctx.restore()
 return {zones,aperture,name:zones.name,logo:zones.logo}
}
