import {MAIN_DETAIL} from '../mirror.js';
import {fitted,hullOf,boats,fits,original} from '../boats.js';
import {decks} from './cast-flight.js';
import {uploadRange} from '../placement.js';
import {contour} from '../crew/anatomy.js';
import {flarePistol} from '../missions/flare.js';
import {mealCake} from '../deck-kit.js';
import * as T from 'three';
import {clamp, mix} from '../math.js';
import {finish, box, rod, pipe, mesh, batch, v3} from '../shapes.js';
import {casterSkin,tee,portrait,beer,oval} from '../crew/crew.js';
import {sleeve,armSkin,pants} from '../crew/workwear.js';
import {lighting} from '../sky.js';
import {surfaceAt} from '../swell.js';
import {castNet} from './cast-net.js';
import {castReady,readiness,readyPose,wrap,haulStance} from './cast-stance.js';
import {catchBasket} from './basket.js';
import {bellyDepth,bellyEdge} from './cast-folds.js';
import {TOSS, FLIGHT, HAUL, SWING, waterTouch} from './shrimp.js';

const ease=v=>{v=clamp(v);return v*v*(3-2*v)};
const up=v3(0,1,0);
const belt=.84,shinDrop=.052,thighDrop=.131,fullDrop=shinDrop+thighDrop;
// Both soles pivot with the angler. A small signed-distance mask on the
// locker lid keeps the boots grounded even in the T-top's shade.
function soleContact(standing){
  const n=64,rgba=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const x=((i%n+.5)/n-.5)*.66,z=(.5-(Math.floor(i/n)+.5)/n)*.68;
    let nearest=Infinity;
    for(const side of [-1,1]){
      const u=Math.abs(x-side*.184)-.036,v=Math.abs(z-side*.112)-.114;
      const dist=Math.hypot(Math.max(u,0),Math.max(v,0))+Math.min(Math.max(u,v),0)-.029;
      nearest=Math.min(nearest,dist);
    }
    rgba[4*i]=rgba[4*i+1]=rgba[4*i+2]=255;
    rgba[4*i+3]=Math.round(179*Math.exp(-35*Math.max(0,nearest)));
  }
  const map=new T.DataTexture(rgba,n,n);
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
  const shade=new T.MeshBasicMaterial({color:0x091b29,map,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1});
  const shadow=mesh(standing,new T.PlaneGeometry(.66,.68),shade,0,.001,-.072);
  // The unlit contact mask uses position and UV on both the seated
  // plane and the two moving boot patches. Keep one vertex layout.
  shadow.geometry.deleteAttribute('normal');
  shadow.rotation.x=-Math.PI/2;
  shadow.name='Boot contact';shadow.layers.set(MAIN_DETAIL);
}

