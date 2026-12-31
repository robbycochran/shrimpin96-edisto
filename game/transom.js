import {bottomEdges} from './hull.js';
import {pipe,surface,creased} from './shapes.js';

// Close the transom from its mould section. Cut the engine well down to
// the 25 inch mount and carry the molded lip around the notch.
export function transom(g,m,{section,aft,well,mount}){
  const edge=section.railTop[0][0];
  const skin=[...section.side,...section.chine.slice(1),...section.bottom.slice(1)].sort((a,b)=>b[1]-a[1]);
  const upper=skin.filter(p=>p[1]>mount+.01),lower=skin.filter(p=>p[1]<mount-.01);
  const f=(upper.at(-1)[1]-mount)/(upper.at(-1)[1]-lower[0][1]);
  const waist=upper.at(-1).map((v,i)=>v+(lower[0][i]-v)*f);
  for(const s of [-1,1])surface(g,m.ice,[...upper,waist].map(([x,y,z])=>[[s*well,y,z+.001],[s*x,y,z+.001]]),s<0);
  surface(g,m.ice,[waist,...lower].map(([x,y,z])=>[[-x,y,z+.001],[x,y,z+.001]]));
  for(const s of [-1,1])for(const name of ['railTop','steel','railBase']){
    surface(g,m[name],section[name].map(([x,y])=>{
      const out=aft+Math.max(0,x-edge);
      return [[s*well,y,out],[s*(edge-.01),y,out],[s*x,y,aft]];
    }),s<0);
  }
  // The lip follows the lean of the transom, if it has one.
  const [,sheer,back]=section.side[0],top=sheer+.074,slant=(back-waist[2])/(sheer-mount);
  const lip=(x,y)=>[x,y,back+.005+slant*(y-sheer)];
  pipe(g,m.lip,[lip(-well,top),lip(-well,.5),lip(-well+.02,.36),lip(-well+.08,mount),
    lip(well-.08,mount),lip(well-.02,.36),lip(well,.5),lip(well,top)],.02,48,false,8);
}

// A vee with a continuous sole. Stop the liner where the opening closes.
export function veeSide(g,{gel,ice,foam,rubber},id,sections,s,insert){
  for(const [name,material] of Object.entries({
    gunwale:gel,inside:gel,floor:foam,railTop:rubber,steel:insert,railBase:rubber,side:ice,chine:ice,bottom:ice
  })){
    const rows=[];
    for(const section of sections){
      if(!section[name])break;
      const row=section[name].map(([x,y,z])=>[s*x,y,z]);
      rows.push(row);
      if((name==='inside'||name==='floor')&&row.every(p=>!p[0]))break;
    }
    if(name==='bottom')creased(g,material,rows,bottomEdges(id),s<0);
    else if(name==='chine')creased(g,material,rows,[1],s<0);
    else surface(g,material,rows,(name==='inside'||name==='gunwale')?s>0:s<0);
  }
}
