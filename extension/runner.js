/* One agent per frame. The worker coordinates completion across frame origins. */
(()=>{
 const adapter=globalThis.StudyAdapter;if(!adapter)return;
 const documentId=crypto.randomUUID(),send=m=>chrome.runtime.sendMessage(m);
 let session={running:false},generation="",revision=0,phase="idle",message="",tickBusy=false,answerBusy=false;
 let video=null,navigating=false,mediaBlocked="",jobs=new Map(),epochAtTask="",timer=null;
 const owned=new Set();let started=new WeakSet(),workSubmission=null;
 const log=text=>send({study:"course-log",epoch:session.epoch,message:text}).catch(()=>{});
 const alive=async epoch=>{const current=await send({study:"course-state"});return current.running&&current.epoch===epoch};
 function reset(){
  const retry=generation===session.epoch;
  generation=session.epoch;revision=session.revision||0;
  if(retry){for(const [key,job] of jobs)if(["error","manual"].includes(job.state))jobs.delete(key)}
  else{jobs.clear();started=new WeakSet()}
  phase="idle";message="";mediaBlocked="";navigating=false;workSubmission=null;
 }
 function stop(){
  for(const player of owned){if(player.isConnected&&!player.paused)player.pause()}
  owned.clear();video=null;phase="idle";
 }
 function show(q,text,error=false,analysis=""){
  let box=q.row.querySelector('[data-study-result]');
  if(!box){box=document.createElement("div");box.dataset.studyResult="";box.style.cssText="padding:10px;margin:10px 0;border:1px solid #c6ddd5;border-radius:8px;font:14px/1.7 system-ui;white-space:pre-wrap";q.row.append(box)}
  box.style.color=error?"#a02525":"#195d4d";box.textContent=text+(analysis?"\n解题依据 "+analysis:"");
 }
 async function image(q){
  if(!q.image)return "";
  if(!q.image.complete||!q.image.naturalWidth)throw Error("题图未加载完成，请稍后重试");
  const canvas=document.createElement("canvas"),ratio=Math.min(1,1600/q.image.naturalWidth);
  canvas.width=Math.round(q.image.naturalWidth*ratio);canvas.height=Math.round(q.image.naturalHeight*ratio);
  try{canvas.getContext("2d").drawImage(q.image,0,0,canvas.width,canvas.height);return canvas.toDataURL("image/png")}
  catch{throw Error("当前题图无法读取，请粘贴截图到侧栏提问")}
 }
 async function solve(q,epoch){
  if(answerBusy)return;
  answerBusy=true;epochAtTask=epoch;phase="answering";message="正在解答第 "+q.number+" 题";
  jobs.set(q.signature,{state:"pending"});show(q,message);
  try{
   const picture=await image(q);
   const response=await send({study:"solve",epoch,data:{questionText:q.stem,questionType:q.type,
    options:q.options.map(adapter.text),blankNum:q.blankCount,index:q.number-1,questionFrom:q.popup?"video":"work",
    ...(picture?{base64:picture,llmType:"img"}:{})}});
   if(response.cancelled||!q.row.isConnected||!await alive(epoch))return;
   if(response.errNo!==0)throw Error(response.errorMessage||"未收到可用答案");
   const answer=response.result;
   if(!session.fill){
    show(q,"第"+q.number+"题 "+(Array.isArray(answer.answer)?answer.answer.join("；"):answer.answer),false,answer.analysis);
    jobs.set(q.signature,{state:"manual",message:"仅显示答案，请手动填答"});return;
   }
   const filled=await adapter.fill(q,answer);
   if(!filled.ok)throw Error(filled.message);
   show(q,"第"+q.number+"题 "+(Array.isArray(answer.answer)?answer.answer.join("；"):answer.answer),false,answer.analysis);
   log("第"+q.number+"题已填答"+(answer.analysis?" · "+answer.analysis:""));
   if(q.popup){
    if(!session.submitQuiz){jobs.set(q.signature,{state:"manual",message:"弹题已填入，等待你确认"});return}
    if(!q.submit)throw Error("弹题已填入，但未识别确认按钮，请手动确认");
    if(!await alive(epoch))return;
    q.submit.click();
    jobs.set(q.signature,{state:"submitted",at:Date.now()});
   }else jobs.set(q.signature,{state:"done"});
  }catch(error){
   if(await alive(epoch).catch(()=>false)){
    jobs.set(q.signature,{state:"error",message:error.message});
    show(q,"第"+q.number+"题未完成 "+error.message,true);log("第"+q.number+"题未完成 "+error.message);
   }
  }finally{
   answerBusy=false;
   if(epochAtTask===epoch){phase="idle";message=""}
  }
 }
 async function play(players){
  if(!session.video)return;
  if(session.review)for(const player of players)if(player.ended&&!started.has(player)){player.currentTime=0;started.add(player)}
  const pending=players.find(v=>!v.ended);
  if(!pending){mediaBlocked="";return}
  const remoteQuiz=Object.entries(session.frames||{}).some(([id,f])=>["quiz","answering","blocked","error"].includes(f.status)&&Number(id)!==session.frameId);
  if(remoteQuiz){for(const player of owned)if(!player.paused)player.pause();return}
  const grant=await send({study:"media-claim",epoch:session.epoch});
  if(!grant.accepted){for(const player of owned)if(!player.paused)player.pause();return}
  video=pending;owned.add(video);
  video.playbackRate=session.rate;
  started.add(video);
  if(video.paused){
   try{await video.play();mediaBlocked=""}
   catch{mediaBlocked="浏览器阻止自动播放，请先点击视频的播放按钮"}
  }else mediaBlocked="";
 }
 async function navigate(epoch){
  if(window.top!==window||navigating)return;
  const next=adapter.nextChapter();
  if(!next){message="本节完成，未找到下一节入口，请核对课程目录";return}
  const grant=await send({study:"navigate",epoch});
  if(!grant.accepted)return;
  if(!await alive(epoch))return;
  navigating=true;message="正在切换下一节";
  try{next.click();setTimeout(()=>{navigating=false},16000)}
  catch{navigating=false;log("下一节按钮点击失败")}
 }
 async function tick(){
  if(tickBusy)return;tickBusy=true;
  try{
   session=await send({study:"course-state"});
   if(!session.running){stop();if(timer)clearInterval(timer);timer=null;return}
   if(!timer)timer=setInterval(tick,900);
   if(generation!==session.epoch||(session.revision||0)!==revision){if(generation!==session.epoch)stop();reset()}
   const blocker=adapter.blocker();
   const questions=adapter.questions();
   const popups=questions.filter(q=>q.popup);
   const players=[...document.querySelectorAll("video,audio")].filter(adapter.visible);
   for(const q of questions){
    const task=jobs.get(q.signature);
    if(task?.state==="submitted"&&Date.now()-task.at>10000)jobs.set(q.signature,{state:"error",message:"弹题提交后仍未关闭，请查看页面提示"});
   }
   let status="idle",detail=message;
   const error=questions.map(q=>jobs.get(q.signature)).find(job=>job?.state==="error");
   const manual=questions.map(q=>jobs.get(q.signature)).find(job=>job?.state==="manual");
   const work=questions.filter(q=>!q.popup);
   const filledWork=work.length>0&&work.every(q=>jobs.get(q.signature)?.state==="done");
   let workMessage="";
   if(filledWork&&!adapter.workSubmitted()){
    if(!session.submitWork)workMessage="本页答案已填入，等待你核对并提交";
    else if(!workSubmission){
     const button=adapter.submitWork();
     if(button&&await alive(session.epoch)){button.click();workSubmission={at:Date.now(),confirmed:false};log("已点击作业提交按钮")}
     else workMessage="已填答，但未找到作业提交按钮";
    }else{
     const confirm=adapter.confirmWork();
     if(confirm&&!workSubmission.confirmed&&await alive(session.epoch)){confirm.click();workSubmission.confirmed=true;log("已确认提交作业")}
     workMessage=Date.now()-workSubmission.at>12000?"未确认提交结果，请检查页面提示":"等待平台确认作业提交结果";
    }
   }
   if(blocker){status="blocked";detail=blocker;for(const v of owned)if(!v.paused)v.pause()}
   else if(error){status="error";detail=error.message}
   else if(manual){status="blocked";detail=manual.message}
   else if(workMessage){status="blocked";detail=workMessage}
   else if(answerBusy){status="answering";detail=message}
   else if(popups.length&&!session.exam){status="quiz";detail="视频弹题待处理，可开启答题或手动作答"}
   else if(popups.length){status="quiz";detail="正在处理视频弹题"}
   else if(mediaBlocked){status="blocked";detail=mediaBlocked}
   else if(session.video&&players.some(v=>!v.ended)){status="playing";detail="视频播放中"}
   else if(session.exam&&questions.some(q=>!jobs.has(q.signature))){status="answering";detail="准备答题"}
   else if(players.length||questions.length){status="ready";detail="本框架任务完成"}
   const required=adapter.requiredFrames();
   if(status==="idle"&&required.length)detail="等待课程框架";
   const report=await send({study:"frame-report",epoch:session.epoch,documentId,status,message:detail,
   media:players.length,questions:questions.length,completed:questions.filter(q=>jobs.get(q.signature)?.state==="done").length,
    required,signature:JSON.stringify([location.href,players.map(v=>v.currentSrc||v.src),questions.map(q=>q.signature),required])});
   if(blocker||error||manual)return;
   if(session.exam&&!answerBusy){
    const question=questions.find(q=>!jobs.has(q.signature));
    if(question){if(video&&!video.paused)video.pause();solve(question,session.epoch);return}
   }
   if(!popups.length&&!answerBusy)await play(players);
   if(report.decision?.action==="next")await navigate(session.epoch);
  }catch(error){message="助手连接中断，请重新加载扩展或刷新页面"}
  finally{tickBusy=false}
 }
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=="session")return;
  for(const [key,change] of Object.entries(changes)){
   if(key!=="course:"+session.tabId)continue;
   const state=change.newValue;if(state&&typeof state.running==="boolean"){
    if(!state.running)stop();session=state;
   }
  }
 });
 window.addEventListener("pagehide",stop);
 window.addEventListener("pagehide",()=>{clearInterval(timer);timer=null});
 window.addEventListener("pageshow",event=>{if(event.persisted)tick()});
 chrome.runtime.onMessage.addListener(m=>{
  if(m.study!=="wake")return;
  if(m.running===false){session.running=false;stop();if(timer)clearInterval(timer);timer=null}
  tick();
 });
 tick();
})();
