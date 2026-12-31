// Fidelity drives by the screens in the boat's own dash. They already show the
// chart and speed. This adds the depth, tide and bottom trace of the on-screen
// unit and stands in for it while the skipper can see them. The buttons that
// open the chart and the trace move over the glass.
import {Vector3} from 'three';
import {bendPoint,bodycam} from './bodycam.js';
import {ink,paper} from './dash96.js';
import {echogram} from './echo.js';

// The live screen is 512 by 288. The chart fills the square on its left.
const map=288,column=310;
export function boatFinder({instruments,camera,game,unit}){
  const corner=new Vector3(),shown={left:0,top:0,width:0,height:0};
  let active=false,now,trace;
  // Where the glass is on the page, or null when it is out of the picture. On a
  // phone held upright the dash reaches the edge, and a hard turn rolls nearly
  // half of it past. Keep it through that, and give up only once all of it has
  // gone, as when the skipper looks away.
  function outline(view){
    const {glass}=instruments,{position}=glass.geometry.attributes;
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(let i=0;i<position.count;i++){
      corner.fromBufferAttribute(position,i).applyMatrix4(glass.matrixWorld).project(camera);
      if(corner.z>1)return null;
      bendPoint(corner,camera.aspect);
      const x=(corner.x+1)*view.width/2,y=(1-corner.y)*view.height/2;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    const width=right-left,height=bottom-top,slack=active?1:.5;
    return left<-slack*width||right>view.width+slack*width||top<-slack*height||bottom>view.height+slack*height?null:
      {left,top,width,height};
  }
  // On a phone held upright, a left turn leans the dash off the right edge just
  // when its depth matters. Turn the skipper's head enough to keep all of it.
  // Ease off as the view leaves the bow, for a player looking around or a cast
  // over the side.
  instruments.frame=away=>{
    // A chest doesn't turn to look, and its lens is wide enough to see the dash.
    if(bodycam.bend)return;
    const {glass}=instruments,{position}=glass.geometry.attributes;
    let edge=1;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    for(let i=0;i<position.count;i++){
      corner.fromBufferAttribute(position,i).applyMatrix4(glass.matrixWorld).project(camera);
      if(corner.z<1)edge=Math.max(edge,corner.x);
    }
    const half=Math.tan(camera.fov*Math.PI/360)*camera.aspect;
    const turn=Math.atan(edge*half)-Math.atan(half);
    camera.rotateY(-Math.min(turn,.2)*Math.max(0,1-Math.abs(away)*5));
  };
  // Returns whether the boat's screens are standing in. Call it after the
  // camera moves. A rolling deck shifts the glass a little on every frame, so
  // let the buttons lag by a few pixels before touching the layout.
  function follow(aboard){
    const view=game.getBoundingClientRect(),at=aboard?outline(view):null;
    if(!at){
      if(active){
        active=false;
        game.classList.remove('boatFinder');
        for(const key of Object.keys(shown)){unit.style.removeProperty(key);shown[key]=0}
        unit.style.removeProperty('right');unit.style.removeProperty('bottom');
      }
      return false;
    }
    if(!active){
      active=true;
      game.classList.add('boatFinder');
      unit.style.right=unit.style.bottom='auto';
    }
    // A thumb needs more room than the glass has on a small screen.
    const extra=Math.max(0,44-at.height)/2;
    at.top-=extra;at.height+=2*extra;
    if(Object.keys(shown).some(key=>Math.abs(at[key]-shown[key])>5)){
      const from=unit.offsetParent.getBoundingClientRect();
      Object.assign(shown,at);
      unit.style.left=at.left+view.left-from.left+'px';unit.style.top=at.top+view.top-from.top+'px';
      unit.style.width=at.width+'px';unit.style.height=at.height+'px';
    }
    return true;
  }
  const read=reading=>{now=reading};
  // The dash redraws its chart, speed and heading first. Depth takes the
  // heading's place, since the chart already turns with the boat.
  instruments.finish=(c,old)=>{
    if(!now)return;
    const back=old?paper:'#11252b',label=old?ink:'#9fd1cb',figure=old?ink:'white';
    c.save();
    if(now.expanded){
      trace??=Object.assign(document.createElement('canvas'),{width:144,height:144});
      echogram(trace);
      c.imageSmoothingEnabled=false;c.drawImage(trace,0,0,map,map);
      // A gray LCD shows a strong echo dark, on a pale background.
      if(old)for(const [mode,color] of [['saturation','#808080'],['difference','#ffffff'],['multiply',paper]]){
        c.globalCompositeOperation=mode;c.fillStyle=color;c.fillRect(0,0,map,map);
      }
      c.globalCompositeOperation='source-over';
    }
    // The tide runs along the foot of the chart, or the current under the
    // trace. Keep it to the right, clear of the wheel's rim.
    c.fillStyle=back;c.fillRect(0,map-36,map,36);
    c.fillStyle=figure;c.textAlign='right';c.font='bold 25px monospace';
    c.fillText((now.current||now.tide).replace(/\s*\n\s*/g,'  ').toUpperCase(),map-8,map-10,map-12);
    c.textAlign='left';
    if(now.warning){
      c.fillStyle='#ffcb69';c.fillRect(map+10,0,512-map-10,138);
      c.fillStyle=ink;c.font='bold 22px monospace';c.fillText('SPEED KT',column+16,38);
      c.font='bold 70px monospace';c.fillText(now.speed,column+12,116,180);
    }
    // Shallow water lights the whole cell in the breathing alarm color.
    c.fillStyle=now.glow||back;c.fillRect(map+10,141,512-map-10,147);
    c.fillStyle=now.glow?ink:label;c.font='bold 24px monospace';c.fillText('DEPTH FT',column+16,171);
    c.fillStyle=now.glow?ink:figure;c.font='bold 88px monospace';c.fillText(now.depth,column+12,256,184);
    c.restore();
  };
  return {follow,read};
}
