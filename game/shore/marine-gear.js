import * as T from 'three';
import {mesh,box,rod,paint,pipe,surface,finish} from '../shapes.js';
import {windowGlass} from './windows.js';
import {clamp,randomSeed} from '../math.js';
import {paned,waterline} from '../workboat.js';
import {sideLamps,whiteLamp} from '../whaler-fittings.js';

export const white=finish(0xe2ddce,.55,0,{side:T.DoubleSide}),blue=finish(0x16475c,.55,0,{side:T.DoubleSide}),rust=finish(0x8e3722),wood=finish(0x615248),
  windowPane=paned(windowGlass(0x17272d,.21,.34)),cable=finish(0x302f29),yellow=finish(0xe6a031),red=finish(0xc0381f);

// Only the two working boats run with a lit wheelhouse. Emissive
// materials make the rig legible at night without extra light passes.
const wheelhouse=paned(windowGlass(0x17272d,.21,.34,{emissive:0xffb967,emissiveIntensity:0}));
const port=finish(0xbf3727,.34,0,{emissive:0xff1604,emissiveIntensity:0});
const starboard=finish(0x137a49,.34,0,{emissive:0x0bff57,emissiveIntensity:0});
const towing=finish(0xf0b23a,.34,0,{emissive:0xff9a10,emissiveIntensity:0});
const masthead=finish(0xf4f0ce,.34,0,{emissive:0xfff5d7,emissiveIntensity:0});

// Half the arcs of a masthead and a stern light, 225 and 135 degrees.
const ahead=Math.PI*.625,astern=Math.PI*.375;

export {masthead};
export function workingLights(night){
  wheelhouse.emissiveIntensity=.62*night;
  port.emissiveIntensity=starboard.emissiveIntensity=towing.emissiveIntensity=masthead.emissiveIntensity=3*night;
}

// One atlas serves all wooden hulls. Stern and bow use the same vertical
// coordinate as the stations so the streaks run down from the sheer.
let planks;
function sidePaint(color){
  if(!planks)planks=paint(1024,256,(c,w,h)=>{
    const roll=randomSeed(2409);
    const g=c.createLinearGradient(0,0,0,h);
    for(const [at,value] of [[0,'#aaa39a'],[.03,'#e9e4dc'],[.09,'#f8f6ea'],[.49,'#eeecda'],[.71,'#8c8470'],[1,'#313539']])
      g.addColorStop(at,value);
    c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let y=9;y<h;y+=17){
      c.fillStyle='#4b362466';c.fillRect(0,y,w,1.55);
      c.fillStyle='#ffffffa1';c.fillRect(0,y+1.5,w,1);
    }
    for(let i=0;i<3600;i++){
      const p=roll(),x=roll()*w;
      c.fillStyle=roll()>.16?'#2a241811':'#fffbe4a4';
      c.fillRect(x,roll()*h,.4+p*10,.55+roll()*.7);
    }
    for(let i=0;i<95;i++){
      const x=roll()*w,y=roll()**4*98,k=2+roll()**3*8;
      for(let j=0;j<13;j++){
        c.fillStyle='#7f34160e';c.fillRect(x+roll()*k,y,1+roll(),4+roll()*k*12);
      }
    }
  });
  return waterline(finish(color,.62,.025,{side:T.DoubleSide,map:planks,bumpMap:planks,bumpScale:.019}));
}

function planking(g,m,edges){
  const geo=surface(g,m,edges).geometry,tex=geo.attributes.uv;
  for(let i=0;i<tex.count;i++){
    const row=edges[Math.floor(i/3)];
    const u=(row[2][2]+8.4)/16;
    tex.setXY(i,u,[0,.39,1][i%3]);
  }
}

