import {cowlingSections,engineRing as ring} from './outboard-profile.js';
import {cockpitFinish,dressBoat,hullShade} from './boat-finishes.js';
// Original crew trials also dress the old fleet through this model.
export {dressHull} from './boat-finishes.js';
import {alignMotors,motorRows,trimMotor} from './motor-rack.js';
import {deckGear,poleRack} from './deck-kit.js';
import * as T from 'three';
import {fixedPlacement,fixedParts} from './placement.js';
import {makeDriver} from './crew/driver.js';
import {boatId,boats,fitBoat,fits,fitted,hulls,original,stockroom,topless} from './boats.js';
import {classicShell,classicConsole,pilotSeat,sidePanel} from './montauk17.js';
import {overnighterShell,walkaround} from './overnighter.js';
import {flatsShell,flatsConsole} from './mako161.js';
import {outrageShell,outrageConsole,outrageTop} from './outrage19.js';
import {twoStroke,ratingPlate} from './two-stroke.js';
import {dash96,faces96,lcd96,reading96} from './dash96.js';
import {freshTimber,teak,teakBack} from './teak.js';
import {transom} from './transom.js';
import {stations,bottomEdges,hullSections,bowRail,railRadius,railPosts,postRadius} from './hull.js';
import {KNOTS,tops} from './drive.js';
import { creased, finish, mesh, box, rod, pipe, surface, batch, paint, compactParts } from './shapes.js';
import * as kit from './whaler-fittings.js';

const two={side:T.DoubleSide};
const gel=finish(0xfffcf2,.31,.05,two), ice=finish(0xd2e4ef,.24,.09,two);
const rail=finish(0xe6e5de,.46,.02,two), black=finish(0x10151c,.48,.09,two);
const steel=finish(0xf6f4f0,.1,.92,two), vinyl=finish(0xfff9ec,.69,.01);
const seam=finish(0xb9b3a5,.6), foam=finish(0xf1ebdd,.78,0,two), navy=finish(0x0a2044,.92,0,two);
const trim=finish(0x455a74,.65,0,two), cowling=finish(0x090e16,.19,.46,two);
const glass=finish(0x9ed0db,.1,.33,{transparent:true,opacity:.185,forceSinglePass:true,depthWrite:false,name:'Windshield',...two});
const rubber=finish(0x192124,.88), red=finish(0xcc352a,.34,.24,two);
// Whaler's burgundy cove stripe and lettering.
const stripe=finish(0x5c2029,.55,0,two);
const stepPad=finish(0x9c6234,.62);
const metal={steel,black,gel,rubber};

