// The truck backs itself down unless the skipper turned that off. The ramp
// and the Settings page change the same remembered choice.
import {recall,remember} from './platform.js';

const key='shrimpin96.autoLaunch';
let choice;
export function autoLaunches(){
  return choice??=recall(key)!=='off';
}
export function rememberAutoLaunch(on){
  choice=on;
  remember(key,on?'on':'off');
}
