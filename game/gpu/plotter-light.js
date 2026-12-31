// The screen, lip and wheel all move with the dash. Work in their own
// coordinates so the highlight stays beside the glass through a bank or turn.
import {Color,Quaternion,Vector3} from 'three';
import {abs,dot,max,normalize,normalGeometry,positionGeometry,smoothstep,uniform,vertexColor} from 'three/tsl';
import {lighting} from '../sky.js';
import {link} from './air.js';
import {fall} from './shore.js';

export function plotterLight(dash,tint){
  const wheel=dash.getObjectByName('Steering wheel');
  const screen=dash.children.find(o=>o.material?.name==='Chartplotter');
  if(!wheel||!screen)return;
  // Visiting boats share the materials but not the skipper's backlight.
  const dark=new Color(0),night=link(lighting.night);
  const light=parent=>uniform('color').onObjectUpdate(({object})=>object.parent===parent?tint:dark).mul(night);

  // A soft return under the lower bezel, only on the light fiberglass.
  // The radio, knobs and shaft are part of this same batch.
  const p=positionGeometry,ink=vertexColor().rgb;
  const under=fall(.085,.216,abs(p.x.sub(screen.position.x))).mul(
    fall(.003,.039,abs(p.y.add(.104))),smoothstep(.018,.054,p.z),max(0,normalGeometry.z));
  const lip=light(dash).mul(ink,under,.34);

  // Take the center of the glass into the wheel's rotating frame once
  // per draw. The nearest arc catches the wide source along its inner edge.
  const inverse=new Quaternion();
  const center=uniform(new Vector3()).onObjectUpdate((frame,self)=>
    self.value.copy(screen.position).sub(wheel.position).applyQuaternion(inverse.copy(wheel.quaternion).invert()));
  const ray=center.sub(p);
  const facing=smoothstep(-.57,.55,dot(normalize(normalGeometry),normalize(ray)));
  const reach=fall(.039,.192,dot(ray,ray));
  const rim=light(wheel).mul(ink,reach,facing,.5);
  return {lip,rim};
}
