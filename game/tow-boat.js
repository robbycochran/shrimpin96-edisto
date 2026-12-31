import {at,shape,skiffSkin,hullPrint} from './skiff.js';
import {skiffPaint,cleanPaint,workMotor,gauges,deckHardware,waterline,polished,lacquered} from './workboat.js';
import * as T from 'three';
import {batch,box,finish,mesh,paint,pipe,rod,surface} from './shapes.js';
import {towCrew,skiffWheel,wheelPoint} from './crew/tow-crew.js';
import {randomSeed} from './math.js';
import {lighting} from './sky.js';
import {fitted} from './boats.js';
import {allRoundLight,comboBowLight,showLamps} from './whaler-fittings.js';

function sign(){
  const name=paint(1024,168,(c,w,h)=>{
    c.translate(46,118);c.transform(1,-.027,-.17,1,0,0);
    c.lineJoin='round';c.textAlign='center';
    c.font='italic 1000 119px Impact, Arial Black, sans-serif';
    for(const [dy,r,color] of [[12,23,'#135563'],[6,19,'#fff3c7'],[1,12,'#142233'],[0,1,'#ffd44e']]){
      c.strokeStyle=c.fillStyle=color;c.lineWidth=r;
      c.strokeText('MISS BEHAVIN’',463,dy,913);
      c.fillText('MISS BEHAVIN’',463,dy,913);
    }
  });
  return finish(0xffffff,.41,0,{map:name,alphaTest:.39,emissiveMap:name,emissive:0x545450});
}

