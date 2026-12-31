import {clamp,randomSeed} from './math.js';
import {artSampler,describe} from './finishes.js';
import {look} from './governor.js';
import * as T from 'three';
import {mesh,finish,rod,pipe,surface,box,paint} from './shapes.js';
import {cowlingSections,engineRing} from './outboard-profile.js';

// Engine lettering, gauges and rear badges share a single sheet. One draw
// after batching, even on a rescue boat with multiple dashboard decals.
let print;
function stock(){
  if(print)return print;
  const tex=paint(768,384,c=>{
    c.font='italic 900 84px Arial';c.textAlign='center';
    c.fillStyle='#f0f3f2';c.fillText('MERCURY',252,87,486);
    for(const [n,x] of [[150,128],[200,384],[115,640]]){
      c.font='italic 900 89px Arial';c.fillStyle='#faf6ef';c.fillText(n,x,198,219);
      c.font='900 28px Arial';c.fillStyle='#d44328';c.fillText('FOURSTROKE',x,231,210);
    }
    c.fillStyle='#202839';c.fillRect(0,250,762,130);
    for(let i=0;i<4;i++){
      const x=69+i*130;
      c.fillStyle='#bbc2ba';c.beginPath();c.arc(x,315,58,0,7);c.fill();
      c.fillStyle='#0f1722';c.beginPath();c.arc(x,315,51,0,7);c.fill();
      for(let j=-12;j<13;j++){
        c.save();c.translate(x,315);c.rotate(j*.18);
        c.fillStyle='#fff6d8';c.fillRect(-2,-46,4,j%3?6:11);c.restore();
      }
      c.save();c.translate(x,315);c.rotate([-1.23,.15,1.3,-.6][i]);
      c.fillStyle='#fa543d';c.fillRect(-3,-36,6,44);c.restore();
    }
    c.fillStyle='#5ba8ad';c.fillRect(534,265,211,99);
    c.fillStyle='#ced899';c.beginPath();c.moveTo(534,265);c.lineTo(732,265);c.bezierCurveTo(638,345,592,257,618,364);c.lineTo(534,364);c.fill();
    c.fillStyle='#253849';c.font='bold 31px monospace';c.fillText('5.2',577,305);
  });
  return print=finish(0xffffff,.44,.05,{map:tex,side:T.DoubleSide,alphaTest:.44});
}
function ink(root,x,y,z,w,h,u,v,du,dv){
  const g=new T.PlaneGeometry(w,h),uv=g.attributes.uv;
  for(let j=0;j<4;j++)uv.setXY(j,(u+uv.getX(j)*du)/768,1-(v+(1-uv.getY(j))*dv)/384);
  return mesh(root,g,stock(),x,y,z);
}
export function gauges(root,x,y,z,w=.49){
  return ink(root,x,y,z,w,w*.211,1,252,760,126);
}

export function workMotor(root,x,hp,{black,rubber,steel,trim}){
  const s=hp===115?.87:hp===150?.93:.99,base=3.066;
  const section=(h,b,l,d,r,n=18)=>engineRing(h,b,l,d,r,n).map(([a,y,z])=>[x+s*a,s*y,base+s*z]);
  const skin=(mat,rows,n=18)=>surface(root,mat,rows.map(([h,b,l,d,r])=>section(h,b,l,d,r,n)),true);
  skin(black,cowlingSections,24);
  skin(trim,[[.523,.301,.426,.25],[.556,.307,.431,.246]]);
  skin(rubber,[[.66,.319,.442,.238],[.69,.321,.444,.237]]);
  skin(black,[[-.407,.041,.163,.102,1],[-.142,.064,.166,.147,1],
    [.045,.079,.127,.14,.96],[.177,.129,.189,.181,.89],[.244,.16,.272,.199,.83]],12);
  skin(rubber,[[.193,.137,.206,.181,.88],[.217,.154,.243,.187,.86]],12);
  rod(root,black,[x,-.42*s,base-.126],[x,-.42*s,base+.34],.057,.086,9);
  box(root,rubber,x,.417,2.929,.48,.273,.153,.022);
  rod(root,steel,[x-.239,.472,3.004],[x+.239,.472,3.004],.029,.029,7);
  pipe(root,rubber,[[x+.152,.54,3.064],[x+.219,.73,2.866],[x+.212,.771,2.59],[x+.15,.556,2.49]],.022,10,false,6);
  for(const side of [-1,1]){
    const xx=x+.146*side;
    rod(root,steel,[xx,.11,base+.044],[xx,.406,2.966],.017,.025,6);
    rod(root,rubber,[xx,.14,base+.044],[xx,.272,3.04],.042,.049,6);
    // Sit against the same 24-sided sections, including their rake. Signed
    // angles keep the print readable on both sides of the cowling.
    const rows=[.786,.923].map(y=>{
      const f=(y-.687)/.26;
      const ring=section(y,.318+.004*f,.442+.011*f,.237-.032*f,.666,24);
      return [-2,-1,0,1,2].map(i=>ring[((side>0?0:12)-i+24)%24]);
    });
    const tag=surface(root,stock(),rows);
    const uv=tag.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,[0,.177,.5,.823,1][i%5]*.657,1-.28*(1-uv.getY(i)));
  }
  ink(root,x,.922*s,base+.663*s,.339*s,.19*s,hp===150?0:hp===200?256:512,113,255,127).rotation.x=-.154;
  for(let i=0;i<4;i++)box(root,rubber,x,(1.246+i*.001)*s,base+(.062+.046*i)*s,.231*s,.015,.021);
  rod(root,rubber,[x,s*.33,base+s*.593],[x,s*.33,base+s*.632],.033,.028,9);
}

