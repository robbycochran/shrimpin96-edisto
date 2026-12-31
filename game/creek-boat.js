import * as T from 'three';
import {mesh,box,rod,pipe,finish,surface} from './shapes.js';
import {shape,at,skiffSkin} from './skiff.js';
import {skiffPaint,workMotor,deckHardware,waterline,gauges,polished,lacquered} from './workboat.js';
import {contour} from './crew/anatomy.js';
import {allRoundLight,comboBowLight} from './whaler-fittings.js';

// A slower, lighter boat to meet on the river. Keep its skipper in the
// same material batches as the deck fittings so it can run in a crowd.
function skipper(g,shirt,black,canvas,khaki,boots){
  const skin=finish(0xb47b59,.76);
  const loop=(m,path)=>contour(g,m,path,9);
  const round=(m,x,y,z,w,h,l)=>mesh(g,new T.SphereGeometry(1,10,8),m,x,y,z).scale.set(w,h,l);
  loop(shirt,[[0,1.09,.77,.162,.12],[0,1.196,.773,.183,.129],[0,1.347,.762,.173,.12],
    [0,1.541,.717,.215,.146],[0,1.645,.704,.207,.119],[0,1.706,.694,.098,.085]]);
  loop(skin,[[0,1.653,.695,.083],[0,1.77,.688,.063],[0,1.841,.661,.085]]);
  loop(shirt,[[0,1.674,.711,.108,.103],[0,1.726,.72,.105,.094]]);
  round(skin,0,1.858,.647,.095,.123,.108);
  round(skin,0,1.827,.542,.023,.023,.024);
  round(boots,0,1.875,.703,.099,.105,.081);
  round(canvas,0,1.951,.649,.109,.078,.121);
  round(canvas,0,1.918,.546,.108,.013,.129);
  rod(g,black,[-.091,1.867,.559],[.091,1.867,.559],.008,.008,6);
  for(const s of [-1,1]){
    round(skin,s*.089,1.84,.665,.02,.036,.019);
    round(black,s*.049,1.865,.55,.046,.027,.017);
    rod(g,black,[s*.087,1.876,.55],[s*.099,1.863,.675],.008,.007,5);
    const x=.169*s,z=.71+.088*s;
    loop(khaki,[[x,.333,z,.066,.081],[.166*s,.417,z,.077,.084],
      [.137*s,.682,z-.074,.07,.078],[.139*s,.832,z-.084,.084,.087],
      [.104*s,1.019,.823,.105,.132],[.082*s,1.162,.772,.103,.127]]);
    round(boots,x,.338,z-.049,.083,.055,.149);
    loop(shirt,[[s*.139,1.629,.7,.086],[s*.226,1.572,.693,.087],
      [s*.238,1.443,.627,.073],[s*.251,1.347,.566,.071],
      [s*.218,1.33,.47,.058],[s*.149,1.303,.357,.046]]);
    round(skin,s*.136,1.291,.334,.043,.04,.058);
  }
}
const colors=[
  [0x96c4c8,0x213956,0x697857],
  [0xc8ccbd,0x355e54,0x921e16],
  [0xe5e1cf,0x6f322b,0x394858]
];
// Returns its running lights, for showLamps().
export function creekBoat(g,index,dark,weather){
  const [gel,canvas,tee]=colors[index%colors.length];
  const outer=polished(waterline(finish(gel,.39,.06,{side:T.DoubleSide})));
  const white=finish(0xf4f1e5,.47,0,{side:T.DoubleSide});
  const black=lacquered(finish(0x1c242d,.27,.41)),steel=polished(finish(0xc5cfd7,.2,.78));
  const trim=finish(canvas,.7,0,{side:T.DoubleSide}),khaki=finish(0xbbab89,.83);
  const kit={white,black,steel,rubber:dark,trim};
  skiffSkin(g,outer,white,1.16);
  if(!weather)skiffPaint(g,outer);
  workMotor(g,0,115,kit);
  for(const s of [-1,1]){
    deckHardware(g,kit,s);
    const edge=shape.map(p=>at(p,s));
    pipe(g,dark,edge,.023,32,false,6);
    pipe(g,trim,shape.map(p=>at(p,s,.08)),.013,32,false,6);
    pipe(g,steel,[[-.006,.906,-3.212],[s*.373,1.09,-3.092],[s*.933,1.023,-2.44],
      [s*1.051,.982,-1.86],[s*1.091,.721,-1.594]],.015,20,false,6);
    rod(g,steel,[s*.885,.788,-2.54],[s*.908,1.034,-2.506],.013,.013,6);
    for(const z of [-.446,.829]){
      rod(g,steel,[s*.571,.302,z],[s*.546,2.24,z*.77],.025,.025,7);
      rod(g,steel,[s*.551,1.933,z*.846],[s*.541,2.278,z*.24],.019,.019,6);
    }
    // Angled holders let the rods clear the canvas and the flag.
    rod(g,steel,[s*.841,.421,2.059],[s*.991,.896,2.189],.036,.036);
    rod(g,dark,[s*.976,.826,2.17],[s*1.422,2.671,2.686],.013,.005,6);
    rod(g,khaki,[s*.983,.886,2.187],[s*1.046,1.173,2.282],.021,.015,6);
    rod(g,steel,[s*.947,1.028,2.236],[s*1.025,1.028,2.236],.052,.052,7);
    rod(g,steel,[s*.364,.315,1.12],[s*.364,.897,1.12],.031,.031,7);
    rod(g,steel,[s*.414,.842,1.17],[s*.414,1.094,1.288],.026,.026,7);
  }
  rod(g,dark,at(shape[0],1),at(shape[0],-1),.023);
  rod(g,trim,at(shape[0],1,.08),at(shape[0],-1,.08),.013);
  box(g,white,0,.743,-.033,.823,.91,.614,.067);
  box(g,khaki,0,.908,1.159,.94,.128,.42,.048);
  box(g,khaki,0,1.096,1.31,.929,.192,.109,.04);
  box(g,black,0,1.25,-.052,.731,.155,.48,.051);
  gauges(g,0,1.244,.19,.653);
  rod(g,steel,[0,1.097,.238],[0,1.22,.346],.04);
  mesh(g,new T.TorusGeometry(.152,.014,6,20),dark,0,1.215,.345).rotation.x=-.72;
  const glass=polished(finish(0x6099ac,.2,.24,{transparent:true,opacity:.43,depthWrite:false}));
  box(g,glass,0,1.513,-.248,.92,.775,.029).rotation.x=.245;
  for(const s of [-1,1])rod(g,steel,[.468*s,1.11,-.343],[.468*s,1.904,-.149],.014,.014,6);
  rod(g,steel,[-.467,1.9,-.149],[.467,1.9,-.149],.015);
  // The aft corners of this bimini pull down around the ribs.
  const panels=[];
  for(const z of [-.83,-.394,.13,.668,1.04]){
    const line=[-1,-.88,0,.88,1].map(u=>[u*.898,2.34-u*u*.098-(z-.11)**2*.037,z]);
    panels.push(line);
    if(z!==.13)pipe(g,steel,line,.021,9,false,6);
  }
  const shade=surface(g,trim,panels);
  for(const i of [0,4])pipe(g,trim,panels.map(p=>p[i]),.028,9,false,6);
  box(g,white,0,.498,2.134,.714,.419,.438,.038);
  const lid=box(g,trim,0,.721,2.134,.736,.081,.46,.028);
  weather?.(g,outer,shade,lid);
  skipper(g,finish(tee,.82),black,trim,khaki,dark);
  return [...comboBowLight(g,kit,[0,.937,-3.262],{style:'dome'}),...allRoundLight(g,kit,[0,2.33,.13],{height:.42})];
}
