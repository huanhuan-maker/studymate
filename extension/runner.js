(()=>{
 let mode={running:false},video=null,working=false;
 const answered=new WeakSet();
 const handled=new WeakSet();
 async function tick(){
   if(working)return;working=true;
   try{
     mode=await chrome.runtime.sendMessage({study:"course-state"});
     const next=[...document.querySelectorAll("video")].find(v=>v.getBoundingClientRect().width>100);
     if(!mode.running){if(video&&!video.paused)video.pause();video=null;return}
     if(mode.exam && globalThis.magpieQuestionContext){
       for(const q of magpieQuestionContext.collect().values()){
         if(answered.has(q.row))continue;
         const run=mode.epoch;
         const response=await chrome.runtime.sendMessage({study:"solve",data:{questionText:q.stem,questionType:q.type,options:q.options,index:q.number-1}});
         const current=await chrome.runtime.sendMessage({study:"course-state"});
         if(!current.running||run!==current.epoch)return;
         answered.add(q.row);
         if(response.errNo!==0){magpieQuestionContext.showSolveFailure(q.number-1,response.errorMessage||"请求失败");continue}
         const a=response.result;
         if(q.options.length){
           const letters=String(a.option||"").match(/[A-Z]/g)||[];
           for(const letter of letters)q.row.querySelectorAll(".answerBg,.mark_letter > li")[letter.charCodeAt(0)-65]?.click();
         }else magpieQuestionContext.applyDraft(q,a.answer);
       }
     }
     if(next){video=next;video.playbackRate=mode.rate||1;if(video.paused&&!video.ended)await video.play().catch(()=>{});
       if(!handled.has(video)){handled.add(video);video.addEventListener("ended",()=>{
         if(!mode.running||!mode.jump)return;
         // Use a visible platform navigation control. Never fabricate progress.
         const button=[...document.querySelectorAll('button,a,[role="button"]')].find(n=>n.getClientRects().length&&/^(下一节|下一章节|下一个任务)$/.test(n.innerText.trim()));
         button?.click();
       })}
     }
   }catch{}finally{working=false}
 }
 setInterval(tick,1500);
})();
