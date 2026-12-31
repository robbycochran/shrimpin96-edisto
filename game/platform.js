// What the game asks of its host. A desktop or phone app can replace this
// one file. Read the global on each call, since a browser may block storage.
export function recall(key){
  try{return globalThis.localStorage.getItem(key)}catch{return null}
}
// False means the choice only lasts for this session.
export function remember(key,value){
  try{globalThis.localStorage.setItem(key,value);return true}catch{return false}
}
export function saveFile(blob,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
