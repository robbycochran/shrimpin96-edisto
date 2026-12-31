import {describe} from '../finishes.js';
import {box,finish,paint} from '../shapes.js';
import {randomSeed} from '../math.js';

// A distant pane can shrink to a single pixel. Widen the reflected
// highlight before it can flash between sun and shade in one frame.
export function windowGlass(color,roughness,metal,options){
  const glass=describe(finish(color,roughness,metal,options),{glass:true});
  return glass;
}

// Interior light, curtains and half-open blinds, baked once. Remapping the
// box UVs keeps all windows in one batch, including the quiet dark rooms.
export function windows(){
  const rand=randomSeed(321228),n=192;
  const atlas=paint(n*4,n*2,c=>{
    for(let i=0;i<8;i++){
      c.save();c.translate(i%4*n,Math.floor(i/4)*n);
      c.beginPath();c.rect(0,0,n,n);c.clip();
      const x=n*(.26+.53*rand()),y=n*(.21+.3*rand());
      const glow=c.createRadialGradient(x,y,3,x,y,131);
      glow.addColorStop(0,i===6?'#b2dbec':'#fffde4');
      glow.addColorStop(.16,i===6?'#89aebd':'#ffde99');
      glow.addColorStop(.68,i===6?'#67787d':'#b88052');
      glow.addColorStop(1,'#533e33');
      c.fillStyle=glow;c.fillRect(0,0,n,n);
      c.fillStyle='#28191073';
      c.fillRect(0,124+rand()*21,n,76);
      for(let j=0;j<11;j++)c.fillRect(rand()*n,102+rand()*64,8+rand()*24,96);
      for(const side of [0,1]){
        const w=12+rand()*47;
        c.fillStyle='#281a11be';c.fillRect(side*n,0,side?-w:w,n);
        c.fillStyle='#dbc69c38';
        for(let j=0;j<w-6;j+=7)c.fillRect(side?n-j-6:j,0,3,n);
      }
      const reach=[24,124,174,20,68,5,38,130][i];
      for(let j=0;j<reach;j+=6){
        c.fillStyle='#ecdfb74a';c.fillRect(0,j,n,3);
        c.fillStyle='#2b1f16a4';c.fillRect(0,j+3,n,2);
      }
      c.fillStyle='#1e1d1cb5';c.fillRect(n*.5,0,4,n);
      c.lineWidth=13;c.strokeStyle='#1c2020';c.strokeRect(0,0,n,n);
      c.fillStyle=['#111a21f9','#191714d8','#151614fe','#1f111042','#1c131185','#50312a23','#26303781','#12090657'][i];
      c.fillRect(0,0,n,n);c.restore();
    }
  });
  // A little daylight on the blinds keeps the unlit rooms distinct
  // between sunrise and dusk. The dark panes reflect the shared sky.
  const material=windowGlass(0x495d6c,.19,.48,{emissiveMap:atlas,emissive:0xffffff});
  function pane(group,x,y,z,w,h,d,id=Math.floor(rand()*8)){
    const b=box(group,material,x,y,z,w,h,d),uv=b.geometry.attributes.uv;
    for(let k=0;k<uv.count;k++){
      uv.setXY(k,(id%4+.018+.964*uv.getX(k))*.25,(1-Math.floor(id/4)+.018+.964*uv.getY(k))*.5);
    }
    return b;
  }
  const light=(night,dusk)=>{
    material.emissiveIntensity=.089+.17*dusk+.89*night;
  };
  return {pane,light};
}
