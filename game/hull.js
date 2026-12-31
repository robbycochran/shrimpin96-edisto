import {clamp,mix} from './math.js';
import {boats,original} from './boats.js';

// Stern to stem. Longitudinal position, half-beam, sheer, chine half-width,
// chine height, keel height and half-width of the cockpit opening in metres.
// The beam and coaming trace the plan view on the 2022 specification sheet,
// the bottom its 16 degree deadrise and 13 inch draft. The bow stays broad
// until the last half metre. The final station is a line.
const sections190=[
  [2.84,1.1,.73,.93,-.048,-.315,.945], [2.76,1.166,.74,.96,-.047,-.32,.985],
  [2.38,1.18,.75,.985,-.046,-.33,1.005], [1.38,1.189,.766,1,-.037,-.345,1.008],
  [.36,1.192,.782,1,.002,-.355,1.002],[-.52,1.162,.805,.95,.063,-.36,.982],
  [-1.16,1.127,.841,.86,.142,-.35,.95],[-1.66,1.085,.885,.735,.21,-.31,.885],
  [-2.09,1.036,.936,.565,.28,-.215,.735],[-2.4,.982,.98,.405,.348,-.09,.5],
  [-2.52,.942,.996,.333,.38,-.015,.33],[-2.57,.924,1.001,.303,.394,.015,.17],
  [-2.59,.915,1.003,.29,.4,.03,0],[-2.78,.745,1.03,.17,.45,.18,0],
  [-2.92,.445,1.048,.075,.49,.33,0],[-2.985,.21,1.056,.028,.51,.44,0],
  [-3.01,0,1.059,0,.52,.52,0]
];

// The 1996 Montauk 17 keeps the 1976 mould, 16 ft 7 in by 6 ft 2 in on a
// 9 inch draft. The plan and the transom depth are scaled from Whaler's 1994
// drawing 15-0232-00, the bow from head-on and side photographs. Its sides are
// almost parallel and the bow is blunt in plan. Heights are above the
// waterline. Four more columns shape the cathedral bottom: the half-width and
// height of the runner's foot, then of the tunnel beside the centre hull.
// The outer edge of the runner is the chine, a long S from the stem aft.
const sections17=[
  [2.21,.835,.435,.79,.006,-.225,.7, .755,-.04,.56,-.082],
  [2.1,.85,.436,.798,.006,-.227,.735, .76,-.042,.56,-.082],
  [1.6,.885,.44,.812,.004,-.231,.765, .765,-.05,.56,-.08],
  [.8,.912,.452,.822,.002,-.234,.775, .762,-.062,.555,-.072],
  [0,.917,.471,.822,.006,-.236,.78, .74,-.076,.53,-.058],
  [-.6,.915,.493,.797,.026,-.236,.78, .69,-.086,.5,-.04],
  [-1.1,.902,.517,.752,.082,-.232,.775, .59,-.084,.445,-.01],
  [-1.5,.88,.541,.69,.158,-.216,.75, .515,-.062,.405,.026],
  [-1.9,.835,.569,.605,.238,-.166,.69, .46,-.006,.365,.076],
  [-2.22,.763,.594,.505,.293,-.09,0, .41,.09,.335,.146],
  [-2.42,.695,.608,.425,.318,-.015,0, .37,.18,.305,.212],
  [-2.5,.66,.614,.388,.326,.025,0, .34,.214,.28,.24],
  [-2.54,.638,.617,.368,.329,.05,0, .323,.23,.268,.253],
  [-2.66,.545,.627,.29,.337,.14,0, .257,.277,.213,.293],
  [-2.76,.395,.636,.188,.342,.245,0, .166,.312,.137,.32],
  [-2.82,.2,.641,.095,.345,.325,0, .076,.336,.063,.339],
  [-2.84,0,.643,0,.347,.347,0, 0,.347,0,.347]
];
// Carry the heights up to the shared deck level, where the crew stand.
const {sink}=boats['17'];
const floated=sections17.map(([z,w,y,c,h,k,opening,f,fh,t,th])=>
  [z,w,y+sink,c,h+sink,k+sink,opening,f,fh+sink,t,th+sink]);

