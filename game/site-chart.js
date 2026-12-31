import {excursions,piers,oldPier,wrecks} from './sites.js';

// The tilted mast doubles as a tap target. A broken line marks a
// fully submerged hull. Groups condense to one icon at basin scale.
export const basinExcursion=p=>p.name==='Botany Bay'||p.name==='Morgan Island';
export const showWrecks=zoom=>zoom>.19;
function wreckMark(c,x,y,r,under,heading=0){
  c.save();c.translate(x,y);c.rotate(heading);c.scale(r,r);
  c.beginPath();
  c.moveTo(-8,0);c.lineTo(-4,4);c.lineTo(5,4);c.lineTo(8,-1);c.lineTo(-8,0);
  c.moveTo(0,-1);c.lineTo(-3,-8);c.moveTo(-5,-4);c.lineTo(1,-6);
  c.lineJoin='round';c.lineCap='round';
  c.lineWidth=4;c.strokeStyle='#052533';c.stroke();
  c.lineWidth=1.9;c.strokeStyle=under?'#bfe1fe':'#ffc0a0';c.stroke();
  if(under){
    c.setLineDash([2,3]);c.beginPath();c.moveTo(-10,7.8);c.lineTo(10,7.8);c.stroke();
  }
  c.restore();
}
export function minimapSites(c,boat,scale){
  function pos(p){return [(p.x-boat.x)*scale,(p.z-boat.z)*scale]}
  if(Math.abs(boat.z-piers[20].z)<1450&&Math.abs(boat.x-piers[20].x)<800){
    c.beginPath();
    for(const p of piers)c.lineTo(...pos(p));
    c.strokeStyle='#f2dcc6';c.lineWidth=6;c.stroke();
  }
  for(const w of wrecks){
    const [x,y]=pos(w);
    if(x*x+y*y<208**2)wreckMark(c,x,y,2.2,w.kind==='submerged',boat.yaw);
  }
  for(const {site} of excursions){
    const [x,y]=pos(site);
    if(site.kind||x*x+y*y>208**2)continue;
    c.beginPath();c.arc(x,y,8,0,2*Math.PI);c.fillStyle='#ffdb72';c.fill();
    c.strokeStyle='#062733';c.lineWidth=3;c.stroke();
  }
}
export function chartSites(c,X,Y,zoom,compact,active,caption,reserve){
  if(zoom>.037){
    c.beginPath();
    for(const {x,z} of piers)c.lineTo(X(x),Y(z));
    c.lineWidth=Math.max(2,15.8*zoom);c.strokeStyle='#d9d2bc';c.stroke();
    c.lineWidth=Math.max(.7,8*zoom);c.strokeStyle='#685e53';c.stroke();
    const [[a,b],[u,v]]=oldPier;
    c.beginPath();c.moveTo(X(a),Y(b));c.lineTo(X(u),Y(v));
    c.lineWidth=Math.max(1.1,6*zoom);c.strokeStyle='#b69d76';c.stroke();
  }
  for(const p of excursions){
    if(compact&&!basinExcursion(p))continue;
    const {x,z,kind}=p.site;
    if(kind){
      if(!showWrecks(zoom))wreckMark(c,X(x),Y(z),compact?.73:.9,false);
    }else{
      const a=X(x),b=Y(z),r=compact?4.3:5.8;
      c.beginPath();c.moveTo(a,b-r);c.lineTo(a+r,b);c.lineTo(a,b+r);c.lineTo(a-r,b);c.closePath();
      c.lineWidth=1.6;c.strokeStyle='#061e2e';c.stroke();c.fillStyle='#ffe395';c.fill();
    }
    if(active!==p&&
      !(kind&&showWrecks(zoom))){
      caption(X(x),Y(z)-13,p.name,'#ffe6a9',2);
    }
  }
  if(!showWrecks(zoom))return;
  for(const w of wrecks){
    const x=X(w.x),y=Y(w.z);
    reserve(x,y);
    wreckMark(c,x,y,1.1,w.kind==='submerged');
    if(w!==active.site)caption(x,y+(w.kind==='mast'?-16:23),w.label,'#ffdfbf',1);
  }
}
