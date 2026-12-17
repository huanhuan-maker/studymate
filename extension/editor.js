/* Isolated-world request to the existing editor instance in MAIN. */
globalThis.StudyEditor={
 async write(field,text){
  if(typeof text!=="string"||text.length>50000)return {handled:true,ok:false};
  let target=field;
  try{target=field.ownerDocument.defaultView.frameElement||field}catch{}
  if(target.ownerDocument!==document)return {handled:false};
  const token=crypto.randomUUID();target.setAttribute("data-study-editor",token);
  try{
   return await new Promise(resolve=>{
    const receive=event=>{
     if(event.source!==window||event.data?.channel!=="studymate-editor-result"||event.data.token!==token)return;
     clearTimeout(timer);window.removeEventListener("message",receive);
     resolve({handled:!!event.data.handled,ok:!!event.data.ok});
    };
    const timer=setTimeout(()=>{window.removeEventListener("message",receive);resolve({handled:false})},1200);
    window.addEventListener("message",receive);
    window.postMessage({channel:"studymate-editor-write",token,text},location.origin);
   });
  }finally{target.removeAttribute("data-study-editor")}
 }
};
