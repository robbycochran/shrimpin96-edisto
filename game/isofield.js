// Worker-safe signed distance primitives and Surface Nets isosurface mesher.
// Descriptors are plain numeric arrays so sculpt specs can cross Worker
// boundaries and run in headless Node tests with zero DOM or Three.js imports.

const MAX_VOXELS = 2200000;
const MAX_UINT16_VERTICES = 65535;
const MIN_RADIUS = .0001;
const LOFT_MARGIN = 1.14;
const LOFT_BLEND = .012;
const ELLIPSOID_BLEND = .025;
const CAPSULE_BLEND = .018;
const INITIAL_FIELD_VALUE = 2;

const clamp01 = n => Math.min(1,Math.max(0,n));

// Serialisable primitive descriptors:
//   egg(x, y, z, rx, ry, rz, blend?, tilt?)       -> tilted ellipsoid
//   limb(from, to, rFrom, rTo?, blend?)           -> tapered capsule
//   sections(stations, gap?)                      -> Hermite-lofted hull along z
export const egg = (...p) => [0,...p];
export const limb = (...p) => [1,...p];
export const sections = (stations,gap=null) => [2,stations,gap];
export const form = ([type,...params]) => [ellipsoid,capsule,loftedHull][type](...params);

// Evaluate `[centerY, radiusX, radiusY]` along a spine of `[z, y, rx, ry]`
// stations via cubic Hermite interpolation, preserving shoulders, narrow
// wrists, and flattened jaws.
export function profile(stations,z){
  let i = 0;
  while(i<stations.length-2&&z>stations[i+1][0])i++;
  const a = stations[i-1]||stations[i];
  const b = stations[i];
  const c = stations[i+1];
  const d = stations[i+2]||c;
  const span = c[0]-b[0];
  const t = clamp01((z-b[0])/span);
  const s = t*t*(3-2*t);
  const at = j => b[j]*(1-s)+c[j]*s+span*t*(1-t)*(
    (1-t)*(c[j]-a[j])/(c[0]-a[0])-t*(d[j]-b[j])/(d[0]-b[0]));
  return [at(1),Math.max(MIN_RADIUS,at(2)),Math.max(MIN_RADIUS,at(3))];
}

// Loft elliptical cross-sections along z with optional mouth/lip wedge `gap`.
// The voxel sweep visits one z-slice at a time, so the profile is cached per z.
function loftedHull(stations,gap){
  const w = Math.max(...stations.map(a=>a[2]))*LOFT_MARGIN;
  const h = Math.max(...stations.map(a=>Math.abs(a[1])+a[3]))*LOFT_MARGIN;
  const front = stations[0][0], aft = stations.at(-1)[0];
  let slice, y0, rx, ry, cap, mid, half;
  return {
    lo:[-w,-h,front],
    hi:[w,h,aft],
    blend:LOFT_BLEND,
    dist(x,y,z){
      if(z!==slice){
        slice = z;
        [y0,rx,ry] = profile(stations,z);
        cap = Math.max(front-z,z-aft);
        // Optional wedge-shaped aperture tapering from the lips to the jaw hinge.
        if(gap&&z<gap[3]){
          const t = clamp01((z-gap[0])/(gap[3]-gap[0]));
          mid = gap[1]+t*(gap[4]-gap[1]);
          half = gap[2]*(1-t);
        }
      }
      const u = x/rx, v = (y-y0)/ry, k = Math.sqrt(u*u+v*v);
      const side = k<.001?-Math.min(rx,ry):k*(k-1)/Math.sqrt((u/rx)**2+(v/ry)**2);
      if(gap&&z<gap[3])return Math.max(side,cap,half-Math.abs(y-mid));
      return Math.max(side,cap);
    }
  };
}

// First-order approximate SDF for an ellipsoid pitched by `tilt` around the x-axis.
function ellipsoid(x,y,z,w,h,l,blend=ELLIPSOID_BLEND,tilt=0){
  const co = Math.cos(tilt), si = Math.sin(tilt);
  return {
    lo:[x-w,y-Math.abs(si)*l-Math.abs(co)*h,z-Math.abs(si)*h-Math.abs(co)*l],
    hi:[x+w,y+Math.abs(si)*l+Math.abs(co)*h,z+Math.abs(si)*h+Math.abs(co)*l],
    blend,
    dist(a,b,c){
      const u = (a-x)/w;
      const v = ((b-y)*co+(c-z)*si)/h;
      const r = ((c-z)*co-(b-y)*si)/l;
      const k = Math.sqrt(u*u+v*v+r*r);
      if(k<MIN_RADIUS)return -Math.min(w,h,l);
      return k*(k-1)/Math.sqrt(u*u/(w*w)+v*v/(h*h)+r*r/(l*l));
    }
  };
}

// Tapered capsule SDF from `a` (radius `from`) to `b` (radius `to`).
function capsule(a,b,from,to=from,blend=CAPSULE_BLEND){
  const [x,y,z] = a;
  const dx = b[0]-x, dy = b[1]-y, dz = b[2]-z;
  const inv = 1/(dx*dx+dy*dy+dz*dz||1);
  return {
    lo:a.map((n,i)=>Math.min(n-from,b[i]-to)),
    hi:a.map((n,i)=>Math.max(n+from,b[i]+to)),
    blend,
    dist(u,v,w){
      u -= x;
      v -= y;
      w -= z;
      const h = clamp01((u*dx+v*dy+w*dz)*inv);
      u -= dx*h;
      v -= dy*h;
      w -= dz*h;
      return Math.sqrt(u*u+v*v+w*w)-from-h*(to-from);
    }
  };
}

