import * as T from 'three';
import {box,rod,pipe,mesh,paint,finish} from './shapes.js';
import {KNOTS} from './drive.js';

// The dash of a Whaler in 1996: round analogue gauges, a pair of gray LCD
// units and a VHF with its microphone on a coiled cord. The wheel, needles,
// switches and the live 512 by 288 screen are those of every other boat.
const sweep=4.87;
// Three dials share one texture and one draw. They sit near the middle of
// it, inside the radius where the night lights add their rim glow.
const size=1024,dialRadius=176,spots=[90,210,330].map(a=>
  [512+203*Math.cos(a*Math.PI/180),512+203*Math.sin(a*Math.PI/180)]);
const scales=[
  {marks:['0','1','2','3','4','5','6','7'],minor:5,name:'RPM',note:'x1000',red:5.6/7},
  {marks:['0','10','20','30','40','50','60'],minor:5,name:'MPH',note:''},
  {marks:['E','','½','','F'],minor:2,name:'FUEL',note:'',low:.12}
];
export function faces96(){
  return new T.MeshBasicMaterial({name:'Marine gauge',map:paint(size,size,c=>{
    c.fillStyle='#0c0e10';c.fillRect(0,0,size,size);
    scales.forEach(({marks,minor,name,note,red=2,low=-1},k)=>{
      const ticks=(marks.length-1)*minor,R=dialRadius;
      c.save();c.translate(...spots[k]);
      c.textAlign='center';c.textBaseline='middle';
      for(let i=0;i<=ticks;i++){
        const f=i/ticks,major=i%minor===0;
        c.save();c.rotate((f-.5)*sweep);
        c.fillStyle=f>=red||f<=low?'#f0532e':'#f2efe4';
        c.fillRect(major?-4:-2,-R+12,major?8:4,major?31:18);c.restore();
      }
      c.fillStyle='#f2efe4';c.font='bold 43px Arial';
      marks.forEach((mark,i)=>{
        const a=(i/(marks.length-1)-.5)*sweep,r=R-68;
        c.fillText(mark,r*Math.sin(a),-r*Math.cos(a));
      });
      c.font='bold 34px Arial';c.fillText(name,0,R*.5);
      c.font='bold 24px Arial';c.fillText(note,0,R*.7);
      c.restore();
    });
  })});
}
function dial(g,material,k,x,y){
  const face=new T.CircleGeometry(.047,36),{uv}=face.attributes;
  for(let i=0;i<uv.count;i++)uv.setXY(i,
    (spots[k][0]+(uv.getX(i)-.5)*2*dialRadius)/size,1-(spots[k][1]-(uv.getY(i)-.5)*2*dialRadius)/size);
  mesh(g,face,material,x,y,.092);
}
const two={side:T.DoubleSide};
const keys=finish(0x7b8184,.55,0,two);

// The slim dash suits the 30 inch console of the 17. Its radio stands in a
// bracket on top, where there is no panel to take one.
export function dash96(g,m,fit='wide'){
  const {gel,steel,black,dials}=m;
  box(g,gel,0,0,0,fit==='slim'?.772:.899,.276,.116,.033);
  box(g,black,-.258,-.008,.056,.262,.214,.012,.006);
  // Black bezels with a thin bright ring at the glass.
  [-.329,-.21,.322].forEach((x,k)=>{
    rod(g,black,[x,.025,.041],[x,.025,.086],.058,.0565,32);
    rod(g,steel,[x,.025,.086],[x,.025,.0895],.0525,.0505,32);
    dial(g,dials,k,x,.025);
  });
  // Two separate units divide the live screen. The chart is on the wide one
  // and the narrow one is the speed and heading repeater.
  for(const [x,w,n] of [[-.02,.19,5],[.141,.128,3]]){
    box(g,black,x,.008,.062,w,.232,.05,.012);
    // The bezel stands proud of the glass all round.
    for(const s of [-1,1]){
      box(g,black,x+s*(w/2-.0055),.014,.089,.011,.2,.012,.003);
      box(g,black,x,.014+s*.0955,.089,w,.01,.012,.003);
    }
    for(let i=0;i<n;i++)box(g,keys,x+(i-(n-1)/2)*.03,-.095,.088,.019,.0085,.006,.002);
  }
  if(fit==='slim'){
    const y=.196,z=-.045;
    box(g,black,0,y,z-.062,.216,.082,.15,.008);
    for(const s of [-1,1]){
      box(g,black,s*.1225,y-.016,z-.06,.005,.098,.036,.002);
      rod(g,black,[s*.112,y,z-.06],[s*.136,y,z-.06],.012,.012,14);
    }
    box(g,black,0,y-.063,z-.06,.25,.006,.036,.002);
    vhf(g,m,0,y,z,.168);
  // Elsewhere it is let into the panel above, which has nearly the same rake.
  }else vhf(g,m,-.13,.206,.0105);
}