// A bow-mounted electric drive, catch basket, and an angler who shifts weight
// into the throw. Arm segments pivot between the shoulders, elbows and grips.
export function bowGear(boat){
  const gear=new T.Group();gear.name='Shrimping gear';boat.add(gear);
  const white=finish(0xe8e8dd),chrome=finish(0xadb2b7,.2,.77),ink=finish(0x10202b);
  const trousers=pants(true);
  const reflective=finish(0xf8efd2,.45,.15,{emissive:0xffeddc});
  const line=finish(0x2b8765,.81);
  // The electric drive and the cup ring share one mount. On the lower,
  // narrower bow both move in and down together.
  const drive=new T.Group();drive.name='Bow drive';gear.add(drive);
  drive.userData.fit=fits('drive');
  box(drive,white,-.84,1.054,-2.36,.176,.094,.484,.036);
  rod(drive,chrome,[-.84,1.065,-2.54],[-1.03,1.121,-2.66],.056);
  rod(drive,white,[-1.03,-.43,-2.66],[-1.03,1.52,-2.66],.026);
  box(drive,white,-1.03,1.508,-2.66,.135,.113,.324,.05);
  box(drive,ink,-1.03,1.539,-2.66,.139,.065,.33,.031);
  pipe(drive,ink,[[-1.03,1.526,-2.499],[-1.09,1.415,-2.4],[-.99,1.14,-2.28],[-.84,1.055,-2.24]],.015);
  // The floor well starts behind the .635 m foredeck. Put the entire
  // basket aft of that step and seat the base on the nonskid.
  const basket=catchBasket();basket.name='Bow basket';
  basket.position.set(.547,.670,-1.177);
  basket.scale.setScalar(.215);
  gear.add(basket);
  // Cup ring at the bow, just outboard of the catch tub.
  const ring=new T.Group();ring.name='Cup ring';gear.add(ring);
  rod(ring,chrome,[0,-.142,0],[0,-.065,0],.052,.055,24);
  const cups=ring.userData.fit=fits('cup');
  for(const id in cups)cups[id]={at:cups[id]};
  ring.position.fromArray(boats[original].cup);
  batch(drive);batch(ring);
  beer(gear).fingers.name='Can fingers';
  const person=new T.Group();boat.add(person);
  const standing=new T.Group(),seated=new T.Group();
  standing.name='Standing';seated.name='Seated';
  person.add(standing,seated);
  person.name='Angler';
  person.position.set(0,.635,-1.861);
  const jacket=new T.Group();jacket.name='Angler torso';person.add(jacket);
  jacket.position.y=belt;
  for(const side of [-1,1]){
    const z=side*.112;
    box(standing,ink,side*.184,.048,z-.072,.138,.091,.294,.045);
    // Keep the three folded rings inside the shaft, even midway
    // between its ten corners. The shin can flare above the rim.
    rod(standing,ink,[side*.184,.068,z],[side*.184,.173,z],.069,.082);
    contour(standing,trousers,[
      [side*.184,.059,z,.059,.059],
      [side*.184,.138,z,.066,.068],
      [side*.184,.144,z,.068,.066],
      [side*.184,.158,z,.067,.067],
      [side*.181,.237,z-.004,.078,.081],
      [side*.177,.338,z-.021,.086,.088],
      [side*.171,.39,z-.042,.082,.081],
      [side*.169,.408,z-.046,.084,.086],
      [side*.168,.445,z-.055,.087,.088],
      [side*.165,.472,z-.056,.086,.086],
      [side*.159,.506,z-.054,.091,.095],
      [side*.145,.599,z*.73-.037,.097,.1],
      [side*.121,.736,z*.4-.018,.111,.116],
      [side*.105,.843,0,.113,.108],
      [side*.105,.905,.01,.075,.079]
    ],16);
  }
  oval(standing,trousers,0,.828,0,.212,.133,.137);
  for(const side of [-1,1]){
    box(standing,trousers,.228*side,.651,-.017,.038,.148,.137,.018);
    box(standing,trousers,.233*side,.706,-.021,.041,.046,.148,.014);
  }
  batch(standing);soleContact(standing);
  // Share one folded stance across all boats. The boots and cuffs stay
  // planted. The shins rotate forward and the seat drops toward the heels.
  // Transform the normals by the inverse transpose of that same bend.
  const legs=standing.children.find(m=>m.material===trousers);
  legs.name='Working knees';
  const g=legs.geometry;
  const p=g.attributes.position.clone(),n=g.attributes.normal.clone();
  const v=v3();
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),lo=clamp((y-.171)/.279),hi=clamp((y-.45)/.388);
    const thigh=ease(hi),shin=ease(lo);
    const dLo=6*lo*(1-lo)/.279,dHi=6*hi*(1-hi)/.388;
    const dy=-shinDrop*dLo-thighDrop*dHi,dz=-.184*dLo+.275*dHi;
    p.setY(i,y-shinDrop*shin-thighDrop*thigh);
    p.setZ(i,p.getZ(i)-.184*shin+.275*thigh);
    v.fromBufferAttribute(n,i);
    v.y=(v.y-v.z*dz)/(1+dy);v.normalize();
    n.setXYZ(i,v.x,v.y,v.z);
  }
  g.morphAttributes.position=[p];g.morphAttributes.normal=[n];
  // Two more shift the hips a metre aft or to the side of the same boots.
  // A few centimetres of either lets him sit back against a load.
  for(const axis of ['z','x']){
    const at=g.attributes.position.clone(),face=g.attributes.normal.clone();
    for(let i=0;i<at.count;i++){
      const y=at.getY(i),lo=clamp((y-.171)/.279),hi=clamp((y-.45)/.388);
      const shift=.42*ease(lo)+.58*ease(hi);
      v.fromBufferAttribute(face,i);
      v.y-=v[axis]*(.42*6*lo*(1-lo)/.279+.58*6*hi*(1-hi)/.388)*.1;
      if(axis==='z')at.setZ(i,at.getZ(i)+shift);else at.setX(i,at.getX(i)+shift);
      face.setXYZ(i,v.x,v.y,v.z);
    }
    g.morphAttributes.position.push(at);g.morphAttributes.normal.push(face);
  }
  legs.updateMorphTargets();
  // Sit on the console cushion with both boots braced on the bow locker.
  // Local origin under the hips, aligned with the top of the cushion.
  oval(seated,trousers,0,.093,0,.204,.112,.136);
  for(const side of [-1,1]){
    const knee=side*.169,ankle=side*.15;
    rod(seated,trousers,[side*.099,.104,0],[knee,.219,-.396],.105,.079,16);
    oval(seated,trousers,knee,.219,-.396,.084,.08,.088);
    rod(seated,trousers,[knee,.219,-.396],[ankle,-.128,-.54],.078,.06,16);
    box(seated,trousers,side*.222,.173,-.191,.037,.135,.16,.017);
    rod(seated,ink,[ankle,-.14,-.54],[ankle,-.055,-.509],.075,.073);
    box(seated,ink,ankle,-.152,-.61,.143,.126,.289,.055);
  }
  batch(seated,{palette:true});
  tee(jacket,true);
  const head=new T.Group();head.name='Angler head';head.position.set(0,.664,-.022);jacket.add(head);
  portrait(head,true);
  // Cap lamp on the elastic strap for the night run.
  const mount=box(head,ink,0,.16,-.121,.062,.034,.018,.01);
  mount.name='Lamp mount';mount.layers.set(MAIN_DETAIL);
  const lamp=box(head,reflective,0,.16,-.132,.038,.017,.007,.003);
  lamp.name='Cap lamp';lamp.layers.set(MAIN_DETAIL);
  for(const side of [-1,1]){
    const knuckle=new T.Group();knuckle.name=side<0?'Port grip':'Starboard grip';jacket.add(knuckle);
    // A closed fist for the handline, pole, rod and flare. The other
    // grip is a full open hand on the can, including the heel of the palm.
    const grip=new T.Group();grip.name='Line fingers';knuckle.add(grip);
    const palm=oval(grip,casterSkin,0,0,0,.038,.044,.037);
    grip.userData.firstFinger=palm.geometry.attributes.position.count;
    for(let i=0;i<4;i++){
      const y=.027-i*.019,r=[.0096,.0102,.0095,.0083][i];
      const x=side*(1-i*.047);
      contour(grip,casterSkin,[
        [x*.016,y,.017,r],[x*.029,y,.001,r*1.24],
        [x*.029,y,-.016,r*1.09],[x*.02,y,-.03,r],
        [x*.007,y-.002,-.036,r],[-x*.006,y-.003,-.035,r*.93],
        [-x*.014,y-.003,-.027,r*.9],[-x*.014,y,-.017,r*.91],
        [-x*.012,y,-.013,.001]
      ],9,[0,1,0]);
    }
    contour(grip,casterSkin,[
      [-side*.014,.011,.023,.019],[-side*.026,.017,.009,.019],
      [-side*.033,.026,-.01,.016],[-side*.031,.031,-.03,.014],
      [-side*.018,.026,-.044,.013],[-side*.006,.015,-.048,.011],
      [-side*.002,.011,-.049,.009],[side*.001,.008,-.049,.006],
      [side*.002,.006,-.049,.0005]
    ],10,[0,1,0]);
    batch(grip,{palette:true});
    sleeve(jacket).name=side<0?'Port sleeve':'Starboard sleeve';
    if(side>0)flarePistol(knuckle);
  }
  const coil=new T.Group();coil.name='Coil';jacket.add(coil);
  // Gather five turns of the handline under the fist. The weight
  // of the hanging line opens each loop below the fingers.
  for(let i=-2;i<=2;i++){
    const w=.059+.003*i,h=.181+.016*i;
    const loop=pipe(coil,line,[
      [0,.012,0],[-.011,0,0],[-.012,-.035,0],[-w*.64,-h*.43,.003],
      [-w,-h*.68,.006],[-w*.79,-h*.9,.004],[0,-h,0],
      [w*.7,-h*.91,-.003],[w,-h*.71,-.006],[w*.56,-h*.42,-.003],
      [.012,-.035,0],[.011,0,0]
    ],.0045,28,true,6);
    loop.rotation.y=.4+i*.185;loop.position.z=i*.006;
  }
  batch(coil);
}

