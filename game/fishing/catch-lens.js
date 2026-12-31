import {clamp} from '../math.js';

// Screen-space gesture state only. Neither the catch nor the boat is an
// input to this lens. All coordinates are in CSS pixels, even on Retina.
export class CatchLens{
  points=new Map();
  constructor(){this.reset()}
  reset(){
    this.release();
    this.zoom=1;this.x=this.y=this.turn=0;
  }
  release(){
    this.points.clear();this.tap=null;this.lastTap=null;
  }
  fit(width,height,top,bottom,gap){
    this.cx=width*.5;
    this.span=Math.max(1,Math.min((bottom-top)*.85,width*1.53));
    // In landscape the caption and action can flank a much taller catch.
    if(gap){
      const span=Math.min((gap.bottom-top)*.85,(gap.right-gap.left)*1.5);
      if(span>this.span){
        this.span=span;
        this.cx=clamp(this.cx,gap.left+span/3,gap.right-span/3);
        bottom=gap.bottom;
      }
    }
    this.cy=top+(bottom-top)*.545;
    this.width=width;this.height=height;
    this.bound();
  }
  bound(){
    const excess=this.span*(this.zoom-1);
    this.x=clamp(this.x,-excess*.27,excess*.27);
    this.y=clamp(this.y,-excess*.5,excess*.5);
  }
  magnify(factor,x=this.cx,y=this.cy,dx=0,dy=0){
    const next=clamp(this.zoom*factor,1,4),scale=next/this.zoom;
    // Keep the same point under the fingertips as they spread and travel.
    this.x=(this.x+this.cx-x)*scale+x-this.cx+dx;
    this.y=(this.y+this.cy-y)*scale+y-this.cy+dy;
    this.zoom=next;this.bound();
  }
  down(id,x,y){
    if(this.points.size>=2)return;
    this.points.set(id,{x,y});
    this.tap=this.points.size===1?{x,y}:null;
    if(!this.tap)this.lastTap=null;
  }
  move(id,x,y){
    const p=this.points.get(id);
    if(!p)return;
    const dx=x-p.x,dy=y-p.y;
    if(this.tap&&Math.hypot(this.tap.x-x,this.tap.y-y)>7)this.tap=null;
    if(this.points.size===2){
      const [a,b]=this.points.values(),q=a===p?b:a;
      const old=Math.hypot(p.x-q.x,p.y-q.y),now=Math.hypot(x-q.x,y-q.y);
      this.magnify(Math.max(12,now)/Math.max(12,old),(p.x+q.x)/2,(p.y+q.y)/2,dx/2,dy/2);
    }else{
      this.turn+=dx*4.8/Math.min(510,this.width)/Math.sqrt(this.zoom);
      this.y+=dy;
      this.bound();
    }
    p.x=x;p.y=y;
  }
  up(id,time){
    if(!this.points.delete(id))return;
    if(this.tap&&time!=null){
      const {x,y}=this.tap,a=this.lastTap;
      if(a&&time-a.time<315&&Math.hypot(x-a.x,y-a.y)<34){
        if(this.zoom>1.01)this.reset();
        else this.magnify(2.25,x,y);
        this.lastTap=null;
      }else this.lastTap={x,y,time};
    }else this.lastTap=null;
    this.tap=null;
  }
}
