// In-game feedback and radio-issue composer.
// Drafts live in per-tab sessionStorage; saving never sends them. Only clicking
// Send can arm an automatic online retry, and editing or closing disarms it.
import {services} from './fleet/services.js';
import {el} from './hud.js';
import {landing} from './fleet/estuary.js';

const DRAFT_KEY='shrimpin96.note';
const SUBMIT_TIMEOUT_MS=8500;
const TOPICS={
  Issue:['What went wrong?','What were you doing when it happened?'],
  Idea:['What would you change?','What would make your next trip better?'],
  Highlight:['What stood out?','Tell us about a good moment on the water.'],
};

export function feedbackPrompt(kind,radioNote){
  if(radioNote&&kind==='Issue'){
    return {
      question:'What happened on the radio?',
      placeholder:'Could you hear the other boat? Could they hear you?',
    };
  }
  const [question,placeholder]=TOPICS[kind];
  return {question,placeholder};
}

export function formatShareNote(kind,noteText,tripDetailsText=''){
  return 'Shrimpin’ ’96 · '+kind+'\n'+noteText+(tripDetailsText?'\n'+tripDetailsText:'');
}

export function feedback(build,describe,quiet){
  const live=services.feedback;
  const panel=el('feedbackPanel');
  const form=el('noteForm');
  const note=el('note');
  const attach=el('includeTrip');
  const send=el('submitNote');
  const status=el('noteStatus');
  const done=el('noteDone');
  const button=el('feedback');
  const kind=form.elements.kind;
  const canShare=!!navigator.share;
  const actionLabel=live?'Send feedback':canShare?'Share note':'Copy note';

  let details,sending=false,waiting=false,closes=0,requestID,radioNote=false;

  el('privacy').textContent=live
    ?'Private to the game owner. Leave out personal info.'
    :'Drafts stay in this tab. '+(canShare?'Choose where to share your note.':'Copy your note to share it yourself.');

  function setStatus(text='',isError=false){
    status.textContent=text;
    status.toggleAttribute('data-error',isError);
  }

  function update(){
    const {question,placeholder}=feedbackPrompt(kind.value,radioNote);
    el('noteQuestion').textContent=question;
    note.placeholder=placeholder;
    el('characters').textContent=note.value.length+' / '+note.maxLength;
    el('tripDetails').hidden=!attach.checked;
    button.toggleAttribute('data-draft',!!note.value.trim());
    send.textContent=sending?'Sending…':waiting?'Retry now':actionLabel;
    send.disabled=sending||!note.value.trim();
    note.readOnly=sending;
    form.querySelector('fieldset').disabled=attach.disabled=sending;
  }

  try{
    const draft=JSON.parse(sessionStorage.getItem(DRAFT_KEY));
    if(typeof draft?.text==='string'&&Object.hasOwn(TOPICS,draft.kind)){
      note.value=draft.text.slice(0,note.maxLength);
      kind.value=draft.kind;
      radioNote=draft.radio===true;
      attach.checked=draft.include!==false;
    }
  }catch{}

  function saveDraft(){
    const draft={text:note.value,kind:kind.value,include:attach.checked,radio:radioNote};
    try{sessionStorage.setItem(DRAFT_KEY,note.value.trim()?JSON.stringify(draft):'')}catch{}
  }

  function onEdit(){
    waiting=false;
    requestID=null;
    setStatus();
    update();
    saveDraft();
  }

  function syncViewportLayout(){
    const vp=window.visualViewport;
    if(!vp||!panel.open)return;
    panel.style.setProperty('--available',vp.height+'px');
    panel.style.setProperty('--keyboard-top',vp.offsetTop+'px');
    panel.style.setProperty('--keyboard-bottom',Math.max(0,innerHeight-vp.height-vp.offsetTop)+'px');
    if(document.activeElement===note)note.scrollIntoView({block:'nearest'});
  }

  function open(isRadio){
    if(panel.open||sending)return;
    quiet?.();
    if(!note.value.trim()){
      radioNote=isRadio;
      kind.value='Issue';
    }
    const screen=innerWidth+'×'+innerHeight;
    details={build:build||'local',screen,trip:describe()};
    el('tripDetails').textContent=details.trip+' · '+screen+' · '+details.build;
    form.hidden=false;
    done.hidden=true;
    setStatus();
    update();
    panel.showModal();
    panel.scrollTop=0;
    syncViewportLayout();
    if(!matchMedia('(any-pointer:coarse)').matches)note.focus();
  }

  async function submit(){
    const trimmed=note.value.trim();
    if(!panel.open||sending||!trimmed)return;
    const payload={
      action:'feedback',
      kind:radioNote&&kind.value==='Issue'?'Radio':kind.value,
      note:trimmed,
      ...(attach.checked?details:{}),
    };
    // Closing the form cancels the retry for this send, even if it fails later.
    const closesBefore=closes;
    sending=true;
    waiting=false;
    update();
    setStatus();
    try{
      if(live){
        if(!navigator.onLine){
          waiting=true;
          setStatus('Offline. Keep this open to retry automatically, or close to save the draft.',true);
          return;
        }
        // Keep the same requestID on retry in case the first acknowledgement was lost.
        requestID??=crypto.randomUUID();
        const res=await fetch(landing,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...payload,requestID}),
          signal:AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
        });
        if(!res.ok||!(await res.json()).saved)throw Error();
      }else{
        const shareBody=formatShareNote(payload.kind,payload.note,attach.checked?el('tripDetails').textContent:'');
        if(canShare)await navigator.share({text:shareBody});
        else await navigator.clipboard.writeText(shareBody);
      }
      form.reset();
      requestID=null;
      saveDraft();
      form.hidden=true;
      done.hidden=false;
      setStatus(live?'Thanks, your note was sent.':canShare?'Note shared.':'Copied to your clipboard.');
      done.focus({preventScroll:true});
      panel.scrollTop=0;
    }catch(error){
      if(live){
        waiting=!navigator.onLine&&closes===closesBefore;
        setStatus(
          waiting
            ?'Offline. Keep this open to retry when you reconnect.'
            :'Couldn’t send. Your draft is here. Try again.',
          true,
        );
      }else if(error.name!=='AbortError'){
        note.focus();
        note.select();
        setStatus('Copy the selected text to keep your note.',true);
      }
    }finally{
      sending=false;
      update();
    }
  }

  button.onclick=()=>open(false);
  el('radioFeedback').onclick=()=>open(true);
  form.oninput=onEdit;
  form.onsubmit=e=>{
    e.preventDefault();
    submit();
  };
  panel.onclose=()=>{
    closes++;
    waiting=false;
  };
  done.onclick=el('dismissNote').onclick=()=>panel.close();
  window.addEventListener('online',()=>{if(waiting)submit()});
  window.visualViewport?.addEventListener('resize',syncViewportLayout);
  window.visualViewport?.addEventListener('scroll',syncViewportLayout);
  update();

  // Attaching a session summary edits the draft; it never arms a send or retry.
  return summary=>{
    if(panel.open||sending)return false;
    const combined=note.value.trim()?note.value+'\n\n'+summary:summary;
    if(combined.length>note.maxLength)return false;
    radioNote=false;
    kind.value='Issue';
    attach.checked=false;
    note.value=combined;
    onEdit();
    open(false);
    return true;
  };
}
