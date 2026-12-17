importScripts("api-settings/config.js","solver.js","context-chat/background.js");
chrome.action.onClicked.addListener(async tab => {
  if (!tab.id) return;
  try { await chrome.tabs.sendMessage(tab.id,{study:"toggle"},{frameId:0}); }
  catch { await chrome.tabs.create({url:chrome.runtime.getURL("api-settings/index.html")}); }
});
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(s.id!==chrome.runtime.id||!s.tab)return;
  if(m.study==="solve"){
    solveExerciseWithMagpie(m.data).then(reply,e=>reply({errorMessage:String(e)}));return true;
  }
  if(m.study==="capture"){
    chrome.tabs.captureVisibleTab(s.tab.windowId,{format:"png"}).then(data=>reply({data}),()=>reply({error:"截图失败，请先点击工具栏知伴图标授权本页"}));return true;
  }
  if(m.study==="course"){
    chrome.storage.local.set({["course:"+s.tab.id]:{running:m.running,exam:m.exam,rate:m.rate,jump:m.jump,epoch:Date.now()}}).then(()=>reply({ok:true}));return true;
  }
  if(m.study==="course-state"){
    chrome.storage.local.get("course:"+s.tab.id).then(v=>reply(v["course:"+s.tab.id]||{running:false}));return true;
  }
});
chrome.tabs.onRemoved.addListener(id=>chrome.storage.local.remove("course:"+id));
