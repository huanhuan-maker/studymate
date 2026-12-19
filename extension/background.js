importScripts("api-settings/config.js","solver.js","context-chat/background.js","course-core.js","updates/release.js","updates/background.js");
const locks=new Map(),jobs=new Map(),controllers=new Map();
function serial(id,task){
 const next=(locks.get(id)||Promise.resolve()).catch(()=>{}).then(task);locks.set(id,next);
 next.finally(()=>{if(locks.get(id)===next)locks.delete(id)}).catch(()=>{});return next;
}
const key=id=>"course:"+id,read=async id=>(await chrome.storage.session.get(key(id)))[key(id)];
const write=(id,state)=>chrome.storage.session.set({[key(id)]:state});
async function control(m,s){
 const id=s.tab.id,now=Date.now();
 if(m.study==="course"&&m.running||m.study==="retry"){
  const {"study-update-installing":installing}=await chrome.storage.session.get("study-update-installing");
  if(installing&&now-installing<300000)return {error:"知伴正在更新，请稍后启动"};
 }
 if(m.study==="course"){
  if(s.frameId!==0)return {error:"请从主页面启动助手"};
  if(m.running&&!StudyCourse.supported(s.url))return {error:"当前域名尚未适配课程托管"};
  const old=await read(id);controllers.get(id)?.abort();controllers.delete(id);
  const state=m.running?StudyCourse.create({...m,tabId:id},now,crypto.randomUUID()):
   {...old,running:false,stoppedEpoch:old?.epoch,epoch:crypto.randomUUID(),progress:null,decision:null,log:old?.log||[]};
  state.page=s.url;
  StudyCourse.log(state,m.running?"启动 "+(m.mode||"course")+" 模式":"已停止所有框架任务",now);
  await write(id,state);
  chrome.tabs.sendMessage(id,{study:"wake",running:state.running}).catch(()=>{});
  return state;
 }
 const state=await read(id);if(!state)return {running:false,tabId:id,log:[],frames:{}};
 if(m.study==="update-config"&&s.frameId===0&&state.running){
  const prefs=StudyCourse.create(m,now,state.epoch);
  for(const k of ["jump","submitQuiz","submitWork","rate","mute","review","fill","follow","unansweredOnly"])state[k]=prefs[k];
  if(state.quick){state.jump=false;state.submitWork=false;}
  StudyCourse.log(state,"更新策略 · 作业自动提交"+(state.submitWork?"已开启":"已关闭"),now);
  await write(id,state);chrome.tabs.sendMessage(id,{study:"wake",running:true}).catch(()=>{});
 }
 if(m.study==="retry"){
  if(s.frameId!==0)return {error:"请在主页面重试"};
  if(!state.running&&state.page!==s.url)return {error:"页面已变化，请重新启动"};
  state.resumeFrom=state.stoppedEpoch;state.retryTarget=m.target||null;state.running=true;
  state.revision=(state.revision||0)+1;state.settled=0;
  StudyCourse.log(state,"重新尝试未完成题目",now);await write(id,state);
  chrome.tabs.sendMessage(id,{study:"wake",running:state.running}).catch(()=>{});
  return state;
 }
 if(m.study==="submission"){
  if(!state.running||state.epoch!==m.epoch||!state.submitWork||!state.exam||state.frames[s.frameId]?.documentId!==s.documentId)return {ok:false};
  const lockKey="submit:"+id;
  const locks=(await chrome.storage.session.get(lockKey))[lockKey]||{};
  const lock=locks[m.key];
  if(m.stage==="submit"&&!lock)locks[m.key]={owner:s.documentId,confirmed:false};
  else if(m.stage==="confirm"&&lock?.owner===s.documentId&&!lock.confirmed)lock.confirmed=true;
  else return {ok:false};
  await chrome.storage.session.set({[lockKey]:locks});
  return {ok:true};
 }
 if(m.study==="media-claim"){
  if(!state.running||m.epoch!==state.epoch)return {accepted:false};
  if((state.expected||[]).some(f=>!state.frames[f.frameId]||state.frames[f.frameId].documentId!==f.documentId))return {accepted:false};
  const owner=state.frames[state.mediaOwner];
  const eligible=owner&&now-owner.at<6000&&owner.media>0&&owner.status!=="ready";
  if(!eligible)state.mediaOwner=Object.entries(state.frames).filter(([,f])=>f.media>0&&f.status!=="ready").map(([id])=>Number(id)).sort((a,b)=>a-b)[0];
  await write(id,state);return {accepted:state.mediaOwner===s.frameId};
 }
 if(m.study==="frame-report"){
  const live=await chrome.webNavigation.getAllFrames({tabId:id});
  state.expected=StudyCourse.activeFrames(live||[],state.frames);
  const frame=state.expected.find(f=>f.frameId===s.frameId);
  if(!frame||frame.documentId!==s.documentId)return {inactive:true};
  if(frame.parentFrameId>=0&&state.expected.some(f=>f.frameId===frame.parentFrameId)&&!state.frames[frame.parentFrameId])return {inactive:true};
  const parent=state.frames[frame.parentFrameId];
  const finished=parent?.finishedFrames?.includes(frame.url);
  if(finished&&!state.review&&m.media){m.media=0;if(m.status==="playing")m.status="ready"}
  m.skipMedia=!!finished&&!state.review;
  for(const [frameId,f] of Object.entries(state.frames)){
   if(!state.expected.some(active=>active.frameId===Number(frameId)&&active.documentId===f.documentId))delete state.frames[frameId];
  }
 }
 if(m.study==="frame-report"&&StudyCourse.report(state,s.frameId,s.documentId||m.documentId,s.url,m,now)){
  state.decision=StudyCourse.decision(state,now);await write(id,state);
 }
 if(m.study==="navigate"){
  if(s.frameId!==0||m.epoch!==state.epoch||StudyCourse.decision(state,now).action!=="next")return {accepted:false};
  state.navigation={at:now,from:s.url};state.settled=0;
  StudyCourse.log(state,"开始切换下一节",now);await write(id,state);return {accepted:true};
 }
 if(m.study==="course-log"&&m.epoch===state.epoch){StudyCourse.log(state,m.message,now);await write(id,state);}
 return {...state,skipMedia:m.skipMedia,frameId:s.frameId};
}
async function toggleWorkspace(tab){
 if(!tab.id)return;
 try{await chrome.tabs.sendMessage(tab.id,{study:"toggle"},{frameId:0})}
 catch{
  try{
   if(!/^https?:/.test(tab.url))throw Error("restricted");
   const js=chrome.runtime.getManifest().content_scripts.find(c=>c.js.includes("ui.js")).js;
   const files=js.filter(f=>StudyCourse.supported(tab.url)||!["runner.js","context-chat/paste.js"].includes(f));
   await chrome.scripting.executeScript({target:{tabId:tab.id},files});
   await chrome.tabs.sendMessage(tab.id,{study:"toggle"},{frameId:0});
  }catch{await chrome.tabs.create({url:chrome.runtime.getURL("api-settings/index.html")})}
 }
}
chrome.action.onClicked.addListener(toggleWorkspace);
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.id!==chrome.runtime.id||!s.tab)return;
 if(m.study==="open-update"&&s.frameId===0){chrome.tabs.create({url:chrome.runtime.getURL("updates/index.html")});return;}
 if(["course","course-state","frame-report","navigate","course-log","retry","media-claim","update-config","submission"].includes(m.study)){
  serial(s.tab.id,()=>control(m,s)).then(reply,e=>reply({error:String(e.message)}));return true;
 }
 const id=s.tab.id;
 if(m.study==="cancel-solve"&&controllers.get(id)?.task===m.task){controllers.get(id)?.abort();return}
 if(s.frameId===0&&m.study==="diagnose"){
  if(!StudyCourse.supported(s.url)){reply({error:"请打开学习通课程章节或作业页面"});return}
  chrome.webNavigation.getAllFrames({tabId:id}).then(async frames=>{
   const results=await Promise.all(frames.filter(f=>StudyCourse.supported(f.url)).map(f=>
    chrome.tabs.sendMessage(id,{study:"diagnose-frame"},{documentId:f.documentId}).catch(()=>null)));
   reply({results:results.filter(Boolean),unreachable:results.filter(v=>!v).length})
  }).catch(()=>reply({error:"无法连接课程页面"}));return true;
 }
 if(s.frameId===0&&m.study==="api-status"){
  Promise.all([magpieApiSettings.read(),chrome.storage.session.get("health")]).then(([c,{health}])=>reply({model:c.model,saved:c.saved!==false,
   latency:health?.baseUrl===c.baseUrl&&health?.model===c.model&&Date.now()-health.at<300000?health.latency:null}));return true;
 }
 if(s.frameId===0&&m.study==="collect"){
  chrome.webNavigation.getAllFrames({tabId:id}).then(frames=>Promise.all(frames.filter(f=>f.frameId&&StudyCourse.supported(f.url)).map(async f=>{
   const items=await chrome.tabs.sendMessage(id,{study:"collect-local"},{documentId:f.documentId}).catch(()=>[]);
   return (items||[]).map(q=>({...q,documentId:f.documentId}));
  }))).then(groups=>reply(groups.flat()),()=>reply([]));return true;
 }
 if(s.frameId===0&&["apply-local","locate"].includes(m.study)){
  chrome.tabs.sendMessage(id,m,{documentId:m.documentId}).then(reply,()=>reply(false));return true;
 }
 if(m.study==="fetch-image"&&StudyCourse.supported(s.url)&&s.tab.active){
  loadImage(m.url,id,m.epoch).then(data=>reply({data}),()=>reply({error:"题图无法读取，请粘贴截图"}));return true;
 }
 if(m.study==="capture-figure"&&StudyCourse.supported(s.url)&&s.frameId===0&&s.tab.active){
  captureFigure(m,s).then(data=>reply({data}),()=>reply({error:"当前题图无法截图"}));return true;
 }
 if(m.study==="solve"){
  const id=s.tab.id;
  const task=(jobs.get(id)||Promise.resolve()).catch(()=>{}).then(async()=>{
   if(m.epoch){
    const state=await read(id);if(!state?.running||state.epoch!==m.epoch)return {cancelled:true};
    if(state.follow!==false&&s.tab.active)await chrome.tabs.sendMessage(id,{study:"follow-question",epoch:m.epoch,number:m.data.index+1},{documentId:s.documentId}).catch(()=>{});
   }
   const abort=new AbortController();if(m.epoch)controllers.set(id,abort);
   abort.task=m.task;
   const progress=value=>serial(id,async()=>{
    const state=await read(id);
    if(!state?.running||state.epoch!==m.epoch)return;
    state.progress=value?{...value,number:m.data.index+1,documentId:s.documentId}:null;
    await write(id,state);
    chrome.tabs.sendMessage(id,{study:"progress"},{frameId:0}).catch(()=>{});
   });
   const result=await solveExerciseWithMagpie(m.data,"exercise",abort.signal,progress).finally(()=>progress(null));
   if(abort.signal.aborted)return {cancelled:true};
   if(controllers.get(id)===abort)controllers.delete(id);
   if(m.epoch){const current=await read(id);if(!current?.running||current.epoch!==m.epoch)return {cancelled:true}}
   return result;
  });
  jobs.set(id,task);task.then(reply,e=>reply({errorMessage:String(e.message)})).finally(()=>{if(jobs.get(id)===task)jobs.delete(id)});
  return true;
 }
 if(m.study==="capture"){
  if(!s.tab.active||s.frameId!==0){reply({error:"请切回原标签页再截图"});return}
  chrome.tabs.captureVisibleTab(s.tab.windowId,{format:"png"}).then(data=>reply({data}),()=>reply({error:"截图失败，请先点击工具栏知伴图标授权本页"}));return true;
 }
});
chrome.tabs.onUpdated.addListener((id,change)=>{
 if(!change.url)return;
 serial(id,async()=>{
  const state=await read(id);if(!state)return;
  if(!state.running){if(state.page!==change.url)await chrome.storage.session.remove(key(id));return}
  controllers.get(id)?.abort();state.frames={};state.page=change.url;state.progress=null;state.settled=0;state.navigation=null;state.epoch=crypto.randomUUID();
  if(!StudyCourse.supported(change.url)){state.running=false;StudyCourse.log(state,"离开课程网站，已停止",Date.now())}
  else StudyCourse.log(state,"章节页面已变化，重新识别任务",Date.now());
  await write(id,state);
 });
});
chrome.tabs.onRemoved.addListener(id=>{controllers.get(id)?.abort();controllers.delete(id);chrome.storage.session.remove([key(id),"submit:"+id]);});
chrome.webNavigation.onCommitted.addListener(details=>{
 if(details.frameId===0)return;
 serial(details.tabId,async()=>{
  const state=await read(details.tabId);if(!state?.running)return;
  delete state.frames[details.frameId];state.settled=0;state.navigation=null;await write(details.tabId,state);
 });
});

