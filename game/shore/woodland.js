import {paint} from '../shapes.js';
import {randomSeed} from '../math.js';

// Build each tree once. Woody limbs carry sprays of twigs. Accumulate leaf
// density around the twigs and light it at several scales, so the silhouette,
// sunlit edges and holes in the canopy all come from the same branches.
const N=768;
// Diagonal offsets shared by every leaf in the five lighting samples.
const steps=[3,8,18,34,62].map(n=>N*n+(n>>1));

// A third or more of each square is empty, and a phone still pays to look up
// every empty pixel. Pull in the corners of the card around each tree, with
// 16 pixels to spare for the smaller mipmaps. Order matches the card's
// corners, bottom then top, as fractions of its width and height.
export const treeOutline=[
  [0,0,1,0,.016,.853,.928,.853],[.136,0,.896,0,.044,.754,1,.754],
  [.008,0,.94,0,.008,.951,1,.951],[.436,0,.716,0,0,.984,.84,.984],
  [0,0,1,0,.044,.918,.908,.918],[.276,0,.748,0,.388,.881,.948,.881],
  [.332,0,.78,0,0,.992,.964,.992],[.264,0,.668,0,.156,.967,1,.967]
];

// Reuse three 768 × 768 fields and one scratch canvas across the six leafy
// crowns. They belong to one atlas so simultaneous loads cannot share state.
function crownFields(){
  const field=()=>new Float32Array(N*N);
  return {density:field(),shade:field(),noise:field(),canvas:null,layer:null,pixels:null};
}

function releaseCrownFields(work){
  if(!work.canvas)return;
  // Release the 768 × 768 backing store once the atlas finishes instead of
  // waiting for GC across six separate temporary canvases during load.
  work.canvas.width=work.canvas.height=0;
  work.canvas=work.layer=work.pixels=null;
}

function paintTuft(density,bounds,x,y,r,weight,stretch) {
  const left=Math.max(1,Math.floor(x-r)),right=Math.min(N-2,Math.ceil(x+r));
  const top=Math.max(1,Math.floor(y-r*stretch)),base=Math.min(N-2,Math.ceil(y+r*stretch));
  if(left>right||top>base)return;
  if(left<bounds[0])bounds[0]=left;
  if(right>bounds[1])bounds[1]=right;
  if(top<bounds[2])bounds[2]=top;
  if(base>bounds[3])bounds[3]=base;
  const rx=1/r,ry=rx/stretch;
  for(let j=top;j<=base;j++){
    const dy=(j-y)*ry,rem=1-dy*dy;
    if(rem<=0)continue;
    // Skip empty bounding-box corners while keeping the inner pixel update
    // branchless (Math.max lowers to a single FMAX instruction on ARM64).
    const span=Math.sqrt(rem)*r;
    const a=Math.floor(x-span),b=Math.ceil(x+span);
    const i0=a>left?a:left,i1=b<right?b:right;
    const row=j*N;
    for(let i=i0;i<=i1;i++){
      const dx=(i-x)*rx;
      const falloff=Math.max(0,rem-dx*dx);
      density[row+i]+=weight*falloff*falloff;
    }
  }
}

