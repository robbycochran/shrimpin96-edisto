// Packed quadtree decoder and velocity interpolator for tidal current fields.
//
// Wire format for the binary current grid (`data: Uint8Array`):
//   Root grid covers `n x n` cells in `16 x 16` tiles, encoded depth-first:
//     255       -> dry land (1 byte)
//     253       -> uncovered water outside station reach (1 byte)
//     254       -> internal split node followed by 4 child nodes (NW, NE, SW, SE)
//     0..252    -> 8-byte wet leaf:
//                  [s0, s1, s2, w0, w1, channelAngle, gain, localWeight]
//                  where w2 = 255 - w0 - w1, channelAngle is in pi/128 rad,
//                  gain is in 1/128, and localWeight is in 1/255.
//
// Decoded quadtree indices are stored as signed 24-bit integers (`Uint8Array`
// of `3 * nodeCount` bytes):
//   >= 0  -> byte offset of the 8-byte leaf inside `data`
//   -1    -> dry land
//   -2    -> uncovered water
//   <= -3 -> internal split whose 4 children start at index `-value - 2`

const TILE_CELLS = 16;
const LEAF_BYTES = 8;
const CODE_UNCOVERED = 253;
const CODE_SPLIT = 254;
const CODE_DRY = 255;
const MAX_OFFSET_24 = 0x800000;
const SLACK_KNOTS = 1e-8;
const MAX_TRACE_STEP = 5;

/**
 * Blend three tidal-station predictions evaluated for the current clock tick
 * and steer the result toward a local channel axis.
 *
 * `channelAngle` is in radians from east (+x) toward south (+z).
 */
export function blendCurrent(frame,ids,weights,channelAngle,gain,local,out={}){
  let signed = 0, east = 0, south = 0;
  for(let k = 0;k<3;k++){
    const station = frame[ids[k]], weight = weights[k];
    // Project opposing ebb/flood clocks onto a common flood axis before blending headings.
    const sign = station.phase==='ebb'?-1:1;
    signed += sign*station.knots*weight;
    east += sign*station.u*weight;
    south += sign*station.v*weight;
  }
  const ebb = signed<0;
  const direct = Math.atan2(south,east);
  const delta = channelAngle-direct;
  // At an opposing channel axis the two shortest turns swap sign.
  // A sixth-power taper retains 98% of a right-angle correction while
  // converging smoothly onto the station heading from both sides of the wrap.
  const turn = Math.atan2(Math.sin(delta),Math.cos(delta));
  const theta = direct+local*(1-(turn/Math.PI)**6)*turn+(ebb?Math.PI:0);

  out.phase = signed===0?'slack':ebb?'ebb':'flood';
  out.knots = Math.abs(signed)*gain;
  out.bearing = signed===0?null:(theta*180/Math.PI+450)%360;
  const speed = out.knots*1852/3600;
  out.u = Math.cos(theta)*speed;
  out.v = Math.sin(theta)*speed;
  return out;
}

/**
 * Decode a packed binary current quadtree covering an `n x n` grid of `cell`-metre
 * squares and return fast lookup, bilinear velocity interpolation, and drift-trace
 * evaluators. Each lookup follows at most 4 quadtree links and blends 3 stations.
 */