function hull(g) {
  const profiles=hullSections();
  const deckAt=z=>{
    const j=Math.max(1,stations.findIndex(v=>v[0]<=z)),a=stations[j-1],b=stations[j];
    return a[2]+(b[2]-a[2])*(a[0]-z)/(a[0]-b[0])+.0425;
  };
  for(const s of [-1,1]){
    for(const [name,material] of Object.entries({
      gunwale:gel,inside:gel,floor:foam,railTop:rail,steel,railBase:ice,
      side:ice,chine:ice,bottom:ice
    })){
      const rows=[];
      for(const profile of profiles){
        const row=profile[name];
        if(!row)continue;
        rows.push(row.map(([x,y,z])=>[s*x,y,z]));
        // Stop the interior at the foredeck. Mirroring two vertical faces
        // past that point would put coincident panels on the centre plane.
        if((name==='inside'||name==='floor') && row.every(p=>p[0]===0))break;
      }
      // Keep normals facing out after mirroring so the shadow bias pushes
      // the surface towards the light on both sides of the boat.
      const inward=name==='inside'||name==='gunwale';
      if(name==='bottom')creased(g,material,rows,bottomEdges(original),s<0);
      else if(name==='chine')creased(g,material,rows,[1],s<0);
      else surface(g,material,rows,inward ? s>0 : s<0);
    }
    // Split bow rail. Raked stanchions stand on round bases along the deck.
    const pulpit=bowRail(s);
    const curve=new T.CatmullRomCurve3(pulpit.map(p=>new T.Vector3(...p))).getPoints(240);
    // Spend rings on the bends. A new one starts after 4 degrees of turn, and
    // one sits in each tee so the straight sleeve stays centred on the tube.
    const teed=railPosts.map(([,head])=>curve.findIndex(q=>Math.abs(q.z-head[2])<1e-3));
    const rings=[curve[0]],heading=i=>curve[i+1].clone().sub(curve[i]).normalize();
    for(let i=1,last=heading(0);i<curve.length-1;i++){
      const next=heading(i);
      if(next.dot(last)<.9976||teed.includes(i)){rings.push(curve[i]);last=next}
    }
    mesh(g,kit.sweep([...rings,curve.at(-1)],railRadius,20),steel);
    base([1.055,-.25],[.03,1,-.42]);base([.31,-2.86],[.08,1,.03]);
    // Posts are given for starboard. The tee takes the branch down the post.
    function base([x,z],[px,py,pz]){
      kit.railBase(g,metal,[s*x,deckAt(z)-.0015,z],{post:[s*px,py,pz],radius:.0125});
    }
    function tee(at,run,[px,py,pz]){
      kit.railTee(g,metal,at,{run,branch:[-s*px,-py,-pz],radius:railRadius,post:postRadius});
    }
    kit.bentRail(g,metal,[[s*1.058,deckAt(2.44),2.44],[s*1.056,1.052,2.27],[s*1.056,1.07,.72],[s*1.056,deckAt(.42),.42]],{radius:railRadius,bend:.1,sides:20});
    base([1.058,2.44],[0,.257,-.17]);base([1.056,.42],[0,.27,.3]);
    function along(head){
      const i=curve.findIndex(q=>Math.abs(q.z-head[2])<1e-3);
      return curve[i+1].clone().sub(curve[i-1]).toArray();
    }
    // Raked stanchions, set where the brochure photo shows their feet.
    for(const [foot,head] of railPosts){
      const [a,b]=[foot,head].map(([x,y,z])=>[s*x,y,z]),post=head.map((v,i)=>v-foot[i]);
      rod(g,steel,a,b,postRadius,postRadius,18);
      base([foot[0],foot[2]],post);tee(b,foot[2]<0?along(head):[0,-.012,1],post);
    }
    // Teak boarding pad between the rails, over the molded step.
    for(const [x,w] of [[1.034,.066],[1.104,.066]])kit.panel(g,stepPad,[s*x,deckAt(.085)-.004,.085],{width:w,length:.54,height:.016,corner:.012,up:[s*.02,1,-.05]});
    kit.hornCleat(g,metal,[s*1.125,deckAt(2.25)-.006,2.25]);
    // Aft deck and the wall of the engine well. The seat back stands on two
    // stainless tubes dropped into the rod holders behind it.
    box(g,gel,s*.755,.679,2.679,.56,.157,.3,.026);
    box(g,gel,s*.735,.39,2.7,.51,.47,.25,.02);
    if(s>0){
      box(g,gel,s*.745,.439,2.27,.5,.261,.56,.032);
      cushion(g,s*.745,.626,2.27,.49,.134,.54);
      box(g,vinyl,s*.745,.95,2.6,.46,.31,.066,.032).rotation.x=.1;
      box(g,gel,s*.745,.945,2.638,.42,.27,.014,.006).rotation.x=.1;
    }else{
      // Port jump seat removed for the cooler. Keep the swim step clear,
      // with the insulated chest on a raised locker and two rubber chocks.
      box(g,gel,-.578,.43,1.985,.511,.244,.952,.036);
      for(const z of [1.689,2.281])box(g,black,-.578,.556,z,.438,.012,.061,.005);
    }
    for(const x of [.625,.865]){
      kit.rodHolder(g,metal,[s*x,.757,2.735],{angle:0,flange:[.087,.087]});
      if(s<0)continue;
      rod(g,steel,[s*x,.985,2.63],[s*x,.985,2.655],.042,.034,20);
      pipe(g,steel,[[s*x,.985,2.645],[s*x,.985,2.7],[s*x,.95,2.733],[s*x,.76,2.735]],.017,18,false,10);
    }
    const aft={up:[0,0,1],ahead:[0,1,0]};
    kit.scupper(g,metal,[s*.819,.268,2.8405],{...aft,bore:.024});
    kit.towEye(g,metal,[s*.8,.59,2.8405],aft);
    kit.throughHull(g,{steel:black,black},[s*.41,.5755,2.465],{bore:.036});
  }
  // The stem leans back below the deck. Its eye takes the winch strap.
  kit.towEye(g,metal,[0,.71,-2.892],{up:[0,-.408,-1],ahead:[0,1,-.408]});
  // Bow cleat, athwart in a molded recess behind the running light.
  kit.panel(g,gel,[0,1.052,-2.655],{width:.072,length:.27,height:.006,corner:.03,ahead:[1,0,0]});
  kit.hornCleat(g,metal,[0,1.0575,-2.655],{ahead:[1,0,0]});
  g.userData.lights=kit.comboBowLight(g,metal,[0,1.0945,-2.914],{style:'dome'});
  transom(g,{ice,lip:gel,railTop:rail,steel,railBase:ice},{section:profiles[0],aft:2.84,well:.475,mount:.32});
  box(g,gel,0,.306,2.65,.96,.03,.39,.01);
  box(g,gel,0,.43,2.465,.98,.29,.05,.02);
  kit.throughHull(g,metal,[.3,.3205,2.6],{bore:.028});
  // The only boarding step is to port, with a grab rail and folded ladder.
  box(g,gel,-.735,.17,3.005,.56,.15,.36,.06);
  box(g,foam,-.735,.249,3.005,.48,.012,.29,.006);
  pipe(g,steel,[[-.5,.25,2.9],[-.5,.33,2.93],[-.5,.33,3.09],[-.5,.25,3.12]],.013,20);
  box(g,gel,0,.847,-2.39,.518,.267,.244,.069);
  for(const x of [-.9,-.66])rod(g,steel,[x,.275,2.88],[x,.275,3.24],.016);
  for(const z of [2.95,3.06,3.17])rod(g,black,[-.9,.29,z],[-.66,.29,z],.019);
  // Anchor-locker lid, piano hinges and a recessed pull at the bow.
  const seat=.635;
  // Broad fishbox lid, then the narrower anchor locker under the coaming.
  const fishbox=[[-.5,seat,-1.45],[-.68,seat,-1.61],[-.68,seat,-1.8],[-.63,seat,-1.86],[.63,seat,-1.86],[.68,seat,-1.8],[.68,seat,-1.61],[.5,seat,-1.45]];
  const locker=[[-.4,seat,-1.885],[-.4,seat,-2.05],[-.17,seat,-2.3],[.17,seat,-2.3],[.4,seat,-2.05],[.4,seat,-1.885]];
  const platform=[];
  for(const {inside} of profiles){
    const [,a,b]=inside;
    if(a[2]>-1.40)continue;
    const v=(a[1]-seat)/(a[1]-b[1]),x=a[0]+(b[0]-a[0])*v,z=a[2]+(b[2]-a[2])*v;
    platform.push([[x,seat,z],[-x,seat,z]]);
    if(!x)break;
  }
  surface(g,foam,platform,true);
  surface(g,gel,[platform[0].map(([x,,z])=>[x,.306,z]),platform[0]]);
  for(const lid of [fishbox,locker])for(let i=0;i<lid.length;i++)rod(g,seam,lid[i],lid[(i+1)%lid.length],.005,.005,6);
  for(const x of [-.6,-.47,.47,.6])kit.hinge(g,metal,[x,.6355,-1.86]);
  for(const s of [-1,1])kit.hinge(g,metal,[s*.285,.6355,-2.175],{ahead:[s*.735,0,-.678]});
  for(const [x,z] of [[-.36,-1.55],[.36,-1.55],[.28,-1.975]])kit.latch(g,metal,[x,.6355,z]);
  // Screw-out plates over the tank, on the centerline fore and aft of the post.
  kit.deckPlate(g,metal,[0,.309,1.49],{bore:.0635});
  const wordmark=paint(768,256,c=>{
    c.fillStyle=c.strokeStyle='#5c2029';
    c.font='italic 900 47px Arial';c.fillText('BOSTON',84,62,190);
    c.font='italic 900 122px Arial';c.fillText('WHALER',52,176,560);
    c.fillRect(300,47,330,9);
    // The underline sweeps up behind the last letter to a harpoon tip.
    c.lineWidth=15;c.beginPath();c.moveTo(14,215);c.lineTo(560,215);
    c.quadraticCurveTo(690,213,733,40);c.stroke();
  });
  const montauk=paint(768,96,c=>{
    c.fillStyle='#4c1b23';c.textAlign='center';c.font='bold 66px Georgia, serif';
    c.fillText('190 MONTAUK',384,70,740);
  });
  // Conform the decal to the sheer instead of laying a flat plane through it.
  for(const s of [-1,1]) {
    // These decals and each pane of glass are individual sheets. Draw
    // both faces together, as on the outboard decals.
    const ink=new T.MeshStandardMaterial({map:wordmark,transparent:true,forceSinglePass:true,depthWrite:false,side:T.DoubleSide});
    // Interpolate the same stations as the actual hull. Rebuilding decal
    // positions from a nominal beam caused clipping on the aft shoulder.
    const panel=(...at)=>sidePanel(stations,profiles,s,...at);
    surface(g,ink,panel(2.43,.56,.068,.187));
    // Bold cove stripe from the logo to the bow, broken by the designation.
    // Forward of the rail it thins into the harpoon shaft and its barbs.
    for(const [mid,span,drop,h] of [[1.55,1.1,.087,.03],[-.605,1.93,.087,.03],[-1.87,.6,.098,.008],[-2.12,.13,.09,.024]])
      surface(g,stripe,panel(mid,span,drop,h));
    const designation=ink.clone();designation.map=montauk;
    surface(g,designation,panel(.68,.58,.066,.073));
  }
}
function cushion(g,x,y,z,w,h,d){
  box(g,vinyl,x,y,z,w,h,d,.054);
  box(g,seam,x,y-.017,z,w+.003,.01,d+.003,.005);
}
// The console molding and its windscreen. The dash, wheel and driver are the
// same on every hull, and a console has to fit around them.
function pedestal(g){
  box(g,gel,0,.77,-.288,1.016,.93,.946,.073);
  box(g,gel,0,1.191,-.248,1.053,.31,.995,.087);
  box(g,gel,0,1.355,-.309,1.0,.15,.599,.052);
  box(g,seam,0,.795,.188,.723,.595,.022,.01);
  box(g,gel,0,.795,.205,.701,.571,.03,.014);
  for(const x of [-.273,.273])kit.latch(g,metal,[x,.942,.219],{up:[0,0,1],ahead:[0,1,0]});
  // Molded compartment doors on both sides, as in the brochure photo.
  for(const s of [-1,1]){
    const wall={up:[s,0,0],ahead:[0,1,0]};
    kit.panel(g,seam,[s*.507,.93,-.33],{...wall,width:.4,length:.29,height:.003,corner:.035});
    kit.panel(g,gel,[s*.5085,.93,-.33],{...wall,width:.388,length:.278,height:.009,corner:.03});
    kit.panel(g,gel,[s*.507,.59,-.36],{...wall,width:.4,length:.25,height:.009,corner:.035});
    kit.panel(g,foam,[s*.516,.59,-.36],{...wall,width:.34,length:.19,height:.0012,corner:.028});
    kit.latch(g,metal,[s*.517,1.03,-.33],{...wall,scale:.85});
  }
  // One curved acrylic screen wraps the console without a metal frame.
  const wrap=Array.from({length:33},(_,j)=>{
    const a=(j/16-1)*1.42,u=Math.sin(a)/Math.sin(1.42),v=(1-Math.cos(a))/(1-Math.cos(1.42));
    const height=.35*(1-.62*v**2.4);
    return [[u*.485,1.4,-.575+v*.43],[u*.455,1.4+height,-.47+v*.4]];
  });
  surface(g,glass,wrap);
  pipe(g,black,wrap.map(p=>p[0]),.008,48,false,6);
}
// A cushioned cooler against the front of the console carries the bow angler.
function coolerSeat(g,z=0,back=.836){
  box(g,foam,0,.54,-1.008+z,.84,.462,.503,.046);
  cushion(g,0,.801,-1.015+z,.872,.11,.532);
  box(g,vinyl,0,1.043,-.788+z,back,.399,.117,.044);
}
// Each entry in boats.js picks its console and helm seat here.
const paints={gel,steel,foam,black,vinyl,seam,rubber,glass,cushion};
const consoles={
  '204c':g=>walkaround(g,paints),
  '161':g=>{flatsConsole(g,paints);coolerSeat(g,.319,.75)},
  '17':g=>{classicConsole(g,paints);coolerSeat(g,.319,.75);pilotSeat(g,paints)},
  '19':g=>{outrageConsole(g,paints);coolerSeat(g);leaningPost(g,true)},
  '190':g=>{pedestal(g);coolerSeat(g);leaningPost(g)}
};
// The throttle turns on a drum at the front of its control box. The box is
// let into the console, whose face is well below and ahead of the dash. It
// sits inboard of the lever where the console is narrow.
function controlBox(g,[x,y,z],inboard){
  const r=.037,w=.03,back=.27;
  x-=inboard;
  box(g,black,x,y,z-back/2,w*2,r*2,back,.007);
  rod(g,black,[x-w,y,z],[x+w,y,z],r,r,28);
  for(const s of [-1,1]){
    rod(g,steel,[x+s*w,y,z],[x+s*(w+.0025),y,z],.026,.026,24);
    rod(g,black,[x+s*(w+.0025),y,z],[x+s*(w+.004),y,z],.011,.011,14);
  }
}
function helm(g,particles,stock){
  const dash=new T.Group();g.add(dash);dash.position.set(0,1.318,.175);dash.rotation.x=-.478;
  const screen=paint(512,288,()=>{},true);
  screen.generateMipmaps=false;screen.minFilter=T.LinearFilter;
  const lcd=screen.image.getContext('2d');
  const pane=mesh(dash,new T.PlaneGeometry(.306,.183),new T.MeshBasicMaterial({name:'Chartplotter',map:screen,toneMapped:false}),.052,.014,.09);
  const meter=paint(256,256,c=>{
    c.translate(128,128);
    c.fillStyle='#14202b';c.fillRect(-128,-128,256,256);
    for(let i=0;i<=32;i++){
      c.save();c.rotate((i/32-.5)*4.87);c.fillStyle=i>28?'#f08463':'#ebe7d9';
      c.fillRect(-2,-119,i%4===0?6:3,i%4===0?27:15);c.restore();
    }
    c.fillStyle='#ede5d0';c.fillRect(-3,-7,6,14);
    c.font='bold 22px Arial';c.textAlign='center';c.fillText('MARINE',0,68);
  });
  const gauge=new T.MeshBasicMaterial({name:'Marine gauge',map:meter});
  const needles=[],needle=new T.Group();needle.name='Gauge needle';
  rod(needle,red,[0,-.009,0],[0,.039,0],.0036,.0017);
  rod(needle,steel,[0,0,0],[0,0,.005],.006);
  fixedParts(batch(needle,{palette:true}));
  for(const x of [-.329,-.21,.322]){
    const pivot=needle.clone();dash.add(pivot);
    pivot.position.set(x,.025,.095);
    needles.push(pivot);
  }
  const wheel=new T.Group();wheel.position.set(-.218,-.137,.272);dash.add(wheel);
  mesh(wheel,new T.TorusGeometry(.178,.015,14,64),steel);
  for(let i=0;i<5;i++)rod(wheel,steel,[0,0,-.04],[.168*Math.cos(i*1.2566+.48),.168*Math.sin(i*1.2566+.48),0],.006);
  rod(wheel,black,[0,0,-.01],[0,0,.014],.041,.041,24);
  rod(wheel,steel,[0,0,.014],[0,0,.015],.031,.031,24);
  rod(wheel,black,[0,0,.015],[0,0,.017],.027,.027,24);
  rod(wheel,steel,[.156,.084,0],[.156,.084,.038],.011);
  mesh(wheel,new T.SphereGeometry(.023,16,12),black,.156,.084,.044);
  const lever=new T.Group();dash.add(lever);lever.position.set(.385,-.14,.079);
  lever.userData.fit=fits('lever');
  rod(lever,steel,[0,0,0],[0,.156,.115],.016);
  box(lever,black,0,.161,.127,.103,.056,.069,.024);
  for(const part of [lever,wheel])fixedParts(batch(part,{palette:true}));
  // The current boat has a color plotter. The older design keeps the
  // instruments of its day around the same live screen and needles.
  const modern=v=>{
    box(v,gel,0,0,0,.899,.276,.116,.033);
    box(v,black,-.258,-.008,.056,.262,.214,.012,.006);
    box(v,black,.322,.025,.056,.13,.13,.012,.006);
    box(v,black,.052,.015,.068,.352,.224,.042,.018);
    for(const x of [-.329,-.21,.322]){
      rod(v,steel,[x,.025,.041],[x,.025,.088],.055,.055,32);
      mesh(v,new T.CircleGeometry(.047,32),gauge,x,.025,.092);
    }
  };
  const dials=faces96(),period={wide:v=>dash96(v,{...paints,dials}),slim:v=>dash96(v,{...paints,dials},'slim')};
  stock.variants(dash,id=>period[boats[id].dash]??modern,(v,id)=>{
    controlBox(v,boats[id].lever.at,boats[id].dash==='slim'?.015:0);
    for(let i=0;i<7;i++) box(v,i===5?red:steel,-.365+i*.039,-.079,.062,.018,.025,.019);
    rod(v,steel,[-.218,-.137,.066],[-.218,-.137,.271],.041);
  });
  fixedPlacement(fixedParts(dash));
  const poseDriver=makeDriver(g,dash,wheel,lever,particles);
  let lastDraw=-1;
  function instruments(boat,time,chart,showDriver,lookSide){
    wheel.rotation.z=-boat.steer*1.84;
    lever.rotation.x=-boat.throttle*.47;
    poseDriver(boat,time,showDriver,lookSide);
    const v=Math.abs(boat.speed);
    needles[0].rotation.z=2.44-(v/boat.top*.81+.17*Math.abs(boat.throttle))*4.87;
    needles[1].rotation.z=2.44-v/boat.top*4.87;
    needles[2].rotation.z=-1.68;
    const old=fitted(g).dash in period;
    if(old)reading96(needles,v,boat);
    if(time-lastDraw<.1)return;
    lastDraw=time;
    screen.needsUpdate=true;
    if(old)lcd96(lcd,chart,v,boat.yaw);
    else{
      lcd.fillStyle='#11252b';lcd.fillRect(0,0,512,288);
      lcd.drawImage(chart,0,0,chart.width,chart.height,0,0,288,288);
      lcd.fillStyle='#9fd1cb';lcd.font='600 21px monospace';
      lcd.fillText('SPEED   KT',310,36);lcd.fillText('HEADING',310,169);
      lcd.fillStyle='white';lcd.font='bold 68px monospace';
      lcd.fillText((v*KNOTS).toFixed(1),310,107);
      lcd.fillText(String((Math.round(boat.yaw*180/Math.PI)%360+360)%360).padStart(3,'0')+'°',310,240);
    }
    // Fidelity adds the depth.
    instruments.finish?.(lcd,old);
  }
  // One glass serves every boat, so it can be followed from here.
  instruments.glass=pane;
  return instruments;
}
// Leaning post, cooler, locking straps, upholstery piping and foot rail.
// An owner of the older boat has put teak in place of the padded back.
function leaningPost(g,wooden=false){
  box(g,foam,0,.516,1.042,.883,.404,.522,.057);
  box(g,gel,0,.71,1.042,.922,.111,.555,.038);
  for(const s of [-1,1]) {
    box(g,black,s*.295,.649,1.314,.053,.139,.02,.008);
    for(const z of [.81,1.283])rod(g,gel,[s*.517,.31,z],[s*.517,1.029,z-.024],.033);
    pipe(g,steel,[[s*.458,.963,1.277],[s*.458,.99,1.352],[s*.458,1.405,1.389]],.023);
    box(g,steel,s*.459,1.319,1.411,.073,.145,.023,.009);
  }
  pipe(g,gel,[[-.517,.634,.804],[-.517,.634,.63],[-.481,.634,.579],[-.313,.634,.579],
    [.313,.634,.579],[.481,.634,.579],[.517,.634,.63],[.517,.634,.804]],.031,42);
  rod(g,rubber,[-.461,.634,.579],[.461,.634,.579],.034);
  box(g,gel,0,.94,1.022,1.133,.137,.584,.023);
  cushion(g,0,1.069,1.018,1.16,.167,.613);
  if(wooden){teakBack(g,paints,{at:[0,1.166,1.291],width:1.1,height:.32,lean:.117});return}
  box(g,vinyl,0,1.325,1.341,1.143,.304,.143,.061).rotation.x=.117;
  box(g,foam,0,1.322,1.41,.84,.195,.02,.01).rotation.x=.117;
}
function top(g){
  // The specification puts the canopy 90 inches above the waterline.
  const level=y=>.306+(y-.306)*.885,lower=([x,y,z])=>[x,level(y),z];
  const strut=(m,a,b,...size)=>rod(g,m,lower(a),lower(b),...size);
  const bend=(m,path,...size)=>pipe(g,m,path.map(lower),...size);
  for(const s of [-1,1]){
    const x=s*.618;
    for(const z of [-.724,.212]){
      const end=z<0?-.681:.493;
      strut(gel,[x,.326,z],[x,2.537,end],.034);
      strut(steel,[x,.306,z],[x,.364,z],.061);
      strut(gel,[x,2.46,end],[s*.876,2.527,end],.026);
    }
    bend(gel,[[x,1.104,.302],[x,1.19,.546],[x,1.28,.597],[x,1.92,.618],[x,2.03,.569],[x,2.087,.442]],.02);
    for(const [y,z] of [[1.42,.372],[1.84,.42]])strut(gel,[x,y,z],[x,y,z+.2],.017);
    strut(gel,[x,2.344,-.671],[x,2.529,-1.017],.027);
    strut(gel,[x,2.094,.442],[x,2.518,.949],.029);
    strut(gel,[x,1.037,-.717],[x,.696,.238],.025);
    strut(gel,[x,.819,-.71],[x,.819,.258],.022);
    for(const z of [-.89,.939]) {
      strut(steel,[s*.798,2.442,z],[s*.798,2.531,z],.014);
      box(g,gel,s*.798,level(2.428),z,.168,.061,.112,.022);
    }
  }
  // Bowed tubular crossbars carry a thin panel of laced canvas. Round
  // the corners in plan while maintaining the slight crown across the top.
  function roof(x,z){
    const corner=Math.max(0,Math.abs(z)-.82)/.18;
    const w=.947-.03*z*z-.208*(1-Math.sqrt(Math.max(0,1-corner*corner)));
    return [x*w,2.612-.054*x*x-.018*z*z,z*1.163+.025];
  }
  const row=(z)=>Array.from({length:21},(_,i)=>roof(1-i*.1,z));
  const rows=Array.from({length:81},(_,j)=>row(j/40-1));
  surface(g,navy,rows.map(line=>line.map(lower)));
  for(const z of [-.84,-.61,-.17,.418,.798]){
    bend(gel,row(z).map(([x,y,z])=>[x,y-.048,z]),.026,22);
  }
  for(const s of [-1,1]){
    for(const edge of [t=>roof(s,t),t=>roof(t,s)]){
      const path=Array.from({length:81},(_,i)=>edge(i*.025-1));
      bend(gel,path,.024,88);
      bend(navy,path.map(([x,y,z])=>[x*.983,y-.012,z*.986]),.016,80);
      for(let j=2;j<80;j+=4){
        const [x,y,z]=path[j];
        const tie=mesh(g,new T.TorusGeometry(.025,.004,5,12),black,x,level(y),z);
        const a=path[j-1],b=path[j+1];
        tie.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),
          new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize());
      }
    }
    bend(gel,[[.612*s,2.24,.46],[.612*s,2.435,.6],[.608*s,2.488,.81],
      [.527*s,2.482,1.038],[.36*s,2.48,1.061],[0,2.48,1.062]],.024);
    bend(gel,[[.619*s,2.26,-.69],[.61*s,2.433,-.687],[.48*s,2.515,-.678],[0,2.55,-.677]],.028);
  }
  for(const z of [-.56,.56])bend(trim,row(z),.003,24);
  // Five painted rod tubes with rolled lips and an under-canopy lamp.
  strut(steel,[0,2.484,.072],[0,2.516,.072],.081);
  strut(vinyl,[0,2.477,.072],[0,2.485,.072],.067);
  for(const x of [-.56,-.28,0,.28,.56]){
    const from=lower([x,2.285,1.024]),to=lower([x*1.07,2.543,1.166]);
    const axis=to.map((v,i)=>v-from[i]);
    kit.rocketLauncher(g,metal,from,{axis,length:Math.hypot(...axis),radius:.0265});
  }
  // All-round white near the port quarter of the canopy, clear of the tubes.
  const foot=lower(roof(-.62,.74));foot[1]+=.003;
  return kit.allRoundLight(g,metal,foot,{height:.42}).map(l=>({...l,roof:1}));
}
// Without a T-top the same light plugs into a tall pole on the port quarter.
function sternPole(g){
  return kit.allRoundLight(g,metal,[-.985,.757,2.7],{height:1.22}).map(l=>({...l,roof:-1}));
}
// Profile after the 150 FourStroke. A fairing, swept skeg and twisted
// blades complete the lower unit when trailing or cresting a wave.
export function gearcase(pivot,enamel){
  const shaft=-.437;
  const section=(r,z,axis=shaft)=>Array.from({length:21},(_,i)=>{
    const a=i*Math.PI/10;
    return [r*Math.cos(a),axis+r*Math.sin(a),z];
  });
  surface(pivot,enamel,[[0,-.081],[.032,-.056],[.057,-.006],[.071,.073],
    [.072,.236],[.068,.297],[.058,.312]].map(p=>section(...p)));
  surface(pivot,enamel,[[-.702,.004,.043,.287],[-.69,.007,.061,.28],
    [-.531,.012,.133,.191],[-.477,.018,.152,.136]].map(([y,w,d,z])=>
    Array.from({length:15},(_,i)=>[w*Math.cos(i*Math.PI/7),y,z+d*Math.sin(i*Math.PI/7)])));
  const wheel=new T.Group();
  // Rolled edge, recessed exhaust outlet and three webs to the shaft.
  surface(wheel,steel,[[.06,0],[.066,.174],[.067,.182],[.056,.182],
    [.054,.09]].map(([r,z])=>section(r,z,0)));
  rod(pivot,black,[0,shaft,.38],[0,shaft,.407],.055,.055,20);
  rod(wheel,steel,[0,0,.085],[0,0,.183],.021,.019,12);
  rod(wheel,steel,[0,0,.182],[0,0,.194],.023,.017,6);
  for(let blade=0;blade<3;blade++){
    const start=blade*Math.PI*2/3;
    rod(wheel,steel,[0,0,.16],[.06*Math.cos(start),.06*Math.sin(start),.133],.006,.004,6);
    const shape=[[.056,-.18,.57],[.084,-.08,.58],[.135,.103,.465],
      [.169,.254,.344],[.188,.336,.209],[.193,.348,.02]];
    const rows=shape.map(([r,a,arc])=>Array.from({length:8},(_,i)=>{
      const t=i/3.5-1,theta=start+a+t*arc;
      const z=.055+r*.47+(t*.5+.038*t*t)*arc*r;
      return [r*Math.cos(theta),r*Math.sin(theta),z];
    }));
    surface(wheel,steel,rows);
  }
  batch(wheel);
  const screw=wheel.children[0];
  screw.name='Propeller';screw.position.set(0,shaft,.31);screw.castShadow=false;
  // Attach one independently rotating mesh after the static parts are batched.
  return screw;
}