function crown(ctx,sprays,rand,pine,pale,work) {
  const {density,shade,noise}=work;
  // Density and shade are sparse. Noise overwrites every sample below.
  density.fill(0);shade.fill(0);
  const bounds=[N-2,1,N-2,1];
  for(const [x,y,r,bearing] of sprays){
    // Thin peripheral sprays reach beyond the mass of the canopy.
    for(let j=0;j<11;j++){
      const a=bearing+rand()*4.8-2.4;
      const length=r*(.24+rand()*.85);
      const dx=Math.sin(a)*length,dy=-Math.cos(a)*length*(pine?.85:.74);
      const width=r*(.14+rand()*.26);
      paintTuft(density,bounds,x+dx*.53,y+dy*.53,width*1.56,.29+rand()*.36,.92);
      for(let k=0;k<6;k++) {
        const t=.45+rand()*.7;
        paintTuft(density,bounds,x+dx*t+(rand()-.5)*width*1.86,y+dy*t+(rand()-.5)*width*1.53,
          width*(.29+rand()*.57),.4+rand()*.89,pine?.68:.9);
      }
    }
  }
  const [minI,maxI,minJ,maxJ]=bounds;
  // Break up even dense areas with individual leaves. Neighboring pixels
  // share enough of the noise to produce a torn edge at distance. Inline the
  // same Numerical Recipes LCG as math.js (crown is the last use of rand).
  let s=rand.state()>>>0;
  for(let i=0;i<noise.length;i++){
    s=(Math.imul(1664525,s)+1013904223)>>>0;
    noise[i]=s*(1/4294967296)-.5;
  }
  if(!work.canvas){
    const c=document.createElement('canvas');c.width=c.height=N;
    const layer=c.getContext('2d');
    work.canvas=c;work.layer=layer;work.pixels=layer.createImageData(N,N);
  }
  const {canvas:c,layer,pixels}=work,out=pixels.data;
  out.fill(0);
  const j0=Math.max(2,minJ),j1=Math.min(N-3,maxJ);
  const i0=Math.max(2,minI),i1=Math.min(N-3,maxI);
  for(let j=j0;j<=j1;j++){
    const row=j*N,r3=(j>>3)*N,r2=(j>>2)*N;
    for(let i=i0;i<=i1;i++){
      const k=row+i;
      const d=density[k];
      if(!d)continue;
      const fine=noise[k]+noise[k+1]*.5+noise[k+N]*.57;
      const pocket=noise[r3+(i>>3)]*.22+noise[r2+(i>>2)]*.17;
      const a=1-Math.exp(-d*.251)+pocket;
      shade[k]=a;
      const alpha=2.64*(a-.126+fine*.53);
      out[k*4+3]=255*(alpha<0?0:alpha>1?1:alpha);
    }
  }
  const cool=pine?[21,35,33]:[25,37,34],warm=pine?[98,109,75]:pale?[139,146,88]:[122,136,80];
  const c0=cool[0],c1=cool[1],c2=cool[2],d0=warm[0]-c0,d1=warm[1]-c1,d2=warm[2]-c2;
  const [s0,s1,s2,s3,s4]=steps,maxK=N*N;
  for(let y=j0;y<=j1;y++){
    const row=y*N,yTerm=.24*(.66-y/N);
    // Avoid negative or past-end TypedArray lookups (slow in V8/JSC) on every
    // lighting sample by separating interior rows from the top/bottom bands.
    const safe=row+i0>=s4&&row+i1+s4<maxK;
    for(let x=i0;x<=i1;x++){
      const k=x+row,p=k*4;
      if(!out[p+3])continue;
      let sky,edge;
      if(safe){
        sky=(1-shade[k-s0])*.2+(1-shade[k-s1])*.2+(1-shade[k-s2])*.2+(1-shade[k-s3])*.2+(1-shade[k-s4])*.2;
        edge=shade[k+s0]*.2+shade[k+s1]*.2+shade[k+s2]*.2+shade[k+s3]*.2+shade[k+s4]*.2;
      }else{
        sky=0;edge=0;
        for(let i=0;i<5;i++){
          const step=steps[i];
          sky+=(1-(k>=step?shade[k-step]:0))*.2;
          edge+=(k+step<maxK?shade[k+step]:0)*.2;
        }
      }
      const grain=noise[k]+.58*noise[k+1]+.32*noise[k+N];
      const leaf=noise[k-N*2+1]*.13+noise[k+1]*.11;
      const raw=.135+.53*sky+.38*(edge+sky-1)+yTerm+.36*grain+leaf;
      const light=raw<0?0:raw>1?1:raw;
      const glint=grain>.52?(grain-.52)*(.3+sky)*97:0;
      out[p]=c0+d0*light+glint;
      out[p+1]=c1+d1*light+glint;
      out[p+2]=c2+d2*light+glint;
    }
  }
  layer.putImageData(pixels,0,0);
  ctx.drawImage(c,0,0);
}

