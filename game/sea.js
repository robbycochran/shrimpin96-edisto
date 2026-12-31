import {RES,CELL,shoreReader} from './shore-grid.js';
import {clamp,mix} from './math.js';
import {bottomAt,decodeBottom} from './tide.js';
import {buildBed,encodeBank} from './depth.js';
import {surfaceAt} from './swell.js';
import {coastWeight,tideReach,tideOffset,maxOffset,tideDatum,beachAt,beachSlope,mudSlope} from './channel.js';
import {onBar,reefSlope} from './big-bay.js';
import {bankAt} from './bank.js';
import {rampBed} from './shallows.js';
import {Rollers} from './rollers.js';
import {groins} from './strand.js';

const noFeature=()=>false,noRamp=()=>undefined,noWeight=()=>0;

export function waterBed(basin,data=buildBed(basin,bottomAt)){
  const res=basin.res??RES,cell=basin.cell??CELL;
  // Duplicate the GPU linear filter for the five hull samples, sounder
  // and floating objects. Keep a single copy of the packed channels.
  let step=2,first=1;
  function bottom(x,z){
    const u=clamp(x/cell+(res-1)*.5,0,res-1),v=clamp(z/cell+(res-1)*.5,0,res-1);
    const i=Math.min(u|0,res-2),j=Math.min(v|0,res-2),p=step*(j*res+i)+first,q=p+step*res;
    return decodeBottom(mix(mix(data[p],data[p+step],u-i),mix(data[q],data[q+step],u-i),v-j));
  }
  return {bottom,cellBottom:i=>decodeBottom(data[step*i+first]),
    get data(){return data},
    // Only the GPU reads the bank channel. Once it has a copy, keep just the
    // bottom. The bank comes from the distance field again if that copy is lost.
    trim(){
      if(step===1)return;
      const bottoms=new Uint8Array(res*res);
      for(let i=0;i<bottoms.length;i++)bottoms[i]=data[2*i+1];
      data=bottoms;step=1;first=0;
    },
    restore(){
      if(step===2)return;
      const shoreAt=shoreReader(basin.field),packed=new Uint8Array(res*res*2);
      for(let i=0;i<data.length;i++){
        packed[2*i]=encodeBank(shoreAt(i));
        packed[2*i+1]=data[i];
      }
      data=packed;step=2;first=1;
    }};
}

// Metres east and south. Sea level is the zero plane for the hull and
// its reflection. Rising tide lowers the intertidal ground in this frame.
export function makeSea(basin,data){
  const terrain=basin.terrain;
  const barAt=terrain?(terrain.onBar??noFeature):onBar;
  const seaWeight=terrain?(terrain.coastWeight??noWeight):coastWeight;
  const strandAt=terrain?(terrain.beachAt??(terrain.coastWeight?(x,z)=>seaWeight(x,z)>.45:noFeature)):beachAt;
  const slabAt=terrain?(terrain.rampBed??noRamp):rampBed;
  const seaGroins=terrain?(terrain.groins??[]):groins;
  const bed=waterBed(basin,data),rollers=new Rollers(depthAt,seaGroins);
  let landHeight=0,level=tideDatum;
  const reach=(x,z)=>{
    if(barAt(x,z))return Math.max(0,landHeight/reefSlope);
    if(!terrain)return tideReach(landHeight,x,z);
    const sea=seaWeight(x,z);
    return Math.max(0,landHeight/mudSlope)*(1-sea)+landHeight/beachSlope*sea;
  };
  const gap=(x,z)=>basin.distance(x,z)-reach(x,z);
  const clearance=(x,z)=>Math.min(basin.clearance(x,z),gap(x,z));
  const bank=(x,z)=>basin.distance(x,z)-Math.max(0,reach(x,z));

  // Signed vertical metres. At the shoreline the actual bank profile
  // resolves slopes and shell bars smaller than a chart cell. Blend back
  // to the packed bottom below the lowest tide, before the mesh ends.
  function depthAt(x,z,d=basin.distance(x,z)){
    const slab=slabAt(x,z,landHeight);
    if(slab!==undefined)return -slab;
    const chart=bed.bottom(x,z)+level;
    if(d>=34||d>=9&&!strandAt(x,z))return chart;
    const y=bankAt(basin,x,z,-d).y;
    if(y>=-maxOffset)return -y-landHeight;
    const t=clamp((-y-maxOffset)/(1.5-maxOffset));
    return mix(-y-landHeight,chart,t*t*(3-2*t));
  }
  // Flooding a reef does not connect a new channel in the baked field.
  // Keep hull and structure clearance independent of the current.
  function canFlow(x,z){
    const d=basin.distance(x,z);
    return d>0&&depthAt(x,z,d)>0;
  }
  function setTide(next){
    level=next;
    landHeight=tideOffset(next);
    return landHeight;
  }
  function bind(boat,trip,weather,world){
    trip.depthAt=depthAt;
    boat.rollers=rollers;
    // First Light can advance the waves while the trip clock is frozen.
    boat.levelAt=(x,z,seconds=world.seconds)=>surfaceAt(x,z,seconds,gap(x,z),weather.sea,trip.depthAt)+rollers.height(x,z);
    boat.bed={depth:depthAt,bank,gap,clearance,beach:(x,z)=>seaWeight(x,z)>.4};
  }
  return {basin,bed,rollers,gap,clearance,depthAt,canFlow,setTide,bind};
}