// Polynomial quadratic smooth minimum with blending radius `r`.
export function smoothUnion(a,b,r){
  if(!r)return Math.min(a,b);
  const overlap = Math.max(0,r-Math.abs(a-b));
  return Math.min(a,b)-.25*overlap*overlap/r;
}

/**
 * Extract a closed, outward-wound triangle mesh from SDF descriptors using
 * Surface Nets: each voxel spanning zero gets one vertex at the centroid of
 * its sign-changing edge crossings, and each sign-changing lattice edge emits
 * one indexed quad split into two triangles.
 */
export function extract(descriptors,step){
  const parts = descriptors.map(form);
  const pad = Math.max(...parts.map(o=>o.blend))+step*3;
  const origin = [0,1,2].map(i=>Math.min(...parts.map(o=>o.lo[i]))-pad);
  const size = origin.map((v,i)=>Math.ceil((Math.max(...parts.map(o=>o.hi[i]))+pad-v)/step)+1);
  const [nx,ny,nz] = size, layer = nx*ny, len = layer*nz;
  if(len>MAX_VOXELS)throw Error('Sculpt grid exceeds the actor budget');

  // Pass 1: splat each primitive's bounding box into the scalar distance lattice.
  const field = new Float32Array(len).fill(INITIAL_FIELD_VALUE);
  for(const part of parts){
    const [x0,y0,z0] = part.lo.map((v,i)=>Math.max(0,Math.floor((v-pad-origin[i])/step)));
    const [x1,y1,z1] = part.hi.map((v,i)=>Math.min(size[i]-1,Math.ceil((v+pad-origin[i])/step)));
    for(let z = z0;z<=z1;z++)for(let y = y0;y<=y1;y++){
      let n = z*layer+y*nx+x0;
      const yy = origin[1]+step*y, zz = origin[2]+step*z;
      for(let x = x0;x<=x1;x++,n++){
        const sd = part.dist(origin[0]+step*x,yy,zz);
        field[n] = smoothUnion(field[n],sd,part.blend);
      }
    }
  }

  // Pass 2: place one dual vertex per sign-changing cell and stitch quads around crossing edges.
  const stride = [1,nx,layer];
  const position = [], normal = [], uv = [], index = [];
  const vertexIds = new Int32Array(len).fill(-1);
  const corners = new Float32Array(8);
  const cornerOffsets = [0,1,nx,nx+1,layer,layer+1,layer+nx,layer+nx+1];

  for(let z = 0;z<nz-1;z++)for(let y = 0;y<ny-1;y++)for(let x = 0;x<nx-1;x++){
    const n = x+y*nx+z*layer;
    let mask = 0;
    for(let c = 0;c<8;c++){
      corners[c] = field[n+cornerOffsets[c]];
      if(corners[c]<0)mask |= 1<<c;
    }
    if(!mask||mask===255)continue;

    let px = 0, py = 0, pz = 0, count = 0;
    let gx = 0, gy = 0, gz = 0;
    for(let c = 0;c<8;c++){
      const v = corners[c];
      gx += c&1?v:-v;
      gy += c&2?v:-v;
      gz += c&4?v:-v;
      for(let axis = 1;axis<=4;axis *= 2){
        if(c&axis)continue;
        const w = corners[c+axis];
        if((v<0)===(w<0))continue;
        const t = v/(v-w);
        px += axis===1?t:c&1;
        py += axis===2?t:(c>>1)&1;
        pz += axis===4?t:(c>>2)&1;
        count++;
      }
    }

    px = origin[0]+(x+px/count)*step;
    py = origin[1]+(y+py/count)*step;
    pz = origin[2]+(z+pz/count)*step;
    const length = Math.sqrt(gx*gx+gy*gy+gz*gz)||1;
    const id = position.length/3;
    vertexIds[n] = id;
    position.push(px,py,pz);
    normal.push(gx/length,gy/length,gz/length);
    uv.push(pz+.19*Math.abs(px),py+.4*Math.abs(px));

    // Each of the 3 lattice edges touching corner 0 emits one quad shared by 4 adjacent cells.
    for(let axis = 0;axis<3;axis++){
      if((corners[0]<0)===(corners[1<<axis]<0))continue;
      const s = stride[(axis+1)%3], t = stride[(axis+2)%3];
      const a = vertexIds[n-s], b = vertexIds[n-s-t], c = vertexIds[n-t];
      if(a<0||b<0||c<0)continue;
      if(corners[0]<0)index.push(id,a,b,id,b,c);
      else index.push(id,c,b,id,b,a);
    }
  }

  const Indices = position.length/3<MAX_UINT16_VERTICES?Uint16Array:Uint32Array;
  return {
    position:new Float32Array(position),
    normal:new Float32Array(normal),
    uv:new Float32Array(uv),
    index:new Indices(index)
  };
}