// The 1996 Outrage 19, 19 ft 8 in by 8 ft 4 in on a 15 inch draft. A deep
// vee with 20 degrees at the transom, more freeboard than either Montauk
// and a chine that climbs to half the height of the stem.
const sections19=[
  [2.92,1.185,.8,.985,.022,-.335,1],[2.84,1.225,.806,1.008,.022,-.34,1.03],
  [2.4,1.238,.815,1.03,.022,-.355,1.05],[1.4,1.247,.832,1.045,.028,-.372,1.055],
  [.36,1.245,.852,1.035,.062,-.381,1.05],[-.52,1.217,.882,.985,.137,-.381,1.03],
  [-1.16,1.177,.925,.89,.232,-.362,.99],[-1.66,1.127,.972,.765,.33,-.315,.92],
  [-2.09,1.062,1.024,.595,.42,-.21,.76],[-2.4,.988,1.066,.432,.483,-.08,.5],
  [-2.52,.942,1.082,.357,.505,-.005,.33],[-2.57,.92,1.087,.324,.515,.03,.17],
  [-2.59,.91,1.089,.31,.519,.045,0],[-2.79,.738,1.115,.18,.555,.2,0],
  [-2.93,.442,1.133,.079,.58,.36,0],[-2.995,.206,1.141,.029,.592,.48,0],
  [-3.024,0,1.145,0,.598,.598,0]
];

// Mako 161 Flats, 1994. The maker lists 16 ft 9 in x 7 ft 3 in and a
// 6 inch draft. Set the keel in the crew frame and lift the chine so the
// running surface inboard of the flat rises 12 degrees at the transom.
// Estimated sections keep a broad fishing platform and very low sheer.
const keel161=boats['161'].sink-.1524;
const sections161=[
  [2.24,1.024,.611,.93,.270,keel161,.817],[2.08,1.044,.611,.942,.268,keel161,.83],
  [1.6,1.066,.611,.953,.264,keel161,.858],[.9,1.079,.611,.957,.262,keel161,.867],
  [.1,1.082,.612,.95,.262,.071,.871],[-.65,1.067,.614,.908,.266,.078,.855],
  [-1.12,1.02,.618,.834,.27,.096,.808],[-1.4,.974,.621,.771,.28,.118,.746],
  [-1.7,.9,.628,.68,.297,.15,.665],[-1.96,.81,.637,.579,.323,.191,.578],
  [-2.16,.724,.645,.49,.352,.232,.48],[-2.36,.61,.655,.386,.391,.296,.35],
  [-2.46,.541,.66,.327,.413,.332,.226],[-2.55,.468,.665,.263,.439,.375,0],
  [-2.67,.349,.672,.174,.48,.441,0],[-2.765,.216,.678,.09,.526,.508,0],
  [-2.82,.094,.681,.038,.567,.562,0],[-2.842,0,.682,0,.59,.59,0]
];

// Grady-White 1990 brochure pp. 18–19, outboard 204-C. 20 ft 4 in
// centreline, 8 ft beam, 7 ft 10 in transom and 14 in draft. Estimated
// smooth-sided vee, nearly parallel quarters and a long fine entry.
const sections204=[
  [2.92,1.171,.883,.984,.004,-.315,.975],[2.7,1.174,.891,.991,.005,-.324,.99],
  [1.86,1.183,.904,1,.008,-.344,1.005],[.75,1.1962,.924,1.01,.032,-.3556,1.023],
  [.19,1.192,.942,1,.071,-.3556,1.02],[-.5,1.167,.973,.967,.144,-.352,1],
  [-.9,1.139,.996,.91,.205,-.343,.975],[-1.4,1.086,1.029,.823,.266,-.32,.918],
  [-1.8,1.023,1.063,.716,.354,-.284,.843],[-2.1,.952,1.092,.607,.409,-.216,.744],
  [-2.36,.852,1.12,.491,.459,-.122,.605],[-2.55,.75,1.141,.391,.495,-.02,.45],
  [-2.7,.645,1.157,.301,.523,.081,.292],[-2.82,.536,1.17,.221,.548,.18,0],
  [-2.96,.379,1.184,.132,.57,.312,0],[-3.09,.191,1.196,.047,.592,.469,0],
  [-3.255,0,1.207,0,.62,.62,0]
];

// Monotone Hermite interpolation keeps each coordinate between its section
// endpoints even where the spacing contracts rapidly near the stem.
const tangent=(a,b)=>a*b>0?2*a*b/(a+b):0;
const smooth=t=>t*t*(3-2*t);
export const loft=sections=>sections.flatMap((row,i)=>{
  if(!i)return [row];
  const a=sections[i-1],b=sections[i-2]||a,c=sections[i+1]||row;
  return [.25,.5,.75,1].map(t=>row.map((v,j)=>{
    if(t===1)return v;
    const d=v-a[j];
    return mix(a[j],v,smooth(t))+t*(1-t)*((1-t)*tangent(a[j]-b[j],d)-t*tangent(d,c[j]-v));
  }));
});

