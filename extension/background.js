importScripts("api-settings/config.js","solver.js","context-chat/background.js","course-core.js");
const locks=new Map(),jobs=new Map(),controllers=new Map();
function serial(id,task){
 const next=(locks.get(id)||Promise.resolve()).catch(()=>{}).then(task);locks.set(id,next);
 next.finally(()=>{if(locks.get(id)===next)locks.delete(id)}).catch(()=>{});return next;
}
const key=id=>"course:"+id,read=async id=>(await chrome.storage.session.get(key(id)))[key(id)];
const write=(id,state)=>chrome.storage.session.set({[key(id)]:state});
async function control(m,s){
 const id=s.tab.id,now=Date.now();
 if(m.study==="course"){
  if(s.frameId!==0)return {error:"请从主页面启动助手"};
  if(m.running&&!StudyCourse.supported(s.url))return {error:"当前域名尚未适配课程托管"};
  const old=await read(id);controllers.get(id)?.abort();controllers.delete(id);
  const state=m.running?StudyCourse.create({...m,tabId:id},now,crypto.randomUUID()):
   {...old,running:false,epoch:crypto.randomUUID(),frames:{},log:old?.log||[]};
  StudyCourse.log(state,m.running?"启动 "+(m.mode||"course")+" 模式":"已停止所有框架任务",now);
  await write(id,state);
  chrome.tabs.sendMessage(id,{study:"wake",running:state.running}).catch(()=>{});
  return state;
 }
 const state=await read(id);if(!state)return {running:false,tabId:id,log:[],frames:{}};
 if(m.study==="retry"){
  if(s.frameId!==0)return {error:"请在主页面重试"};
  state.revision=(state.revision||0)+1;state.settled=0;
  StudyCourse.log(state,"重新尝试未完成题目",now);await write(id,state);
  chrome.tabs.sendMessage(id,{study:"wake",running:state.running}).catch(()=>{});
  return state;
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
  state.expected=(live||[]).filter(f=>StudyCourse.supported(f.url));
  const frame=state.expected.find(f=>f.frameId===s.frameId);
  if(!frame||frame.documentId!==s.documentId)return state;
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
 return {...state,frameId:s.frameId};
}
chrome.action.onClicked.addListener(async tab=>{
 if(!tab.id)return;
 try{await chrome.tabs.sendMessage(tab.id,{study:"toggle"},{frameId:0})}
 catch{await chrome.tabs.create({url:chrome.runtime.getURL("api-settings/index.html")})}
});
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.id!==chrome.runtime.id||!s.tab)return;
 if(["course","course-state","frame-report","navigate","course-log","retry","media-claim"].includes(m.study)){
  serial(s.tab.id,()=>control(m,s)).then(reply,e=>reply({error:String(e.message)}));return true;
 }
 if(m.study==="solve"){
  const id=s.tab.id;
  const task=(jobs.get(id)||Promise.resolve()).catch(()=>{}).then(async()=>{
   if(m.epoch){const state=await read(id);if(!state?.running||state.epoch!==m.epoch)return {cancelled:true}}
   const abort=new AbortController();if(m.epoch)controllers.set(id,abort);
   const result=await solveExerciseWithMagpie(m.data,"exercise",abort.signal);
   if(controllers.get(id)===abort)controllers.delete(id);
   if(m.epoch){const current=await read(id);if(!current?.running||current.epoch!==m.epoch)return {cancelled:true}}
   return result;
  });
  jobs.set(id,task);task.then(reply,e=>reply({errorMessage:String(e.message)})).finally(()=>{if(jobs.get(id)===task)jobs.delete(id)});
  return true;
 }
 if(m.study==="capture"){
  chrome.tabs.captureVisibleTab(s.tab.windowId,{format:"png"}).then(data=>reply({data}),()=>reply({error:"截图失败，请先点击工具栏知伴图标授权本页"}));return true;
 }
});
chrome.tabs.onUpdated.addListener((id,change)=>{
 if(!change.url)return;
 serial(id,async()=>{
  const state=await read(id);if(!state?.running)return;
  controllers.get(id)?.abort();state.frames={};state.settled=0;state.navigation=null;state.epoch=crypto.randomUUID();
  if(!StudyCourse.supported(change.url)){state.running=false;StudyCourse.log(state,"离开课程网站，已停止",Date.now())}
  else StudyCourse.log(state,"章节页面已变化，重新识别任务",Date.now());
  await write(id,state);
 });
});
chrome.tabs.onRemoved.addListener(id=>{controllers.get(id)?.abort();controllers.delete(id);chrome.storage.session.remove(key(id));});
chrome.webNavigation.onCommitted.addListener(details=>{
 if(details.frameId===0)return;
 serial(details.tabId,async()=>{
  const state=await read(details.tabId);if(!state?.running)return;
  delete state.frames[details.frameId];state.settled=0;state.navigation=null;await write(details.tabId,state);
 });
});
