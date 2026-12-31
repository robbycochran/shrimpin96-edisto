// Readers for the map, tide and light tables. scripts/pack.mjs writes them.
// Every symbol is one of 89 printable characters, so Brotli can give a common
// one a short code. Base64 spreads a symbol over two characters and hides it.
const symbols=89;
// Printable ASCII from % to ~ without the backslash.
function symbolAt(text,i){
  if(i>=text.length)throw Error('Incomplete table');
  const code=text.charCodeAt(i)-37;
  return code>55?code-1:code;
}
const signed=n=>n&1?-(n+1)/2:n/2;

// A symbol below base ends a number. The others carry digits, lowest first.
export function numbers(text,base){
  let i=0;
  function next(){
    let value=0,scale=1,symbol=symbolAt(text,i++);
    while(symbol>=base){
      value+=(symbol-base)*scale;
      scale*=symbols-base;
      symbol=symbolAt(text,i++);
    }
    return value+symbol*scale;
  }
  return {
    next,
    symbol:()=>symbolAt(text,i++),
    signed:()=>signed(next()),
    end(){if(i!==text.length)throw Error('Oversized table')}
  };
}

// A smooth grid of bytes. Each cell adds a correction to the middle one of
// its left neighbour, the cell above and the plane through both.
export function unpackPlane(text,width,length){
  const from=numbers(text,80),pad=width+1;
  const grid=new Uint8Array(pad+length);
  for(let i=pad;i<grid.length;i++){
    const left=grid[i-1],up=grid[i-width],plane=left+up-grid[i-pad];
    const low=left<up?left:up,high=left<up?up:left;
    grid[i]=(plane<low?low:plane>high?high:plane)+from.signed();
  }
  from.end();
  return grid.subarray(pad);
}

// A square map of labels as runs along each row. Most runs end within a few
// cells of where the run above them ends, and most repeat its label. One
// symbol holds both facts. Label counts too large for it follow as a number.
// Calls run(label,start,end) from the first cell to the last.
export function unpackRuns(text,side,labels,run){
  const wide=labels>8,slots=wide?2:labels+1,far=(symbols/slots|0)-1;
  const len=text.length,base=60,radix=symbols-base;
  let pos=0;
  function readNext(){
    if(pos>=len)throw Error('Incomplete table');
    let code=text.charCodeAt(pos++)-37;
    let sym=code>55?code-1:code;
    if(sym<base)return sym;
    let value=0,scale=1;
    do{
      value+=(sym-base)*scale;
      scale*=radix;
      if(pos>=len)throw Error('Incomplete table');
      code=text.charCodeAt(pos++)-37;
      sym=code>55?code-1:code;
    }while(sym>=base);
    return value+sym*scale;
  }
  // Where the runs of the row above end, with their labels.
  let ends=new Uint16Array(side+1),marks=new Uint8Array(side+1);
  let nextEnds=new Uint16Array(side+1),nextMarks=new Uint8Array(side+1);
  ends[0]=side;
  const total=side*side;
  for(let row=0;row<total;row+=side){
    let above=0,count=0;
    for(let x=0;x<side;count++){
      while(ends[above]<=x)above++;
      if(pos>=len)throw Error('Incomplete table');
      const raw=text.charCodeAt(pos++)-37;
      const symbol=raw>55?raw-1:raw;
      const offset=symbol/slots|0,slot=symbol-offset*slots;
      const end=offset===far?x+1+readNext():ends[above]+(offset&1?-(offset+1)/2:offset/2);
      const label=!slot?marks[above]:wide?readNext():slot-1;
      if(!(end>x&&end<=side&&label<labels))throw Error('Invalid run');
      run(label,row+x,row+end);
      nextEnds[count]=x=end;
      nextMarks[count]=label;
    }
    const holdEnds=ends;ends=nextEnds;nextEnds=holdEnds;
    const holdMarks=marks;marks=nextMarks;nextMarks=holdMarks;
  }
  if(pos!==len)throw Error('Oversized table');
}