// Tapered, sinuously curved boughs with a strip of sun-bleached bark.
function limb(ctx,rand,x,y,a,length,width,curve,silver=false,jitter=.29){
  const count=Math.ceil(length/11)+2;
  const bark=silver?'#766e60':width>8?'#4b4236':'#383834';
  let tangent=a;
  const path=[[x,y,a,width,Math.cos(a),Math.sin(a)]];
  for(let i=1;i<=count;i++){
    tangent+=curve/count+(rand()-.5)*jitter;
    const ct=Math.cos(tangent),st=Math.sin(tangent);
    x+=st*length/count;
    y-=ct*length/count;
    path.push([x,y,tangent,width*(1-.61*i/count),ct,st]);
  }
  function stroke(left,right,color){
    ctx.fillStyle=color;ctx.beginPath();
    for(let j=0;j<=count;j++){
      const p=path[j];
      ctx.lineTo(p[0]+p[4]*p[3]*left,p[1]+p[5]*p[3]*left);
    }
    for(let j=count;j>=0;j--){
      const p=path[j];
      ctx.lineTo(p[0]+p[4]*p[3]*right,p[1]+p[5]*p[3]*right);
    }
    ctx.closePath();ctx.fill();
  }
  stroke(-.5,.5,bark);
  if(width>3){
    stroke(-.49,-.26,silver?'#afa58e':'#726651');
    stroke(.21,.5,silver?'#403d35':'#292820');
    // Rough bark and flecks of light through the crown break up long limbs.
    const grain=randomSeed((x*881+y*377)|0);
    for(let j=1;j<path.length;j++) {
      const p0=path[j-1],p1=path[j];
      const u=p0[0],v=p0[1],w=p0[3],ca=p0[4],sa=p0[5];
      const du=p1[0]-u,dv=p1[1]-v,cb=p1[4],sb=p1[5];
      const limit=w*1.7;
      for(let n=0;n<limit;n++){
        const f=grain(),g=Math.min(1,f+grain()*.68);
        const offset=(grain()-.5)*w;
        ctx.strokeStyle=grain()<.61?'rgba(22,34,26,.32)':'rgba(202,195,157,.32)';
        ctx.lineWidth=.41+grain()*1.74;
        ctx.beginPath();
        ctx.moveTo(u+du*f+ca*offset,v+dv*f+sa*offset);
        ctx.lineTo(u+du*g+cb*offset,v+dv*g+sb*offset);
        ctx.stroke();
      }
    }
  }
  return path;
}

function drape(ctx,path,length,rand){
  // A few long, loose tassels with broken edges and gaps between the strands.
  for(let j=0;j<7;j++){
    const [u,y]=path[Math.floor((.26+.6*rand())*path.length)];
    const h=(.34+rand()*.7)*length;
    const width=2+rand()*6;
    for(let i=0;i<12;i++){
      const w=u+width*(rand()-.5);
      const l=h*(.31+.74*rand());
      ctx.strokeStyle=rand()>.48?'rgba(139,139,119,.45)':'rgba(69,82,76,.56)';
      ctx.lineWidth=.32+rand()*.94;
      ctx.beginPath();ctx.moveTo(u,y);
      ctx.bezierCurveTo(w+rand()*6,y+l*.28,w+rand()*9,y+l*.8,w+1+rand()*11,y+l);
      ctx.stroke();
    }
  }
}

function woodland(ctx,kind,work) {
  const rand=randomSeed(31416+kind*773),pine=kind===3||kind===6;
  const sprays=[],moss=[],snag=kind===5;
  const leafSize=kind===0?39:kind===2?32:26;
  function branch(x,y,a,length,w,level,silver=false){
    const direction=a>0?1:-1;
    const path=limb(ctx,rand,x,y,a,length,w,-direction*(.1+rand()*.64),silver);
    const [tx,ty,t]=path.at(-1);
    if(!snag&&level<=1){
      const radius=(pine?23:leafSize)*(.68+rand()*.71);
      // Allow for the spray's full reach and a gutter for the mipmaps.
      const room=Math.min(tx,N-tx,ty)-14;
      sprays.push([tx,ty,Math.min(radius,Math.max(2,room*.5)),t]);
    }
    if(!pine && level>=2 && rand()<(snag?.28:.33)) {
      moss.push([path,(snag?78:44)+rand()*85]);
    }
    if(level===0)return;
    const children=snag?2:level===1?3:2+(rand()<.44?1:0);
    for(let i=0;i<children;i++){
      const [u,v,b]=i===0?path.at(-1):path[Math.floor((.36+rand()*.59)*path.length)];
      let turn=i===0?t+.47*(rand()-.5):b+(i===1?-1:1)*(.36+rand()*.92);
      if(u<153)turn+=.63;
      if(u>615)turn-=.63;
      if(v<135)turn+=direction*.89;
      if(v>512&&Math.cos(turn)<0)turn*=.56;
      const len=Math.min(length*(.55+.28*rand()),Math.max(8,Math.min(u,768-u,v)-41));
      branch(u,v,turn,len,w*(i===0?.65:.43),level-1,silver&&level>1);
    }
  }
  if(pine){
    // The long leader of the pines stays close to upright. A free
    // random walk along a trunk this long could send its crown off
    // the edge of the atlas. Stagger the sunward and leeward whorls.
    const old=kind===6;
    const trunk=limb(ctx,rand,384,776,old?.048:-.035,659,old?21:16,old?.055:.017,false,.031);
    for(let i=0;i<13;i++){
      const [x,y]=trunk[Math.floor((.34+.28*rand())*trunk.length)];
      const side=i%2?-1:1;
      limb(ctx,rand,x,y,side*(1.2+rand()*.85),14+rand()*47,2.2+rand()*3.1,-side*.25);
    }
    const tiers=old?14:16;
    for(let i=0;i<tiers;i++){
      const f=(i+.5)/tiers;
      const t=old?.571+.404*f:.446+.529*f;
      // Older trees carry a wider crown and fewer live lower limbs.
      const spread=Math.sqrt(1-((f-.36)*1.51)**2);
      for(const side of [-1,1]){
        if(rand()<(old?.14:.06)&&i<tiers-3)continue;
        const [x,y]=trunk[Math.floor((t+.036*(rand()-.5))*trunk.length)];
        const r=(old?118:91)*(.68+.46*rand())*spread;
        const length=r*(1+.15*side*(old?-1:1));
        const a=side*(1.73-.61*f+rand()*.53-.26);
        branch(x,y,a,length,4.7+3.1*rand(),i%3?2:1);
      }
    }
    // Shorter projected branches facing the viewer break up the rings
    // and screen the trunk with overlapping sprays of needles.
    for(let i=0;i<19;i++){
      const f=(old?.587:.48)+(old?.37:.49)*rand();
      const [u,v]=trunk[Math.floor(f*trunk.length)];
      const dir=rand()<.5?-1:1;
      branch(u,v,dir*(.65+rand()*1.42),13+rand()*44,3.4,1);
    }
    const [x,y]=trunk.at(-1);
    for(let i=0;i<9;i++)branch(x,y,rand()*3.5-1.75,32+rand()*14,4,1);
  }else{
    const trunk=limb(ctx,rand,384,778,(rand()-.5)*.36,snag?359:193+kind*21,39+rand()*12,.06,snag);
    for(let i=0;i<(snag?5:8);i++){
      const [x,y]=trunk[Math.floor((.56+.44*rand())*trunk.length)];
      const angle=(i%2?-1:1)*(.08+rand()*1.52);
      branch(x,y,angle,(snag?86:123)+rand()*89,10+rand()*15,snag?3:4,snag||(kind===2&&i%2===0));
    }
  }
  for(const tuft of moss)drape(ctx,...tuft,rand);
  if(!snag)crown(ctx,sprays,rand,pine,kind===1||kind===4,work);
}