// The current four-stroke cowl of the 190.
function fourStroke(pivot){
  surface(pivot,cowling,cowlingSections.map(r=>ring(...r)));
  surface(pivot,rubber,[ring(.665,.316,.443,.237),ring(.692,.32,.443,.237)]);
  box(pivot,black,0,1.215,.157,.297,.068,.409,.031);
  for(let j=0;j<6;j++)box(pivot,rubber,0,1.251,-.006+j*.035,.221,.008,.014);
  const brand=paint(512,112,(c)=>{
    c.fillStyle='#f2f6fc'; c.font='italic 900 83px Arial';c.textAlign='center';c.fillText('MERCURY',256,87,500);
  });
  const mark=new T.MeshBasicMaterial({map:brand,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  for(const s of [-1,1]){
    const rows=[];
    for(const y of [.813,.936]){
      const row=[];
      for(let j=0;j<=18;j++){
        const u=(j/18-.5)*.6*s;
        row.push([s*(.324-.109*Math.abs(u/.45)**3),y,.214-u-(y-.88)*.115]);
      }
      rows.push(row);
    }
    surface(pivot,mark,rows);
  }
  // Tall numerals run down the back of the cowl, following its curve.
  const back=cowlingSections.filter(r=>r[0]>=.687&&r[0]<=1.13);
  const badge=[];
  for(let i=1;i<back.length;i++)for(let j=i>1?1:0;j<=5;j++){
    const [y,w,d,z]=back[i-1].slice(0,4).map((v,k)=>v+(back[i][k]-v)*j/5);
    badge.unshift(Array.from({length:7},(_,k)=>{
      const x=(k/6-.5)*.3;
      return [x,y,z+d*(1-Math.abs(x/w)**3)**(1/3)+.004];
    }));
  }
  surface(pivot,new T.MeshBasicMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true}),badge.reverse()).name='HP plate';
}
const block=kind=>g=>twoStroke(g,{cowling,black,rubber,steel},kind);
const powerHeads={fourStroke,v6:block('v6'),inline:block('inline')};