// Folded twine keeps small holes nearby and merges into a single tone under
// minification. The inner cord catches light between the two outer walls.
let weave;
function trawlMesh(){
  if(weave)return weave;
  const twine=paint(256,256,(c,w,h)=>{
    const rnd=randomSeed(63);
    for(let j=-1;j<=8;j++)for(let i=-1;i<=8;i++){
      const x=i*32,y=j*32;
      c.lineWidth=4.9+rnd()*.8;
      c.strokeStyle=rnd()>.42?'#99876a':'#837559';
      c.beginPath();c.moveTo(x,y);c.lineTo(x+16,y+16);c.lineTo(x,y+32);
      c.moveTo(x+32,y);c.lineTo(x+16,y+16);c.lineTo(x+32,y+32);c.stroke();
      c.fillStyle='#534732';
      c.beginPath();c.arc(x+16,y+16,rnd()+3,0,7);c.fill();
    }
  });
  twine.wrapS=twine.wrapT=T.RepeatWrapping;
  return weave=finish(0xe5dab3,.86,0,{map:twine,alphaTest:.26,side:T.DoubleSide});
}

function hangingNet(g,side,high){
  const rows=[],rope=high?.49:1.25;
  let len=0;
  const lengths=[];
  for(let j=0;j<=24;j++){
    const v=j/24,aft=1.61+2.82*v+.25*Math.sin(v*3.14);
    const span=(.085+.82*v+.117*Math.sin(v*8.14))*(1-.58*clamp((v-.91)*23));
    const ring=[];
    for(let i=0;i<=24;i++){
      const a=i*Math.PI/12;
      const fold=1+.34*Math.sin(6*a+v*6.31)+.14*Math.cos(3*a-.73*v);
      ring.push([side*(1.12+rope*v**1.72)+Math.sin(a)*fold*span*.71,
        9.27-7.5*v+.091*Math.cos(a*3)*v,aft+Math.cos(a)*fold*span]);
    }
    rows.push(ring);
    if(j)len+=Math.hypot(...ring[0].map((x,i)=>x-rows[j-1][0][i]));
    lengths.push(len);
  }
  const geom=surface(g,trawlMesh(),rows).geometry,uv=geom.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,i%25/3,lengths[Math.floor(i/25)]*1.83);
  for(const n of [3,10,17,22]){
    const line=rows.map(r=>r[n]);
    pipe(g,wood,line,.021,24,false,5);
    if(n!==(side===1?3:17))continue;
    for(let i=4;i<24;i+=3){
      mesh(g,new T.SphereGeometry(.092,7,5),i%2?yellow:white,...line[i]).scale.y=1.42;
    }
  }
  for(const k of [18,23])pipe(g,cable,rows[k].slice(0,-1),.025,25,true,5);
}

// Painted name boards let a crew identify the same boat on the radio
// without putting another floating label across the horizon.
function nameboards(g,call){
  const map=paint(512,96,(c,w,h)=>{
    c.fillStyle='#102c38';c.fillRect(0,0,w,h);
    c.strokeStyle='#d4bb7a';c.lineWidth=4;c.strokeRect(7,7,w-14,h-14);
    c.fillStyle='#fff1cf';c.textAlign='center';c.textBaseline='middle';
    c.font='bold 65px Georgia, serif';c.fillText(call.toUpperCase(),w/2,h/2+4,w-44);
  });
  const board=finish(0xffffff,.6,0,{map});
  for(const s of [-1,1])mesh(g,new T.PlaneGeometry(3.01,.56),board,s*1.994,1.948,-2.67).rotation.y=s*Math.PI/2;
  mesh(g,new T.PlaneGeometry(3.08,.57),board,0,.67,7.626);
}
// Each glass panel carries a shadowed gasket, reflections and a view of
// the unlit wheelhouse. Keep even the running lamps in existing batches.
function cabinGlass(){
  if(windowPane.map)return;
  const tex=paint(256,288,(c,w,h)=>{
    const wash=c.createLinearGradient(0,0,0,h);
    for(const [k,col] of [[0,'#202630'],[.21,'#4c696e'],[.48,'#8198a2'],
      [.56,'#60767c'],[.59,'#50656b'],[1,'#283b40']])wash.addColorStop(k,col);
    c.fillStyle=wash;c.fillRect(0,0,w,h);
    c.fillStyle='#14293172';c.fillRect(145,12,8,234);c.fillRect(0,132,w,6);
    c.fillStyle='#effbfa15';c.beginPath();c.moveTo(111,8);c.lineTo(159,8);c.lineTo(33,287);c.lineTo(8,268);c.fill();
    c.strokeStyle='#222523';c.lineWidth=14;c.strokeRect(0,0,w,h);
    c.strokeStyle='#a39a82';c.lineWidth=3;c.strokeRect(4,4,w-8,h-8);
    c.fillStyle='#101f27bf';c.fillRect(7,h-25,w-14,14);
    for(let j=0;j<18;j++){c.fillStyle='#0b121912';c.fillRect(7,7,w-14,2*j)}
  });
  for(const m of [windowPane,wheelhouse]){
    m.map=tex;m.color.setHex(0xd4e3e1);m.emissiveMap=tex;
  }
}