function palmetto(ctx){
  const rand=randomSeed(332);
  const [x,y]=limb(ctx,rand,384,780,.027,511,29,-.18,true,.083).at(-1);
  for(let i=0;i<52;i++){
    const a=i<15?1.7+rand()*2.86:(rand()-.5)*4.6;
    const r=(89+rand()*162)*(i<15?.64:1);
    const dx=Math.sin(a)*r,dy=-Math.cos(a)*r*.87;
    const u=x+dx*.41,v=y+dy*.37;
    const dark=i<15?'#4e412c':i<27?'#283326':'#414b2f';
    const light=i<15?'#876c48':i<27?'#515e42':'#7e8347';
    ctx.strokeStyle=dark;
    ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
    const bend=(rand()-.5)*.84, flop=10+rand()*56;
    for(let j=-15;j<=15;j++){
      const b=a+j*.029+bend;
      const l=r*(.39+rand()*.29);
      const tx=u+Math.sin(b)*l,ty=v-Math.cos(b)*l;
      ctx.strokeStyle=rand()>.48?dark:light;
      ctx.lineWidth=.72+rand()*2;
      ctx.beginPath();ctx.moveTo(u,v);
      ctx.quadraticCurveTo(tx-9,ty-16,tx+rand()*5,ty+flop+rand()*15);ctx.stroke();
    }
  }
}
function drawTree(c,i,work){
  c.save();c.translate(i%4*N,Math.floor(i/4)*N);
  c.beginPath();c.rect(1,1,N-2,N-1);c.clip();
  if(i===7)palmetto(c);
  else woodland(c,i,work);
  c.restore();
}

export function treesAtlas(){
  return paint(N*4,N*2,c=>{
    const work=crownFields();
    try{
      for(let i=0;i<8;i++)drawTree(c,i,work);
    }finally{
      releaseCrownFields(work);
    }
  });
}

// The texture is first uploaded after planting. Allow the loading screen
// to paint between crowns on slower devices, before handing it to Three.
export async function prepareTrees(pause){
  const atlas=paint(N*4,N*2,()=>{}),ctx=atlas.image.getContext('2d');
  const work=crownFields();
  let last=performance.now();
  try{
    for(let i=0;i<8;i++){
      drawTree(ctx,i,work);
      if(performance.now()-last>45){await pause();last=performance.now()}
    }
  }finally{
    releaseCrownFields(work);
  }
  return atlas;
}
