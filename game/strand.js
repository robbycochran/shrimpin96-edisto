import {UNIT} from './channel.js';

// Hand-placed shoreline control points from South Carolina's 2023 RGB
// aerial. Trace from the river around the south point to the state park.
// Each segment's right-hand normal points out to sea in chart coordinates.
const edge=[
  [100,100],[114,136],[126,164],[134,199],[146,229],[155,261],[164,293],[175,321],
  [191,341],[208,353],[215,361],[227,366],[245,375],[265,379],[286,378],[306,369],
  [329,358],[360,338],[378,323],[404,301],[428,277],[461,252],[493,228],[512,215],
  [534,197],[558,174],[573,162],[595,141],[621,121],[638,103],[662,83],[686,61],
  [710,40],[730,26],[751,9],[772,-9],[793,-24],[817,-45],[836,-58],[871,-93],[898,-121]
];
const clamp01=v=>Math.max(0,Math.min(1,v));
const smooth=v=>{const t=clamp01(v);return t*t*(3-2*t)};
// Separate reaches at the two creek mouths. Unlike the developed strand
// they double back around the spits. Independent end fades retain the
// small tidal channels in the underlying land-cover grid.
const otter=[
  [-931.4,261.6],[-929.6,297.4],[-930.2,325.2],[-942.5,334.5],[-946.8,343.8],[-952.9,357.4],
  [-947.4,374.7],[-935.1,407.4],[-924,434],[-917.3,454.4],[-909.3,473.5],[-896.4,485.9],
  [-883.5,493.9],[-873,497.6],[-854,500.1],[-832.5,499.5],[-807.3,497],[-781.5,490.2],
  [-754.4,482.8],[-720.6,472.3],[-690.5,460.6],[-662.8,450.1],[-622.3,432.1],[-587.8,413.6],
  [-559.6,396.9],[-539.3,382.1],[-533.8,371.6],[-536.2,362.3],[-530.7,347.5],[-526.4,340.1],
  [-521.5,327.1],[-518,319],[-511,313],[-499,306],[-486.7,298.2],[-484.5,283.4],
  [-488.5,273.2],[-489.1,259.9],[-486.4,241.4],[-496.2,231.5],[-503.3,223.5],[-507.6,221.3],
  [-511.9,223.8],[-518.9,229.7],[-525.4,237.4],[-537.1,243.6],[-550,250]
];
const fish=[
  [-455.5,167.1],[-461.7,182],[-468.4,201.7],[-466,213.5],[-445.1,218.4],[-430.3,220.3],
  [-410.6,227.1],[-386,225.4],[-374.7,224.2],[-357.5,218.3],[-343.6,213.7],[-329.8,210.3],
  [-319,208.1],[-311,208.7],[-302.8,210.6],[-292.6,207.5],[-276.9,201],[-259.4,193.3],
  [-250.2,185.6],[-241.9,170.7],[-236.1,156.5],[-238.5,144.8],[-244.1,139.8],[-248.7,139.2],
  [-254.2,142],[-257.6,148.5]
];
const pine=[
  [-247.3,124.6],[-234.4,128.3],[-216.6,121.5],[-209.2,114.7],[-190.1,94.9],[-169.2,77],
  [-156.9,57.8],[-128.7,27.6],[-107.8,9.7],[-97.3,-13.8],[-110.8,-26.8],[-121.9,-40.4],
  [-131.1,-52.7],[-146.5,-80.5]
];
function trace(points){
  let length=0;
  const legs=points.slice(1).map(([b,d],i)=>{
    const [a,c]=points[i],n=Math.hypot(b-a,d-c);
    const leg={x:a,z:c,u:(b-a)/n,v:(d-c)/n,n,start:length,
      left:Math.min(a,b)-21,right:Math.max(a,b)+21,top:Math.min(c,d)-21,bottom:Math.max(c,d)+21};
    length+=n;
    return leg;
  });
  const top=Math.min(...legs.map(l=>l.top)),bottom=Math.max(...legs.map(l=>l.bottom));
  return {legs,length,top:2*Math.floor(top/2)+1,bottom};
}
const edisto=trace(edge),{length,legs}=edisto;
// The wrack line around Pockoy and the eastern side of Hunting Island,
// traced independently so creek mouths stay open at both ends. The
// concave southern rim of Deveaux Bank is a mobile sand spit.
const boneyard=[
  [1649,-706],[1656,-714],[1669,-720],[1693,-735],[1714,-748],[1724,-751],[1737,-758],
  [1748,-764],[1760,-770],[1772,-778],[1789,-788],[1802,-795],[1820,-807],[1841,-818],
  [1866,-833],[1881,-840],[1910,-852],[1942,-865]
];
const hunting=[
  [-1244,2355],[-1239,2310],[-1233,2289],[-1224,2253],[-1209,2217],[-1200,2198],
  [-1186,2169],[-1179,2148],[-1169,2131],[-1171,2126],[-1170,2104],[-1163,2076],
  [-1156,2048],[-1152,2033],[-1141,2006],[-1127,1974],[-1114,1946],[-1096,1924]
];
const deveaux=[
  [2226,-893],[2233,-867],[2246,-840],[2263,-824],[2283,-819],[2320,-813],
  [2343,-800],[2374,-798],[2415,-798],[2449,-799],[2477,-802],[2488,-817],
  [2493,-837],[2486,-865],[2477,-889],[2466,-900],[2439,-909],[2418,-925]
];
const reaches=[edisto,trace(otter),trace(fish),trace(pine),trace(boneyard),trace(hunting),trace(deveaux)];
export const strandLength=length*UNIT;
function along(s){
  const p=legs.find(l=>s<=l.start+l.n)||legs.at(-1);
  const t=s-p.start;
  return [p.x+p.u*t,p.z+p.v*t];
}
export function oceanFront(metres){
  const s=metres/UNIT;
  const [x,z]=along(s),[a,c]=along(s-6),[b,d]=along(s+6);
  const norm=Math.hypot(b-a,d-c);
  return {x:x*UNIT,z:z*UNIT,dx:(d-c)/norm,dz:(a-b)/norm};
}

