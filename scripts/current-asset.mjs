import {gzipSync} from 'node:zlib';
import {makeBasin} from '../game/basin.js';
import {stations} from '../game/currents.js';
import {bakeCurrents} from './current-grid.mjs';

// The build and the loopback server serve the same optional asset. Never
// send the graph builder or run its shoreline search on a player's phone.
export function currentAsset(data=bakeCurrents(makeBasin(),stations).data){
  const grid=gzipSync(data);
  // The release ID covers every byte. Node 22 writes the build host into
  // gzip's OS field (19 on macOS, 3 on Linux). This binary grid is portable.
  grid[9]=255;
  return grid;
}
