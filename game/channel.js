// Waypoints follow the center of the playable channels. The grid
// spans about 6.5 metres per pixel at Edisto. For play only.
export const UNIT=6.5;
// Fixed concrete and pilings stay in the scene when the tow vehicle leaves.
export const slipway={x:2835,z:-41*UNIT};
export const worldLine=points=>points.map(([x,z,...rest])=>[x*UNIT,z*UNIT,...rest]);
export const launch={x:425*UNIT,z:-39*UNIT,yaw:Math.PI+.124};
export const waypoints=worldLine([
  [425,-39],[424,-14],[421,1],[410,30],[400,59],[394,84],[385,104],[367,115],[323,115],[274,120],[248,117],[211,101],
  [174,79],[149,61],[99,42],[50,38],[11,14],[-66,-81],[-137,-216],
  [-200,-311],[-310,-464],[-390,-542],[-540,-628],[-670,-645],[-750,-650],
  [-799,-668],[-819,-642],[-833,-613],[-853,-592],[-905,-598],[-1006,-611],[-1129,-573],
  [-1194,-543],[-1275,-545],[-1357,-595],[-1403,-664],[-1415,-804],[-1441,-858],[-1460,-887],
  [-1464,-926],[-1462,-954],[-1455,-973],[-1449,-983]
]);
// Leave Big Bay at the same junction, then turn seaward around the point.
export const beachJunction=15;
export const oceanRun=worldLine([
  [62,94],[97,201],[127,298],[157,348],[213,393],[261,405],
  [317,390],[426,306],[580,182],[689,89],[835,-26],[904,-100]
]);

// Cross the mouth of the South Edisto, rounding the Fish Creek spit
// and the exposed flats on the north side of St. Helena Sound.
export const soundRun=worldLine([
  [-31,91],[-118,87],[-157,100],[-207,150],[-244,213],[-312,258],
  [-418,302],[-469,347],[-529,412],[-611,459],[-713,498],[-779,512]
]);
// Offshore and ICW branches share the same junctions on both charts.
export const riverFork=23;
export const dawhooRun=worldLine([
  [-780,-705],[-843,-799],[-776,-932],[-565,-1110],[-550,-1290],[-598,-1580],[-454,-1976],[-424,-1986],
  [-305,-2011],[-186,-2036],[-115,-2056],[-82,-2060],[-61,-2081],[-52,-2104],[-26,-2176],[-10,-2196],
  [25,-2223],[86,-2264],[106,-2288],[176,-2336],[192,-2343],[213,-2351]
]);
export const northRun=worldLine([
  [1236,-305],[1570,-535],[1784,-727],[2040,-826],[2216,-934],[2316,-1022],[2298,-1124],[2214,-1202],
  [2112,-1262],[2003,-1301]
]);
export const coosawRun=worldLine([
  [-868,521],[-1192,440],[-1582,398],[-1971,300],[-2128,167],[-2314,77]
]);
// Stay south of the two broad mudflats on the way to Morgan Island.
export const morganRun=worldLine([[-1045,732],[-1694,798],[-2080,780],[-2350,730],[-2350,686]]);
export const workingChannels=[waypoints,[waypoints[beachJunction],...oceanRun],[oceanRun[0],...soundRun],
  [waypoints[riverFork],...dawhooRun],[oceanRun.at(-1),...northRun],[soundRun.at(-1),...coosawRun]];
export const tracks=[...workingChannels,[soundRun.at(-1),...morganRun]];