async function loadImage(src,id,epoch){
 const url=new URL(src),state=await read(id);
 if(!state?.running||state.epoch!==epoch||url.protocol!=="https:"||(!StudyCourse.supported(src)&&!/(^|\.)chaoxing\.com$|(^|\.)chaoxing\.cn$|(^|\.)ananas\.chaoxing\.com$/.test(url.hostname)))throw Error();
 const response=await fetch(url,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
 const mime=response.headers.get("content-type")?.split(";")[0];
 if(!response.ok||!/^image\/(png|jpeg|gif|webp)$/i.test(mime))throw Error();
 const reader=response.body.getReader();let size=0,bytes="";
 while(true){
  const {value,done}=await reader.read();if(done)break;
  if((size+=value.length)>10485760){await reader.cancel();throw Error()}
  for(let i=0;i<value.length;i+=8192)bytes+=String.fromCharCode(...value.subarray(i,i+8192));
 }
 return "data:"+mime+";base64,"+btoa(bytes);
}

async function captureFigure(m,s){
 const {rect:r,viewport:v,epoch}=m,id=s.tab.id;
 if(!r||!v||![r.x,r.y,r.width,r.height,v.width,v.height].every(Number.isFinite)||r.x<0||r.y<0||r.width<2||r.height<2||r.x+r.width>v.width||r.y+r.height>v.height)throw Error();
 const active=async()=>{
  const state=await read(id),[tab]=await chrome.tabs.query({active:true,windowId:s.tab.windowId});
  return state?.running&&state.epoch===epoch&&state.frames?.[0]?.documentId===s.documentId&&tab?.id===id;
 };
 if(!await active())throw Error();
 const screenshot=await chrome.tabs.captureVisibleTab(s.tab.windowId,{format:"png"});
 if(!await active())throw Error();
 const bitmap=await createImageBitmap(await (await fetch(screenshot)).blob());
 try{
  const sx=bitmap.width/v.width,sy=bitmap.height/v.height;
  const scale=Math.min(1,1600/(r.width*sx));
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(r.width*sx*scale)),Math.max(1,Math.round(r.height*sy*scale)));
  canvas.getContext("2d").drawImage(bitmap,r.x*sx,r.y*sy,r.width*sx,r.height*sy,0,0,canvas.width,canvas.height);
  const bytes=new Uint8Array(await (await canvas.convertToBlob({type:"image/png"})).arrayBuffer());
  if(bytes.length>5000000)throw Error();
  let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return "data:image/png;base64,"+btoa(binary);
 }finally{bitmap.close()}
}