export const moulds={
  '204c':{stations:loft(sections204),rake:.52,from:1.7,over:1.55,turn:.76,
    stern:{lean:.22,from:2.1,over:.82},
    vee:{shoulder:[-1.4,3.26],flat:[-2.55,1.15]}},
  '190':{stations:loft(sections190),rake:.408,from:1.66,over:1.35,turn:.9,
    // A vee bottom. The aft shoulder and chine flat each fade in from a
    // forward station over the given length.
    vee:{shoulder:[-1.63,3.09],flat:[-2.09,.71]}},
  '19':{stations:loft(sections19),rake:.43,from:1.6,over:1.42,turn:.9,
    // The transom leans aft from the keel up, fading into the sides.
    stern:{lean:.23,from:2.1,over:.82},
    vee:{shoulder:[-1.4,3.2],flat:[-2.4,.9]}},
  '161':{stations:loft(sections161),rake:.69,from:1.42,over:1.42,turn:.68,
    vee:{shoulder:[-1.7,2.95],flat:[-2.36,1.24]}},
  '17':{stations:loft(floated),rake:.72,from:1.35,over:1.49,turn:.7}
};
export const {stations}=moulds[original];
// Columns of the bottom that are moulded to an edge: both strakes of a vee,
// or the runner's foot and the spray lip of the 17.
export const bottomEdges=id=>moulds[id].vee?[1,2,3,4,5,6]:[2,3,5,6,7];

export function hullProfile([z,w,y,c,h,k,opening,runner,runnerY,tunnel,tunnelY],mould=moulds[original]){
  // Without a vee, the bottom is the three-point cathedral of the 17.
  const {vee}=mould,fade=([from,over])=>smooth(clamp((z-from)/over));
  const {stern}=mould,lean=stern?stern.lean*smooth(clamp((z-stern.from)/stern.over)):0;
  const rake=mould.rake*smooth(clamp((-z-mould.from)/mould.over))-lean;
  const point=(x,height)=>[x,height,z+rake*(y-.064-height)];
  // Rotate the trim's offset from athwartships to forward around the tip.
  // No offset may carry an edge through the centre plane.
  const f=smooth(clamp(w/mould.turn));
  const rim=(offset,dy)=>[w+offset*f,y+dy,z-offset*(1-f)];
  const lip=rim(0,.004), inlayTop=rim(.023,-.02),inlayBase=rim(.023,-.039);
  const top=rim(0,-.064);
  const t=vee?fade(vee.shoulder):0;
  const band=vee?fade(vee.flat):0;
  // The chine is a flat, a hand wide aft, that turns the spray down and out.
  const wide=.1*clamp(c/.95)*band;
  const upper=point(c,h+.039*band),lower=point(c-wide,h-.026*band);
  // Blend the molded aft shoulder into a continuous flare. A single skin
  // keeps normals continuous where this crease vanishes towards the bow.
  const fold=.29+.505*t;
  const side=(v,offset)=>point(mix(w,c,v)+offset*t,mix(top[1],upper[1],v));
  const a=side(fold-.036,.021),b=side(fold,.022),d=side(fold+.038,.001);
  const deckWidth=opening;
  const deck=[deckWidth,y+.045,z];
  const floor=Math.max(.308,h+.037);
  // The liner follows the same sloped station plane as the outside skin.
  // A vertical liner would exit through the raked bow below the gunwale.
  const outerWidth=mix(c,w,(floor-h)/(top[1]-h));
  const foot=point(clamp(outerWidth-.08,.2*deckWidth,.97*deckWidth),floor);
  // Paired reverse spray rails below the chine. Share vertices with the
  // bottom to keep the head-on view closed where the lifting strakes end.
  const keel=(v,strake=0)=>point(lower[0]*v,mix(k,lower[1],v-.032*Math.sin(v*Math.PI))-strake*band);
  // The runners stand outboard with a hollow tunnel inside each. Forward,
  // their outer edge climbs away from the foot and crosses the stem as the
  // smirk. The centre hull is round aft, then a sharp vee with a small spray
  // lip low on each side.
  function cathedral(){
    const bow=smooth(clamp((-z-.1)/1.6)),round=mix(1.75,1.12,bow);
    const curve=(v,spray=0)=>point(tunnel*v,k+(tunnelY-k)*v**round-spray*bow*clamp(tunnel/.2));
    return [upper,point(mix(c,runner,.52),mix(h,runnerY,.46)+.03*bow*clamp(c/.4)),
      point(runner,runnerY),point(runner-.18*(runner-tunnel),runnerY-.003*clamp(c/.3)),
      point(tunnel,tunnelY),curve(.6),curve(.565,.02),curve(.45),curve(.2),point(0,k)];
  }
  return {
    gunwale:[lip,rim(-.014,.04),deck],
    inside:[deck,[deckWidth,y+.019,z],foot],
    floor:[point(0,floor),foot],
    railTop:[lip,rim(.016,-.001),inlayTop],
    steel:[inlayTop,inlayBase],
    railBase:[inlayBase,rim(.015,-.057),top],
    side:[top,a,b,d,side(mix(fold+.038,1,.79),0),upper],
    chine:vee&&(band>0||z===vee.flat[0])?[upper,point(c+.006*band,h-.022*band),lower]:null,
    bottom:vee?[lower,keel(.79),keel(.776,.02),keel(.706,.004),keel(.47),keel(.456,.021),keel(.376,.002),point(0,k)]:cathedral()
  };
}

