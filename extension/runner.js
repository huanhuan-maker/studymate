/* One agent per frame. The worker coordinates completion across frame origins. */
(()=>{
 const adapter=globalThis.StudyAdapter;if(!adapter||!StudyCourse.supported(location.href))return;
 const documentId=crypto.randomUUID(),send=m=>chrome.runtime.sendMessage(m);
 let session={running:false},generation="",revision=0,phase="idle",message="",tickBusy=false,answerBusy=false;
 let video=null,navigating=false,mediaBlocked="",jobs=new Map(),epochAtTask="",timer=null;
 const owned=new Set();let started=new WeakSet(),workSubmission=null;
 const log=text=>send({study:"course-log",epoch:session.epoch,message:text}).catch(()=>{});
 const alive=async (epoch,flag)=>{const current=await send({study:"course-state"});if(!current.running||current.epoch!==epoch||adapter.blocker()||Object.values(current.frames||{}).some(f=>f.verification))return false;session=current;return !flag||current[flag]};
 function reset(){
  const retry=generation===session.epoch||generation===session.resumeFrom;
  generation=session.epoch;revision=session.revision||0;
  if(retry){for(const [key,job] of jobs)if((["error","manual"].includes(job.state)&&(!session.retryTarget||session.retryTarget===job.id))||job.state==="pending"&&generation!==epochAtTask)jobs.delete(key)}
  else{workSubmission=null;jobs.clear();started=new WeakSet()}
  phase="idle";message="";mediaBlocked="";navigating=false;
 }
 function stop(){
  for(const player of owned){if(player.isConnected&&!player.paused)player.pause()}
  owned.clear();video=null;phase="idle";
 }
 function show(q,text,error=false,analysis=""){
  let box=q.row.querySelector('[data-study-result]');
  if(!box){box=document.createElement("div");box.dataset.studyResult="";box.attachShadow({mode:"open"});q.row.append(box)}
  const style=document.createElement("style"),copy=document.createElement("button"),body=document.createElement("div"),hint=document.createElement("div");
  style.textContent=":host{all:initial;display:block;margin:12px 0}article{font:14px/1.65 system-ui;padding:10px 14px;white-space:pre-wrap;overflow-wrap:anywhere;background:#faf7ef;color:#704325;border-left:3px solid;border-radius:8px}button{float:right;background:none;color:inherit;border:0;cursor:pointer}div+div{font-size:13px;margin-top:5px}";
  const card=document.createElement("article");if(error){card.style.background="#fff2f3";card.style.color="#a02525"}
  copy.textContent="复制";copy.type="button";copy.onclick=()=>navigator.clipboard.writeText(text).then(()=>copy.textContent="已复制",()=>copy.textContent="复制失败");
  body.textContent=box.dataset.answer=text;box.dataset.reason=analysis;hint.textContent=analysis?"解题依据 · "+analysis:"";
  card.append(copy,body,hint);box.shadowRoot.replaceChildren(style,card);
 }
 async function captureImage(node,epoch){
  if(window!==top||document.visibilityState!=="visible")return "";
  const inView=r=>r.width>=2&&r.height>=2&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;
  if(!inView(node.getBoundingClientRect())&&session.follow!==false){
   node.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
   await new Promise(r=>setTimeout(r,150));
  }
  const rect=node.getBoundingClientRect();
  if(!inView(rect)||!node.isConnected||!await alive(epoch))return "";
  // Refuse a crop covered by the assistant, a floating panel, or another element.
  for(const [x,y] of [[rect.left+1,rect.top+1],[rect.right-1,rect.bottom-1],[rect.left+rect.width/2,rect.top+rect.height/2]]){
   if(document.elementFromPoint(x,y)!==node)return "";
  }
  const viewport={width:innerWidth,height:innerHeight};
  const r=await send({study:"capture-figure",epoch,rect:{x:rect.left,y:rect.top,width:rect.width,height:rect.height},viewport}).catch(()=>null);
  const current=node.getBoundingClientRect();
  if(!node.isConnected||innerWidth!==viewport.width||innerHeight!==viewport.height||["left","top","width","height"].some(k=>Math.abs(current[k]-rect[k])>1))return "";
  return r?.data||"";
 }
 async function image(q,epoch){
  if(!q.image)return "";
  if(!q.image.complete||!q.image.naturalWidth)throw Error("题图未加载完成，请稍后重试");
  const canvas=document.createElement("canvas"),ratio=Math.min(1,1600/q.image.naturalWidth);
  canvas.width=Math.round(q.image.naturalWidth*ratio);canvas.height=Math.round(q.image.naturalHeight*ratio);
  try{canvas.getContext("2d").drawImage(q.image,0,0,canvas.width,canvas.height);return canvas.toDataURL("image/png")}
  catch{
   const r=await send({study:"fetch-image",url:q.image.currentSrc||q.image.src,epoch}).catch(()=>null);
   if(r?.data)return r.data;
   const captured=await captureImage(q.image,epoch);
   if(captured)return captured;
   throw Error("题图无法读取，请将题图滚动到可见区域并点击工具栏知伴后重试，或粘贴截图提问");
  }
 }
 async function solve(q,epoch){
  if(answerBusy)return;
  if(session.unansweredOnly!==false&&!q.popup&&adapter.answered(q))return;
  answerBusy=true;epochAtTask=epoch;phase="answering";message="正在解答第 "+q.number+" 题";
  jobs.set(q.signature,{state:"pending"});show(q,message);
  try{
   if(q.images.length>4)throw Error("题图超过四张，请分批截图提问");
   if(q.encrypted)throw Error("检测到特殊字体，请使用截图提问");
   const pictures=[];
   for(const imageNode of q.images) pictures.push(await image({image:imageNode},epoch));
   const [picture,...extraImages]=pictures;
   if(session.unansweredOnly!==false&&!q.popup&&adapter.answered(q)){
    jobs.delete(q.signature);
    show(q,"第"+q.number+"题 已有答案，保留原内容");
    return;
   }
   const task=crypto.randomUUID();
   const observer=new MutationObserver(()=>{if(!q.row.isConnected){observer.disconnect();send({study:"cancel-solve",task}).catch(()=>{})}});
   observer.observe(document.documentElement,{childList:true,subtree:true});
   const response=await send({study:"solve",epoch,task,data:{extraImages,questionText:q.stem,questionType:q.type,
    options:q.optionTexts,blankNum:q.blankCount,sharedBlankEditor:q.sharedBlankEditor,index:q.number-1,questionFrom:q.popup?"video":"work",
    ...(q.programOutput?{programOutput:true,answerFieldCount:q.fields.length}:{}),
    ...(picture?{base64:picture,llmType:"img"}:{})}}).finally(()=>observer.disconnect());
   if(response.cancelled||!q.row.isConnected||!await alive(epoch)){if(jobs.get(q.signature)?.state==="pending")jobs.delete(q.signature);return}
   if(response.errNo!==0)throw Error(response.errorMessage||"未收到可用答案");
   const answer=response.result;
   const preserveExisting=session.unansweredOnly!==false&&!q.popup;
   if(preserveExisting){
    const current=adapter.questions().find(item=>item.row===q.row&&item.signature===q.signature);
    if(current&&adapter.answered(current)){
     jobs.delete(q.signature);
     show(q,"第"+q.number+"题 已有答案，保留原内容");
     return;
    }
   }
   if(!session.fill){
    show(q,"第"+q.number+"题 "+(Array.isArray(answer.answer)?answer.answer.join("；"):typeof answer.answer==="boolean"?answer.answer?"正确":"错误":answer.answer),false,answer.analysis);
    jobs.set(q.signature,{state:"manual",message:"仅显示答案，请手动填答"});return;
   }
   const filled=await adapter.fill(q,answer,{preserveExisting});
   if(filled.syncFailed){
    jobs.set(q.signature,{state:"manual",syncFailed:true,message:filled.message});
    show(q,"第"+q.number+"题 "+filled.message,true);log("第"+q.number+"题 "+filled.message);
    return;
   }
   if(!filled.ok)throw Error(filled.message);
   if(filled.existing){
    jobs.delete(q.signature);
    show(q,"第"+q.number+"题 已有答案，保留原内容");
    return;
   }
   if(filled.preservedCount){
    const detail="补齐 "+filled.written.length+" 空，保留原有 "+filled.preservedCount+" 空";
    const additions=filled.written.map(({index,value})=>"第"+(index+1)+"空："+value).join("；");
    show(q,"第"+q.number+"题 "+detail+"\n"+additions, false, answer.analysis);
    log("第"+q.number+"题 "+detail);
    jobs.set(q.signature,{state:"done",message:detail,supplemented:true});
    return;
   }
   show(q,"第"+q.number+"题 "+(Array.isArray(answer.answer)?answer.answer.join("；"):typeof answer.answer==="boolean"?answer.answer?"正确":"错误":answer.answer),false,answer.analysis);
   log("第"+q.number+"题已填答"+(answer.analysis?" · "+answer.analysis:""));
   if(q.popup){
    if(!session.submitQuiz){jobs.set(q.signature,{state:"manual",message:"弹题已填入，等待你确认"});return}
    if(!q.submit)throw Error("弹题已填入，但未识别确认按钮，请手动确认");
    if(!await alive(epoch,"submitQuiz")){jobs.set(q.signature,{state:"manual",message:"请手动确认弹题"});return}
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
  if(!grant.accepted||!await alive(session.epoch)){for(const player of owned)if(!player.paused)player.pause();return}
  video=pending;owned.add(video);
  video.playbackRate=session.rate;video.muted=session.mute;
  started.add(video);
  if(video.paused){
   try{await video.play();mediaBlocked=""}
   catch{try{video.muted=true;await video.play();mediaBlocked=""}catch{mediaBlocked="请点击播放按钮"}}
  }else mediaBlocked="";
 }
 async function navigate(epoch){
  if(window.top!==window||navigating)return;
  const next=adapter.nextChapter();
  if(!next){message="本节完成，未找到下一节入口，请核对课程目录";return}
  const grant=await send({study:"navigate",epoch});
  if(!grant.accepted)return;
  if(!await alive(epoch,"jump"))return;
  navigating=true;message="正在切换下一节";
  try{next.click();setTimeout(()=>{navigating=false},16000)}
  catch{navigating=false;log("下一节按钮点击失败")}
 }
 async function reserve(stage,work,epoch){
  const identity=JSON.stringify([location.origin,location.pathname,["workId","workid","examId","id"].map(k=>new URL(location.href).searchParams.get(k)),work.map(q=>[q.number,q.stem])]);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity));
  const key=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  const result=await send({study:"submission",epoch,key,stage});
  return result.ok&&await alive(epoch,"submitWork");
 }
 async function tick(){
  if(tickBusy)return;tickBusy=true;
  try{
   session=await send({study:"course-state"});
   if(!session.running){stop();if(timer)clearInterval(timer);timer=null;return}
   if(!timer)timer=setInterval(tick,900);
   if(generation!==session.epoch||(session.revision||0)!==revision){if(generation!==session.epoch)stop();reset()}
   const blocker=adapter.blocker()||Object.values(session.frames||{}).some(f=>f.verification&&Date.now()-f.at<5000)&&"等待页面验证";
   const questions=adapter.questions(),tasks=adapter.inspectTasks(questions);
   const popups=questions.filter(q=>q.popup);
   const media=[...document.querySelectorAll("video,audio")].filter(adapter.visible);
   const players=media.filter(n=>session.review||!adapter.completed(n)&&!session.frames?.[0]?.finishedFrames?.includes(location.href));
   for(const q of questions){
    const task=jobs.get(q.signature);
    if(task?.state==="submitted"&&Date.now()-task.at>10000)jobs.set(q.signature,{state:"error",message:"弹题提交后仍未关闭，请查看页面提示"});
   }
   // Re-evaluate existing answers every tick. This also covers answers restored
   // after a refresh, entered manually during the run, and unfinished blanks.
   const existing=new Set();
   if(session.exam&&session.unansweredOnly!==false){
    for(const q of questions){
     const job=jobs.get(q.signature);
     if(!q.popup&&!job?.syncFailed&&job?.state!=="pending"&&job?.state!=="done"&&adapter.answered(q))existing.add(q.signature);
    }
   }
   // Sheet highlighting is advisory only. It can lag behind the actual answer.
   const warnings=session.exam?adapter.sheetWarnings(questions):new Set();
   const resultFor=q=>{
    const job=existing.has(q.signature)?{state:"existing",message:"保留原答案，已跳过"}:jobs.get(q.signature);
    if(!q.popup&&q.fields.length&&["done","existing"].includes(job?.state)){
     if(!adapter.answered(q))return {state:"manual",message:"第"+q.number+"题内容已变化，请核对输入框"};
    }
    return job;
   };
   const needsAnswer=q=>!jobs.has(q.signature)&&!existing.has(q.signature);
   let status="idle",detail=message;
   const error=questions.map(resultFor).find(job=>job?.state==="error");
   const manual=questions.map(resultFor).find(job=>job?.state==="manual");
   const work=questions.filter(q=>!q.popup);
   const filledWork=work.length>0&&work.every(q=>["done","existing"].includes(resultFor(q)?.state));
   let workMessage="";
   if(!blocker&&!tasks.reason&&session.frames?.[session.frameId]&&filledWork&&session.exam&&!adapter.workSubmitted()){
    if(!session.submitWork)workMessage=existing.size===work.length?"本页已有答案，无需补答，请核对后提交":existing.size?"本页未完成题已处理，等待你核对并提交":"本页答案已填入，等待你核对并提交";
    else if(!workSubmission){
     const button=adapter.submitWork();
     if(button&&await reserve("submit",work,session.epoch)&&button.isConnected){button.click();workSubmission={at:Date.now(),confirmed:false};log("已点击作业提交按钮")}
     else workMessage=button?"已拦截重复提交，请核对平台状态":"已填答，但未找到作业提交按钮";
    }else{
     const confirm=adapter.confirmWork();
     if(confirm&&!workSubmission.confirmed&&await reserve("confirm",work,session.epoch)&&confirm.isConnected){confirm.click();workSubmission.confirmed=true;log("已确认提交作业")}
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
   else if(session.exam&&questions.some(needsAnswer)){status="answering";detail="准备答题"}
   else if(media.length||questions.length){status="ready";detail="本框架任务完成"}
   const required=adapter.requiredFrames();
   if(status==="idle"&&required.length)detail="等待课程框架";
   const report=await send({study:"frame-report",epoch:session.epoch,documentId,status,message:detail,
   verification:!!adapter.blocker(),todo:tasks.todo,hiddenFrames:tasks.hiddenFrames,finishedFrames:tasks.finishedFrames,media:media.length,questions:questions.length,completed:questions.filter(q=>["done","existing"].includes(resultFor(q)?.state)).length,
    reason:tasks.reason,results:questions.map(q=>{
      const job=resultFor(q);
      if(job)job.id=documentId+":"+q.number;
      if(job?.state==="existing")return {number:q.number,id:job.id,state:job.state,sheetWarning:warnings.has(q.number),text:job.message,analysis:""};
      const card=q.row.querySelector("[data-study-result]");
      return {number:q.number,id:documentId+":"+q.number,state:job?.state||"waiting",sheetWarning:job?.state==="done"&&warnings.has(q.number),textField:!!q.fields.length,supplemented:job?.supplemented===true,text:card?.dataset.answer||job?.message||"",analysis:card?.dataset.reason||""};
    }),last:window===top&&session.jump&&!adapter.nextChapter()?(document.querySelector("[data-study-last],#prevNextFocusNext.disabled")?"已达最后一节":"未找到下一节，请核对目录"):"",
    required,signature:JSON.stringify([location.href,players.map(v=>v.currentSrc||v.src),questions.map(q=>q.signature),required])});
   if(report.inactive){stop();return}
   if(Object.values(report.frames||{}).some(f=>f.verification))return;
   if(blocker||!report.running||report.epoch!==session.epoch)return;
   if(session.exam&&!answerBusy){
    const question=questions.find(needsAnswer);
    if(question){if(video&&!video.paused)video.pause();solve(question,session.epoch);return}
   }
   if(!report.skipMedia&&!error&&!manual&&!popups.length&&!answerBusy)await play(players);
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
 chrome.runtime.onMessage.addListener((m,s,respond)=>{
  if(m.study==="diagnose-frame"){
   const questions=adapter.questions(),tasks=adapter.inspectTasks(questions);
   const counts={};
   for(const q of questions)counts[q.type]=(counts[q.type]||0)+1;
   respond({top:window===top,video:[...document.querySelectorAll("video")].filter(adapter.visible).length,
    tasks:adapter.requiredFrames().length,hidden:tasks.hiddenFrames.length,finished:tasks.finishedFrames.length,
    types:counts,missing:tasks.missingNumbers,popups:questions.filter(q=>q.popup).length,
    images:questions.reduce((n,q)=>n+q.images.length,0),encrypted:questions.filter(q=>q.encrypted).length,
    next:!!adapter.nextChapter(),blocked:!!adapter.blocker(),todo:tasks.todo.length,submit:!!adapter.submitWork(),submitted:adapter.workSubmitted()});
   return;
  }
  if(m.study==="follow-question"){
   if(session.running&&session.epoch===m.epoch&&document.visibilityState==="visible"){
    const q=adapter.questions().find(q=>q.number===m.number&&jobs.get(q.signature)?.state==="pending");
    q?.row.scrollIntoView({block:"center",inline:"nearest",behavior:"smooth"});
   }
   respond(true);return;
  }
  if(m.study==="locate"){adapter.questions().find(q=>q.number===m.number)?.row.scrollIntoView({block:"center"});return}
  if(m.study!=="wake")return;
  if(m.running===false){session.running=false;stop();if(timer)clearInterval(timer);timer=null}
  tick();
 });
 tick();
})();