// B5 marks a line across the creek, normal to the inbound track. Clip
// the amber chart segment at that line and at the existing western exit.
export const b5=[386,88];
const [ax,az]=waypoints[5],[bx,bz]=waypoints[6];
const dx=bx-ax,dz=bz-az;
const pastB5=(x,z)=>(x-b5[0]*UNIT)*dx+(z-b5[1]*UNIT)*dz;
const s=-pastB5(ax,az)/(dx*dx+dz*dz);
const exit=139*UNIT;
const [cx,cz]=waypoints[13],[ex,ez]=waypoints[14];
export const idleReach=[
  [ax+s*dx,az+s*dz],...waypoints.slice(6,14),
  [exit,cz+(ez-cz)*(exit-cx)/(ex-cx)]
];
export function inMarina(x,z){
  return x>=exit&&x<=424*UNIT&&z>=42*UNIT&&z<=140*UNIT&&pastB5(x,z)>=0;
}
export const landmarks=worldLine([
  [433,-40,'Live Oak Landing'],[195.65,104,'Pressley’s at the Marina'],[270,370,'Edisto Beach'],
  [-839,-627,'Fenwick Cut'],[-1462,-982,'B&B Seafood · Bennett’s Point'],
  [-182,72,'Pine Island'],[-789,473,'Otter Island']
]);

// Exposed faces of the barrier islands. Plane intersections follow the
// ocean side of Edisto, Pine and Otter without sending breakers through
// Big Bay Creek or up the narrow cuts behind the beach.
function soften(v){
  const t=Math.max(0,Math.min(1,v));
  return t*t*(3-2*t);
}
export function coastWeight(x,z){
  x/=UNIT;z/=UNIT;
  // Limit the beach approximation to the coastal shelf. Farther out,
  // only the deep-water swell and wind sea should disturb the surface,
  // even as the simulated distance drops at the edge of the chart.
  if(z>919){
    // East-facing side of Hunting Island. Keep the sheltered lagoon
    // and creek behind the light on the tidal marsh profile.
    if(z<1820||z>2460)return 0;
    const front=-1170-.355*(z-2128);
    return soften((z-1820)/103)*soften((2460-z)/119)*soften((x-front+19)/13)*soften((front+175-x)/131);
  }
  if(x>2170&&z< -414&&z> -992){
    return soften((x-2170)/48)*soften((2750-x)/94)*soften((z+992)/48)*soften((-414-z)/172);
  }
  if(x>47&&x<1940){
    const spit=Math.max(58,2.19*x-152);
    const ocean=562-.8*x+20*soften((870-x)/150);
    const shelf=soften((ocean+337-z)/220);
    return shelf*soften((x-47)/44)*soften((1940-x)/70)*soften((z-Math.min(spit,244,ocean))/14);
  }
  if(x<=-39&&x> -1040){
    const otter=Math.min(1.9*(x+925)+302,437,427-.49*(x+700),Math.max(195,249-4*(x+524)));
    // The curled spit flanking Fish Creek shelters the low marsh behind it.
    const pine=Math.min(177,-146-x);
    const hook=193-.69*Math.max(0,x+275);
    const outside=Math.max(soften((x+260)/12),soften((z-hook)/10));
    const a=soften((x+1040)/84)*soften((-461-x)/22)*soften((z-otter)/21);
    const b=soften((x+487)/22)*soften((-39-x)/60)*soften((z-pine)/25)*outside;
    return Math.max(a,b)*soften((812-z)/244);
  }
  return 0;
}
export const beachAt=(x,z)=>coastWeight(x,z)>.45;
// World metres relative to the fixed water plane. The same vertical
// exaggeration and limits drive the terrain, depth queries and shaders.
export const beachSlope=.04625,mudSlope=.185;
export const tideDatum=1.17,tideScale=.61,minOffset=-.41,maxOffset=.86;
export const tideOffset=level=>Math.max(minOffset,Math.min(maxOffset,(tideDatum-level)*tideScale));
export function tideReach(height,x,z){
  const sea=coastWeight(x,z);
  return Math.max(0,height/mudSlope)*(1-sea)+height/beachSlope*sea;
}

// Sub-cell slumps and lips in the intertidal shelf. This correction is
// also evaluated on the GPU, after sampling the packed chart distance.
export function bankLine(x,z,d){
  if(Math.abs(d)>=12)return d;
  const lip=.64*Math.sin(.337*x+.165*z+1.45*Math.sin(z*.426))+.32*Math.sin(.784*z-.623*x);
  return d+lip*(1-Math.abs(d)/12);
}
