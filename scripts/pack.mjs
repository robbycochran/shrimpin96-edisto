// Writers for the tables that game/packed.js reads. Both sides are exact.
// The text looks larger than base64 but takes far fewer bytes as Brotli.
const symbols=89;
const letter=n=>String.fromCharCode(37+n+(n>=55?1:0));
const zigzag=n=>n<0?-2*n-1:2*n;

export function packNumber(value,base){
  let text='';
  while(value>=base){
    text+=letter(base+value%(symbols-base));
    value=Math.floor(value/(symbols-base));
  }
  return text+letter(value);
}
export const packSigned=(value,base)=>packNumber(zigzag(value),base);

export function packPlane(grid,width){
  const at=i=>i<0?0:grid[i];
  let text='';
  for(let i=0;i<grid.length;i++){
    const left=at(i-1),up=at(i-width),plane=left+up-at(i-width-1);
    const guess=Math.max(Math.min(left,up),Math.min(Math.max(left,up),plane));
    text+=packSigned((grid[i]-guess)<<24>>24,80);
  }
  return text;
}

export function packRuns(grid,side,labels){
  const wide=labels>8,slots=wide?2:labels+1,far=Math.floor(symbols/slots)-1;
  if(grid.length!==side*side)throw Error('The map is not square');
  let text='',above=[[side,0]];
  for(let row=0;row<grid.length;row+=side){
    const runs=[];
    for(let x=0,k=0;x<side;){
      const label=grid[row+x];
      if(label>=labels)throw Error('Unknown label '+label);
      let end=x+1;
      while(end<side&&grid[row+end]===label)end++;
      while(above[k][0]<=x)k++;
      const offset=zigzag(end-above[k][0]),same=label===above[k][1],near=offset<far;
      text+=letter((near?offset:far)*slots+(same?0:wide?1:label+1));
      if(!near)text+=packNumber(end-x-1,60);
      if(!same&&wide)text+=packNumber(label,60);
      runs.push([end,label]);
      x=end;
    }
    above=runs;
  }
  return text;
}

// High and low waters as minutes and millimetres. An interval resembles the
// one two days of tides earlier. A height follows the last one of its kind.
export function packTides(extremes){
  let minutes='',heights='';
  const time=i=>i<0?0:extremes[i*2],height=i=>i<0?0:extremes[i*2+1];
  const step=i=>time(i)-time(i-1);
  for(let i=0;i*2<extremes.length;i++){
    minutes+=packSigned(step(i)-step(i-4),45);
    heights+=packSigned(height(i)-height(i-2)-height(i-4)+height(i-6),45);
  }
  return {count:extremes.length/2,minutes,heights};
}