// Everything below the cowl, down to the trim plate.
function midsection(pivot,enamel){
  // Cast exhaust housing. The cowling sweeps in toward the transom, then
  // narrows to a slightly raked foil where the leg meets the water.
  const leg=[
    [-.437,.042,.158,.13],[-.378,.034,.169,.133],[-.26,.042,.192,.145],
    [-.14,.067,.168,.162],[-.057,.075,.145,.144],[.023,.079,.128,.14],
    [.087,.095,.131,.15],[.133,.111,.155,.165],[.178,.13,.187,.183],
    [.217,.145,.228,.186],[.259,.172,.281,.2]
  ];
  const foil=([y,w,l,z])=>ring(y,w,l,z,1).map(([x,v,u])=>[x*(1-.27*(u-z)/l),v,u]);
  surface(pivot,enamel,leg.map(foil));
  // A thin flange at the seam, trim cylinders, pivot yoke and relief port.
  surface(pivot,cowling,[[.212,.145,.224,.185],[.222,.158,.25,.19],[.235,.159,.251,.19],
    [.246,.164,.262,.196]].map(r=>ring(...r,.86)));
  for(const s of [-1,1]){
    pipe(pivot,cowling,[[s*.071,-.105,.154],[s*.08,.039,.138],
      [s*.109,.133,.144],[s*.152,.223,.163]],.008,12);
    rod(pivot,rubber,[s*.095,.07,.039],[s*.159,.322,.011],.027,.04);
    rod(pivot,steel,[s*.134,.184,.021],[s*.209,.384,-.035],.012);
    rod(pivot,black,[s*.108,.165,.113],[s*.194,.39,-.073],.026,.054);
    rod(pivot,enamel,[s*.099,.207,.11],[s*.162,.207,.11],.024,.022);
  }
  rod(pivot,enamel,[0,.316,.591],[0,.316,.627],.034,.029,16);
  rod(pivot,black,[0,.316,.628],[0,.316,.63],.022,.022,16);
  surface(pivot,enamel,[[ -.216,.063,.17,.19],[-.207,.155,.277,.23],
    [-.196,.154,.275,.23],[-.188,.068,.17,.17]].map(foil));
}
function motor(g){
  const pivot=new T.Group();
  pivot.position.set(0,0,2.933);g.add(pivot);
  box(g,black,0,.427,2.841,.604,.244,.141,.016);
  rod(g,steel,[-.427,.434,2.94],[.427,.434,2.94],.026);
  pipe(g,rubber,[[.358,.461,2.742],[.41,.63,2.948],[.426,.47,3.122],[.15,.345,3.165]],.033);
  const enamel=finish(0x26333d,.256,.43,{...two,envMapIntensity:1.18});
  let screw;
  // Each power head is merged with a copy of the leg it stands on, so the
  // boat in view draws one motor. The black intake intersects the rubber
  // fins. Preserve their depth order.
  variants(pivot,id=>powerHeads[boats[id].motor.cowl??'fourStroke'],{keep:black},power=>{
    midsection(power,enamel);screw=gearcase(power,enamel);
  });
  pivot.add(screw);
  return motorRows(pivot);
}

