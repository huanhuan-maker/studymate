(()=>{
  if(window.top!==window)return;
  const host=document.createElement("div");host.id="studymate";const root=host.attachShadow({mode:"open"});
  root.innerHTML=`<style>
  :host{all:initial;font:14px/1.6 system-ui;color:#183936}*{box-sizing:border-box}
  aside{position:fixed;z-index:2147483646;right:14px;top:14px;bottom:14px;width:min(420px,96vw);display:flex;flex-direction:column;background:#f5faf8;border:1px solid #c5ddd7;border-radius:18px;box-shadow:0 14px 50px #153a3933;overflow:hidden}
  [hidden]{display:none!important}header,nav,footer{padding:12px;display:flex;gap:7px;flex-wrap:wrap;background:white}
  header{align-items:center;border-bottom:1px solid #ddd}strong{font-size:20px;flex:1}button{cursor:pointer;border:1px solid #bad4cb;background:white;color:#145e56;border-radius:8px;padding:7px 10px;font:inherit}
  button:hover{background:#e0f5ed}#messages{flex:1;overflow:auto;padding:16px}.message{white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;border-radius:12px;background:white;margin-bottom:12px}
  .ask{background:#d7efe6;margin-left:28px}textarea{font:inherit;width:100%;height:84px;border:1px solid #b6d2c7;border-radius:8px;padding:10px}#send{background:#106d68;color:white}#status{padding:0 12px;font-size:12px;color:#52736b}#images img{max-height:60px;max-width:85px}label{font-size:12px}select{padding:4px}
  </style><aside hidden><header><strong>知伴 StudyMate</strong><button id="settings">API 设置</button><button id="close" aria-label="关闭">×</button></header>
  <nav><button id="capture">截图</button><button id="document">文档总结</button><button id="history">聊天记录</button><button id="summary">网页总结</button><button id="translate">翻译</button><button id="calculator">计算</button>
  <button id="course">一键托管 · 视频＋答题</button><button id="video">仅视频</button><button id="quiz">仅答题</button><button id="stop">停止</button>
  <label>倍速 <select id="rate"><option>1</option><option>1.25</option><option>1.5</option><option>1.75</option><option>2</option></select></label><label><input type="checkbox" id="jump">播完下一节</label>
  <label><input type="checkbox" id="fill" checked>自动填答</label>
  <label><input type="checkbox" id="submitQuiz" checked>弹题自动确认</label>
  <label><input type="checkbox" id="submitWork">作业自动提交</label>
  <label><input type="checkbox" id="review">复习已完成视频</label><button id="retry">重试未完成题目</button></nav>
  <div id="course-status" role="status" style="padding:8px 12px;white-space:pre-wrap"></div>
  <details style="padding:0 12px"><summary>查看运行记录和解题依据</summary><pre id="course-log" style="max-height:180px;overflow:auto;white-space:pre-wrap"></pre></details>
  <div id="messages" role="log"></div><div id="status" role="status">无需账号，先配置自己的 API</div><footer><div id="images"></div><textarea placeholder="提问或粘贴图片，也可说“重答第41、42题”"></textarea><button id="send">发送</button></footer></aside>`;
  document.documentElement.append(host);
  const get=id=>root.querySelector("#"+id),input=root.querySelector("textarea"),messages=get("messages");
  let busy=false,courseRunning=false;
  function append(text,kind=""){const n=document.createElement("div");n.className="message "+kind;n.textContent=text;messages.append(n);messages.scrollTop=messages.scrollHeight;}
  const notice=text=>get("status").textContent=text;
  const chat=magpieContextChat.create({ask:t=>append(t,"ask"),reply:t=>append(t),html:t=>{const n=document.createElement("div");n.className="message";n.innerHTML=t;messages.append(n);},editor:()=>input,notice,sync:(images,running,reading)=>{busy=running||reading;get("send").disabled=busy;get("images").replaceChildren(...images.map(src=>{const img=document.createElement("img");img.src=src;return img}));notice(reading?"读取图片中":running?"等待模型回复":"就绪")}});
  input.addEventListener("paste",chat.paste);
  function send(){if(busy)return;const value=input.value;input.value="";chat.send(value)}
  get("send").onclick=send;input.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}};
  get("settings").onclick=()=>chrome.runtime.sendMessage({magpieAction:"open-api-settings"});
  for(const name of ["document","history"])get(name).onclick=()=>chrome.runtime.sendMessage({magpieAction:"open-"+name});
  get("close").onclick=()=>root.querySelector("aside").hidden=true;
  get("summary").onclick=()=>chat.send("请总结要点",{task:"网页总结",material:document.body.innerText.slice(0,15000)});
  get("translate").onclick=()=>{const t=input.value||window.getSelection()?.toString();if(t){chat.send(t,{task:"翻译成中文，中文内容译成英文"});input.value=""}else notice("先选中文字或输入待翻译文本")};
  get("calculator").onclick=()=>{if(input.value)chat.send(input.value,{task:"计算并说明步骤"});else notice("请先输入算式")};
  get("capture").onclick=async()=>{root.querySelector("aside").hidden=true;await new Promise(r=>setTimeout(r,100));try{const r=await chrome.runtime.sendMessage({study:"capture"});if(r.error)return notice(r.error);const selected=await studySelectScreenshot(root,r.data);root.querySelector("aside").hidden=false;if(selected)await chat.capture(selected,input.value)}catch{notice("截图失败")}finally{root.querySelector("aside").hidden=false}};
  const preferenceIds=["rate","jump","fill","submitQuiz","submitWork","review"];
  const preferences=()=>Object.fromEntries(preferenceIds.map(id=>[id,get(id).type==="checkbox"?get(id).checked:Number(get(id).value)]));
  chrome.storage.local.get("study-preferences").then(data=>{const values=data["study-preferences"];if(values)for(const id of preferenceIds)if(values[id]!==undefined){if(get(id).type==="checkbox")get(id).checked=!!values[id];else get(id).value=values[id]}});
  for(const id of preferenceIds)get(id).onchange=()=>chrome.storage.local.set({"study-preferences":preferences()});
  for(const id of ["course","video","quiz"])get(id).onclick=async()=>{
    const result=await chrome.runtime.sendMessage({study:"course",running:true,mode:id,...preferences()});
    courseRunning=!!result.running;
    notice(result.error||"已启动，正在识别各框架中的视频和题目");
  };
  get("retry").onclick=()=>chrome.runtime.sendMessage({study:"retry"});
  get("stop").onclick=()=>{chrome.runtime.sendMessage({study:"course",running:false});notice("已停止，正在返回的答案不会填入")};
  chrome.runtime.onMessage.addListener(m=>{if(m.study==="toggle"){const panel=root.querySelector("aside");panel.hidden=!panel.hidden;if(!panel.hidden)input.focus()}});
  const refresh=async()=>{
    if(root.querySelector("aside").hidden&&!courseRunning)return;
    try{
      const state=await chrome.runtime.sendMessage({study:"course-state"});
      courseRunning=!!state.running;
      get("course-status").textContent=state.running?(state.decision?.message||"正在连接课程框架"):"助手已停止";
      get("course-log").textContent=(state.log||[]).slice(-30).map(item=>new Date(item.time).toLocaleTimeString()+" "+item.message).join("\n");
    }catch{get("course-status").textContent="扩展连接已断开，请刷新页面"}
  };
  let timer=setInterval(refresh,1200);
  window.addEventListener("pagehide",()=>{clearInterval(timer);timer=null});
  window.addEventListener("pageshow",event=>{if(event.persisted&&!timer){timer=setInterval(refresh,1200);refresh()}});
})();
