// Original three-ink back prints for a fictional Lowcountry souvenir rack.
// Artwork is drawn once per selection, shared by skippers and their previews.
import {paint} from '../shapes.js';
import {randomSeed} from '../math.js';

const prints=new Map();
export function souvenir(id){
  if(!prints.has(id))prints.set(id,paint(512,512,c=>draw(c,id)));
  return prints.get(id);
}
function draw(c,id){
  const blue='#0d2439',bone='#f9e5b2',hot=id===6?'#fdab39':'#e9542e';
  const rng=randomSeed(906+id);
  c.textAlign='center';c.lineJoin=c.lineCap='round';
  function stamp(path,fill,line,w=7){
    const p=new Path2D(path);
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(line){c.lineWidth=w;c.strokeStyle=line;c.stroke(p)}
  }
  function disc(x,y,r,color,line,w){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);
    c.fillStyle=color;c.fill();
    if(line){c.lineWidth=w;c.strokeStyle=line;c.stroke()}
  }
  function type(txt,y,size,width,ink=bone,edge=blue,style='italic 1000',family='Arial Black, Arial'){
    c.font=style+' '+size+'px '+family;
    if(edge){c.strokeStyle=edge;c.lineWidth=size*.145;c.strokeText(txt,256,y,width)}
    c.fillStyle=ink;c.fillText(txt,256,y,width);
  }
  c.translate(256,256);c.rotate(-.068);c.translate(-256,-256);
  if(id===3){
    disc(256,232,188,blue,bone,10);disc(256,232,172,hot,bone,4);
    // Trawler in silhouette, two spreader arms, gulls and a half-set sun.
    disc(256,242,114,bone);
    stamp('M74 251H438L404 302H109Z',blue);
    for(const side of [-1,1]){
      c.save();c.translate(256,0);c.scale(side,1);
      stamp('M18 228L132 101 53 219M0 74L110 134 127 207M0 142L97 184',null,blue,6);
      stamp('M66 85q10 -9 18 1q6 -11 18 -10',null,blue,5);
      c.restore();
    }
    stamp('M256 72V216M233 105H279',null,blue,8);
    stamp('M128 217H173V173H228V136H291V169H316V210L386 188 348 248H144Z',blue,blue);
    for(let i=0;i<3;i++)c.fillRect(235+i*17,146,12,19);
    type('B&B',365,152,386);type('SEAFOOD',417,58,378,hot);
    type('BENNETT’S POINT  •  SC',454,27,337,bone,blue,'900');
  }else if(id===4){
    // A prawn curled into a harvest moon and a fan tail.
    disc(256,200,146,blue,bone,10);
    stamp('M165 280C33 67 348 16 392 185Q408 256 302 276L408 322Q386 344 346 327Q342 368 289 339L268 270Q344 218 286 176Q214 143 176 243L158 257Z',hot,bone,9);
    stamp('M181 229Q72 217 59 151M176 247Q128 267 66 251M170 99L231 179M279 82L261 162M349 115L303 178M389 182L317 199M378 245L313 221M342 267L297 244',null,blue,8);
    disc(170,182,12,bone,blue,6);
    type('Flowers',362,123,444,bone,blue,'italic 900','Georgia');
    type('SEAFOOD CO.',411,52,385,hot);
    type('EDISTO ISLAND   •   HWY 174',451,26,369,blue,bone,'900');
  }else if(id===5){
    // Grocery-bag sunburst, hand-cut mane, bargain bin price flash.
    stamp('M256 38L301 80L362 65L374 122L423 158L397 216L405 267L338 277L310 319H202L174 277L107 267L115 216L89 158L138 122L150 65L211 80Z',blue,bone,11);
    stamp('M165 140L148 99L200 113Q256 82 312 113L364 99L347 140L318 228 256 277 194 228Z',bone);
    stamp('M182 144L237 169L206 172ZM330 144L275 169L306 172ZM227 193H285L256 217Z',blue);
    stamp('M256 215V233M221 229Q236 249 256 233Q277 249 291 229',null,blue,7);
    type('FOOD LION',369,95,461,bone,blue,'1000');
    type('JUNGLE ROAD',417,47,367,hot);type('ICE   •   BAIT   •   BEANS',457,29,339,bone,blue,'900');
  }else if(id===6){
    disc(256,215,171,blue,bone,9);
    disc(259,216,134,hot);
    for(let j=0;j<6;j++)stamp(`M110 ${192+j*17}H401`,null,blue,4+j);
    stamp('M132 265H207V172L168 178 251 122 353 172H324V265H410V318H118Z',blue);
    stamp('M223 185H308V213H223Z',bone);
    stamp('M251 177V221M281 177V221M149 220H347M169 224V275M345 224V275',null,blue,7);
    type('Pressley’s',354,110,469,bone,blue,'italic 900','Georgia');
    type('AT THE MARINA',403,46,393,hot);
    type('BIG BAY CREEK   •   SC',444,28,326);
  }else{
    disc(256,213,170,hot,bone,10);disc(256,213,151,blue,bone,5);
    stamp('M176 294V122Q176 92 203 92H290Q314 92 314 120V294M315 177C381 182 302 269 368 263C406 258 348 144 364 137L338 102',null,bone,11);
    stamp('M197 119H293V184H197Z',bone);
    stamp('M212 164Q244 119 279 164M245 164L260 136',null,blue,7);
    type('96',258,79,112,hot);
    type('Whaley’s',363,119,456,bone);
    type('FILL ’ER UP!',416,51,344,hot);
    type('EDISTO BEACH   •   SC',454,28,309,bone,blue,'900');
  }
  c.globalCompositeOperation='destination-out';
  c.globalAlpha=.58;
  for(let i=0;i<4100;i++)c.fillRect(rng()*512,rng()*512,rng()*5,.6+rng()*2);
}