// Recesses and contact shadows baked in deck metres. A single small
// texture shades the sole around the console, seat mounts and scuppers.
const soles=new Map();
export function cockpit(root,sections,bench){
  let m=soles.get(bench);
  if(!m){
    const tex=paint(256,640,c=>{
      c.fillStyle='#f8f6e9';c.fillRect(0,0,256,640);
      c.translate(128,330);c.scale(100,100);
      c.strokeStyle='#817b68';c.lineWidth=.009;
      for(const v of [-.84,1.46,2.34]){
        if(Math.abs(v-bench)<.5)continue;
        c.beginPath();c.roundRect(-.437,v-.205,.874,.41,.054);c.stroke();
        c.fillStyle='#594d3c';c.fillRect(-.037,v+.13,.074,.031);
      }
      for(const [x,z,w,l] of [[0,0,.82,.59],[0,bench,bench>1.6?1.73:.85,.446],[0,-1.47,2.06,.6],[0,2.81,2.13,.32],[-1.08,.48,.21,4.5],[1.08,.48,.21,4.5]]){
        c.fillStyle='#34251f27';
        for(let k=0;k<14;k++){
          const r=k*.018;
          c.beginPath();c.roundRect(x-w*.5-r,z-l*.5-r,w+2*r,l+2*r,r+.036);c.fill();
        }
      }
      for(const s of [-1,1]){
        const x=s*.816;
        c.fillStyle='#48433e';c.beginPath();c.arc(x,2.476,.042,0,7);c.fill();
        c.fillStyle='#b6b09e';for(let j=0;j<4;j++)c.fillRect(x-.03,2.45+.017*j,.06,.006);
      }
    });
    m=finish(0xeeeadd,.86,0,{map:tex,side:T.DoubleSide});
    soles.set(bench,m);
  }
  for(const rows of sections){
    const geo=surface(root,m,rows).geometry,{position:p,uv}=geo.attributes;
    for(let i=0;i<uv.count;i++)uv.setXY(i,.5+p.getX(i)/2.56,1-(p.getZ(i)+3.3)/6.4);
  }
}

export function hornCleat(g,steel,x,y,z){
  box(g,steel,x,y+.011,z,.062,.022,.164);
  for(const t of [-1,1])rod(g,steel,[x,y+.017,z+t*.035],[x,y+.057,z+t*.063],.012,.009,6);
  rod(g,steel,[x,y+.055,z-.112],[x,y+.055,z+.112],.012,.012,7);
}

export function deckHardware(g,{steel,rubber,white},s){
  // Horn cleat, washdown socket and inwale grab bar.
  for(const [a,y,z] of [[.855,.827,-2.64],[1.01,.696,1.24],[.91,.69,2.55]])hornCleat(g,steel,a*s,y,z);
  rod(g,steel,[s*1.052,.682,2.027],[s*1.052,.698,2.027],.041,.04,10);
  rod(g,rubber,[s*1.052,.698,2.027],[s*1.052,.702,2.027],.024,.024,10);
  pipe(g,steel,[[s*1.003,.634,-.873],[s*.944,.626,-.804],[s*.94,.619,-.121],[s*1.001,.62,-.031]],.014,14,false,6);
  box(g,white,s*.956,.408,.163,.088,.202,1.42,.025);
  for(const z of [-.27,.06])box(g,rubber,s*.907,.422,z,.013,.071,.281);
}

// Clean paint, rails, glass and dark cowlings on the other boats see the
// creek too. placeSkiff, traffic and rescue report each hull's speed. The tag
// picks a reflection node and adds a warm-up at launch, so only Fidelity sets it.
const seen=look('reflections');
const visitor=kind=>m=>seen?describe(m,{visitor:kind}):m;
export const polished=visitor('polish'),lacquered=visitor('lacquer'),paned=visitor('pane');

// Pair a fixed old scum line with a fresh band of wet paint that slides
// down the freeboard when a crest passes. Positions are measured in the
// boat's own frame for dirt and in world height for the reflected light.
export function waterline(m){
  describe(m,{workboat:true});
  return m;
}