// A wide, shallow work skiff with its own console, bench, fenders and tow bit.
export function buildTowboat(scene,side){
  const boat=new T.Group();boat.name='Miss Behavin’';scene.add(boat);
  const roll=randomSeed(1709);
  const wear=paint(512,128,(c,w,h)=>{
    c.fillStyle='#f6f5eb';c.fillRect(0,0,w,h);
    for(let i=0;i<4100;i++){
      c.fillStyle=roll()>.33?'#3226141c':'#ffffffb3';
      c.fillRect(roll()*w,roll()*h,1+roll()**4*17,.25+roll());
    }
  });
  const double={side:T.DoubleSide,map:wear,bumpMap:wear,bumpScale:.019};
  const cream=finish(0xfff6de,.46,.04,double),teal=polished(finish(0x1f9390,.26,.15,double));
  const stripe=finish(0xf04b32,.41,.09,double);
  const navy=finish(0x102030,.43,.23);
  const rope=finish(0xc4a775,.88),chrome=polished(finish(0xcddce5,.19,.76));
  const vinyl=finish(0xf4e6c0,.72,.03,{map:wear});
  const letter=sign();
  const black=lacquered(finish(0x0d1723,.21,.44));
  const kit={steel:chrome,rubber:navy,black,trim:stripe,white:cream};
  skiffSkin(boat,waterline(teal),cream,1.992);
  skiffPaint(boat,teal);
  const duty=paint(512,136,c=>{
    c.fillStyle='#fbe7ac';c.textAlign='center';
    c.font='900 68px Arial';c.fillText('MARINE ASSIST',256,62,495);
    c.font='bold 54px Georgia';c.fillText('EDISTO  •  SC',256,125,477);
  });
  const assist=finish(0xffffff,.45,0,{map:duty,alphaTest:.35});
  for(const s of [-1,1]){
    const top=shape.map(p=>at(p,s));
    pipe(boat,navy,top,.029,28);
    pipe(boat,cream,shape.map(p=>at(p,s,.052)),.018,27);
    pipe(boat,stripe,shape.map(p=>at(p,s,.45)),.025,26);
    pipe(boat,navy,shape.map(p=>at(p,s,.498)),.013,27);
    hullPrint(boat,letter,s,-1.161,1.208,.088,.338);
    hullPrint(boat,assist,s,1.804,2.73,.126,.224);
    deckHardware(boat,kit,s);
    pipe(boat,chrome,[[s*.985,.772,-2.47],[s*.905,.941,-2.74],[s*.64,.976,-3],[s*.37,.913,-3.146]],.015,13,false,6);
    pipe(boat,chrome,[[s*.978,.771,-2.48],[s*.995,.96,-2.236],[s*1.047,.963,-1.36],[s*1.054,.711,-1.21]],.018,17);
    for(const z of [1.59,-1.29]){
      const x=s*(z>0?1.18:1.203);
      pipe(boat,rope,[[s*.98,.63,z],[s*1.09,.758,z],[x,.693,z],[x,.495,z]],.011,9);
      rod(boat,navy,[x,.188,z],[x,.62,z],.046);
      rod(boat,vinyl,[x,.235,z],[x,.577,z],.086,.086,12);
      for(const t of [-1,1]){
        const y=.406+t*.171;
        rod(boat,cream,[x,y,z],[x,y+t*.047,z],.087,.042,12);
        rod(boat,teal,[x,y,z],[x,y-t*.025,z],.09,.09,12);
      }
      for(let i=0;i<7;i++){
        const a=s*(i-3)*.47;
        rod(boat,cream,[x+s*.083*Math.cos(a),.282,z+.083*Math.sin(a)],
          [x+s*.083*Math.cos(a),.525,z+.083*Math.sin(a)],.005,.005,4);
      }
    }
    // Console hatch, louvers and rod sockets behind the bench.
    box(boat,vinyl,.421*s,.795,-.114,.046,.574,.389,.021);
    box(boat,chrome,.452*s,.953,-.115,.018,.061,.136);
    for(let i=0;i<5;i++)box(boat,navy,.45*s,.61+i*.033,-.114,.013,.013,.252);
    rod(boat,navy,[s*.54,.513,2.281],[s*.54,.91,2.281],.053,.044);
    rod(boat,chrome,[s*.54,.91,2.281],[s*.54,.921,2.281],.053);
  }
  for(const edge of [shape[0],shape.at(-1)]){
    for(const [m,r,h] of [[navy,.029,0],[cream,.018,.052],[stripe,.025,.45],[navy,.013,.498]])
      rod(boat,m,at(edge,-1,h),at(edge,1,h),r);
  }
  // Wrap an anchor locker around the shallow bow and fairlead.
  box(boat,cream,0,.642,-2.842,1.13,.327,.275,.057);
  box(boat,navy,0,.679,-2.702,.567,.169,.023,.011);
  box(boat,cream,0,.68,-2.688,.537,.149,.017,.008);
  rod(boat,chrome,[0,.719,-2.681],[0,.719,-2.663],.027);
  rod(boat,chrome,[0,.852,-3.139],[0,.962,-3.139],.036,.023);
  rod(boat,chrome,[-.097,.959,-3.139],[.097,.959,-3.139],.018);
  box(boat,cream,0,.5,2.729,1.976,.424,.275,.05);
  box(boat,navy,0,.475,-2.194,.855,.013,.451,.006);
  box(boat,vinyl,0,.491,-2.194,.846,.037,.445,.013);
  for(let i=0;i<8;i++){
    const loop=mesh(boat,new T.TorusGeometry(.16+(i%3)*.018,.012,6,26),rope,
      -.261*side+.026*Math.sin(i*1.76),.52+i*.006,-2.184+.023*Math.cos(i*1.28));
    loop.rotation.x=Math.PI*.5+.041*Math.sin(i);
  }
  pipe(boat,rope,[[-.141*side,.566,-2.168],[-.255*side,.551,-1.99],[-.341*side,.49,-1.907],[-.227*side,.483,-1.84]],.013,10);
  // Simple helm with an angled windscreen and five-spoke wheel.
  box(boat,cream,0,.782,-.051,.821,.96,.617,.076);
  box(boat,teal,0,1.238,-.052,.813,.127,.648,.046);
  box(boat,navy,0,1.314,.136,.548,.147,.184,.031);
  gauges(boat,0,1.318,.232,.475);
  rod(boat,chrome,[.327,1.252,.158],[.33,1.421,.203],.014,.016);
  rod(boat,navy,[.295,1.415,.203],[.371,1.415,.203],.026);
  const glass=polished(finish(0x5aafb7,.14,.3,{transparent:true,opacity:.32,depthWrite:false}));
  box(boat,glass,0,1.461,-.257,.818,.444,.022).rotation.x=.199;
  pipe(boat,chrome,[[-.409,1.22,-.311],[-.42,1.678,-.212],[-.314,1.721,-.211],
    [.314,1.721,-.211],[.42,1.678,-.212],[.409,1.22,-.311]],.016);
  const {x,y,z,radius,tilt}=skiffWheel;
  mesh(boat,new T.TorusGeometry(radius,.014,7,32),chrome,x,y,z).rotation.x=tilt;
  for(let i=0;i<5;i++)rod(boat,chrome,[x,y,z-.016],wheelPoint(i*Math.PI*.4),.008);
  const life=mesh(boat,new T.TorusGeometry(.241,.06,10,35),stripe,0,.915,-.387);
  for(let i=0;i<4;i++){
    const t=mesh(boat,new T.TorusGeometry(.241,.063,10,7,.265),cream,...life.position.toArray());
    t.rotateZ(i*Math.PI*.5-.12);
  }
  // Coolers double as seats. Leave room on the after bench for the driver.
  box(boat,cream,0,.513,1.992,1.74,.437,.523,.05);
  box(boat,teal,0,.716,1.992,1.75,.056,.535,.024);
  box(boat,vinyl,0,.773,1.992,1.78,.116,.546,.05);
  box(boat,vinyl,0,1.055,2.247,1.77,.315,.111,.053);
  for(const s of [-1,1])rod(boat,chrome,[s*.739,.461,2.27],[s*.739,1.068,2.27],.022);
  for(const s of [-1,1]){
    pipe(boat,chrome,[[s*.801,.624,1.83],[s*.905,.812,1.816],[s*.913,.84,2.116],[s*.79,.862,2.187]],.016,12,false,6);
    pipe(boat,teal,[[s*.881,.773,1.885],[s*.814,.773,1.72],[s*.48,.773,1.719],[0,.773,1.719]],.006,11,false,4);
    rod(boat,navy,[s*.8,.39,2.843],[s*.8,.39,2.912],.044,.041);
    rod(boat,chrome,[s*.79,.527,2.873],[s*.79,.527,2.911],.042);
    mesh(boat,new T.TorusGeometry(.047,.009,5,15),chrome,s*.79,.527,2.946).rotation.y=1.57;
  }
  workMotor(boat,0,150,kit);
  // High tow post, braced legs and a line reel aft of the bench.
  for(const s of [-1,1]){
    const x=.102+s*.361;
    rod(boat,chrome,[x,.572,2.392],[.102,1.153,2.532],.022,.019);
    rod(boat,chrome,[x,.531,2.392],[x,.578,2.392],.045);
    rod(boat,navy,[.594+s*.145,.887,2.423],[.594+s*.174,.887,2.423],.172,.172,16);
  }
  rod(boat,rope,[.449,.887,2.423],[.739,.887,2.423],.128,.128,16);
  for(let i=0;i<12;i++)rod(boat,vinyl,[.451+i*.024,.887,2.423],[.46+i*.024,.887,2.423],.131,.131,12);
  pipe(boat,rope,[[.499,1.01,2.43],[.259,1.108,2.521],[.112,1.174,2.576],[.077,1.188,2.522],[.145,1.213,2.51]],.011,15,false,5);
  for(let i=0;i<5;i++)mesh(boat,new T.TorusGeometry(.039,.009,5,14),rope,.102,1.19+i*.017,2.532).rotation.x=1.57;
  rod(boat,chrome,[.102,.68,2.532],[.102,1.32,2.532],.032);
  rod(boat,chrome,[-.051,1.311,2.532],[.255,1.311,2.532],.034);
  rod(boat,chrome,[.936,.672,2.53],[.936,2.37,2.53],.014,.008);
  const beacon=finish(0xffc45b,.32,0,{emissive:0xff8522});
  rod(boat,navy,[.936,2.314,2.53],[.936,2.36,2.53],.077);
  rod(boat,beacon,[.936,2.361,2.53],[.936,2.45,2.53],.066,.06);
  surface(boat,stripe,[[[.936,1.921,2.53],[.861,2.011,2.933],[1.028,2.08,3.15]],
    [[.936,2.25,2.53],[.878,2.22,2.94],[1.03,2.114,3.15]]]);
  const lamps=[...comboBowLight(boat,kit,[0,.943,-3.262],{style:'dome'}),...allRoundLight(boat,kit,[-.936,.672,2.53],{height:1.75})];
  for(const part of boat.children)if(part.material===teal)cleanPaint(part);
  batch(boat,{palette:true});
  showLamps(boat,lamps);
  const wheel=towCrew(boat,true,side),bow=towCrew(boat,false,side);
  return {boat,update(t,speed){
    wheel(t,speed);bow(t,speed);
    beacon.emissiveIntensity=1+lighting.night.value+3.6*Math.max(0,Math.sin(t*7))**7;
  }};
}