// The rigid parts of the angler and his equipment share meshes across
// boats. Bind only the two flexible arm buffers and the action state.
function bindAngler(boat){
  const person=boat.getObjectByName('Angler'),gear=boat.getObjectByName('Shrimping gear');
  const standing=person.getObjectByName('Standing'),seated=person.getObjectByName('Seated');
  const knees=standing.getObjectByName('Working knees'),inverse=new T.Matrix4();
  const jacket=person.getObjectByName('Angler torso'),head=jacket.getObjectByName('Angler head');
  const lamp=head.getObjectByName('Cap lamp'),coil=jacket.getObjectByName('Coil');
  const can=gear.getObjectByName('Pluff Mud Lager'),fingers=can.getObjectByName('Can fingers');
  const joints=[-1,1].map(side=>{
    const name=side<0?'Port':'Starboard';
    const knuckle=jacket.getObjectByName(name+' grip'),upper=jacket.getObjectByName(name+' sleeve');
    return {side,upper,knuckle,grip:knuckle.getObjectByName('Line fingers'),elbow:v3(),
      poseSkin:armSkin(jacket,casterSkin,name+' forearm')};
  });
  person.rotation.set(0,0,0);person.visible=true;
  const delta=v3();
  function align(m,a,b){
    delta.subVectors(a,b);
    m.scale.y=delta.length();
    m.position.lerpVectors(a,b,.5);
    m.quaternion.setFromUnitVectors(up,delta.normalize());
  }
  const signal=jacket.getObjectByName('Signal pistol');
  const hand=v3(),shoulder=v3();
  const bend=v3(),joint=v3();
  function bendArm(j,amount,wide=0){
    // Intersect the shoulder and wrist spheres, choosing the elbow
    // on the outside and below the line of reach.
    shoulder.set(j.side*.185,.512,0);
    delta.subVectors(j.knuckle.position,shoulder);
    const reach=clamp(delta.length(),.06,.607);
    delta.normalize();
    bend.set(j.side*(.64+.5*wide),-1+.85*wide,.26-.2*wide);
    bend.addScaledVector(delta,-bend.dot(delta)).normalize();
    const along=(reach*reach+.317**2-.301**2)/(2*reach);
    joint.copy(shoulder).addScaledVector(delta,along)
      .addScaledVector(bend,Math.sqrt(Math.max(0,.317**2-along**2)));
    j.elbow.lerp(joint,amount);
  }
  function poseArm(j){
    shoulder.set(j.side*.185,.512,0);
    align(j.upper,shoulder,j.elbow);
    j.poseSkin(shoulder,j.elbow,j.knuckle.position);
  }
  function ride(time,b,sit,victory){
    const load=clamp(Math.abs(b.speed)/17);
    // Look aft and punch the air twice while the camera comes home.
    const cheer=victory&&!b.disabled?ease((victory-1.22)/.56)*(1-ease((victory-3.03)/.61)):0;
    const punch=cheer*(.5+.5*Math.cos((victory-1.92)*8.5));
    person.rotation.y=(sit?-.113:.048)-.28*cheer;
    if(sit)person.position.fromArray(fitted(boat).seat);
    else person.position.fromArray(fitted(boat).deckhand);
    const m=b.crewMotion,fold=m?.forward||0,sway=m?.side||0,bend=m?.knees||0;
    // A standing deckhand loads both legs. On the bow he stays planted
    // on the cushion and folds farther forward over his knees.
    jacket.position.set(.028*sway,sit?.098-.021*bend:belt-fullDrop*bend,sit?0:.075*bend);
    jacket.rotation.set((sit?-.197:-.09)-.087*load+.012*Math.sin(time*2.4)
      -(sit?.402:.318)*fold-.175*bend,-.047*Math.sin(time*.67)+.087*sway,
      -.37*b.roll-(sit?.252:.34)*sway);
    head.rotation.set(.102+.061*load-b.pitch-.45*(b.surge||0)+.28*fold-.145*(m?.nod||0)+.062*bend,
      .39*Math.sin(time*.62)-.31*b.steer-.109*sway,
      -.45*b.roll-.39*((b.bank||0)+(b.rock||0))-.027*Math.cos(time)+.24*sway-.13*(m?.tilt||0));
    jacket.rotation.y-=.52*cheer;
    head.rotation.y-=.86*cheer;head.rotation.x-=.22*punch;
    jacket.updateMatrix();inverse.copy(jacket.matrix).invert();
    for(const j of joints){
      const s=j.side;
      j.grip.visible=true;j.knuckle.rotation.set(0,0,0);
      if(b.wreck>=2&&!b.boarded){
        const swing=Math.sin(time*5+s*1.57);
        j.elbow.set(.33*s,.5+.043*swing,-.09);
        j.knuckle.position.set(.5*s,.63+.23*swing,-.17);
      }else if(s>0&&signal.visible){
        const raise=clamp((b.flareAge+.41)*3.8)*clamp((1.93-b.flareAge)*1.33);
        j.elbow.set(.39,.314+.408*raise,.067-.145*raise);
        j.knuckle.position.set(.39+.17*raise,.036+.945*raise,-.05-.087*raise);
        head.rotation.x+=.52*raise;
        head.rotation.y=-.41;
      }else if(sit){
        j.elbow.set(s*(.248+.084*bend),.247,-.098+.093*fold);
        j.knuckle.position.set(s*.147,.335,-.377).applyMatrix4(inverse);
      }else if(s<0){
        // Brace the left hand on the seat back as the boat banks.
        // The seat stays put when the deckhand moves over for the cooler.
        const {deckhand:[x,,z],helm}=fitted(boat);
        j.knuckle.position.set(.152-x,1.156+helm.at[1],1.4-z).applyMatrix4(inverse);
        bendArm(j,1);
      }else{
        const brace=clamp(bend+.6*Math.abs(sway));
        j.elbow.set(.275+.146*brace,.235+.091*brace,.067-.121*fold);
        j.knuckle.position.set(.226+.336*brace,-.051+.224*brace,-.078-.203*fold);
      }
      if(s>0&&cheer){
        j.elbow.x=mix(j.elbow.x,.406,cheer);
        j.elbow.y=mix(j.elbow.y,.411,cheer)+.216*punch;
        j.elbow.z=mix(j.elbow.z,-.108,cheer);
        const fist=j.knuckle.position;
        fist.set(mix(fist.x,.383,cheer)+.087*punch,mix(fist.y,.72,cheer)+.252*punch,
          mix(fist.z,-.225,cheer)+.129*punch);
        j.knuckle.rotation.z=-.3*cheer;
      }
      poseArm(j);
    }
  }
  // Use the landing pose without shortening the boots. Keep the original
  // shoulder height and line endpoints, including the rod's slight upswing.
  function workingHeight(squat,m){
    const drop=Math.min(fullDrop,belt*squat+.116*(m?.knees||0));
    knees.morphTargetInfluences[0]=clamp(drop/fullDrop);
    return belt-drop;
  }
  // The rod and line follow the wrists. Apply load in boat axes before
  // solving either grip, even when the chest faces across the gunwale.
  const balance=new T.Quaternion(),angles=new T.Euler();
  function braceAtBow(m){
    if(!m)return;
    const turn=person.rotation.y,c=Math.cos(turn),s=Math.sin(turn);
    const fold=m.forward||0,side=m.side||0;
    const x=c*fold-s*side,z=s*fold+c*side;
    balance.setFromEuler(angles.set(-.185*x,0,-.19*z));
    jacket.quaternion.premultiply(balance);
    head.rotation.x+=.11*x;
    head.rotation.z+=.11*z;
  }
  function workRod({turn,lift,reel,flex,sweep:follow=0},b){
    const sweep=Math.sin(reel)*.039,lean=flex*.084-.052*lift;
    person.position.set(-.16,.635,-1.857);
    person.rotation.y=-turn-.218*follow;
    jacket.position.set(0,workingHeight(.049*flex,b.crewMotion),lean);
    jacket.rotation.set(lean,-.083,-.19*(b.roll||0),'YXZ');
    head.rotation.set(-.21+.069*lift,.076,.028);
    braceAtBow(b.crewMotion);
    for(const j of joints){
      j.grip.visible=true;
      const right=j.side===1;
      j.elbow.set(right?.241:-.197,.246+.121*lift,right?-.089:-.171);
      j.knuckle.position.set(right?.082:-.048,.275+.152*lift+(right?0:-.087+sweep),
        -.408+.09*lift+(right?0:-.043+.039*Math.cos(reel)));
      j.knuckle.rotation.set(.31+lift*.41,-j.side*.09,j.side*.042);
      poseArm(j);
    }
  }
  const soles=standing.getObjectByName('Boot contact');
  let setDown=-Infinity,fromSide=0;
  // His own movement while the bait soaks, now and at any moment of a throw.
  const ready=readyPose(),recalled=readyPose();
  let soaked=0,soaking=8,thrown=false;
  const readyAt=t=>castReady(soaked+t,soaking,readiness(soaked+t,t),recalled);
  // Time into the throw when its haul began. The rest of the follow-through
  // plays on under the first pull, a little faster.
  let threw=Infinity,slide=0;
  const brought=haulStance(),toBoat=new T.Matrix4(),rest=new T.Quaternion();
  const heading=new T.Quaternion(),wrist=v3(),roll=new T.Quaternion(),forward=v3(0,0,-1);
  // Set the hips, back and head for the haul, over the stance beneath it.
  function haulBody(u,amount,side,trip,b){
    let aim=-side*1.46;
    if(trip.landing){
      const x=trip.landing.x-b.x,z=trip.landing.z-b.z,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
      aim=Math.atan2(-(x*c+z*s),-(z*c-x*s+1.861));
    }
    if(amount===1||u<1)brought.solve(u,side,aim,decks[hullOf(boat)]);
    heading.setFromAxisAngle(up,-person.rotation.y);
    const {hip,drop}=brought;
    wrist.copy(hip).applyQuaternion(heading);wrist.y=0;
    jacket.position.x=mix(jacket.position.x,wrist.x,amount);
    jacket.position.z=mix(jacket.position.z,wrist.z,amount);
    jacket.position.y=mix(jacket.position.y,belt-Math.min(fullDrop,drop),amount);
    knees.morphTargetInfluences[0]=(belt-jacket.position.y)/fullDrop;
    knees.morphTargetInfluences[1]=jacket.position.z*amount;
    knees.morphTargetInfluences[2]=jacket.position.x*amount;
    jacket.quaternion.slerp(rest.multiplyQuaternions(heading,brought.torso),amount);
    // Turn only as far as a neck does.
    rest.copy(brought.torso).invert().multiply(brought.look);
    angles.setFromQuaternion(rest,'YXZ');
    angles.set(clamp(angles.x,-.8,.55),clamp(angles.y,-.95,.95),clamp(angles.z,-.3,.3),'YXZ');
    head.quaternion.slerp(rest.setFromEuler(angles),amount);
    person.updateMatrix();jacket.updateMatrix();
    toBoat.multiplyMatrices(person.matrix,jacket.matrix);inverse.copy(toBoat).invert();
  }
  function haulHand(j,main,amount,lifting){
    wrist.copy(main?brought.main:brought.free).applyMatrix4(inverse);
    shoulder.set(j.side*.185,.512,0);
    // Each hand draws the line past his own side, not into his shirt. A
    // broad shirt takes the hand further out and higher. Once the net is up
    // the hand that holds it may cross in front of him.
    const broad=person.userData.outfit==='earl',close=1-T.MathUtils.smoothstep(-wrist.z,broad?.38:.3,broad?.66:.5);
    const beside=(broad?.36:.2)*close*(main?1-lifting:1),over=j.side*wrist.x-beside;
    wrist.x=j.side*(beside+.5*(over+Math.sqrt(over*over+.004)));
    if(broad){
      const low=wrist.y+.08*close-.36;
      wrist.y=.36+.5*(low+Math.sqrt(low*low+.004));
      const {x,y}=wrist,u=Math.abs(x)/.36;
      if(u<1){
        const near=.07+bellyDepth(y,u)*bellyEdge(y),gap=-wrist.z-near;
        wrist.z=-near-.5*(gap+Math.sqrt(gap*gap+.006));
      }
    }
    wrist.sub(shoulder).clampLength(.16,.597).add(shoulder);
    j.knuckle.position.lerp(wrist,amount);
    bendArm(j,amount,broad?1:.6);
    delta.subVectors(j.knuckle.position,j.elbow).normalize();
    rest.setFromUnitVectors(forward,delta).multiply(roll.setFromAxisAngle(forward,j.side*.5));
    j.knuckle.quaternion.slerp(rest,amount);
  }
  function pose(trip,time,side,b,victory=0,calm=false){
    const cue=person.userData.castCue;
    if(cue){cue.active=false;cue.blend=0}
    ready.amount=0;
    knees.morphTargetInfluences[1]=knees.morphTargetInfluences[2]=0;
    soles.visible=trip.active;
    if(!trip.active)setDown=-Infinity;
    gear.visible=coil.visible=trip.active;
    signal.visible=b.disabled&&!b.boarded&&!b.wreck&&b.flareAge<2;
    seated.visible=!trip.active&&!trip.angling&&!b.disabled&&trip.ride==='forward';
    standing.visible=!seated.visible;
    standing.scale.z=trip.active||trip.angling?1:.82;
    if(lamp.visible)lamp.material.emissiveIntensity=lighting.night.value?.69:.04;
    if(trip.angling){workRod(trip.angling,b);return}
    if(!trip.active){
      knees.morphTargetInfluences[0]=seated.visible?0:b.crewMotion?.knees||0;
      ride(time,b,seated.visible,victory);return;
    }
    person.position.set(0,.635,-1.861);
    const t=trip.elapsed;
    const hauling=trip.phase==='hauling',u=hauling?clamp(t/HAUL):0;
    if(trip.phase==='net')threw=t;else if(!hauling)threw=Infinity;
    const followed=t*(1+.4*clamp(2*t));
    const castNet=trip.phase==='net'||hauling&&threw+followed<1.8,ct=hauling?threw+followed:t;
    const flying=castNet||trip.phase==='bait';
    const setting=trip.phase==='idle'&&!trip.borrowed&&time-trip.plantedAt<.91;
    const idle=!setting&&trip.phase==='idle';
    const pole=idle?trip.approach(b):null;
    const dropped=pole?.dropped??null;
    const holding=idle&&dropped===null&&time-setDown>.5;
    const cheer=holding?Math.pow(.5+.5*Math.cos(time*1.88),4):0;
    fingers.visible=holding;
    fingers.scale.x=side;
    if(!holding)can.position.fromArray(fitted(boat).cup);
    // Cock the hips before the throw. The chest leads the arms and the
    // loaded hand follows through past the rail. Keep the sole contacts
    // fixed while the knees take up the forward weight transfer.
    // The clock runs on through the start of the throw, which fades it out.
    const baited=castNet?trip.target:pole,since=dropped??(castNet?baited?.dropped??null:null);
    if(since!==null&&!calm){
      if(!castNet||!thrown){soaked=Math.max(0,time-since-(castNet?ct:0));soaking=baited.wait||8}
      const at=castNet?ct:0;
      castReady(soaked+at,soaking,readiness(soaked+at,at,cue?.brace?.2:.5),ready);
    }
    thrown=castNet;
    const windup=dropped!==null?ease((time-dropped)*.85):castNet?1-ease(ct/.16):0;
    const stroke=flying?ease(ct/.21)*(1-ease((ct-.3)/.52)):0;
    const reach=setting?Math.sin(Math.PI*clamp((time-trip.plantedAt)/.91)):
      flying?ease(ct/.31)*(1-ease((ct-.31)/.51)):0;
    const toss=castNet?ease(ct/.114)*(1-ease((ct-.134)/.22)):0;
    const brace=castNet?ease(ct/.125)*(1-ease((ct-.225)/.225)):0;
    const squat=.034*windup+.027*stroke+.022*clamp(b.slam||0)-.6*ready.y;
    jacket.position.set(side*(.024*windup-.033*stroke),workingHeight(squat,b.crewMotion),.018*windup-.036*stroke);
    if(hauling){
      setDown=time+HAUL-t;
      fromSide=side;
    }else if(!idle||side!==fromSide)setDown=-Infinity;
    const pivot=hauling?ease((u-.615)/.303):1-ease((time-setDown)/.65);
    person.rotation.y=-side*1.152+(side<0?1.19:-.21)*pivot;
    if(side<0&&pivot){
      // Swing a port haul back towards the starboard basket with the
      // right boot planted. Rotate the hips before turning the shoulders.
      const yaw=person.rotation.y;
      person.position.x+=.184*(Math.cos(1.152)-Math.cos(yaw))+.04*(Math.sin(1.152)-Math.sin(yaw));
      person.position.z+=.04*(Math.cos(1.152)-Math.cos(yaw))-.184*(Math.sin(1.152)-Math.sin(yaw));
    }
    jacket.rotation.set(-.088-.15*reach-.026*Math.sin(time*1.51),
      -side*(.307-.44*windup+.47*stroke),side*(.049*windup-.066*stroke)-.21*(b.roll||0),'YXZ');
    jacket.rotation.y+=(side<0?1.06:-.41)*pivot;
    const watch=castNet?ease((ct-.32)/.62):hauling?1:0;
    // The eyes follow the leadline down, then find the basket a little
    // before his hand. Lift the gaze again when he turns back to the pole.
    head.rotation.set(.08-.23*watch-.19*windup-.24*pivot-.11*cheer,
      .42*side*(stroke-windup)+.45*side*cheer+.114*Math.sin(time*1.9)+.25*side*pivot,
      -.17*side*cheer-.057*side*stroke);
    if(ready.amount){
      // Seen from the deck he faces the bait, so his lean is across the rig.
      const {x,z,swing}=ready;
      jacket.position.x-=side*.5*(x+.4*z);jacket.position.z-=.42*z;
      jacket.rotation.x+=.9*ready.pitch;jacket.rotation.y-=side*1.1*ready.yaw;jacket.rotation.z-=side*1.2*ready.roll;
      const {bait}=baited,dx=bait.x-b.x,dz=bait.z-b.z,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
      const to=Math.atan2(-dx*c-dz*s,dx*s-dz*c-1.86)-person.rotation.y-jacket.rotation.y;
      head.rotation.y=mix(head.rotation.y-side*ready.turn,clamp(wrap(to),-.8,.8),ready.gaze);
      head.rotation.x+=ready.nod-.16*ready.gaze+.05*swing;
    }
    // Take up the line, and straighten from the basket once it is down.
    const aboard=hauling?ease(t/.27):pivot;
    if(aboard)haulBody(hauling?u:1,aboard,side,trip,b);
    braceAtBow(b.crewMotion);
    // Fitted crew follow the player's actual timing. Pass
    // the pose before facial animation so a repeated draw is idempotent.
    if(cue){
      cue.active=true;cue.side=side;
      cue.phase=dropped!==null?'soak':castNet?'net':trip.phase;
      cue.elapsed=dropped===null?castNet?ct:t:Math.max(0,time-dropped);
      cue.wait=pole?.wait||0;
      cue.pitch=head.rotation.x;cue.yaw=head.rotation.y;cue.roll=head.rotation.z;
      cue.ready=ready;cue.readyAt=calm?null:readyAt;
      cue.brace?.(b,castNet?trip.landing:baited?.bait,castNet?trip.castRadius:trip.radius);
    }
    for(const j of joints){
      const s=j.side;
      const cast=s===side?reach:reach*.58;
      const lag=s===side?1:.55;
      j.elbow.set(s*(.248+.049*cast+.038*windup),.219+.144*cast,-.141-.166*cast+.091*windup*lag);
      j.knuckle.position.set(s*(.132+.063*cast)+side*.048*windup,
        .25+.185*cast-.048*windup,-.39-.21*cast+.103*windup*lag);
      // A tracked wrist brings its own movement.
      if(ready.amount&&(s===side||!cue)){
        const o=s===side?ready.high:ready.low;
        j.knuckle.position.x-=1.2*side*o.x;j.knuckle.position.y+=1.2*o.y;j.knuckle.position.z-=1.2*o.z;
        j.elbow.y+=.6*o.y;j.elbow.z-=.6*o.z;
      }
      j.knuckle.rotation.set(-.13+.37*cast,-s*(.21+.24*windup),s*(.17+.42*cast));
      if(s===side){
        j.knuckle.position.y+=.155*toss;
        j.knuckle.rotation.x+=.27*toss;
        if(toss)bendArm(j,toss);
      }else{
        // Pull the coil in before release.
        j.knuckle.position.x-=s*.14*brace;
        j.knuckle.position.z+=.196*brace;
        j.knuckle.position.y-=.118*brace;
        j.elbow.z+=.126*brace;
        if(cue?.blend!==1&&cue?.guide&&(cue.phase==='soak'||cue.phase==='net')){
          const weight=cue.guide(j.knuckle.position);
          if(weight)bendArm(j,Math.min(1,2*weight));
        }
      }
      if(aboard)haulHand(j,s===side,aboard,hauling?T.MathUtils.smoothstep(u,.47,.62):1);
      if(hauling&&s===side&&brought.gripping)slide=wrist.copy(j.knuckle.position).applyMatrix4(toBoat).distanceTo(brought.near);
      if(cue?.blend)cue.grip(j);
      if(setting){
        j.elbow.y+=.18*reach;
        j.knuckle.position.y+=(s===side?.24:.04)*reach;
      }
      j.grip.visible=!(holding && s===side);
      if(!j.grip.visible){
        // A small toast between sets. Never hold the can and net together.
        // After a haul the hand comes up from the basket for it.
        const raised=ease((time-setDown-.5)/.4);
        j.elbow.lerp(wrist.set(s*(.28+.055*cheer),.243+.17*cheer,-.104),raised);
        j.knuckle.position.lerp(wrist.set(s*(.238+.086*cheer),.365+.264*cheer,-.396+.04*cheer),raised);
        j.knuckle.getWorldPosition(can.position);
        gear.worldToLocal(can.position);
        // Keep the wrist inside the molded palm while the can stays upright.
        can.position.x+=side*.071;
        can.position.y+=.026;
        can.rotation.y=side*1.37;
      }
      poseArm(j);
      if(s===side)j.knuckle.localToWorld(hand.set(0,0,-.021));
      else {
        coil.position.set(0,-.01,-.008).applyQuaternion(j.knuckle.quaternion).add(j.knuckle.position);
        coil.rotation.set(0,0,s*.066*Math.sin(time*2.2));
        coil.scale.setScalar(1);
        // The turns are pinched in the fist, so they tip with a working hand.
        // They hang again while it guides the net down to the basket.
        if(aboard)coil.quaternion.slerp(j.knuckle.quaternion,(.6-.42*(hauling?T.MathUtils.smoothstep(u,.5,.78):1))*aboard);
      }
    }
    if(cue?.blend)cue.balance.placeCoil(coil,cue.blend);
    pose.slide=hauling?slide:0;
    return hand;
  }
  pose.prepare=stage=>{stage(standing);stage(gear)};
  return pose;
}