// One small sheet for all the fiberglass boats that have a hull draw.
// Rows 0–103 cover the freeboard. Reserve a clean strip for the liner
// and fittings that share a draw with the patrol or towboat hull.
export const otherWear=new URLSearchParams(globalThis.location?.search).get('otherwear')!=='off';
const panels=new WeakSet();
let sheet;
function dockMarks(){
  if(sheet)return sheet;
  const roll=randomSeed(9617),pixels=new Uint8ClampedArray(512*128*4);
  for(let y=0;y<128;y++)for(let x=0;x<512;x++){
    const k=(y*512+x)*4;
    const grain=roll()*6;
    const sun=y<104?clamp((76-y)/60):0;
    const line=80+1.3*Math.sin(x*.062)+roll()*1.8;
    const tea=y<104?clamp((y-line+7)/8)*(.78+roll()*.22):0;
    pixels[k]=254-grain-4*sun-53*tea;
    pixels[k+1]=254-grain-10*sun-68*tea;
    pixels[k+2]=254-grain-19*sun-88*tea;
    pixels[k+3]=255;
  }
  function dab(x,y,shade){
    const k=(Math.round(y)*512+Math.round(x))*4;
    for(let c=0;c<3;c++)pixels[k+c]+=shade;
  }
  // Fine polishing rings and short branching cracks below the rail.
  for(let i=0;i<34;i++){
    const x=21+roll()*470,y=28+roll()*33;
    for(let j=0;j<7;j++){
      const a=roll()*6.28,r=3+roll()*7;
      for(let t=a;t<a+1.8;t+=1/r)dab(x+r*Math.sin(t),y+r*Math.cos(t),j%2?6:-6);
    }
  }
  for(const x of [81,166,388,455]){
    for(let j=0;j<6;j++){
      const a=roll()*6.28;
      for(let t=0;t<8;t++)dab(x+t*Math.sin(a),21+t*Math.cos(a)+roll(),-42+t*5);
    }
  }
  // Grey piling transfers with a clean, waxy lip and narrow rust runs.
  for(const [x,y,w] of [[76,41,23],[164,52,38],[351,38,14],[410,56,33]]){
    for(let j=0;j<18;j++){
      const a=x+roll()*w*.6,b=y+roll()**2*5;
      const run=w*(.16+roll()*.42);
      for(let t=0;t<run;t++){
        dab(a+t,b-t*.12,-10-roll()*17);
        dab(a+t,b-t*.12+1,9);
      }
    }
    for(let j=0;j<3;j++){
      const a=x+roll()*5;
      for(let t=0;t<27;t++)dab(a+t*.05,18+t,-roll()*(27-t));
    }
  }
  sheet=new T.DataTexture(new Uint8Array(pixels.buffer),512,128);
  Object.assign(sheet,artSampler);
  sheet.needsUpdate=true;
  return sheet;
}

// Project in boat coordinates before placement. The marina builds along
// X and the moving skiffs along Z. End panels read across the beam.
export function topsides(part,axis,height,span,center=0,port=false){
  if(!otherWear)return;
  const {position,uv}=part.geometry.attributes;
  part.material.map=dockMarks();
  // Opposite sides pick up different marks. All copies of the
  // same boat still share their geometry.
  panels.add(part);
  for(let i=0;i<position.count;i++){
    const along=(position.getComponent(i,axis)-center)/span;
    uv.setXY(i,port?.56-along*.84:.5+along,clamp(80-62*position.getY(i)/height,2,100)/128);
  }
}

export function skiffPaint(group,outer){
  if(!otherWear)return;
  for(const part of group.children)if(part.material===outer){
    const {position}=part.geometry.attributes;
    // Only the stem and stern span both sides of the keel.
    const end=position.getX(1)*position.getX(position.count-1)<0;
    topsides(part,end?0:2,.72,6.55,end?0:-.19,!end&&position.getX(1)<0);
  }
}

// Small craft baked into a whole yard have no hull draw or texture
// coordinates. Tint the existing palette at the chine and gunwale.
export function fadedHull(part,height){
  if(!otherWear)return;
  const {geometry,material}=part,{position}=geometry.attributes;
  const {r,g,b}=material.color,pigment=new Float32Array(position.count*3);
  for(let i=0;i<position.count;i++){
    // The sheer rises at the bow. Leave the level rail in its
    // original paint so boats keep their distinct colors at a distance.
    const h=position.getY(i)/height;
    const tea=clamp((.59-h)*2.2),sun=clamp((h-1.001)*4);
    pigment[3*i]=r*(1-.37*tea-.035*sun);
    pigment[3*i+1]=g*(1-.48*tea-.074*sun);
    pigment[3*i+2]=b*(1-.58*tea-.136*sun);
  }
  geometry.setAttribute('pigment',new T.BufferAttribute(pigment,3));
}

export function cleanPaint(part){
  if(!otherWear||panels.has(part))return;
  const {uv}=part.geometry.attributes;
  for(let i=0;i<uv.count;i++)uv.setXY(i,clamp(uv.getX(i)),(108+16*clamp(uv.getY(i)))/128);
}
