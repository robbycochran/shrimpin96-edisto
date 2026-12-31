import fs from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';

// The previous successful deploy can leave its config in the publish
// directory. Pin each shipped version, including its original whitespace.
const previousConfigs=new Set([
  '324905cbf279903cd61c2e233c50bcac66eae4949ffae78e44b225864d728945', // 57e307c, before admin
  'e480c89761c7ef48580f64a3eb55e2d02b4f8f307348452743a6199cba62ba5f', // 7bc62ac, before missions
  '1a6069d03b2a9eb234353b3d4105d6be490df7a9941dbe2f4b67a94d9b84fa84'  // 3446a4d, before the deploy skip list
]);
export function knownPublishConfig(cached,current){
  return cached.equals(current)||previousConfigs.has(createHash('sha256').update(cached).digest('hex'));
}

// Netlify restores the last published output before it builds. A file that
// has since left the game would still be there and stop every deploy. Start
// that copy afresh. Leave a local build alone, so unknown files get a review.
export function clearRestored(root,env=process.env){
  if(env.NETLIFY!=='true')return false;
  fs.rmSync(root,{recursive:true,force:true});
  return true;
}

// A QA snapshot can share storage with this build on a copy-on-write
// volume. Even rewriting the same bytes breaks that sharing.
export function writeAsset(path,data,io=fs){
  const previous=io.lstatSync(path,{throwIfNoEntry:false});
  if(previous){
    if(!previous.isFile())throw Error('Expected a regular build file at '+path);
    const bytes=typeof data==='string'?Buffer.from(data):data;
    if(previous.size===bytes.byteLength&&io.readFileSync(path).equals(bytes))return;
    if(previous.nlink>1)throw Error('Cannot overwrite a linked build file at '+path);
  }
  io.writeFileSync(path,data);
}

// First Light was published at the root of the standalone study and under
// v2/ on the site. Pin the shipped bytes independently of the source art.
export function retiredSplashes(prefix=''){
  return new Map([
    [prefix+'first-light/creek-small.webp',['c49ad0229018d7cc53c87b83c7ea1d453a24a2f37581f4dbcc94cac22de95134']],
    [prefix+'first-light/creek.webp',['94d7726a3502c01d30f346f96b9a17fb8e32f1933a1de53c2020bc31f11d8884']],
    [prefix+'first-light/dawn-small.webp',['46ba7debf847790215ec92b3acbb3fcb2fda46e098e0bc0170438beacdc6a612']],
    [prefix+'first-light/dawn.webp',['6e8e952cafe43109df0863207a08a61bec0a383f4c7af258b5e90cad6c7c940f']],
    [prefix+'first-light/mark-small.webp',['f26f188ab978e58ce0d410f8cc4501d374cced9eb28497da6a1957f4def670ab']],
    [prefix+'first-light/mark.webp',['a7a965ff13fafd731a507d30cf6b62fb7a5398f6b0a763aea732bd3e7003acc7']],
    [prefix+'first-light/snooze-small.webp',['ca766e213271219d91a81999035b57f4995fea4a9dc6665105b3c2eae705c0b5']],
    [prefix+'first-light/snooze.webp',['3e68977a040312ad9f4506adca696697ddb016d66b0db56bcb3aa04a5c9e0cbf']]
  ]);
}

// A cached output tree can contain a previous release. Preserve only exact
// matches outside the publish tree. Leave unknown files and links for review.
export function preserveRetired(root,retired,io=fs){
  let prior;
  return (name,entry)=>{
    const digests=retired.get(name);
    if(!digests||!entry.isFile())return false;
    const file=resolve(root,name);
    // The directory entry can predate a file being replaced with a link.
    const stat=io.lstatSync(file);
    if(!stat.isFile()||stat.nlink!==1)return false;
    const digest=createHash('sha256').update(io.readFileSync(file)).digest('hex');
    if(!digests.includes(digest))return false;
    prior??=io.mkdtempSync(resolve(root,'../retired-menu-'));
    // The game and the menu previously shipped different marks under the same filename.
    const saved=resolve(prior,name.replaceAll('/','-'));
    io.renameSync(file,saved);
    console.log('Previous release file preserved at',saved);
    return true;
  };
}
