(()=>{
 if(window!==top)return;
 const host=document.createElement("div");host.id="studymate";
 const root=host.attachShadow({mode:"open"}),get=id=>root.getElementById(id),msg=m=>chrome.runtime.sendMessage(m),url=chrome.runtime.getURL.bind(chrome.runtime);
 const paths={dock:"M3 4H21V20H3Z M15 4V20",close:"M6 6L18 18M18 6L6 18",min:"M5 12H19",chat:"M4 4H20V17H10L4 21Z M8 9H16M8 13H13",play:"M5 3L21 12L5 21Z",send:"M12 20V4M5 11L12 4L19 11",capture:"M3 9V4H8M16 4H21V9M21 15V20H16M8 20H3V15M8 9H16V15H8Z",doc:"M5 3H14L19 8V21H5Z M9 12H15M9 16H15",tune:"M3 7H9M13 7H21M3 17H13M17 17H21M9 5H13V9H9ZM13 15H17V19H13Z",stop:"M6 6H18V18H6Z"};
 const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
 const logo=`<img src="${url("icons/32.png")}" alt="" width="22">`;
 const switches={unansweredOnly:"仅答未完成题",follow:"跟随当前题目",mute:"静音播放",jump:"播完下一节",fill:"自动填答",submitQuiz:"弹题自动确认",review:"复习已完成视频",submitWork:"作业自动提交"};
 // Only static extension templates enter this markup. All dynamic content uses text nodes.
 root.innerHTML=`<link rel="stylesheet" href="${url("shared/tokens.css")}"><link rel="stylesheet" href="${url("shared/panel.css")}"><link rel="stylesheet" href="${url("shared/workspace.css")}">
 <button id="pill" hidden title="展开知伴">${logo}<span id="brief"></span></button>
 <aside hidden><div id="grip"></div><header>${logo}<b>知伴<span> / StudyMate</span></b>
 <button id="settings" title="API 设置"><i class="dot"></i><span id="model">API 设置</span></button>
 <button id="dock" title="切换停靠或浮层">${icon("dock")}</button><button id="min" title="最小化">${icon("min")}</button><button id="close" title="关闭侧栏">${icon("close")}</button></header>
 <div class="tabs"><button id="talk" aria-pressed="true">${icon("chat")}对话问答</button><button id="manage" aria-pressed="false">${icon("play")}课程托管<i class="dot" hidden></i></button><button id="solveNow" aria-pressed="false">解题助手</button></div>
 <button id="updateNotice" hidden>发现新版本 · 查看更新 →</button>
 <div class="view" id="conversation"><button id="mini" hidden></button><div id="messages" role="log">
 <div id="intro"><div class="eyebrow">当前页面</div><h2 id="contextTitle">学习笔记</h2><p>输入题号重答，或用 Ctrl + V 粘贴截图。</p>
 <button id="setup">${icon("tune")}<div>配置答题 API<small>连接本机 Magpie 或其他模型</small></div><span>→</span></button>
 <button id="read">${icon("doc")}<div>梳理本页知识点<small>提炼重点，整理复习提纲</small></div><span>→</span></button>
 <button id="learn">${icon("play")}<div>打开课程托管<small>播放视频、处理弹题与章节任务</small></div><span>→</span></button></div></div>
 <footer><div id="status" role="status"></div><div id="composer"><div id="images"></div>
 <textarea rows="1" aria-label="输入问题" placeholder="提问，或粘贴截图…"></textarea>
 <button id="selection" hidden>翻译选中内容</button><div class="bar"><button id="capture">${icon("capture")}框选截图</button><button id="summary">${icon("doc")}总结本页</button><button id="more">更多 ▾</button><button id="send" title="发送">${icon("send")}</button></div></div>
 <div id="moreMenu" hidden><button id="appearance">切换外观</button><button id="document">文档总结</button><button id="history">聊天记录</button><button id="translate">翻译</button><button id="calculator">计算</button><button id="updates">版本与更新</button></div></footer></div>
 <div class="view" id="workspace" hidden><section id="hero"><div id="courseName"></div><div id="meter"><strong id="count"></strong><span id="overall"></span><span id="percentage"></span></div><div class="track"><div id="progress"></div></div>
 <div id="course-status" role="status">准备开始</div><div id="meta">选择本次任务，可在下方调整策略</div>
 <div id="start"><div class="actions"><button aria-pressed="true" id="course">视频与答题</button><button id="video">仅视频</button><button id="quiz">仅答题</button></div><button class="primary" id="launch">开始托管</button></div><button id="stop" hidden>停止托管 <kbd>Esc</kbd></button></section>
 <div id="scroll"><div id="map"></div><details id="strategy"><summary>播放与答题策略</summary><div id="rate">${[1,1.25,1.5,1.75,2].map(n=>`<button data-rate="${n}">${n}×</button>`).join("")}</div>
 ${Object.entries(switches).map(([k,v])=>`<div class="line">${v}<button id="${k}" class="switch" role="switch" aria-label="${v}"></button></div>`).join("")}
 <div id="warn" hidden>开启后将自动提交已填完的作业，请留意核对。</div></details>
 <div id="todo"></div><div id="results" hidden><div class="row"><b>逐题结果</b><div><button id="filter">只看失败</button><button id="retry">重试未完成</button></div></div><div id="cards"></div></div>
 <details id="diagnostics"><summary>课程识别检查</summary><p>仅读取本页结构和数量，不发送题目、不开始托管。</p><button id="inspect">检查当前页</button><button id="copyReport" hidden>复制脱敏报告</button><div id="report" role="status"></div></details>
 <details><summary>运行记录</summary><pre id="log"></pre></details></div></div>
 <dialog><img alt="截图预览"></dialog></aside>`;
 document.documentElement.append(host);
 const panel=root.querySelector("aside"),input=root.querySelector("textarea"),dialog=root.querySelector("dialog"),messages=get("messages");
 const prefs={unansweredOnly:true,follow:true,mute:true,fill:true,submitQuiz:true,review:false,jump:false,submitWork:false,rate:1};
 let mode="course",quickView=false,lastFollow="";
 const looks={desk:"D  暖白工作台",ledger:"A  序列",graphite:"B  监控台",paper:"C  书页"};
 const appearance=get("appearance");
 function stylePanel(k){
  host.dataset.look=looks[k]?k:"desk";
  appearance.textContent="外观 · "+looks[host.dataset.look]+"  →";
 }
 appearance.onclick=()=>{
  const keys=Object.keys(looks);stylePanel(keys[(keys.indexOf(host.dataset.look)+1)%keys.length]);
  chrome.storage.local.set({appearance:host.dataset.look})
 };
 const pageTitle=document.title.trim()||"当前页面";
 get("contextTitle").textContent=get("courseName").textContent=pageTitle;
 let width=400,docked=true,busy=false,reading=false,courseRunning=false,seq=0,pending=false,filter=false,lastCards="",rows=[],timer;
 const ready=chrome.storage.local.get(["study-preferences","layout","appearance"]).then(data=>{
  stylePanel(data.appearance);Object.assign(prefs,data["study-preferences"]);width=data.layout?.width||400;docked=data.layout?.docked??true;controls();layout();
 });
 let report="";
 get("inspect").onclick=async()=>{
  const result=await msg({study:"diagnose"}).catch(()=>({error:"连接中断，请刷新课程页"}));
  get("copyReport").hidden=!!result.error;
  if(result.error){get("report").textContent=result.error;return}
  report=JSON.stringify(result);
  get("report").textContent=result.results.map((f,i)=>[
   (f.top?"主页":"框架 "+i)+" · 视频 "+f.video+" · 弹题 "+f.popups+" · 待核对 "+f.todo,
   Object.entries(f.types).map(([k,n])=>k+" "+n).join("　"),
   f.missing.length?"缺少题号 "+f.missing.join("、"):"",
   f.encrypted?"特殊字体 "+f.encrypted+" 题，建议截图":"",
   f.top?(f.next?"已找到下一节":"未识别下一节"):"",f.blocked?"等待页面验证":""
  ].filter(Boolean).join("\n")).join("\n\n")+"\n未连接框架 "+result.unreachable;
 };
 get("copyReport").onclick=()=>navigator.clipboard.writeText(report).then(()=>get("copyReport").textContent="已复制",()=>get("copyReport").textContent="无法复制");
 const margin=document.createElement("style");
 function layout(){
  panel.style.setProperty("--width",width+"px");
  get("dock").title=docked?"切换为浮层":"切换为停靠";
  margin.remove();
  if(!panel.hidden&&docked&&innerWidth-width>=440){
   margin.textContent="html:has(> #studymate) {margin-right:"+width+"px!important}";document.documentElement.append(margin)
  }
 }
 function saveLayout(){chrome.storage.local.set({layout:{width,docked}})}
 function open(visible,mini=false){
  panel.hidden=!visible;get("pill").hidden=!mini;layout();
  if(visible){refresh();api();checkUpdate();if(!get("conversation").hidden)input.focus()}
 }
 window.addEventListener("resize",layout);
 get("grip").onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);e.target.onpointermove=ev=>{width=Math.min(480,Math.max(320,innerWidth-ev.clientX));layout()};e.target.onlostpointercapture=()=>{e.target.onpointermove=null;saveLayout()}};
 get("dock").onclick=()=>{docked=!docked;layout();saveLayout()};
 get("min").onclick=()=>open(false,true);get("close").onclick=()=>open(false);
 const pill=get("pill");
 pill.onpointerdown=e=>{pill.setPointerCapture(e.pointerId);pill.onpointermove=ev=>pill.style.top=Math.max(0,Math.min(innerHeight-40,ev.clientY-20))+"px";pill.onlostpointercapture=()=>pill.onpointermove=null;const y=e.clientY;pill.onclick=ev=>{if(!ev.detail||Math.abs(ev.clientY-y)<6)open(true)}};
 pill.onclick=()=>open(true);
 function view(course,quick=false){
  quickView=quick;
  get("solveNow").setAttribute("aria-pressed",quick);
  get("conversation").hidden=course;get("workspace").hidden=!course;
  root.querySelector(".tabs").classList.toggle("course",course);
  get("talk").setAttribute("aria-pressed",!course);get("manage").setAttribute("aria-pressed",course&&!quick);
  if(!course)input.focus();else refresh()
 }
 get("solveNow").onclick=async()=>{
  if(pending)return;
  view(true,true);
  await ready;
  if(courseRunning)return;
  const state=await msg({study:"course-state"});
  if(state?.running||pending){if(state?.running)render(state);return;}
  mode="quiz";
  get("strategy").open=false;
  for(const button of get("start").querySelectorAll(".actions button"))button.setAttribute("aria-pressed",button.id==="quiz");
  await command({study:"course",running:true,mode:"quiz",...prefs,jump:false,submitWork:false,quick:true});
 };
 get("talk").onclick=()=>view(false);get("manage").onclick=get("learn").onclick=get("mini").onclick=()=>view(true);
 const notice=t=>get("status").textContent=t;
 const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 function append(content,kind=""){
  get("intro").hidden=true;const n=document.createElement("div");n.className="message "+kind;n.append(content);messages.append(n);messages.scrollTop=messages.scrollHeight
 }
 let live;
 const chat=magpieContextChat.create({stream:value=>{
  if(!value){live?.remove();live=null;return}
  if(!live){live=make("div","");live.className="message";messages.append(live)}
  live.textContent=value;messages.scrollTop=messages.scrollHeight;
 },ask:t=>{notice("");append(t,"ask")},reply:t=>append(studyMarkdown(t)),html:append,editor:()=>input,notice,sync:(images,r,l)=>{
  busy=r;reading=l;get("send").disabled=l;get("send").title=r?"停止回复":"发送";get("send").innerHTML=icon(r?"stop":"send");
  if(r)notice("正在等待回复…");else if(get("status").textContent==="正在等待回复…")notice("");
  get("images").replaceChildren(...images.map((src,i)=>{
   const wrap=make("div",""),img=new Image(),remove=make("button","×");img.src=src;img.alt="截图 "+(i+1);img.tabIndex=0;
   img.onclick=()=>{dialog.querySelector("img").src=src;dialog.showModal()};img.onkeydown=e=>{if(e.key==="Enter")img.click()};
   remove.title="移除图片 "+(i+1);remove.onclick=()=>chat.remove(i);wrap.append(img,remove);return wrap
  }))
 }});
 dialog.onclick=()=>dialog.close();
 input.addEventListener("paste",chat.paste);
 input.oninput=()=>{input.style.height="40px";input.style.height=input.scrollHeight+"px"};
 async function send(tool){
  if(busy)return msg({magpieAction:"cancel-chat"});
  if(reading)return;
  const value=input.value,ok=await chat.send(value,tool);
  if(ok&&input.value===value){input.value="";input.oninput()}
 }
 get("send").onclick=()=>send();input.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!busy)send()}};
 get("settings").onclick=get("setup").onclick=()=>msg({magpieAction:"open-api-settings"});
 get("updates").onclick=get("updateNotice").onclick=()=>msg({study:"open-update"});
 async function checkUpdate(){
  const state=await msg({study:"update-status"}).catch(()=>null);
  get("updateNotice").hidden=!state?.available;
  if(state?.available)get("updateNotice").textContent="新版本 v"+state.latest.version+" · 查看更新 →";
 }
 chrome.storage.onChanged?.addListener((changes,area)=>{
  if(area==="local"&&changes["study-update-state"]&&!panel.hidden)checkUpdate();
 });
 async function api(){
  const data=await msg({study:"api-status"});if(!data)return;
  get("settings").querySelector("i").style.background=data.latency?"var(--status-success)":data.saved?"var(--text-secondary)":"var(--brand-gold)";
  get("setup").hidden=data.saved;get("model").textContent=data.saved?"API · "+data.model:"API 设置";get("settings").title="API 设置 · "+data.model+(data.latency?" · 最近测试 "+data.latency:data.saved?" · 已保存，未验证":" · 默认配置")
 }
 get("more").onclick=()=>get("moreMenu").hidden=!get("moreMenu").hidden;
 root.addEventListener("click",e=>{if(!e.target.closest("#more"))get("moreMenu").hidden=true});
 for(const name of ["document","history"])get(name).onclick=()=>msg({magpieAction:"open-"+name});
 get("read").onclick=get("summary").onclick=()=>chat.send("请总结要点",{task:"网页总结",material:document.body.innerText.slice(0,15000)});
 let selected="";
 document.addEventListener("selectionchange",()=>{
   if(panel.hidden||document.activeElement===host)return;
   selected=window.getSelection()?.toString().trim().slice(0,15000)||"";
   get("selection").hidden=!selected;
 });
 get("selection").onclick=()=>{if(selected)chat.send(selected,{task:"翻译成中文，中文内容译成英文"})};
 get("translate").onclick=()=>{const t=input.value||selected||window.getSelection()?.toString();if(t)chat.send(t,{task:"翻译成中文，中文内容译成英文"});else notice("先选中文字或输入待翻译文本")};
 get("calculator").onclick=()=>{if(input.value)send({task:"计算并说明步骤"});else notice("请先输入算式")};
 get("capture").onclick=async()=>{
  if(busy||reading)return;panel.hidden=true;
  try{await new Promise(r=>setTimeout(r,100));const r=await msg({study:"capture"});if(r.error)return notice(r.error);
   const selected=await studySelectScreenshot(root,r.data);panel.hidden=false;
   const value=input.value;if(selected&&await chat.capture(selected,value)&&value===input.value){input.value="";input.oninput()}
  }catch{notice("截图失败，请重试")}finally{panel.hidden=false}
 };
 function controls(){
  for(const k in switches)get(k).setAttribute("aria-checked",prefs[k]);
  for(const b of get("rate").children)b.setAttribute("aria-pressed",Number(b.dataset.rate)===prefs.rate);
  get("warn").hidden=!prefs.submitWork
 }
 function change(){
  controls();chrome.storage.local.set({"study-preferences":prefs});
  if(courseRunning||pending)command({study:"update-config",...prefs})
 }
 for(const k in switches)get(k).onclick=()=>{prefs[k]=!prefs[k];change()};
 for(const b of get("rate").children)b.onclick=()=>{prefs.rate=Number(b.dataset.rate);change()};
 function cards(){
  const items=rows.filter(r=>r.state!=="waiting"&&(!filter||["error","manual"].includes(r.state)));
  const hash=JSON.stringify([items,filter,rows.length]);if(hash===lastCards)return;lastCards=hash;
  get("results").hidden=!rows.length;
  const failures=rows.filter(r=>["manual","error"].includes(r.state)).length;
  get("retry").hidden=!failures;get("retry").textContent="重试 "+failures+" 题";
  get("filter").hidden=!failures&&!filter;
  get("map").replaceChildren(...rows.map((r,i)=>{
   const cell=make("button",r.number);cell.className=r.state;cell.title="第 "+r.number+" 题"+(r.state==="existing"?" · 已有答案，已跳过":"");
   cell.onclick=()=>{filter=false;get("filter").textContent="只看失败";cards();const n=get("cards").querySelector('[data-id="'+i+'"]');if(n)n.scrollIntoView({block:"center"});else msg({study:"locate",documentId:r.documentId,number:r.number})};
   return cell
  }));
  get("cards").replaceChildren(...items.map(r=>{
   const card=make("section","");card.className="card "+r.state;
   card.dataset.id=rows.indexOf(r);
   const title=make("div","");title.className="resultHeading";
   const label=r.supplemented?"已补齐":({existing:"已作答 · 跳过",done:r.textField?"已填入":"已校验",manual:"待处理",error:"未完成",pending:"解答中",submitted:"等待确认"}[r.state]||"待处理");
   title.append(make("b",String(r.number).padStart(2,"0")),make("strong",r.text.replace(/^第\s*\d+\s*题(?:未完成)?\s*/,"")),make("span",label));card.append(title);
   if(r.sheetWarning)card.append(make("small","答题卡颜色可能延迟更新，请以学习通暂存结果为准。"));
   if(r.analysis)card.append(make("small",r.analysis));
   function action(label,fn){const b=make("button",label);b.onclick=fn;card.append(b)}
   action("定位",()=>msg({study:"locate",documentId:r.documentId,number:r.number}));
   if(["error","manual"].includes(r.state))action("重试",()=>command({study:"retry",target:r.id}));
   if(r.state!=="existing")action("复制",e=>navigator.clipboard.writeText(r.text).then(()=>e.target.textContent="已复制",()=>e.target.textContent="复制失败"));
   return card
  }))
 }
 get("filter").onclick=()=>{filter=!filter;get("filter").textContent=filter?"显示全部":"只看失败";cards()};
 function render(s){
  const status=get("course-status");if(status.dataset.failure&&s.running===courseRunning)return;delete status.dataset.failure;status.style.color="";
  courseRunning=!!s.running;host.classList.toggle("running",courseRunning);
  get("manage").querySelector("i").hidden=get("mini").hidden=get("stop").hidden=!courseRunning;get("start").hidden=courseRunning;
  if(s.running){for(const k in prefs)if(k in s)prefs[k]=s[k];controls()}
  const frames=Object.values(s.frames||{});
  get("todo").replaceChildren(...frames.flatMap(f=>f.todo||[]).map(t=>make("div",t)));
  rows=frames.flatMap(f=>(f.results||[]).map(r=>({...r,documentId:f.documentId})));
  const checked=rows.filter(r=>r.state==="done").length;
  const skipped=rows.filter(r=>r.state==="existing").length;
  const count=checked+skipped,total=rows.length,progress=total?count+" / "+total+" 题":"";
  get("meter").hidden=!total;
  get("count").textContent=count;get("overall").textContent=" / "+total+(skipped||rows.some(r=>r.textField)?" 题已作答":" 题已校验");
  get("percentage").textContent=total?Math.round(count*100/total)+"%":"";
  get("strategy").querySelector("summary").textContent=s.running?"策略   ·   "+prefs.rate+"×   ·   "+(prefs.fill?"自动填答":"手动填答")+(prefs.unansweredOnly?" · 仅答未完成题":" · 全部重答")+(prefs.submitWork?"   ·   自动提交开启":""):"播放与答题策略";
  const elapsed=t=>Math.max(0,Math.floor((Date.now()-t)/1000));
  const p=s.progress;
  const title=!s.running?s.epoch?"已停止":"准备开始":p?"第 "+p.number+" 题 · "+(p.backoff?p.reason+"，准备重试":"第 "+p.attempt+"/"+p.attempts+" 次请求 · "+elapsed(p.started)+" / "+p.timeout+"s"):s.decision?.message||"正在识别课程任务";
  get("course-status").textContent=title;
  get("meta").textContent=[skipped?"跳过 "+skipped+" · 本次完成 "+checked:"",s.running?prefs.rate+"×":"",s.running?"已运行 "+[Math.floor(elapsed(s.started)/60),elapsed(s.started)%60].map(n=>String(n).padStart(2,"0")).join(":"):"",!s.running&&!total?(prefs.unansweredOnly?"仅答未完成题 · 已有答案会跳过":"全部重答 · 可在策略中关闭"):""].filter(Boolean).join("  ·  ");
  get("brief").textContent=s.running?progress||"运行中":"知伴";get("mini").textContent=progress+"  "+title;
  get("progress").style.width=(total?100*count/total:0)+"%";
  get("log").textContent=(s.log||[]).slice(-30).map(item=>new Date(item.time).toLocaleTimeString()+" "+item.message).join("\n")||"还没有运行记录";
  cards();
  const quick=s.quick===true;
  if(quick&&s.running&&!get("workspace").hidden){get("manage").setAttribute("aria-pressed",false);}
  get("solveNow").textContent=s.running&&quick?"解题中":"解题助手";
  get("solveNow").setAttribute("aria-pressed",quickView||s.running&&quick);
  get("stop").firstChild.textContent=quick?"停止答题 ":"停止托管 ";
  if(s.running&&prefs.follow&&!filter&&!get("workspace").hidden){
   const active=rows.find(r=>r.state==="pending"&&(!p?.documentId||r.documentId===p.documentId&&r.number===p.number))||rows.filter(r=>r.state!=="waiting"&&r.state!=="existing").at(-1);
   if(active){
    const key=s.epoch+":"+active.id;
    if(lastFollow!==key){
     const card=get("cards").querySelector('[data-id="'+rows.indexOf(active)+'"]');
     if(card){lastFollow=key;const scroll=get("scroll");scroll.scrollTo({top:scroll.scrollTop+card.getBoundingClientRect().top-scroll.getBoundingClientRect().top-16,behavior:"smooth"})}
    }
   }
  }else if(!s.running||!prefs.follow)lastFollow="";
 }
 async function command(m){
  delete get("course-status").dataset.failure;const id=++seq;pending=true;get("stop").disabled=true;get("solveNow").disabled=true;
  if(m.running===false)get("course-status").textContent="正在停止…";
  try{const s=await msg(m);if(id!==seq)return;if(!s||s.error)throw Error(s?.error||"未收到操作确认");render(s)}
  catch(e){if(id===seq){get("course-status").textContent=e.message;get("course-status").style.color="var(--status-danger)";get("course-status").dataset.failure=e.message}}
  finally{if(id===seq){pending=false;get("stop").disabled=false;get("solveNow").disabled=false}}
 }
 for(const key of ["course","video","quiz"])get(key).onclick=()=>{
  mode=key;for(const b of get("start").querySelectorAll(".actions button"))b.setAttribute("aria-pressed",b.id===key)
 };
 get("launch").onclick=()=>{get("strategy").open=false;command({study:"course",running:true,mode,...prefs})};
 get("stop").onclick=()=>command({study:"course",running:false});get("retry").onclick=()=>command({study:"retry"});
 window.addEventListener("keydown",e=>{if(e.key==="Escape"&&!panel.hidden&&!dialog.open){if(!get("moreMenu").hidden)get("moreMenu").hidden=true;else if(courseRunning)get("stop").click()}});
 async function refresh(){
  if(pending||panel.hidden&&pill.hidden)return;
  const id=++seq;
  try{const s=await msg({study:"course-state"});if(id===seq)render(s)}
  catch{if(!chrome.runtime?.id){margin.remove();host.remove();clearInterval(timer)}else get("course-status").textContent="连接中断，请刷新页面"}
 }
 chrome.runtime.onMessage.addListener(m=>{if(m.study==="toggle")ready.then(()=>open(panel.hidden));if(m.study==="progress")refresh()});
 window.addEventListener("focus",()=>{if(!panel.hidden)api()});
 timer=setInterval(refresh,1000);
 window.addEventListener("pagehide",()=>{clearInterval(timer);margin.remove()});
 window.addEventListener("pageshow",e=>{if(e.persisted){layout();timer=setInterval(refresh,1000)}})
})();
