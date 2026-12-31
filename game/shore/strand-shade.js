import {DataTexture,LinearFilter,RedFormat,Vector2} from 'three';

// The basin-wide shadow grid cannot resolve individual sea oats and
// narrow limbs. Stamp projected capsules into a small, world-aligned
// patch. Rebuild only when the boat crosses a cell or the light changes.
export const span=192;
export function strandShade(mobile){
  const scale=mobile?3:4,n=span*scale;
  const data=new Uint8Array(n*n);
  const texture=new DataTexture(data,n,n,RedFormat);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  const origin=new Vector2(),prior=new Vector2(),pieces=[];
  let empty=true,extent=0;
  function capsule(x,z,u,v,r,strength){
    const dx=u-x,dz=v-z,k=1/Math.max(.0001,dx*dx+dz*dz);
    const x0=Math.max(0,Math.ceil(Math.min(x,u)-r)),x1=Math.min(n-1,Math.max(x,u)+r);
    const z0=Math.max(0,Math.ceil(Math.min(z,v)-r)),z1=Math.min(n-1,Math.max(z,v)+r);
    const inverse=1/(r*r);
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const t=Math.min(1,Math.max(0,((i-x)*dx+(j-z)*dz)*k));
      const d=((i-x-t*dx)**2+(j-z-t*dz)**2)*inverse;
      if(d<1)data[j*n+i]=Math.max(data[j*n+i],strength*(1-d)*(1-d));
    }
  }
  function update(x,z,light,chunks){
    const cx=Math.round(x/32)*32,cz=Math.round(z/32)*32;
    const slope=1/Math.max(.155,light.y);
    const dx=-light.x*slope,dz=-light.z*slope;
    // The almanac moves every frame. Wait until even the tallest tip
    // could move a quarter of a texel, measured from the last upload.
    // Crossing one of the 32 m cells still refreshes the whole patch.
    const shift=(prior.x-dx)**2+(prior.y-dz)**2;
    let count=0,changed=cx!==origin.x||cz!==origin.y||shift*extent*extent>=.25**2;
    // A staged bank can replace tiles in the same Map. Its stamped
    // arrays are immutable, so check only the nearby identities.
    for(const {ix,iz,shade} of chunks.values()){
      if(!shade.length||Math.abs(ix*128+64-cx)>208||Math.abs(iz*128+64-cz)>208)continue;
      if(pieces[count]!==shade)changed=true;
      pieces[count++]=shade;
    }
    if(!changed&&count===pieces.length)return;
    pieces.length=count;
    origin.set(cx,cz);prior.set(dx,dz);extent=0;
    const offset=n*.5-.5;
    const wasEmpty=empty;
    if(!wasEmpty)data.fill(0);
    empty=true;
    for(const shade of pieces){
      for(let i=0;i<shade.length;i+=7){
        const ax=shade[i]-cx,az=shade[i+1]-cz;
        if(Math.abs(ax)>142||Math.abs(az)>142)continue;
        const h=shade[i+2],q=shade[i+5],width=shade[i+6];
        extent=Math.max(extent,h*scale,q*scale);
        const u=shade[i+3]-cx,v=shade[i+4]-cz;
        const x=(ax+dx*h)*scale+offset,z=(az+dz*h)*scale+offset;
        const bx=(u+dx*q)*scale+offset,bz=(v+dz*q)*scale+offset;
        // Negative radius denotes broad, porous grass or low brush.
        const crown=width<0;
        const r=.84+scale*(crown?-width:width*1.64+.023*(h+q));
        if(Math.min(x,bx)>n+r||Math.min(z,bz)>n+r||Math.max(x,bx)<-r||Math.max(z,bz)<-r)continue;
        empty=false;
        capsule(x,z,bx,bz,r,crown?153:Math.min(237,355*width*scale/r));
      }
    }
    if(!empty||!wasEmpty)texture.needsUpdate=true;
  }
  return {texture,origin,update};
}
