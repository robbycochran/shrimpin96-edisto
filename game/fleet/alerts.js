import {el} from '../hud.js';
import {homeScreen} from '../display.js';
import {services,post} from './services.js';
import {landing} from './estuary.js';
import {recall,remember} from '../platform.js';

export async function alerts(){
  if(!services.alerts)return;
  const button=el('alertAction'),hint=el('alertHint');
  const ask=el('alertPrompt'),allow=el('allowAlerts');
  el('alertMenu').hidden=false;
  const mobileSafari=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(mobileSafari&&!homeScreen()){
    hint.textContent='For join alerts, use Safari → Share → Add to Home Screen. Open the new icon.';
    return;
  }
  if(!('serviceWorker' in navigator)||!window.PushManager||!window.Notification){
    hint.textContent='This browser doesn’t support game alerts.';return;
  }
  let registration,key,busy=false,enabled=false,closed=false;
  const paused='Join alerts are paused while the fleet is closed.';
  function display(on,message){
    enabled=on;
    button.textContent=on?'Alerts on':'Alerts off';
    button.setAttribute('aria-pressed',String(on));hint.textContent=message;
    button.hidden=false;
  }
  function dismiss(){
    remember('edisto-asked','1');ask.hidden=true;
  }
  async function activate(){
    if(busy||closed)return;
    busy=button.disabled=allow.disabled=true;
    try{
      // Keep this call inside the actual gesture for iOS.
      const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
      dismiss();
      if(permission!=='granted'){
        display(false,'Allow notifications in device settings to hear when a tester joins.');return;
      }
      const mgr=registration.pushManager;
      const subscription=await mgr.getSubscription()||await mgr.subscribe({userVisibleOnly:true,applicationServerKey:key});
      await post('on',{subscription});remember('edisto-alerts','on');
      display(true,'One alert when another tester joins. Tap to turn off.');
    }catch{
      dismiss();display(false,'Couldn’t enable alerts. Tap to retry.');
    }finally{busy=button.disabled=allow.disabled=false}
  }
  button.onclick=async()=>{
    if(!enabled)return activate();
    button.disabled=true;
    try{
      const sub=await registration.pushManager.getSubscription();
      if(sub&&!await sub.unsubscribe())throw Error();
      remember('edisto-alerts','off');dismiss();
      display(false,closed?paused:'Tap to get a join alert.');
      button.hidden=closed;
      await post('off').catch(()=>{});
    }catch{hint.textContent='Couldn’t turn off alerts. Try again.'}
    finally{button.disabled=false}
  };
  allow.onclick=activate;el('skipAlerts').onclick=dismiss;
  try{
    await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
    registration=await navigator.serviceWorker.ready;
    const data=await (await fetch(landing,{cache:'no-store'})).json();
    if(data.closed){
      closed=true;
      // Keep any subscription for when the fleet reopens, and keep a way out.
      if(await registration.pushManager.getSubscription())display(true,paused+' Tap to turn off.');
      else hint.textContent=paused;
      return;
    }
    if(!data.publicKey)throw Error();
    const text=data.publicKey.replace(/-/g,'+').replace(/_/g,'/');
    key=Uint8Array.from(atob(text),c=>c.charCodeAt(0));
    display(false,'Notify me when another tester joins.');
    if(Notification.permission==='granted'&&recall('edisto-alerts')!=='off')await activate();
    else if(homeScreen()&&!recall('edisto-asked')&&Notification.permission==='default')ask.hidden=false;
  }catch{hint.textContent='Join alerts unavailable. Reopen to retry.'}
}