function bridge(g,call,trim,wreck){
  const pane=call?wheelhouse:windowPane;
  cabinGlass();
  // Front windows rake outward just enough to catch the sky differently
  // from the side glass. Run a dark strip under each overhanging roof.
  box(g,white,0,2.23,-2.65,3.96,2.42,5.89,.102);
  box(g,white,0,4.18,-2.37,3.36,2.22,3.86,.08);
  box(g,trim,0,5.35,-2.4,3.91,.17,4.57);
  box(g,white,0,5.468,-2.4,3.94,.088,4.61);
  box(g,wood,0,5.256,-2.4,3.712,.036,4.42);
  box(g,trim,0,3.51,-2.68,4.27,.15,6.09);
  box(g,wood,0,3.412,-2.68,4.154,.047,6.04);
  for(const s of [-1,1]){
    rod(g,cable,[1.16*s,5.51,-2.7],[1.4*s,8.94,-2.65],.021,.011);
    for(const z of [-5.38,-4.21,-2.68,-1.25])rod(g,white,[s*1.95,3.52,z],[s*1.95,4.17,z],.026,.026,6);
    for(const h of [3.854,4.17]){
      rod(g,white,[1.95*s,h,-5.38],[0,h,-5.38],.026,.026,6);
      rod(g,white,[1.95*s,h,-5.38],[1.95*s,h,-1.25],.026,.026,6);
    }
    for(let j=0;j<4;j++){
      const z=-4.88+j*1.282;
      box(g,windowPane,s*1.995,2.791,z,.052,.714,.822);
      box(g,trim,s*2,2.422,z,.11,.081,.972);
      box(g,white,s*2.027,2.797,z,.041,.725,.042);
      box(g,white,s*2.022,3.173,z,.146,.071,.98);
    }
    for(let j=0;j<3;j++){
      const z=-3.614+j*1.201;
      box(g,pane,s*1.692,4.568,z,.044,1.039,1.029);
      box(g,trim,s*1.713,4.011,z,.12,.079,1.1);
      box(g,white,s*1.732,4.807,z,.046,.045,1.052);
      if(s<0)box(g,windowPane,(j-1)*1.11,2.766,-5.596,.77,.74,.058);
      const x=(j-1)*1.035;
      const face=box(g,pane,x,4.562,-2.374+s*1.999,.919,1.136,.062);
      face.rotation.x=s*.111;
      // Rubber wiper sweep and the resting blade go on the forward panes.
      if(s<0){
        rod(g,cable,[x-.326,4.02,-4.363],[x+.241,4.573,-4.436],.019,.015,5);
        rod(g,cable,[x+.349,4.343,-4.423],[x-.013,4.956,-4.49],.019,.016,5);
      }
    }
    box(g,trim,0,3.978,-2.374+s*1.975,3.183,.078,.171);
    box(g,white,0,5.17,-2.374+s*2.045,3.534,.12,.221);
    rod(g,white,[s*1.46,5.48,-4.04],[s*1.46,5.827,-4.04],.063);
    const lamp=call?(s===1?starboard:port):(s===1?blue:red);
    rod(g,lamp,[s*1.46,5.827,-4.04],[s*1.46,6.04,-4.04],.122);
    rod(g,cable,[s*1.46,6.04,-4.04],[s*1.46,6.089,-4.04],.123);
    // Boards keep each color off the other bow and out of the wake.
    if(call){
      box(g,cable,s*1.316,5.94,-4.1,.024,.33,.42);
      box(g,cable,s*1.45,5.94,-3.9,.29,.33,.024);
    }
    // Forward cabin port, hawse and mooring bitt.
    rod(g,trim,[s*1.02,1.892,-5.97],[s*1.02,2.144,-5.97],.102);
    rod(g,trim,[s*.884,2.103,-5.97],[s*1.161,2.103,-5.97],.052);
    box(g,trim,s*1.624,2.191,-5.59,.226,.05,.078);
    if(wreck&&s===1)continue; // The exposed side lost its fenders.
    // Two spring lines support each tire so none is hung in free space.
    for(let j=0;j<4;j++){
      const z=-3+j*2.33,y=1.007+.062*Math.sin(6.99*j+s);
      mesh(g,new T.TorusGeometry(.383,.118,7,17),cable,s*2.564,y,z).rotation.y=1.57;
      for(const k of [-1,1])rod(g,wood,[s*2.489,1.84,z+k*.243],[s*2.573,y+.384,z+k*.113],.026,.026,5);
    }
  }
  // Radar, modest exhaust stack and auxiliary mast above the bridge.
  rod(g,white,[0,5.49,-2.1],[0,6.4,-2.1],.071);
  rod(g,cable,[0,6.15,-2.1],[0,6.322,-2.1],.181);
  box(g,white,0,6.41,-2.1,1.54,.17,.18);
  rod(g,trim,[1.248,3.31,-.178],[1.248,5.943,-.178],.163,.143,8);
  rod(g,cable,[1.248,5.91,-.178],[1.248,6.217,-.125],.152,.163,8);
  // Weather door, louvres, a ladder to the wheelhouse and a ring buoy.
  box(g,trim,-.264,2.357,.312,1.017,1.96,.072);
  box(g,white,-.264,2.36,.351,.924,1.854,.034);
  box(g,windowPane,-.264,2.768,.38,.688,.628,.048);
  box(g,cable,-.609,2.264,.396,.176,.046,.065);
  for(let i=0;i<5;i++)box(g,wood,-.264,1.689+i*.082,.393,.572,.026,.051);
  for(const x of [-1.671,-.995])rod(g,white,[x,1.213,.595],[x,4.104,.365],.036,.036,7);
  for(let i=0;i<8;i++)rod(g,white,[-1.67,1.53+i*.307,.577-i*.025],[-.994,1.53+i*.307,.577-i*.025],.025,.025,6);
  mesh(g,new T.TorusGeometry(.369,.1,7,24),red,.927,2.641,.445);
  for(let i=0;i<4;i++){
    const t=i*Math.PI/2+.785;
    mesh(g,new T.TorusGeometry(.369,.104,6,4,.258),white,.927,2.641,.445).rotation.z=t;
  }
}