// Fixed-mount radio, facing along +z from (x,y,z) on its panel.
const segments={1:'bc',6:'acdefg'};
function vhf(g,{black,steel,rubber},x,y,z,at=.195){
  const glass=finish(0x8d9b6d,.35,0,two),ink=finish(0x161c10,.8,0,two),body=finish(0xcfcfc4,.55,0,two),print=finish(0xd9d8cf,.7,0,two);
  const p=(m,u,v,d,w,h,l,r=0)=>box(g,m,x+u,y+v,z+d,w,h,l,r);
  p(body,0,0,.012,.232,.092,.026,.006);
  p(black,0,0,.0255,.216,.076,.003,.001);
  p(glass,-.012,.012,.0275,.094,.04,.002);
  // It watches channel 16.
  [...'16'].forEach((n,i)=>{
    const a=-.036+i*.021;
    for(const s of segments[n]){
      const [u,v,flat]={a:[0,1,1],b:[1,.5,0],c:[1,-.5,0],d:[0,-1,1],e:[-1,-.5,0],f:[-1,.5,0],g:[0,0,1]}[s];
      p(ink,a+u*.0055,.012+v*.0125,.0287,flat?.0105:.0026,flat?.0026:.0115,.0006);
    }
  });
  for(const [u,v,w] of [[.013,.022,.03],[.013,.012,.022],[.013,.002,.026]])p(ink,u,v,.0287,w,.0032,.0006);
  // Volume and squelch to port, the channel knob to starboard.
  for(const [u,v,r] of [[-.086,.019,.0105],[-.086,-.017,.0105],[.079,.006,.0175]]){
    rod(g,black,[x+u,y+v,z+.026],[x+u,y+v,z+.043],r,r*.9,16);
    p(print,u,v+r*.55,.0432,.0022,r*.7,.0008);
  }
  for(let i=0;i<5;i++)p(i===4?steel:keys,-.05+i*.0215,-.024,.028,.0145,.0085,.005,.0015);
  // The microphone hangs on its clip beside the set.
  p(steel,at,.012,.006,.024,.03,.006,.002);
  p(body,at,.002,.024,.052,.076,.027,.009);
  for(let i=0;i<4;i++)p(keys,at,.024-i*.0065,.0382,.03,.0025,.0012);
  p(rubber,at-.0275,.008,.024,.006,.034,.015,.002);
  const cord=[];
  for(let i=0;i<=84;i++){
    const t=i/84,a=t*Math.PI*2*10.5,sag=Math.sin(Math.PI*t);
    cord.push([x+at-(at-.108)*t+.0062*Math.cos(a),y-.034+.006*t-.019*sag+.0062*Math.sin(a),z+.021+.003*sag]);
  }
  pipe(g,keys,cord,.0021,170,false,5);
}

// Tachometer from the shaft, speedometer in statute miles as they were sold.
export function reading96(needles,speed,boat){
  const turn=f=>(.5-Math.min(1.01,f))*sweep;
  needles[0].rotation.z=turn((speed/boat.top*.81+.17*Math.abs(boat.throttle))*5.7/(.98*7));
  needles[1].rotation.z=turn(speed*KNOTS*1.15078/60);
}

// Reduce the live chart to the few grays of a passive LCD. Open water, the
// route and the banks are told apart by the blue in the color chart, which
// is cheap to isolate with blends and never reads pixels back.
export const paper='#8c9a6d',ink='#12170c';
let coarse;
export function lcd96(c,chart,speed,yaw){
  coarse??=paint(112,112,()=>{},true).image;
  const small=coarse.getContext('2d');
  const wash=(mode,color)=>{small.globalCompositeOperation=mode;small.fillStyle=color;small.fillRect(0,0,112,112)};
  small.globalCompositeOperation='copy';
  small.drawImage(chart,0,0,chart.width,chart.height,0,0,112,112);
  wash('multiply','#0000ff');wash('saturation','#808080');
  small.globalCompositeOperation='lighter';
  for(let i=0;i<4;i++)small.drawImage(coarse,0,0);
  wash('multiply',paper);
  small.globalCompositeOperation='source-over';
  c.fillStyle=paper;c.fillRect(0,0,512,288);
  c.imageSmoothingEnabled=false;c.drawImage(coarse,0,0,288,288);c.imageSmoothingEnabled=true;
  c.fillStyle=ink;
  c.font='bold 22px monospace';
  c.fillText('SPEED KT',326,38);c.fillText('HEADING',326,172);
  c.fillRect(326,138,166,3);
  c.font='bold 70px monospace';
  c.fillText((speed*KNOTS).toFixed(1),322,116);
  c.fillText(String((Math.round(yaw*180/Math.PI)%360+360)%360).padStart(3,'0')+'°',322,248);
}