// The split rail rises amidships and follows the broad bow to a rounded
// return beside the running light. The cast line uses this same path.
export const railRadius=.0145,railSteps=60;
export const hullSections=(id=original)=>moulds[id].stations.map(row=>hullProfile(row,moulds[id]));

const rails={
  '204c':[[1.112,.962,.75],[1.116,1.105,.704],[1.116,1.176,.57],[1.104,1.235,.04],
    [1.067,1.308,-.73],[1.005,1.394,-1.38],[.907,1.427,-1.975],[.747,1.472,-2.5],
    [.523,1.503,-2.899],[.266,1.527,-3.158],[0,1.536,-3.26]],
  // The Mako has a low molded toe rail. Both the mesh and the lead line
  // follow this same lip, right round the casting deck.
  '161':[[1.046,.666,-.32],[1.026,.667,-.7],[.984,.672,-1.12],[.94,.675,-1.4],
    [.864,.682,-1.7],[.774,.691,-1.96],[.685,.699,-2.16],[.571,.709,-2.36],
    [.424,.719,-2.55],[.303,.726,-2.67],[.172,.732,-2.757],[0,.736,-2.811]],
  '190':[[1.055,.82,-.25],[1.06,1.03,-.35],[1.056,1.137,-.54],
    [1.04,1.187,-.95],[1.005,1.236,-1.5],[.945,1.291,-2.02],[.83,1.338,-2.42],
    [.63,1.365,-2.7],[.44,1.365,-2.815],[.335,1.3,-2.85],[.31,1.085,-2.86]],
  // One tube right round the bow. It leaves the deck abreast of the
  // console, climbs faster than the sheer and closes ahead of the stem,
  // 24 inches above it.
  '19':[[1.11,.89,.4],[1.115,1.137,.355],[1.113,1.26,.16],[1.1,1.354,-.5],
    [1.075,1.433,-1.15],[1.025,1.527,-1.75],[.925,1.612,-2.27],[.75,1.674,-2.68],
    [.5,1.725,-2.95],[.25,1.745,-3.065],[0,1.75,-3.09]],
  // Straighter, on the plan's bases: 94, 111 and 160 inches from the transom.
  '17':[[.862,.69,-.17],[.867,.88,-.24],[.868,1.0,-.43],
    [.864,1.075,-.9],[.845,1.15,-1.42],[.79,1.22,-1.9],[.7,1.27,-2.27],
    [.54,1.28,-2.53],[.41,1.275,-2.63],[.325,1.215,-2.668],[.3,.865,-2.678]]
};
export const bowRail=(s,id=original)=>rails[id].map(([x,y,z])=>[s*x,y,z]);
// Starboard stanchions, from the foot on the deck to the axis of the rail.
// The model bends its posts here and both steel finishes weld them here.
export const postRadius=.0111;
export const railPosts=[
  [[1.0133,.8746,-1.03],[1.0253,1.2116,-1.221]],[[.9105,.9607,-1.95],[.9305,1.2992,-2.0913]],
  [[1.058,.8038,1.69],[1.056,1.0602,1.56]],[[1.058,.8136,1.04],[1.056,1.0678,.91]]
];
// Where a post enters the collar of its base and of the tee above.
export const weldAt=Object.freeze({foot:.0315,head:.0325});