// A line between actual attachment points on two independently pitching
// hulls. Reuse the cylinders as the line takes up slack.
export function towline(scene,alongside=false){
  const count=17;
  const line=new T.InstancedMesh(new T.CylinderGeometry(.021,.021,1,7),
    finish(0xf2ba57,.78,0,{emissive:0x462511}),count);
  line.visible=line.frustumCulled=false;line.name=alongside?'Rescue line':'Towline';scene.add(line);
  const a=new T.Vector3(),b=new T.Vector3(),p=new T.Vector3(),prev=new T.Vector3();
  const up=new T.Vector3(0,1,0),part=new T.Object3D();
  // Match the deck cleats of either hull in boats.js. Orient the line to the
  // nearest gunwale even when the helper backs in or lies broadside.
  function cleat(hull,other,point){
    hull.worldToLocal(other.getWorldPosition(point));
    const side=point.x<0?-1:1;
    const [x,y,z]=fitted(hull).cleats[point.z>.38?0:1];
    point.set(x*side,y,z);
    hull.localToWorld(point);
  }
  return (from,to,speed)=>{
    line.visible=!!from;
    if(!from)return;
    if(alongside){
      cleat(from,to,a);cleat(to,from,b);
    }else{
      from.localToWorld(a.set(.103,1.263,2.57));
      to.localToWorld(b.fromArray(fitted(to).eye));
    }
    prev.copy(a);
    for(let i=0;i<count;i++){
      const u=(i+1)/count;
      p.lerpVectors(a,b,u);p.y-=(.108+.44*Math.exp(-.95*speed))*Math.sin(u*Math.PI);
      part.position.lerpVectors(prev,p,.5);
      part.scale.y=prev.distanceTo(p)+.003;
      part.quaternion.setFromUnitVectors(up,prev.sub(p).normalize());
      part.updateMatrix();
      line.setMatrixAt(i,part.matrix);
      prev.copy(p);
    }
    line.instanceMatrix.needsUpdate=true;
  };
}