// All 80 markers share three draws, even when the owner is a mile away.
// Teal bands mark another crew's poles. The white tip catches a spotlight.
function poleField(scene,waterContact){
  const make=(y,h,r,material)=>{
    const geo=new T.CylinderGeometry(r*.85,r,h,9).translate(0,y+h/2,0);
    const post=new T.InstancedMesh(geo,material,80);
    post.frustumCulled=false;post.userData.urgent=.5;scene.add(post);return post;
  };
  const shaft=make(-.55,2.68,.036,finish(0xffffff,.45,.14));
  shaft.name='Bait poles';
  const tape=make(1.76,.24,.039,finish(0xfff8dc,.27,.2,{emissive:0xffe0a4}));
  const cap=make(2.025,.16,.038,finish(0xffffff,.4,0,{emissive:0x163331,emissiveIntensity:.44}));
  tape.instanceMatrix=cap.instanceMatrix=shaft.instanceMatrix;
  const pose=new T.Object3D(),dyed=new T.Color();
  function update(trip,b,time){
    let n=0;
    function draw(poles,set,guest){
      for(const p of poles){
        if(Math.hypot(p.x-b.x,p.z-b.z)>310)continue;
        const delay=set.picked?(set.picked===p.number?0:-10):(p.number-1)*.13;
        const u=clamp((time-set.plantedAt-delay-.58)/.49);
        if(u===0&&set.picked===p.number)continue;
        const sink=1-ease(u);
        pose.position.set(p.x,-sink*2.19+.059*Math.sin(6.28*u),p.z);
        pose.rotation.set(.018*Math.sin(p.z),0,.031*Math.cos(p.x)+sink*.42);
        pose.updateMatrix();
        if(u===1)waterContact?.(p.x,p.z,.036,.35);
        shaft.setMatrixAt(n,pose.matrix);
        shaft.setColorAt(n,dyed.set(guest?0x16bcab:0xffb526));
        cap.setColorAt(n,dyed.set(p.glow?0x30ffca:p.dropped!==null?0xff7635:0x141f2c).multiplyScalar(p.glow?3:1));
        n++;
      }
    }
    draw(trip.contest?.poles??trip.own,trip.contest??trip,false);
    if(trip.lines)for(const line of trip.lines.live.values())draw(line.poles,line,true);
    tape.material.emissiveIntensity=lighting.night.value?.62:.04;
    for(const m of [shaft,tape,cap]){m.count=n;m.visible=n>0}
    uploadRange(shaft.instanceMatrix,n);
    uploadRange(shaft.instanceColor,n);
    uploadRange(cap.instanceColor,n);
  }
  update.prepare=stage=>{
    // Three allocates instance colors on the first write. Match the
    // planted layout without changing the visible count or a live pole.
    for(const post of [shaft,cap])if(!post.instanceColor)post.setColorAt(0,dyed);
    stage(shaft);stage(tape);stage(cap);
  };
  return update;
}