export function openCurrentField(data,n,cell,stationCount=CODE_UNCOVERED){
  const roots = n/TILE_CELLS, half = n*cell/2;
  if(!Number.isInteger(roots))throw Error('Expected complete 16-cell tiles');

  // Pre-count quadtree nodes so the flat 24-bit index buffer is allocated once.
  let size = roots*roots;
  for(let i = 0;i<data.length;){
    if(data[i]===CODE_SPLIT)size += 4;
    i += data[i]>=CODE_UNCOVERED?1:LEAF_BYTES;
  }
  // Signed 24-bit offsets keep the index compact enough for phones alongside the station table.
  if(data.length>=MAX_OFFSET_24||size+2>=MAX_OFFSET_24)throw Error('Current grid too large');

  const index = new Uint8Array(size*3);
  function writeInt24(node,value){
    const i = 3*node;
    index[i] = value;
    index[i+1] = value>>8;
    index[i+2] = value>>16;
  }
  function readInt24(node){
    const i = 3*node;
    return index[i]|(index[i+1]<<8)|((index[i+2]<<24)>>8);
  }

  let nextNode = roots*roots, offset = 0;
  function parseNode(node,span){
    const code = data[offset++];
    if(code===CODE_SPLIT){
      if(span===1)throw Error('Invalid current tile');
      const firstChild = nextNode;
      nextNode += 4;
      writeInt24(node,-firstChild-2);
      for(let i = 0;i<4;i++)parseNode(firstChild+i,span/2);
    }else if(code===CODE_DRY){
      writeInt24(node,-1);
    }else if(code===CODE_UNCOVERED){
      writeInt24(node,-2);
    }else{
      if(offset+7>data.length)throw Error('Incomplete current grid');
      if(code>=stationCount||data[offset]>=stationCount||data[offset+1]>=stationCount||
        data[offset+2]+data[offset+3]>255){
        throw Error('Invalid current station or weight');
      }
      writeInt24(node,offset-1);
      offset += 7;
    }
  }
  for(let i = 0;i<roots*roots;i++)parseNode(i,TILE_CELLS);
  if(offset!==data.length||size!==nextNode)throw Error('Incomplete current grid');

  // Return the byte offset of the wet leaf at (x, z), or -1 (dry/out-of-bounds) / -2 (uncovered).
  function locate(x,z){
    const col = Math.floor((x+half)/cell), row = Math.floor((z+half)/cell);
    if(!(col>=0&&col<n&&row>=0&&row<n))return -1;
    let value = readInt24((col>>4)+(row>>4)*roots);
    for(let bit = 8;value<-2;bit >>= 1){
      value = readInt24(-value-2+(col&bit?1:0)+(row&bit?2:0));
    }
    return value;
  }

  const ids = [0,0,0], weights = [0,0,0];
  function decodeLeaf(leafOffset,frame,out){
    if(leafOffset<0)return null;
    ids[0] = data[leafOffset];
    ids[1] = data[leafOffset+1];
    ids[2] = data[leafOffset+2];
    weights[0] = data[leafOffset+3]/255;
    weights[1] = data[leafOffset+4]/255;
    weights[2] = (255-data[leafOffset+3]-data[leafOffset+4])/255;
    return blendCurrent(
      frame,ids,weights,
      data[leafOffset+5]*Math.PI/128,
      data[leafOffset+6]/128,
      data[leafOffset+7]/255,
      out
    );
  }

  // Evaluate the unsmoothed cell leaf containing (x, z).
  function sample(x,z,frame,out={}){
    return decodeLeaf(locate(x,z),frame,out);
  }

  // Bilinearly interpolate velocity vectors across wet neighbouring cells.
  // Never interpolates bearings, never fills a dry origin, and includes the
  // diagonal neighbour only when both adjacent edge neighbours are wet.
  const neighbor = {};
  function velocity(x,z,frame,out={}){
    const id = locate(x,z);
    if(id<0)return null;
    const dx = x/cell-Math.floor(x/cell)-.5;
    const dz = z/cell-Math.floor(z/cell)-.5;
    const ax = Math.abs(dx), az = Math.abs(dz);
    const nx = x+Math.sign(dx)*cell, nz = z+Math.sign(dz)*cell;
    const east = locate(nx,z), south = locate(x,nz);
    const corner = east>=0&&south>=0?locate(nx,nz):-1;

    decodeLeaf(id,frame,out);
    if((east<0||east===id)&&(south<0||south===id)&&(corner<0||corner===id))return out;

    let weight = (1-ax)*(1-az);
    let u = out.u*weight, v = out.v*weight;
    let signed = (out.phase==='ebb'?-1:1)*out.knots*weight;
    for(let j = 0;j<3;j++){
      const leaf = j===0?east:j===1?south:corner;
      if(leaf<0)continue;
      const w = j===0?ax*(1-az):j===1?(1-ax)*az:ax*az;
      const p = leaf===id?out:decodeLeaf(leaf,frame,neighbor);
      u += p.u*w;
      v += p.v*w;
      weight += w;
      signed += (p.phase==='ebb'?-1:1)*p.knots*w;
    }
    out.u = u/weight;
    out.v = v/weight;
    out.knots = Math.hypot(out.u,out.v)*3600/1852;
    if(out.knots<SLACK_KNOTS)out.knots = out.u = out.v = 0;
    out.phase = !out.knots?'slack':signed<0?'ebb':'flood';
    out.bearing = out.phase==='slack'?null:(Math.atan2(out.u,-out.v)*180/Math.PI+360)%360;
    return out;
  }

  // Advect a free marker through a frozen current snapshot, capping each step
  // to 1/4 cell (and 5 s) and halting if either cardinal crossing hits land.
  function trace(x,z,frame,seconds){
    const points = [[x,z]], p = {};
    let elapsed = 0;
    while(elapsed<seconds&&velocity(x,z,frame,p)){
      if(p.knots===0){
        elapsed = seconds;
        break;
      }
      const dt = Math.min(seconds-elapsed,MAX_TRACE_STEP,cell*.25/Math.hypot(p.u,p.v));
      const nx = x+p.u*dt, nz = z+p.v*dt;
      if(locate(nx,nz)<0||locate(nx,z)<0||locate(x,nz)<0)break;
      x = nx;
      z = nz;
      points.push([x,z]);
      elapsed += dt;
    }
    return {points,elapsed};
  }

  return {locate,sample,velocity,trace,indexBytes:index.byteLength};
}
