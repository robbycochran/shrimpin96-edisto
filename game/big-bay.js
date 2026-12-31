import {UNIT} from './channel.js';

// At the bend just below B5 the width of a single chart pixel can put
// an entire row of docks on dry ground. Trace the two channels and the
// point between them from SC RGB 2023, in the same 6.5 m design grid.
// The ends of the traces taper into the charted river upstream.
// West of the bend the south bank is the edge of the marsh fringe under
// the private docks, out to the shrimp docks beside the marina.
const fork=[
  [206,84],[218,93],[228,100],[236,104.4],[245,107.6],[256,111],[263,112.3],[274,113.3],
  [279,111.8],[284,112.6],[291,111.6],[307,110],[319,111.5],[337,108],[353,108.6],[366,109.4],
  [369,108.7],[374,102.9],[380,94.8],[385,78.1],[388.3,58.7],[393.6,42.9],
  [399.3,32.8],[404.7,15.1],[410.8,-.6],[415.5,-22.2],[413.3,-41.1],
  [430.8,-46.6],[433,-39.5],[433.6,-16.4],[430.8,-.6],[427.1,15.1],
  [417,35.2],[412.4,53.7],[409.9,72.9],[405,89.7],[399.2,100.2],
  [412.3,96.8],[419.1,93.7],[423,89.2],[430,79.2],[433,67],[438,63.2],
  [455.4,55],[459.7,49.1],[460,41.4],[468.3,20.4],[478.5,7.4],[488.9,4.6],
  [508.3,6.8],[513.2,2.5],[513.5,-7.7],[500.3,-19.1],[498.1,-30.3],
  [504,-40.5],[526.1,-42.6],[519.6,-66.4],[516.9,-78.4],[531.3,-77.5],
  [542.1,-54.4],[544.2,-50],[523.6,-34.9],[510.7,-34],[507,-27.2],
  [519.6,-12],[521.8,-2.5],[517.2,10.8],[509.2,16.4],[488.9,13.9],
  [482.4,16.4],[473.5,34],[469.8,49.4],[461.6,63.3],[441.3,70.4],
  [437,82.2],[430.1,94.2],[424.3,98.5],[419.1,102.9],[414.8,106.6],
  [411.1,110.4],[402.9,115.1],[396.5,118.5],[390.5,120.5],[386.8,122.6],
  [379.7,124.5],[373.3,126.6],[365.6,127.4],[352.7,127.5],[335.3,127],
  [319.2,127.7],[305,129.6],[292,130.8],[272,130.6],[262,129.7],
  [252,127.6],[241,125.2],[232,122.4],[224,118.6],[217,114.4],[210,109.6],[202,105.5]
];

function trace(points){
  const edges=points.map(([a,b],i)=>{
    const [x,z]=points[(i+1)%points.length],u=x-a,v=z-b;
    return {a,b,u,v,z,inv:1/(u*u+v*v)};
  });
  return (x,z)=>{
    let inside=false,r2=1e6;
    for(const e of edges){
      const dx=x-e.a,dz=z-e.b;
      const t=Math.max(0,Math.min(1,(dx*e.u+dz*e.v)*e.inv));
      const du=dx-e.u*t,dv=dz-e.v*t;
      r2=Math.min(r2,du*du+dv*dv);
      if((e.b>z)!==(e.z>z)&&dx<e.u*dz/e.v)inside=!inside;
    }
    return (inside?1:-1)*Math.sqrt(r2);
  };
}

// The east bank has a compact arc of private docks, a gap at the
// drainage inlet, then two more docks beyond the end of the road.
// Angle is the inward-facing normal. Length is the walkway in metres.
export const eastBank=[
  [389.4,121,.31,9.9],[392.7,119.85,.32,10.8],[396.5,118.5,.39,13.2],
  [400.1,116.6,.47,12.4],[403.5,114.8,.54,16.1],[406.8,112.9,.51,14.7],
  [410.3,110.8,.61,16.7],[413.1,108.4,.79,18.2],[416.1,105.6,.75,12.5],
  [419.6,102.5,.69,14.5],[422.7,100,.71,16.4],[430.8,93,.94,10.2],
  [433.6,87.4,1.10,11.4]
];

const creek=trace(fork);
// Low, broken intertidal rib in the water outside the east-bank piers.
export const reefSlope=.164;
const bar=trace([[386.8,115.55],[389.6,112.45],[391.2,111.43],
  [398.13,110.11],[394,113.58],[391.3,115.2],[388.1,115.77]]);
export function onBar(x,z){
  return x>385*UNIT&&x<400*UNIT&&z>108*UNIT&&z<118*UNIT&&bar(x/UNIT,z/UNIT)>-1.22;
}
export function shapeBay(field,depth,n){
  // Evaluate the polygons only while constructing the field. Physics,
  // the live chart, the terrain and reflections then use the same data.
  for(let j=n/2-12;j<n/2+79;j++)for(let i=n/2+105;i<n/2+270;i++){
    const x=2*i+1-n,z=2*j+1-n;
    // Leave the small creeks in the marsh north of the docks as charted.
    const west=Math.max(0,Math.min(1,(316-x)/16)),north=86+.13*(x-210);
    const t=Math.max(0,Math.min(1,(x-211)/8,(540-x)/17,(z+24-(north+24)*west)/(42-32*west),(158-z)/19));
    const k=j*n+i;
    const ripple=.18*Math.sin(x*1.21+z*.27)+.32*Math.sin(x*.51-z*.69);
    const bend=Math.min(creek(x,z)+ripple,-bar(x,z));
    field[k]+=(bend-field[k])*t*t*(3-2*t);
    if(field[k]>0&&depth[k]<2)depth[k]=2;
    if(field[k]<=0&&depth[k]>=2)depth[k]=1;
  }
}