export function makeFishing(scene,boat,replicate,waterContact){
  if(replicate)replicate(boat);
  else bowGear(boat);
  const pose=bindAngler(boat),actor=boat.getObjectByName('Angler');
  let net=replicate?null:castNet(scene,boat,true);
  const markers=replicate?null:poleField(scene,waterContact);
  const staff=new T.Group();scene.add(staff);staff.name='Setting a pole';
  rod(staff,finish(0xffb324),[0,-1.34,0],[0,1.41,0],.034,.031);
  rod(staff,finish(0xfff8df),[0,1.16,0],[0,1.34,0],.035);
  // Warm one local bait cake with the net. Fleet boats still make it lazily.
  let patty=replicate?null:mealCake(scene);
  if(patty)patty.visible=false;
  const center=v3(),start=v3(),landing=v3();
  const splash=new T.Vector4(0,0,-1,0),toss={time:0,net:0,side:1,x:0,z:0,y:0,slopeX:0,slopeZ:0,haul:false,slide:0};
  let was='idle',side=1,hit=false;
  function update(trip,time,dt,b,seaTime=time,draining,victory=0,calm=false){
    splash.z-=dt;net?.settle(dt);
    markers?.(trip,b,time);
    staff.visible=false;
    if(patty)patty.visible=false;
    const phase=trip.phase,t=phase==='bait'?Math.min(TOSS,trip.elapsed):phase==='hauling'?Math.min(HAUL,trip.elapsed):trip.elapsed;
    if(phase!=='idle')side=trip.side;
    if(phase==='idle' && trip.active){
      const p=trip.target||trip.approach(b);
      side=Math.sign((p.bait.x-b.x)*Math.cos(b.yaw)+(p.bait.z-b.z)*Math.sin(b.yaw))||1;
    }
    const cue=actor.userData.castCue;
    // A taller rail needs the gathered web swung higher to clear it.
    if(cue?.balance)cue.balance.loft=fitted(boat).loft;
    const hand=pose(trip,time,side,b,victory,calm);
    if(cue&&!cue.blend)cue.rest?.();
    const age=time-trip.plantedAt;
    if(trip.active&&!trip.borrowed&&!trip.contest&&phase==='idle'&&age>=0&&age<.91){
      const p=trip.poles[(trip.picked||1)-1];
      if(p&&Math.hypot(b.x-p.x,b.z-p.z)<11){
        const u=ease((age-.34)/.57);
        staff.visible=true;staff.position.copy(hand);
        staff.position.lerp(landing.set(p.x,1,p.z),u);
        staff.position.y+=2.8*u*(1-u);
        staff.rotation.set(.15*(1-u),-b.yaw,-side*(1.07-.89*ease(age/.55))*(1-u),'YXZ');
      }
    }
    if(!trip.active || phase==='idle'){
      if(!trip.active&&!trip.angling)splash.z=-1;
      // A title cut skips the haul. Start with a gathered lead line
      // instead of pulling a full disc across the cooler for a frame.
      if(draining&&was!=='draining')net(null);
      was=draining?'draining':'idle';
      if(draining){
        // Reuse the cast mesh, weights and the pouch as the lead line
        // empties over the deck. All net coordinates are in world space.
        const {horn,rim,left}=draining;
        net(horn,rim,.133,1.05,.025,1.9+.13*Math.sin(time*5),dt,-10,5,null,1,left,time);
      }else if(hand && trip.approach(b).dropped!==null){
        center.copy(hand);center.y-=.64;
        net??=castNet(scene,boat);
        net(hand,center,.132,.64,0,0,dt);
      }else net?.(null);
      return;
    }
    const p=phase==='bait'?trip.target.bait:trip.landing;
    const radius=trip.castRadius*trip.spread;
    const d=(b.bed?.gap??trip.weather?.distance??trip.clearance)(p.x,p.z);
    const surface=surfaceAt(p.x,p.z,seaTime,d,trip.weather?.sea,trip.depthAt);
    landing.set(p.x,surface,p.z);
    const depthHere=phase==='bait'?1:clamp(trip.depthAt?.(p.x,p.z)??trip.flow?.depth??1.8,.25,3.4);
    if(was!==phase){
      if(phase!=='hauling')start.copy(hand);
      was=phase;hit=false;
    }
    if(!hit && phase!=='hauling' && t>=waterTouch(phase)){
      // The leads draw their own splash. A negative width keeps the sound
      // and leaves out the plain ring.
      splash.set(p.x,p.z,1.32,phase==='bait'?.11:-radius);
      hit=true;
    }
    if(phase==='bait'){
      const u=clamp(t/TOSS);
      patty??=mealCake(scene);
      patty.visible=true;
      patty.position.lerpVectors(start,landing,u);
      patty.position.y+=3.33*u*(1-u);patty.rotation.z=t*7;
      net?.(null);
    }else{
      net??=castNet(scene,boat);
      const hauling=phase==='hauling',waves=trip.weather?.sea;
      // The net is a free body from the hands to the bed, and lands at the
      // original impact time so the timing meter stays aligned. Only the line
      // brings it back.
      const held=!hauling&&t<SWING,depth=clamp((t-FLIGHT)/trip.sink);
      // Lift the hem with the swing, and further for a tall rail.
      const tuck=(.21+1.5*(fitted(boat).loft?.flight||0))*ease(t/SWING);
      if(held)center.copy(hand).y-=.64-tuck;
      else center.copy(landing);
      toss.time=t;toss.net=trip.castRadius;toss.side=side;toss.x=p.x;toss.z=p.z;
      toss.haul=hauling;toss.slide=pose.slide;toss.y=surface;
      toss.slopeX=surfaceAt(p.x+1,p.z,seaTime,d,waves,trip.depthAt)-surface;
      toss.slopeZ=surfaceAt(p.x,p.z+1,seaTime,d,waves,trip.depthAt)-surface;
      net(hand,center,held?.132:radius,.64-tuck,held?.23*(1-trip.spread)+.25:0,0,dt,
        held?-10:depthHere*depth,depthHere,trip.sweep,trip.sink,hauling&&!replicate?trip.pending:0,t,toss);
    }
  }
  return {update,splash,prepare(stage,first){
    pose.prepare(stage);markers?.prepare(stage);
    if(net)stage(net.spray);
    net?.prepare(stage,first);
  }};
}
