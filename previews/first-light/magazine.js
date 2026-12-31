import * as T from './water/vendor/three/build/three.webgpu.js'

const {Discard,Fn,abs,clamp,cos,dot,exp,floor,fract,max,min,mix,pow,sin,smoothstep,
 texture,uniform,uv,varying,vec2,vec3,vec4}=T.TSL

// A bound sheet of lightly coated stock. Keep the bend on the 56 × 30
// grid. Only the interpolated slope and grain need to reach the pixels.
function stock(plate,extent,crop,clock){
 const mat=Object.assign(new T.NodeMaterial(),{
  transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false
 })
 const q=vec2(uv().x,uv().y.oneMinus())
 const phase=clock.mul(.89)
 const a=q.x.mul(6.95).sub(q.y.mul(1.8)).add(phase)
 const b=q.x.mul(12.3).add(q.y.mul(2.3)).sub(phase.mul(1.23))
 const c=q.y.mul(5).sub(q.x.mul(2)).add(phase.mul(.63))
 const bend=sin(a).mul(.014).add(sin(b).mul(.0038),cos(c).mul(.007))
 const slope=cos(a).mul(.097).add(cos(b).mul(.047),sin(c).mul(.014))
 const lip=smoothstep(.10,.94,q.x)
 const flutter=lip.mul(.92).add(.08).mul(min(1,extent.x.div(430)))
 const drift=vec2(sin(a).mul(1.29).add(sin(b).mul(.48)),
  cos(c).mul(1.22).add(sin(a).mul(1.27),sin(b).mul(.62)))
 const point=q.mul(extent).add(vec2(4,8).mul(q.sub(.5)),flutter.mul(drift))
 const z=bend.mul(flutter,extent.x).div(max(extent.x,extent.y).mul(-2.5))
 mat.vertexNode=vec4(point.mul(2).div(extent).sub(1).mul(vec2(1,-1)),z,1)
 const paper=varying(q),surface=varying(vec2(slope.mul(lip.mul(.56).add(.44)),bend))

 function hash(p){
  const v=fract(p.xyx.mul(vec3(.1031,.1030,.0973)))
  const h=v.add(dot(v,v.yzx.add(33.33)))
  return fract(h.x.add(h.y).mul(h.z))
 }
 mat.fragmentNode=Fn(()=>{
  const art=texture(plate,crop.xy.add(paper.mul(crop.zw)))
  Discard(art.a.lessThan(.007))
  const p=paper.mul(extent)
  const lum=dot(art.rgb,vec3(.283,.587,.13))
  const fleck=hash(floor(p.mul(1.72))).sub(.5)
  const fiber=hash(floor(p.mul(vec2(.61,.71)))).sub(.5)
  const dots=p.mul(3.27)
  const rosette=(x,y)=>sin(dot(dots,vec2(x,y))).mul(sin(dot(dots,vec2(-y,x))))
  const screens=vec3(rosette(.966,.259),rosette(.259,.966),rosette(.707,.707))
  const rgb=vec3(.991,.976,.925).mul(art.rgb).add(vec3(.025,.022,.030).mul(lum.oneMinus()),
   fleck.mul(.041),fiber.mul(.017)).toVar()
  rgb.addAssign(lum.mul(4,lum.oneMinus()).mul(screens.mul(.029).add(screens.b.mul(.018))))
  // Stacked leaves and a fine highlight where the stock leaves the spine.
  const inner=clamp(p.x,0,96),edge=extent.x.sub(p.x)
  rgb.mulAssign(exp(inner.mul(-.14)).mul(.125).add(exp(inner.mul(-.04)).mul(.058)).oneMinus())
  const shine=d=>exp(d.mul(d).negate())
  rgb.addAssign(shine(inner.sub(14).div(7)).mul(.034))
  rgb.mulAssign(edge.lessThan(4).select(sin(edge.mul(4)).mul(.043).add(.93),1))
  const roll=sin(clock.mul(.57).add(paper.y.mul(1.65)))
  const gloss=shine(paper.x.sub(.48).sub(roll.mul(.22)).add(paper.y.mul(.105)).mul(6))
  const sheen=gloss.mul(.064).add(pow(max(0,abs(surface.x.sub(.05)).mul(7).oneMinus()),3).mul(.041))
  rgb.mulAssign(surface.x.mul(-.26).add(1,surface.y.mul(.43)))
  return vec4(clamp(mix(rgb,vec3(1,1,.99),sheen),0,1),art.a)
 })()
 return mat
}

export async function makeMagazine(canvas,ink){
 // The ink is already in display RGB. Write directly to the transparent
 // canvas without a second color transform or a full-size resolve pass.
 const context=canvas.getContext('webgl2',{alpha:true,depth:false,antialias:true,powerPreference:'low-power'})
 if(!context)throw Error('No cover context')
 const renderer=new T.WebGPURenderer({canvas,context,forceWebGL:true,depth:false,alpha:true,antialias:true})
 await renderer.init()
 renderer.outputColorSpace=T.LinearSRGBColorSpace
 renderer.setClearColor(0,0)
 const scene=new T.Scene(),camera=new T.Camera(),grid=new T.PlaneGeometry(1,1,56,30)
 const extent=uniform(new T.Vector2()),crop=uniform(new T.Vector4()),clock=uniform(0)
 const plate=new T.CanvasTexture(ink)
 plate.flipY=false
 const material=stock(plate,extent,crop,clock)
 const page=new T.Mesh(grid,material)
 page.frustumCulled=false
 scene.add(page)
 function resize(w,h){
  if(extent.value.x===w&&extent.value.y===h)return
  extent.value.set(w,h)
  crop.value.set(21/(w+46),15/(h+44),(w+4)/(w+46),(h+8)/(h+44))
  renderer.setPixelRatio(Math.min(2.5,devicePixelRatio,Math.sqrt(2200000/w/h)))
  renderer.setSize(w,h,false)
  plate.dispose()
 }
 function draw(now,still){
  clock.value=still?0:now/1000
  renderer.render(scene,camera)
  // The page is a still between changes. Upload its ink again when it's next
  // drawn instead of holding a full-size copy.
  plate.dispose()
 }
 // Give back the sheet's buffers during a trip. The next resize restores them.
 function rest(){
  extent.value.set(0,0)
  renderer.setSize(1,1,false)
  plate.dispose()
 }
 return {resize,draw,rest,print(){plate.needsUpdate=true}}
}