// Small gaps in the beach where tidal water flows behind the hooked
// point. Carve the two winding channels after smoothing the open sand,
// otherwise the blend at the tips can close them at low tide.
const guts=[
  trace([[-225,133],[-237,132.5],[-246,133],[-252.7,135.5],[-258.5,141.7],[-260.3,148],
    [-274.5,141.4],[-286.5,130.6],[-287,123],[-278.5,114.8],[-266.8,104.6],
    [-255.4,102.5],[-245.9,101.5],[-241.9,94.4]]),
  trace([[-260.3,148],[-260,156.8],[-260.6,163.3],[-267.1,167.3],[-277.2,166.4],
    [-281.2,171],[-278.8,178.5],[-270.5,184.9],[-275.1,193.9]])
];
function dredgeGaps(field,depth,res){
  for(const [k,gut] of guts.entries())for(const l of gut.legs){
    for(let z=2*Math.floor(l.top/2)+1;z<l.bottom;z+=2){
      for(let x=2*Math.floor(l.left/2)+1;x<l.right;x+=2){
        const a=x-l.x,b=z-l.z;
        const t=Math.max(0,Math.min(l.n,a*l.u+b*l.v));
        const radius=k?2.27:2.7+3.31*smooth(1-(l.start+t)/51);
        const gap=radius-Math.hypot(a-t*l.u,b-t*l.v);
        const i=(x+res-1)/2+res*((z+res-1)/2);
        if(gap<=field[i])continue;
        field[i]=gap;
        if(gap>0&&depth[i]<2)depth[i]=2;
      }
    }
  }
}

// The coarse chart alone misses the scallops where sand accumulates
// against the groins. Replace only a narrow ribbon around the waterline.
// A smooth blend back into the irregular channel field avoids a seam.
export function shapeStrand(field,depth,res){
  for(const reach of reaches){
    const wild=reach!==edisto;
    // Work only on scan lines touched by the beach. The first cell
    // centre is always odd in the design grid, including west of zero.
    for(let z=reach.top;z<reach.bottom;z+=2){
      const row=reach.legs.filter(l=>z>=l.top&&z<=l.bottom);
      const left=Math.min(...row.map(l=>l.left)),right=Math.max(...row.map(l=>l.right));
      for(let x=2*Math.floor(left/2)+1;x<right;x+=2){
        let closest=441,s=0,dist=0;
        for(const l of row){
          if(x<l.left||x>l.right)continue;
          const a=x-l.x,b=z-l.z;
          const t=Math.max(0,Math.min(l.n,a*l.u+b*l.v));
          const r=(a-t*l.u)**2+(b-t*l.v)**2;
          if(r>=closest)continue;
          closest=r;s=l.start+t;dist=(l.u*b<l.v*a?-1:1)*Math.sqrt(r);
        }
        if(closest>=441)continue;
        const i=(x+res-1)/2+res*((z+res-1)/2);
        const fade=smooth(s/20)*smooth((reach.length-s)/22)*smooth((21-Math.abs(dist))/12);
        const swell=.31*Math.sin(s*.17)+.21*Math.sin(s*.74)+.086*Math.sin(s*2);
        let sand=0;
        if(wild){
          // Wind-carved cusps and smoothed fans of deposited sand.
          sand=.46*Math.sin(s*.112+.8*Math.sin(s*.31))+.17*Math.sin(s*.486);
        }else if(x>193&&x<830){
          for(const g of groins){
            const f=s-g.s;
            if(Math.abs(f)>11)continue;
            sand+=(g.loose?1.62:.79)*Math.exp(-f*f/(f<0?8:31));
          }
        }
        field[i]+=fade*(dist+swell-sand-field[i]);
        if(field[i]>0&&depth[i]<2)depth[i]=2;
        if(field[i]<=0&&depth[i]>=2)depth[i]=1;
      }
    }
  }
  dredgeGaps(field,depth,res);
}

// 34 rock lines, spaced using the aerial and the town's groin plan. The last
// two come from the 2003 aerial, so the first 32 keep their lengths.
// These are game approximations. Their exposed length changes with tide.
export const groins=[
  211,227,246,266,286,305,328,342,360,378,402,428,451,471,490,513,535,
  558,579,599,620,640,662,684,704,722,743,761,779,798,816,836,190,314
].map((e,i)=>{
  const l=legs.find(g=>g.x+g.u*g.n>=e);
  const s=l.start+(e-l.x)/l.u;
  const {x,z,dx,dz}=oceanFront(s*UNIT);
  const loose=e<270;
  const span=(loose?26:18)+5*Math.sin(i*2.74+.3);
  return {s,x,z,dx,dz,loose,span,radius:loose?2.43:1.59};
}).sort((a,b)=>a.s-b.s);
export function rocksClearance(x,z){
  let gap=Infinity;
  if(x<1160||x>5540||z< -460||z>2570)return gap;
  for(const g of groins){
    const a=x-g.x,b=z-g.z;
    if(Math.abs(a)>62||Math.abs(b)>62)continue;
    const v=Math.max(-17,Math.min(g.span,-a*g.dx-b*g.dz));
    gap=Math.min(gap,Math.hypot(a+v*g.dx,b+v*g.dz)-g.radius);
  }
  return gap;
}