export function trawler(g,berthed=false,call,exposed=null){
  const enamel=sidePaint(berthed?0xebebe0:call==='Sweet Pea'?0x256852:0x1c536c);
  if(call)nameboards(g,call);
  const shape=[[-8.4,0,2.56],[-7.69,1.31,2.27],[-6.1,2.14,1.89],[-3.7,2.55,1.54],
    [1.65,2.5,1.22],[6.22,2.45,1.19],[7.6,2.18,1.16]];
  // The wreck is a deeper-sided boat. The extra freeboard leaves room
  // between the chine and the rail when she lies on her side.
  if(exposed)for(const section of shape)section[2]=Math.max(1.49,section[2]);
  for(const s of [-1,1]){
    // A single flared station across both sides at the transom. Taper
    // the keel offset away there, so the stern cap meets the chines.
    const edge=([z,w,y])=>{
      const rake=clamp((7.6-z)*.63);
      return [[0,-1,z+.54*rake],[s*.8*w,exposed?-.46:-.18,z+.29*rake],[s*w,y,z]];
    };
    planking(g,s===1&&exposed?exposed:enamel,shape.map(edge));
    surface(g,enamel,[edge(shape.at(-1)),edge(shape.at(-1)).map(([x,y,z])=>[0,y,z])]);
    surface(g,wood,shape.map(([z,w,y])=>[[s*w,y-.07,z],[0,y-.07,z]]),s===1);
    if(berthed)surface(g,blue,shape.map(([z,w,y])=>[[s*w*1.004,y,z],[s*w*.997,y-.113,z+.022]]));
    pipe(g,cable,shape.map(([z,w,y])=>[s*w,y,z]),.087);
    pipe(g,white,shape.map(([z,w,y])=>[s*w,y+.7,z]),.039);
    for(const [z,w,y] of shape)rod(g,white,[s*w,y,z],[s*w,y+.7,z],.037);
  }
  rod(g,cable,[-2.18,1.16,7.6],[2.18,1.16,7.6],.075,.075,7);
  if(berthed)box(g,blue,0,1.09,7.65,4.31,.118,.042);
  const trim=berthed?blue:call==='Sweet Pea'?blue:rust;
  bridge(g,call,trim,!!exposed);
  for(const side of [-1,1]){
    const reach=berthed?3.42:6.45,height=berthed?12.88:9.71;
    const tip=[side*reach,height,2.5];
    // Tapered lattice booms with tricing lines and hanging net bags.
    for(const t of [-1,1])rod(g,trim,[side*1.89,1.41,1.23+t*.42],tip,.079,.047,6);
    for(let i=1;i<12;i++){
      const f=i/12,x=side*(1.89+(reach-1.89)*f),y=1.41+(height-1.41)*f,z=1.23+1.27*f;
      rod(g,trim,[x,y,z-.41*(1-f)],[x,y,z+.41*(1-f)],.029,.024,5);
    }
    rod(g,cable,[0,11.32,1.21],tip,.028,.028,6);
    rod(g,cable,tip,[side*2.17,1.41,6],.02,.023,5);
    rod(g,cable,tip,[side*1.38,5.46,-3.74],.018,.019,5);
    rod(g,cable,tip,[side*1.12,9.24,1.61],.023,.024,5);
    rod(g,white,[0,9.56,1.2],[side*1.51,9.56,1.2],.087,.067);
    rod(g,cable,[side*1.12,9.54,1.2],[side*1.12,9.19,1.61],.046);
    hangingNet(g,side,berthed);
  }
  // A sorting table under the raised wings, cable drum and two ice
  // chests at the stern. Keep the tow path and centerline clear.
  box(g,trim,0,1.361,4.041,1.81,.345,1.336);
  box(g,white,0,1.584,4.041,1.9,.147,1.413);
  for(const side of [-1,1]){
    const x=side*1.316;
    rod(g,white,[x,1.193,5.381],[x,2.017,5.381],.453,.427,12);
    rod(g,trim,[x,1.981,5.381],[x,2.044,5.381],.446,.446,12);
    for(const y of [1.44,1.837])rod(g,wood,[x,y,5.381],[x,y+.033,5.381],.455,.455,12);
    box(g,white,x,1.484,6.501,1.259,.679,.784);
    box(g,blue,x,1.837,6.501,1.29,.104,.809);
    box(g,cable,x,1.675,6.902,.246,.065,.031);
    for(const q of [-1,1]){
      const a=side*(.647+.308*q);
      box(g,trim,a,1.472,2.123,.067,.628,.717);
      rod(g,trim,[a,1.76,2.123],[a+.062*q*side,1.76,2.123],.411,.411,12);
    }
    rod(g,wood,[side*.337,1.76,2.123],[side*.96,1.76,2.123],.332,.332,12);
    for(let i=0;i<8;i++)rod(g,cable,[side*(.35+i*.078),1.76,2.123],[side*(.383+i*.078),1.76,2.123],.342,.347,10);
    rod(g,cable,[side*.78,2.04,2.111],[side*1.176,8.964,1.209],.022,.022,5);
    const reach=berthed?3.42:6.45,height=berthed?12.88:9.71;
    rod(g,wood,[side*reach,height,2.426],[side*reach,height,2.571],.152,.152,8);
    // A narrow trawl door suspended from a two-point bridle.
    const block=[side*(reach-.41),height-.621,2.798];
    rod(g,cable,[side*reach,height,2.496],block,.023,.023,5);
    for(const q of [-1,1]){
      const a=side*(reach-.47+q*.178),y=height-1.145+q*.056;
      rod(g,cable,block,[a,y,2.798],.016,.016,5);
    }
    const board=box(g,wood,side*(reach-.47),height-1.67,2.79,.53,1.24,.101);
    board.rotation.z=side*.19;
    for(const j of [-1,1]){
      const rail=box(g,trim,side*(reach-.47-.08*j),height-1.67+.408*j,2.79,.56,.051,.123);
      rail.rotation.z=side*.19;
    }
  }
  rod(g,white,[0,1,1.2],[0,11.93,1.2],.16,.082);
  if(call)rod(g,masthead,[0,11.93,1.2],[0,12.18,1.2],.136);
  rod(g,cable,[-1.44,9.07,1.2],[1.44,9.07,1.2],.063);
  rod(g,cable,[0,11.62,1.2],[0,2.45,-8],.024);
  if(!call)return;
  // Over 12 metres the white splits, one lamp ahead on the mast and one astern.
  rod(g,white,[0,1.16,7.55],[0,2.3,7.55],.03);
  rod(g,masthead,[0,2.3,7.55],[0,2.44,7.55],.075);
  return [...sideLamps([1.46,5.93,-4.04],1.2,.13),whiteLamp([0,12.24,1.2],1.3,ahead),
    whiteLamp([0,2.37,7.55],1.1,astern,true)];
}