// Geometry is shared across the four positions and across the fleet. Each
// boat has one badge texture and one canvas material of its own.
export function rigDisplay(rack,roof){
  const aft=paint(384,576,()=>{});
  const plate=rack.getObjectByName('HP plate').material.clone();
  plate.map=aft;
  const fabric=navy.clone();
  let shown;
  const badge=(hp,cowl)=>{
    if(shown===hp+cowl)return;
    shown=hp+cowl;
    const c=aft.image.getContext("2d");c.clearRect(0,0,384,576);
    aft.needsUpdate=true;
    if(cowl)return ratingPlate(c,hp);
    // Silver shoulders frame a dark spine with one digit per line.
    c.fillStyle='#8f979d';
    c.beginPath();c.moveTo(20,8);c.lineTo(364,8);c.lineTo(330,150);c.lineTo(292,92);c.lineTo(92,92);c.lineTo(54,150);c.fill();
    c.fillStyle='#10151c';c.textAlign='center';c.font='italic 900 50px Arial';c.fillText('MERCURY',192,68,250);
    c.fillStyle='#d9dde0';c.fillRect(66,170,7,380);c.fillRect(311,170,7,380);
    c.fillStyle='white';c.font='900 132px Arial';
    [...String(hp)].forEach((n,i)=>c.fillText(n,192,224+i*118));
  };
  const engine=rack.getObjectByName('Outboard');
  for(const part of engine.getObjectsByProperty('name','HP plate'))part.material=plate;
  const bracket=rack.getObjectByName('Jack plate');
  const boat=rack.parent;
  return function rig(hp,canopy,open,model){
    fitBoat(boat,model);
    const count=Math.max(1,Math.floor(hp/400));
    roof.visible=!topless(model,open);
    const pole=boat.getObjectByName('Stern pole');
    if(pole)pole.visible=!roof.visible;
    // A top built for this hull just now still wears the shared canvas.
    roof.traverse(part=>{if(part.material?.name==='Sunbrella')part.material=fabric});
    fabric.color.setHex(tops[canopy]);
    badge(hp/count,boats[boat.userData.boat].motor.cowl);
    bracket.visible=count>1;
    bracket.scale.x=count/4;
    alignMotors(engine,count);
  };
}

