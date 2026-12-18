/* Deterministic course state, shared by the worker and regression tests. */
((root)=>{
 const supported=url=>{try{return /(^|\.)(chaoxing\.com|xuexitong\.com|zhihuishu\.com|yuketang\.cn|icve\.com\.cn|icourse163\.org|sflep\.com|ouchn\.cn|ulearning\.cn|uooc\.net|zjooc\.cn|cqooc\.com)$/.test(new URL(url).hostname)}catch{return false}};
 const canonical=url=>{try{const u=new URL(url);u.hash="";u.search="";return u.href}catch{return ""}};
 function create(config,now,epoch){
  const rate=Number(config.rate);
  return {running:true,epoch,tabId:config.tabId,started:now,updated:now,exam:config.mode!=="video",video:config.mode!=="quiz",
   unansweredOnly:config.unansweredOnly!==false,follow:config.follow!==false,quick:config.quick===true,mute:config.mute!==false,rate:[1,1.25,1.5,1.75,2].includes(rate)?rate:1,jump:config.jump===true,submitQuiz:config.submitQuiz===true,
   submitWork:config.submitWork===true,fill:config.fill!==false,review:config.review===true,frames:{},log:[],navigation:null,settled:0};
 }
 function activeFrames(frames,reports){
  const ignored=new Set();
  for(const f of frames){
   const parent=reports[f.parentFrameId];
   if(f.errorOccurred||parent?.hiddenFrames?.includes(f.url))ignored.add(f.frameId);
  }
  for(let pass=0;pass<frames.length;pass++){
   const before=ignored.size;
   for(const f of frames)if(ignored.has(f.parentFrameId))ignored.add(f.frameId);
   if(before===ignored.size)break;
  }
  return frames.filter(f=>!ignored.has(f.frameId)&&supported(f.url));
 }
 function report(state,id,documentId,url,data,now){
  if(!state.running||data.epoch!==state.epoch||!supported(url))return false;
  const previous=state.frames[id];
  const signature=String(data.signature||"").slice(0,2000);
  if(previous?.documentId!==documentId||previous?.signature!==signature||previous?.status!==data.status)state.settled=0;
  state.frames[id]={documentId,url:canonical(url),at:now,signature,
   verification:data.verification===true,todo:data.todo||[],hiddenFrames:data.hiddenFrames||[],finishedFrames:data.finishedFrames||[],reason:String(data.reason||"").slice(0,240),results:data.results||[],last:data.last||"",status:["waiting","playing","quiz","answering","ready","blocked","error","idle"].includes(data.status)?data.status:"blocked",
   media:Math.min(100,Math.max(0,Number(data.media)||0)),questions:Math.min(1000,Math.max(0,Number(data.questions)||0)),
   completed:Math.min(1000,Math.max(0,Number(data.completed)||0)),
   required:Array.isArray(data.required)?data.required.filter(s=>typeof s==="string").slice(0,60).map(canonical):[],
   message:String(data.message||"").slice(0,240)};
  return true;
 }
 function decision(state,now){
  if(!state.running)return {action:"stop",message:"已停止"};
  const top=state.frames[0];
  if(!top||now-top.at>6000)return {action:"wait",message:"等待课程主页面连接"};
  const frames=Object.values(state.frames).filter(f=>now-f.at<6000);
  const waiting=(state.expected||[]).filter(f=>!state.frames[f.frameId]||state.frames[f.frameId].documentId!==f.documentId||now-state.frames[f.frameId].at>=6000);
  if(waiting.length){state.settled=0;return {action:"wait",message:"等待 "+waiting.length+" 个课程框架连接"}}
  const pending=frames.find(f=>f.reason);
  if(pending){state.settled=0;return {action:"wait",message:pending.reason}}
  const missing=frames.flatMap(owner=>owner.required.filter(url=>!frames.some(f=>f!==owner&&f.url===url)));
  if(missing.length){state.settled=0;return {action:"wait",message:"等待 "+missing.length+" 个课程框架加载"}}
  const blocked=frames.find(f=>["blocked","error"].includes(f.status));
  if(blocked){state.settled=0;return {action:"wait",message:blocked.message||"当前任务需要处理"}}
  if(frames.some(f=>["answering","quiz","waiting"].includes(f.status))){state.settled=0;return {action:"wait",message:"正在处理题目或等待任务加载"}}
  if(frames.some(f=>f.status==="playing")){state.settled=0;return {action:"wait",message:"视频播放中"}}
  if(!frames.some(f=>f.media||f.questions||f.finishedFrames?.length))return {action:"wait",message:"未识别到视频或题目"};
  if(!frames.every(f=>f.status==="ready"||f.status==="idle"))return {action:"wait",message:"等待任务完成"};
  if(!state.jump)return {action:"wait",message:"本节完成，已按设置暂停"};
  if(top.last)return {action:"wait",message:top.last};
  if(!state.settled){state.settled=now;return {action:"wait",message:"本节完成，确认课程状态"}}
  if(now-state.settled<3000)return {action:"wait",message:"确认课程状态"};
  if(state.navigation&&now-state.navigation.at<15000)return {action:"wait",message:"正在切换章节"};
  return {action:"next",message:"本节完成，准备下一节"};
 }
 function log(state,message,now){state.log.push({time:now,message:String(message).slice(0,240)});state.log=state.log.slice(-80);state.updated=now;}
 const api={activeFrames,supported,canonical,create,report,decision,log};root.StudyCourse=api;
 if(typeof module!=="undefined")module.exports=api;
})(globalThis);