export function dredge(g){
  box(g,rust,0,.12,0,8,1.95,26,.34);
  box(g,cable,0,1.11,0,8.1,.27,26.1,.09);
  box(g,yellow,0,2.49,6,6.57,2.64,10.39);
  box(g,white,0,4.89,4,4.34,2.34,4);
  box(g,yellow,0,6.21,4,5,.31,4.66);
  cabinGlass();
  // Split the glazed cab into sloped sections on a railed catwalk.
  box(g,wood,0,3.792,6,6.74,.123,10.6);
  box(g,white,0,3.898,6,6.766,.12,10.625);
  box(g,white,0,5.899,4,4.63,.16,4.298);
  box(g,wood,0,6.037,4,4.912,.057,4.498);
  box(g,white,0,6.402,4,5.04,.083,4.72);
  for(const s of [-1,1]){
    for(let j=-2;j<=2;j++){
      const z=4+j*.773;
      box(g,windowPane,2.21*s,5.226,z,.082,1.019,.701).rotation.z=-s*.094;
      box(g,windowPane,j*.841,5.223,4+s*2.069,.783,1.021,.088).rotation.x=s*.094;
    }
    box(g,wood,2.195*s,4.673,4,.139,.068,4.042);
    box(g,wood,0,4.673,4+2.04*s,4.39,.068,.146);
    // The machinery space has paired louvre banks, a watertight
    // door and a loop of fuel hose. These are built into the shell.
    const face=s*3.297;
    for(const z of [2.465,8.31]){
      box(g,wood,face,2.644,z,.097,1.475,2.071);
      for(let i=0;i<10;i++)box(g,yellow,s*3.362,2.024+i*.141,z,.181,.081,1.986).rotation.z=s*.274;
    }
    box(g,wood,face,2.38,5.061,.089,2.22,1.179);
    box(g,white,s*3.35,2.38,5.061,.044,2.14,1.091);
    box(g,windowPane,s*3.387,2.842,5.061,.04,.721,.778);
    box(g,rust,s*3.426,2.352,5.455,.07,.061,.244);
    for(let i=0;i<3;i++)mesh(g,new T.TorusGeometry(.467,.041,5,15),cable,s*(3.418+i*.082),2.425,10.243).rotation.y=1.57;
    for(let i=0;i<6;i++)rod(g,yellow,[s*2.999,3.932,1.29+i*1.901],[s*2.999,4.795,1.29+i*1.901],.033,.033,6);
    for(const y of [4.331,4.795]){
      rod(g,yellow,[s*3,y,1.29],[s*3,y,10.798],.033,.033,6);
      rod(g,yellow,[s*3,y,1.29],[0,y,1.29],.033,.033,6);
    }
    rod(g,white,[s*2.3,6.44,1.76],[s*2.3,6.62,1.76],.05);
    rod(g,s<0?port:starboard,[s*2.3,6.62,1.76],[s*2.3,6.82,1.76],.122);
    box(g,cable,s*2.156,6.68,1.7,.024,.36,.42);
    box(g,cable,s*2.29,6.68,1.9,.29,.36,.024);
    for(const x of [s*1.731,s*2.447])rod(g,white,[x,1.19,.582],[x,4.838,.971],.038,.038,7);
    for(let i=0;i<9;i++)rod(g,white,[s*1.731,1.347+i*.294,.58+.032*i],[s*2.447,1.347+i*.294,.58+.032*i],.025,.025,6);
    // Hydraulic cylinder, spud guides and both sheaves on the lift.
    for(const h of [1.121,3.937,7.141]){
      rod(g,rust,[s*2.29,h,11],[s*2.29,h+.32,11],.415,.415,8);
    }
    for(const h of [5.227,9.34])rod(g,yellow,[s*2.29,h,11],[s*2.29,h+.344,11],.248,.248,8);
    rod(g,yellow,[s*2.29,3.81,8.14],[s*2.29,7.36,11],.081,.08,7);
    rod(g,cable,[s*2.29,6.17,-7.871],[s*2.29,1.186,-11.812],.074,.074,8);
    for(let j=0;j<2;j++){
      const z=-9.37+.728*j;
      rod(g,wood,[s*2.203,8.04,z],[s*2.389,8.04,z],.352,.352,11);
    }
    rod(g,yellow,[s*.849,1.24,-3.58],[s*.849,1.707,-3.58],.086);
    rod(g,yellow,[s*.849,1.24,-8.17],[s*.849,1.616,-8.17],.086);
    rod(g,white,[s*.849,1.707,-3.58],[s*.849,1.616,-8.17],.047);
    // Lattice the ladder back to the pipe and dress each tyre with ties.
    for(let j=0;j<7;j++){
      const z=-1.3-j*2.26,y=2+(z+1)*.196;
      rod(g,yellow,[s*2.271,y,z],[0,y,z],.084,.084,6);
      for(const u of [-1,1])rod(g,cable,[s*3.943,1.3,-10+j*3+u*.21],[s*4.164,1.021,-10+j*3+u*.127],.042,.042,5);
    }
  }
  rod(g,white,[0,6.382,4],[0,8.36,4],.071,.041);
  rod(g,white,[-1,7.787,4],[1,7.787,4],.061);
  // A tug with a short tow carries two whites on the mast, and yellow over
  // white astern.
  rod(g,white,[0,8.328,4],[0,9.62,4],.041);
  for(const y of [8.4,9.62])rod(g,masthead,[0,y,4],[0,y+.23,4],.08);
  rod(g,white,[0,1.24,12.7],[0,4,12.7],.045);
  rod(g,masthead,[0,2.9,12.7],[0,3.06,12.7],.075);
  rod(g,towing,[0,4,12.7],[0,4.16,12.7],.075);
  rod(g,rust,[-1.78,3.837,7.453],[-1.78,6.309,7.453],.288,.277,12);
  rod(g,cable,[-1.78,6.28,7.453],[-1.78,6.986,7.867],.284,.273,12);
  box(g,yellow,0,4.472,7.779,2.192,.998,2.581);
  for(let i=0;i<6;i++)box(g,cable,0,4.982,6.948+i*.315,1.928,.022,.123);
  for(const s of [-1,1]){
    const x=s*2.29;
    rod(g,wood,[x,-2,11],[x,10,11],.23);
    rod(g,yellow,[x,1.16,-5],[x,8.1,-9],.19);
    rod(g,yellow,[x,1.16,-12],[x,8.1,-9],.19);
    rod(g,cable,[x,8.1,-9],[x,-1,-16],.064);
    rod(g,yellow,[x,2,-1],[x,-1.14,-17],.26);
    for(let i=0;i<8;i++)mesh(g,new T.TorusGeometry(.57,.2,6,14),cable,s*4.1,.74,-10+i*3).rotation.y=1.57;
  }
  rod(g,cable,[0,2.35,1],[0,-1,-17],.55);
  rod(g,white,[-2.47,8.1,-9],[2.47,8.1,-9],.15);
  return [...sideLamps([2.3,6.72,1.76],1.2,.13),
    whiteLamp([0,8.52,4],1.2,ahead),whiteLamp([0,9.74,4],1.2,ahead),
    whiteLamp([0,2.98,12.7],1.1,astern,true),whiteLamp([0,4.08,12.7],1.1,astern,true,0xffa51f)];
}