// Build each version of a shared part once and mark it for its hulls.
function variants(parent,pick,options,common=()=>{}){
  const uses=new Map();
  for(const id of hulls){
    const build=pick(id);
    uses.set(build,[...uses.get(build)??[],id]);
  }
  for(const [build,ids] of uses){
    const version=new T.Group();
    build(version);common(version);
    for(const part of [...batch(version,{palette:true,...options}).children]){
      part.userData.only=ids;parent.add(part);
    }
  }
}
// The same choice for parts that wait until their hull is first picked.
// Renderer setup that ran before then repeats on each late arrival.
function storeroom(model){
  const jobs=[],settle=[];
  const stock={
    jobs,
    add(container,ids,build){jobs.push({container,ids,build,parts:null})},
    variants(container,pick,common=()=>{}){
      const uses=new Map();
      for(const id of hulls){
        const build=pick(id);
        if(build)uses.set(build,[...uses.get(build)??[],id]);
      }
      for(const [build,ids] of uses)stock.add(container,ids,()=>{
        const version=new T.Group();
        build(version);common(version,ids[0]);
        const parts=[...compactParts(batch(version,{palette:true})).children];
        for(const part of parts){part.userData.only=ids;part.traverse(fixedPlacement)}
        return parts;
      });
    },
    // Run now for everything built so far and again for whatever follows.
    settle(apply){
      settle.push(apply);
      for(const {container,parts} of jobs)for(const part of parts??[])apply(part,container);
    },
    fit(id){
      for(const job of jobs){
        if(job.parts||!job.ids.includes(id))continue;
        job.parts=job.build();
        for(const part of job.parts){
          // A copy of the boat can tell which of these it already has.
          part.userData.stock=jobs.indexOf(job);
          job.container.add(part);
          for(const apply of settle)apply(part,job.container);
        }
      }
    }
  };
  stockroom.set(model,stock);
  return stock;
}
function ambientContact(model,roof){
  const covered={get value(){return roof.visible?1:0},get hull(){return hullShade(model)},
    get runoff(){return model.userData.runoff}};
  const coats=new Map();
  // Every shell wears one set of paints, so a repaint covers them all
  // and a spare never compiles a program of its own.
  function coat(obj){
    if(!obj.isMesh || obj.material.transparent)return;
    const source=obj.material;
    if(coats.has(source)){obj.material=coats.get(source);return}
    const finishType=source===ice?'gelcoat':source===steel?'metal':source===foam?'liner':source===vinyl?'vinyl':source===rail?'rubber':source===gel?'enamel':source===teak?'teak':'cockpit';
    coats.set(source,obj.material=cockpitFinish(source,finishType,covered));
  }
  for(const obj of model.children)coat(obj);
  return coat;
}
// Each entry in boats.js needs its shell here: everything outside the crew,
// dash, seats, T-top and motor.
const moulded={
  '204c':g=>overnighterShell(g,{...paints,ice}),
  '161':g=>flatsShell(g,{...paints,ice}),
  '17':g=>classicShell(g,{gel,ice,rail,steel,foam,black,rubber,seam}),
  '19':g=>outrageShell(g,{gel,ice,rail,steel,foam,black,rubber,seam,cushion}),
  '190':hull
};
export function buildMontauk(particles,first=original){
  const model=new T.Group(),stock=storeroom(model);
  first=boatId(first);
  // The dash and crew are the same on every boat. Each shell merges its own
  // console and seats, so whichever hull is showing costs the draws of a
  // single boat. The others stay empty until somebody picks them.
  const shells=hulls.map(id=>{
    const shell=new T.Group();
    shell.name='Montauk '+id;shell.userData.only=id;
    return shell;
  });
  // The dash and driver share one frame, so they drop together on a boat
  // with a lower console and the hands never leave the controls.
  const station=new T.Group();station.name='Helm';model.add(station);
  station.userData.fit=fits('helm');
  const instruments=helm(station,particles,stock);
  const poles=poleRack(model);
  navy.name='Sunbrella';
  // The floods hang from the T-top but belong with the lamps of the hull.
  const aloft={};
  function outrageRoof(g){
    outrageTop(g,{canvas:navy,steel,black,gel,vinyl});
    aloft['19']=g.userData.lights.map(l=>({...l,roof:true}));
  }
  const roof=new T.Group();roof.name='T-top';
  const montaukRoof=g=>{aloft['190']=top(g)};
  // Each top is stored ahead of its hull, which lists the lamps of both.
  stock.variants(roof,id=>!boats[id].tops?null:id==='19'?outrageRoof:montaukRoof);
  fixedPlacement(roof);
  model.add(roof);
  const rack=new T.Group();rack.name='Motor rack';model.add(rack);
  rack.userData.fit=fits('motor');
  const engine=motor(rack);engine.name='Outboard';
  const propeller=engine.getObjectByName('Propeller');
  // The crossbar and its mounts have no moving parts. Leave the pivot
  // and the adjustable jack plate outside the fixed transom geometry.
  fixedParts(batch(rack,{palette:true}));
  box(rack,trim,0,.44,3.005,2.2,.19,.29,.041).name='Jack plate';
  const outfit=rigDisplay(rack,roof);
  let spin=0;
  function steer(tilt,turn,revs=0,planted=0){
    poles.count=Math.max(0,10-planted);
    spin=(spin+revs)%(Math.PI*2);
    propeller.rotation.z=spin;
    trimMotor(engine,tilt,turn);
  }
  // Keep the removable pole instances out of the merge of static hull parts.
  model.remove(poles);batch(model);
  const coat=ambientContact(model,roof);
  for(const shell of shells){
    model.add(shell);
    const id=shell.userData.only;
    stock.add(shell,[id],()=>{
      const build=new T.Group();
      freshTimber();
      moulded[id](build);consoles[id](build);deckGear(build,id);
      const lights=[...build.userData.lights,...aloft[id]??[]];
      // Without its top the 190 carries the white light on a pole.
      if(id==='190'){
        const pole=new T.Group();pole.name='Stern pole';pole.visible=false;
        lights.push(...sternPole(pole));
        batch(pole,{palette:true}).traverse(fixedPlacement);build.add(pole);
      }
      shell.userData.lights=lights;
      fixedParts(compactParts(batch(build)));
      build.children.forEach(coat);
      return [...build.children];
    });
  }
  model.add(poles);
  fixedParts(model);
  outfit(150,'Navy',false,first);
  let cloth,paint;
  model.traverse(({material})=>{
    if(material?.name==='Skipper shirt')cloth=material;
    if(material?.name==='Hull gelcoat')paint=material;
  });
  function dress(badge){dressBoat(cloth,paint,badge)}
  return {model,outfit,steer,instruments,roof,dress};
}
