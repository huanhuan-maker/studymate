/* Real Chromium extension tests. All websites, media and model answers are local fixtures. */
const {chromium}=require("playwright-core"),assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const origin="https://course.chaoxing.com",media="https://media.chaoxing.com";
const executablePath=process.env.STUDYMATE_BROWSER;
const failures=[],passed=[];
async function setSwitch(n,v){if(await n.getAttribute("aria-checked")!==String(v))await n.click()}
async function run(){
 const ext=path.resolve("extension");
 const context=await chromium.launchPersistentContext("",{headless:true,...(executablePath?{executablePath}:{channel:"chromium"}),
  args:["--disable-extensions-except="+ext,"--load-extension="+ext,"--autoplay-policy=no-user-gesture-required"],
  viewport:{width:1280,height:900}});
 context.setDefaultTimeout(7000);
 try{
  const worker=context.serviceWorkers().find(w=>w.url().endsWith("/background.js"))||await context.waitForEvent("serviceworker");
  // Fixed original VP9 media avoids platform-dependent MediaRecorder output.
  // Tests still exercise a real decoder and actual play/pause/ended events.
  const clip=fs.readFileSync(path.join(__dirname,"fixtures/clip.webm"));
  await worker.evaluate(()=>{
   globalThis.requests=0;globalThis.delay=0;globalThis.failuresLeft=0;
   const original=fetch;
   globalThis.fetch=async(url,opts)=>{
    const rawChannel=String(url)==="https://raw.githubusercontent.com/huanhuan-maker/studymate/release-channel/channel.json";
    if(rawChannel||String(url).startsWith("https://api.github.com/repos/huanhuan-maker/studymate/releases")){
     const version=chrome.runtime.getManifest().version;
     globalThis.updateChecks=(globalThis.updateChecks||0)+1;
     const current={tag_name:"v"+version,draft:false,assets:[{name:`studymate-${version}.zip`,state:"uploaded",size:100,browser_download_url:`https://github.com/huanhuan-maker/studymate/releases/download/v${version}/studymate-${version}.zip`}]};
     const releases=globalThis.updateReleases||[current];
     if(rawChannel)return new Response(JSON.stringify({schema:1,release:releases[0]}),{headers:{"Content-Type":"application/json"}});
     return new Response(JSON.stringify(releases),{headers:{"Content-Type":"application/json"}});
    }
    if(String(url)==="https://media.chaoxing.com/item.png"){globalThis.proxyCalls=(globalThis.proxyCalls||0)+1;return new Response(new Uint8Array(30),{headers:{"content-type":"image/png"}})}
    if(!String(url).includes("/chat/completions"))return original(url,opts);
    requests++;
    if(delay)await new Promise(r=>setTimeout(r,delay));
    if(failuresLeft-->0)return new Response("",{status:503});
    const body=JSON.parse(opts.body),content=body.messages.at(-1).content;
    const text=typeof content==="string"?content:content[0].text;
    if(text.includes("阅读代码填空"))globalThis.codeQuestion=JSON.parse(text.slice(text.indexOf("\n")+1));
    if(text.startsWith("请解答以下题目。\n")){
     const question=JSON.parse(text.slice(text.indexOf("\n")+1));
     if(question.programOutput){
      (globalThis.programRequests??=[]).push({question,stream:body.stream});
      const first=question.text.startsWith("179.");
      if(first&&body.stream)return new Response('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',{headers:{"Content-Type":"text/event-stream"}});
      const answer=first?["[0 1 100 101]","[100 101]"]:question.text.startsWith("182.")?[3,4,5]:null;
      return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({kind:first?"fill":"text",answer,analysis:answer===null?"代码缺少 arange 的参数。":"输出按 print 顺序排列。"})}}]}));
     }
    }
    globalThis.imageCount=Array.isArray(content)?content.length-1:0;
    if(text.includes("公式测试")){
     globalThis.formulaRequest={question:JSON.parse(text.slice(text.indexOf("\n")+1)),images:imageCount};
     if(imageCount){
      const png=atob(content[1].image_url.url.split(",")[1]);
      const uint32=offset=>Array.from(png.slice(offset,offset+4)).reduce((n,c)=>n*256+c.charCodeAt(0),0);
      globalThis.formulaRequest.crop=[uint32(16),uint32(20)];
     }
    }
    if(text==="流式演示"){
     const packet=s=>"data: "+JSON.stringify({choices:[{delta:{content:s,reasoning_content:"PRIVATE"}}]})+"\n\n";
     const bytes=s=>new TextEncoder().encode(s);
     return new Response(new ReadableStream({start(c){c.enqueue(bytes(packet("第一段")));setTimeout(()=>{c.enqueue(bytes(packet("第二段")+"data: [DONE]\n\n"));c.close()},850)}}),{headers:{"Content-Type":"text/event-stream"}});
    }
    if(text==="模拟失败")return new Response("",{status:401});
    if(text==="尝试 Markdown")return new Response(JSON.stringify({choices:[{message:{content:"**重点**\n```js\n<test>\n```"}}]}));
    if(text.includes("正文含有"))return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({kind:"text",answer:"C# 示例",analysis:"测试依据"})}}]}));
    if(text.includes("临时失败")&&!globalThis.didFail){globalThis.didFail=true;return new Response("",{status:401})}
    let referred;try{const parsed=JSON.parse(text);if(parsed.questions?.length)referred=parsed.questions}catch{}
    const choice=referred?{text:"第二个选项符合条件。",drafts:referred.map(q=>({number:q.number,answer:q.stem.includes("两个空")?"甲\n乙":"B"}))}:text.includes("单选")?{kind:"choice",answer:["B"],analysis:"根据题目条件，第二个选项符合要求。"}:
     text.includes("多选")?{kind:"choice",answer:["A","C"],analysis:"第一和第三项均满足条件。"}:text.includes("填空")?{kind:"fill",answer:["第一空","第二空"],analysis:"分别填写对应概念。"}:
     text.includes("简答")?{kind:"text",answer:"当 a < b 时成立。",analysis:"比较两个值的大小即可。"}:{kind:"judgment",answer:true,analysis:"按定义判断，此说法成立。"};
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(choice)}}]}));
   };
  });
  await context.route("https://**.chaoxing.com/**",async route=>{
   const url=new URL(route.request().url()),chapter=url.searchParams.get("chapter")||"1";
   if(url.pathname==="/video/lesson"&&!url.searchParams.has("session")){
    url.searchParams.set("session","rotated");
    return route.fulfill({contentType:"text/html",body:"<script>location.replace("+JSON.stringify(url.href)+")</script>"});
   }
   if(url.pathname==="/item.png")return route.fulfill({contentType:"image/png",body:fs.readFileSync(path.join(ext,"icons/32.png"))});
   if(url.pathname.endsWith("clip.webm"))return route.fulfill({contentType:"video/webm",body:clip});
   const quiz=`<section class="ans-videoquiz"><h3 class="ans-videoquiz-title">1. (判断题) 此定义是否成立</h3><ul class="ans-videoquiz-opt"><li onclick="this.querySelector('input').checked=true"><input type="radio" name="q">A. 错</li><li onclick="this.querySelector('input').checked=true"><input type="radio" name="q">B. 对</li></ul><button class="ans-videoquiz-submit" onclick="if(this.parentNode.querySelectorAll('input')[1].checked){document.body.dataset.quizDone='yes';this.parentNode.remove()}">确定</button></section>`;
   let html="";
   if(url.pathname==="/video/lesson")html=`<video width="350" height="220" src="${media}/clip.webm"></video><script>let shown=false;const v=document.querySelector('video');v.ontimeupdate=()=>{if(!shown&&v.currentTime>.15){shown=true;v.pause();document.body.insertAdjacentHTML('beforeend',${JSON.stringify(quiz)})}}</script>`;
   else if(url.pathname==="/video/plain")html=`<video width="350" height="220" src="${media}/clip.webm"></video><script>const v=document.querySelector('video');for(const type of ['play','pause','ended'])v.addEventListener(type,()=>parent.postMessage({id:location.search,playing:type==='play'},'${origin}'))</script>`;
   else if(url.pathname==="/parallel")html=`<h1>两个视频</h1><iframe data-study-task-frame width="400" height="300" src="${media}/video/plain?id=1"></iframe><iframe data-study-task-frame width="400" height="300" src="${media}/video/plain?id=2"></iframe><script>window.overlap=false;const playing=new Set;window.onmessage=e=>{if(e.origin!=='${media}'||!e.data.id)return;if(e.data.playing)playing.add(e.data.id);else playing.delete(e.data.id);if(playing.size>1)overlap=true}</script>`;
   else if(url.pathname==="/course")html=chapter==="1"?
    `<h1>第一章</h1><iframe id="iframe" style="width:600px;height:500px" src="${media}/video/lesson?chapter=1"></iframe><a data-study-next href="${origin}/course?chapter=2">下一节</a>`:
    `<h1>第二章</h1><video width="350" height="220" src="${media}/clip.webm"></video>`;
   else if(url.pathname==="/blocked")html=`<div data-study-blocker>验证中</div><video width="350" height="220" src="${media}/clip.webm"></video><a data-study-next href="${origin}/unexpected">下一节</a>`;
   else if(url.pathname==="/cross-image")html='<section data-study-question><h3 data-study-stem><img src="'+media+'/item.png"></h3><input type="text"></section>';
   else if(url.pathname==="/nested")html='<iframe src="'+media+'/mooc-ans/mooc2/work/dowork"></iframe>';
   else if(url.pathname==="/blanks")html='<section data-study-question><h3 data-study-stem>1. (填空题) 请填入两个概念</h3><input type="text"><input type="text"></section>';
   else if(url.pathname==="/multi")html='<section data-study-question><h3 data-study-stem>1. (多选题) 选择符合条件的项目</h3>'+["A","B","C"].map((letter,i)=>'<div data-study-option onclick="const n=this.querySelector(\'input\');n.checked=!n.checked"><input type="checkbox" '+(i<2?'checked':'')+'>'+letter+'. 项目</div>').join("")+'</section>';
   else if(url.pathname.endsWith("/dowork")&&url.searchParams.has("rich"))html=`<section class="questionLi" data-study-question><h3 data-study-stem>1. (简答题) 写出成立条件</h3><textarea id="saved" hidden></textarea><iframe style="width:500px;height:150px" srcdoc="<body></body>" onload="this.contentDocument.body.contentEditable=true;window.UE={instants:{ed:{body:this.contentDocument.body,setContent(html){this.body.innerHTML=html},sync(){document.querySelector('#saved').value=this.body.innerText},fireEvent(){}}}}"></iframe></section>`;
   else if(url.pathname==="/question"||url.pathname.endsWith("/dowork"))html=`<section class="questionLi" data-study-question><h3 data-study-stem>1. (单选题) 应选哪项</h3><div class="answerBg" data-study-option onclick="this.querySelector('input').checked=true"><input type="radio" name="a">A. 一</div><div class="answerBg" data-study-option onclick="this.querySelector('input').checked=true"><input type="radio" name="a">B. 二</div></section>`;
   else html="<h1>empty fixture</h1>";
   if(url.searchParams.has("submit"))html+=`<button data-study-work-submit onclick="window.submissionCount=(window.submissionCount||0)+1;document.body.insertAdjacentHTML('beforeend','<div role=dialog><button data-study-confirm>确认提交</button></div>');document.querySelector('[data-study-confirm]').onclick=()=>{window.confirmationCount=(window.confirmationCount||0)+1;document.body.insertAdjacentHTML('beforeend','<p data-study-submitted>已提交</p>');document.querySelector('[role=dialog]').remove()}">提交作业</button>`;
   await route.fulfill({contentType:"text/html; charset=utf-8",body:'<!doctype html><html><body>'+html+"</body></html>"});
  });
  const page=await context.newPage();page.setDefaultTimeout(12000);
  page.on("pageerror",e=>failures.push(e.message));
  const state=async p=>worker.evaluate(async url=>{
   const tab=(await chrome.tabs.query({})).find(t=>t.url===url);
   return (await chrome.storage.session.get("course:"+tab.id))["course:"+tab.id];
  },p.url());
  const open=async (p,course=true)=>{
   await worker.evaluate(async url=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===url);await chrome.tabs.sendMessage(tab.id,{study:"toggle"},{frameId:0})},p.url());
   if(course){await p.locator("#studymate #manage").click();await p.locator("#studymate #strategy summary").click()}
  };
  async function check(name,fn){
   if(process.env.STUDYMATE_TEST&&!name.includes(process.env.STUDYMATE_TEST))return;
   try{await fn();passed.push(name);console.log("PASS",name)}
   catch(e){
    failures.push(name+": "+e.message);console.error("FAIL",name,e.message);
    console.error("STATE",JSON.stringify(await state(page).catch(()=>null)));
    for(const frame of page.frames())console.error("FRAME",frame.url(),await frame.evaluate(()=>({media:[...document.querySelectorAll("video")].map(v=>({ended:v.ended,paused:v.paused,time:v.currentTime,error:v.error?.message})),quiz:document.querySelector(".ans-videoquiz")?.innerText})).catch(()=>null));
   }
  }
  await check("cross-origin video quiz, correct judgment selection, resume and next chapter",async()=>{
   await page.goto(origin+"/course?chapter=1");await open(page);
   const root=page.locator("#studymate");await setSwitch(root.locator("#jump"),true);await root.locator("#course").click();await root.locator("#launch").click();
   await page.waitForURL("**/course?chapter=2",{timeout:22000});
   await page.waitForFunction(()=>document.querySelector("video")?.ended,{timeout:10000});
   const s=await state(page);
   assert.ok(s.running);assert.ok(s.log.some(l=>l.message.includes("解")||l.message.includes("定义")));
   assert.ok(s.log.some(l=>l.message.includes("切换")));
   await open(page);await page.locator("#studymate #stop").click();
  });
  await check("a delayed model response cannot fill after stop",async()=>{
   await worker.evaluate(()=>{delay=1800});
   await page.goto(origin+"/question");await open(page);
   await page.locator("#studymate #quiz").click();await page.locator("#studymate #launch").click();
   await page.waitForTimeout(1200);await page.locator("#studymate #stop").click();
   await page.waitForTimeout(2200);
   assert.equal(await page.locator('[data-study-question] input:checked').count(),0);
   await worker.evaluate(()=>{delay=0});
  });
  await check("verification dialog blocks playback and chapter navigation",async()=>{
   await page.goto(origin+"/blocked");await open(page);await setSwitch(page.locator("#studymate #jump"),true);await page.locator("#studymate #course").click();await page.locator("#studymate #launch").click();
   await page.waitForTimeout(4500);assert.equal(page.url(),origin+"/blocked");
   assert.equal(await page.locator("video").evaluate(v=>v.paused),true);
   assert.match((await state(page)).decision.message,/验证/);
   await page.locator("#studymate #stop").click();
  });
  await check("503 retry yields an answer and concise explanation",async()=>{
   await worker.evaluate(()=>{failuresLeft=1;requests=0});
   await page.goto(origin+"/question");await open(page);await page.locator("#studymate #quiz").click();await page.locator("#studymate #launch").click();
   await page.locator("#course-status").filter({hasText:"准备重试"}).waitFor();
   await page.locator('[data-study-question] input').nth(1).waitFor();
   await page.waitForFunction(()=>document.querySelectorAll('[data-study-question] input')[1].checked,{timeout:12000});
   assert.equal(await worker.evaluate(()=>requests),2);
   await page.waitForFunction(()=>document.querySelector("[data-study-result]")?.shadowRoot.textContent.includes("解题依据"));
   assert.match(await page.locator("[data-study-result] article").innerText(),/解题依据/);
   await page.locator("#studymate #stop").click();
  });
  await check("settings save custom timeout and retry without losing model",async()=>{
   const settings=await context.newPage();await settings.goto(worker.url().replace("background.js","api-settings/index.html"));
   await settings.waitForFunction(()=>!document.querySelector("#save-settings").disabled);
   await settings.locator("#timeout-seconds").fill("150");await settings.locator("#retries").fill("2");await settings.locator("#save-settings").click();
   await settings.waitForFunction(()=>document.querySelector("#status").textContent.includes("已保存"));
   await settings.reload();await settings.waitForFunction(()=>!document.querySelector("#save-settings").disabled);
   assert.equal(await settings.locator("#timeout-seconds").inputValue(),"150");assert.equal(await settings.locator("#model").inputValue(),"group/group");await settings.close();
  });
  await check("stopping one tab does not stop another tab",async()=>{
   await page.goto(origin+"/course?chapter=2");await open(page);await page.locator("#studymate #video").click();await page.locator("#studymate #launch").click();
   const other=await context.newPage();await other.goto(origin+"/question");await open(other);
   await other.locator("#studymate #quiz").click();await other.locator("#studymate #launch").click();await other.locator("#studymate #stop").click();
   assert.equal((await state(page)).running,true);assert.equal((await state(other)).running,false);
   await page.locator("#studymate #stop").click();await other.close();
  });
  await check("screenshot rectangle is cropped in viewport coordinates",async()=>{
   await page.goto(origin+"/empty");
   await page.addScriptTag({path:"extension/capture.js"});
   const png="data:image/png;base64,"+(await page.screenshot()).toString("base64");
   await page.evaluate(data=>{window.selection=studySelectScreenshot(document.body,data)},png);
   await page.getByText("拖动选择题目范围 · 双击截取全屏 · Esc 取消").waitFor();
   await page.mouse.move(100,100);await page.mouse.down();await page.mouse.move(340,240);await page.mouse.up();
   const dimensions=await page.evaluate(async()=>{const image=new Image();image.src=await Promise.race([window.selection,new Promise((_,reject)=>setTimeout(()=>reject(Error("selection timed out")),4000))]);await image.decode();return [image.width,image.height]});
   assert.deepEqual(dimensions,[240,140]);
  });
  await check("multiple frame videos play sequentially",async()=>{
   await page.goto(origin+"/parallel");await open(page);await page.locator("#studymate #video").click();await page.locator("#studymate #launch").click();
   await page.waitForFunction(()=>document.querySelectorAll("iframe").length===2);
   await Promise.all(page.frames().filter(f=>f.url().startsWith(media+"/video/plain")).map(f=>f.waitForFunction(()=>document.querySelector("video")?.ended,{timeout:12000})));
   assert.equal(await page.evaluate(()=>overlap),false);
   const s=await state(page);assert.ok(Object.values(s.frames).filter(f=>f.media).length>=2);
   await page.locator("#studymate #stop").click();
  });
  await check("manual video quiz confirmation pauses, then resumes across chapters",async()=>{
   await page.goto(origin+"/course?chapter=1");await open(page);
   const root=page.locator("#studymate");await setSwitch(root.locator("#submitQuiz"),false);await setSwitch(root.locator("#jump"),true);await root.locator("#course").click();await root.locator("#launch").click();
   const frame=page.frames().find(f=>f.url().startsWith(media+"/video/lesson"));
   await frame.waitForFunction(()=>document.querySelectorAll(".ans-videoquiz input")[1]?.checked,{timeout:12000});
   await page.waitForTimeout(500);assert.equal(await frame.locator("video").evaluate(v=>v.paused),true);assert.equal(page.url(),origin+"/course?chapter=1");
   await frame.locator(".ans-videoquiz-submit").click();await page.waitForURL("**/course?chapter=2",{timeout:16000});
   await open(page);await page.locator("#studymate #stop").click();
  });
  await check("question-number chat generates and fills a choice draft",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork");await open(page);
   await page.locator("#talk").click();const root=page.locator("#studymate");await root.locator("textarea").fill("重新回答第1题");await root.locator("#send").click();
   await root.locator("[data-magpie-fill]").click();
   await page.waitForFunction(()=>document.querySelectorAll(".answerBg input")[1].checked);
   await root.getByText("已填入第 1 题",{exact:true}).waitFor();
   assert.match(await root.locator("#messages").innerText(),/已填入第 1 题/);
  });
  await check("fill-in answers map to each actual blank",async()=>{
   await page.goto(origin+"/blanks");await open(page);await page.locator("#studymate #quiz").click();await page.locator("#studymate #launch").click();
   await page.waitForFunction(()=>document.querySelectorAll('[data-study-question] input')[1].value==="第二空");
   assert.equal(await page.locator('[data-study-question] input').nth(0).inputValue(),"第一空");
   await page.locator("#studymate #stop").click();
  });
  await check("multiple-choice filling removes an extra previously checked option",async()=>{
   await page.goto(origin+"/multi");await open(page);await setSwitch(page.locator("#unansweredOnly"),false);await page.locator("#studymate #quiz").click();await page.locator("#studymate #launch").click();
   await page.waitForFunction(()=>document.querySelectorAll('[data-study-question] input')[2].checked);
   const selected=await page.locator('[data-study-question] input').evaluateAll(nodes=>nodes.map(n=>n.checked));
   assert.deepEqual(selected,[true,false,true]);await page.locator("#studymate #stop").click();
   await page.locator("#strategy summary").click();await setSwitch(page.locator("#unansweredOnly"),true);
  });
  await check("rich text bridge synchronizes the editor and hidden form field",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?rich=1");await open(page);
   await page.evaluate(()=>{
    const ed=UE.instants.ed;
    ed.textarea=document.querySelector("#saved");
    ed.sync=()=>{ed.textarea.value=ed.body.innerHTML};
    const listeners=new Set();
    window.blurCount=0;
    ed.addListener=(name,fn)=>listeners.add(fn);
    ed.removeListener=(name,fn)=>listeners.delete(fn);
    ed.body.addEventListener("input",()=>{ed.input=true});
    ed.body.addEventListener("keyup",()=>{ed.keyup=true});
    ed.body.addEventListener("blur",()=>ed.fireEvent("blur"));
    ed.fireEvent=name=>{
     if(name!=="blur")return;
     for(const fn of listeners)fn();
     window.blurCount++;
     if(ed.input&&ed.keyup&&ed.textarea.value===ed.body.innerHTML)document.querySelector("#answerSheet1").dataset.done="yes";
    };
    document.body.insertAdjacentHTML("beforeend",'<ul id="topicNumberScroll"><li id="answerSheet1">1</li></ul>');
   });
   await page.locator("#studymate #quiz").click();await page.locator("#studymate #launch").click();
   await page.locator('#answerSheet1[data-done="yes"]').waitFor();
   assert.equal(await page.evaluate(()=>window.blurCount),1);
   assert.equal(await page.locator("#saved").inputValue(),"当 a &lt; b 时成立。");
   await page.locator("#cards .done").filter({hasText:"已填入"}).waitFor();
   await page.locator("#studymate #stop").click();
  });
  await check("answer sheet flags unmarked text and recovers without overwriting or another request",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?rich=1");
   await page.evaluate(()=>{
    const choice=n=>'<section class="questionLi"><h3>'+n+'. (单选题) 示例</h3><label class="answerBg"><input type="radio" checked>A</label></section>';
    document.querySelector("h3").textContent="43. (简答题) 写出成立条件";
    document.body.insertAdjacentHTML("afterbegin",choice(27)+choice(28)+'<section class="questionLi"><h3>29. (填空题) 已做</h3><textarea>保留内容</textarea></section>');
    document.body.insertAdjacentHTML("beforeend",'<style>.blue{background:#bdd8ff}</style><ul id="topicNumberScroll"><li class="blue" id="answerSheet27">27</li><li class="blue" id="answerSheet28">28</li><li id="answerSheet29">29</li><li id="answerSheet43">43</li></ul>');
   });
   await worker.evaluate(()=>{requests=0});
   await open(page,false);await page.locator("#solveNow").click();
   await page.locator("#cards .card").filter({hasText:"答题卡颜色可能延迟"}).nth(1).waitFor();
   assert.equal(await page.locator("#count").textContent(),"4");
   assert.equal(await page.locator("#cards .manual").count(),0);
   assert.equal(await page.locator("#answerSheet43").getAttribute("class"),null);
   assert.equal(await page.locator("#saved").inputValue(),"当 a < b 时成立。");
   await page.evaluate(()=>{for(const n of [29,43])document.querySelector("#answerSheet"+n).classList.add("blue")});
   await page.locator("#cards .card").filter({hasText:"答题卡颜色可能延迟"}).first().waitFor({state:"hidden"});
   assert.equal(await page.locator("#count").textContent(),"4");
   assert.equal(await page.locator(".questionLi textarea").first().inputValue(),"保留内容");
   assert.equal(await worker.evaluate(()=>requests),1);
   await page.locator("#studymate #stop").click();
  });
  await check("rich text bridge rejects stale serialized answers even when the editor looks filled",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?rich=1");
   await page.evaluate(()=>{const ed=UE.instants.ed;ed.textarea=document.querySelector("#saved");ed.sync=()=>{}});
   await open(page,false);await page.locator("#solveNow").click();
   await page.locator("#cards .manual").filter({hasText:"编辑器未确认写入"}).waitFor();
   assert.equal(await page.locator("#saved").inputValue(),"");
   assert.equal(await page.locator("#count").textContent(),"0");
   await page.locator("#studymate #stop").click();
  });
  await check("shared fill-in editors accept multiple blanks and preserve existing answers",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?rich=1");
   await page.evaluate(()=>{
    const heading=document.querySelector(".questionLi h3"),code=document.createElement("pre");
    code.textContent="for x in ____:\n    print(x.____())";
    heading.replaceChildren("35. (填空题) 阅读代码填空：两个空",code);
    document.body.insertAdjacentHTML("beforeend",'<section class="questionLi"><h3>36. (填空题) 两个空</h3><textarea></textarea></section><section class="questionLi"><h3>37. (填空题) 已填写</h3><div contenteditable="true">原有答案</div></section>');
   });
   await open(page,false);await worker.evaluate(()=>{requests=0});
   await page.locator("#studymate #solveNow").click();
   await page.locator("#course-status").filter({hasText:"等待你核对并提交"}).waitFor();
   assert.equal(await page.locator("#saved").inputValue(),"第一空\n第二空");
   assert.equal(await page.locator(".questionLi").nth(1).locator(":scope > textarea").inputValue(),"第一空\n第二空");
   assert.equal(await page.locator(".questionLi [contenteditable]").innerText(),"原有答案");
   assert.equal(await worker.evaluate(()=>requests),2);
   const sent=await worker.evaluate(()=>codeQuestion);
   assert.equal(sent.sharedBlankEditor,true);assert.equal(sent.blankCount,0);
   assert.match(sent.text,/for x in ____:\n    print/);
   assert.equal(await page.locator("#studymate #map .done").count(),2);
   await page.locator("#studymate #stop").click();
   await page.locator("#studymate #talk").click();
   await page.locator("#studymate textarea").fill("重答35题");await page.locator("#send").click();
   await page.locator("[data-magpie-fill]").click();
   await page.waitForFunction(()=>document.querySelector("#saved").value==="甲\n乙");
  });
  await check("program output questions use field order, retry empty replies and identify missing code",async()=>{
   await page.goto(origin+"/question?program=1");
   await page.evaluate(()=>{
    document.body.innerHTML=`<section class="questionLi"><h3>179. (程序阅读与运行结果分析题) 写出下列程序的运行结果。<pre>import numpy as np\narr = np.arange(4)\narr[2:4] = 100, 101\nprint(arr)\nprint(arr[2:4])</pre></h3><textarea></textarea></section>
     <section class="questionLi"><h3>182. (程序阅读与运行结果分析题) <pre>print(3)\nprint(4)\nprint(5)</pre></h3><iframe srcdoc="<body contenteditable='true'></body>"></iframe><textarea></textarea><input type="text"></section>
     <section class="questionLi"><h3>183. (程序阅读与运行结果分析题) <pre>arr = np.arange____\nprint(arr)</pre></h3><textarea></textarea></section>`;
   });
   await page.waitForFunction(()=>document.querySelector("iframe").contentDocument?.body?.isContentEditable);
   await open(page,false);await worker.evaluate(()=>{programRequests=[]});
   await page.locator("#studymate #solveNow").click();
   await page.locator(".questionLi").nth(2).locator("[data-study-result]").filter({hasText:"代码缺少 arange 的参数"}).waitFor();
   assert.equal(await page.locator(".questionLi").nth(0).locator(":scope > textarea").inputValue(),"[0 1 100 101]\n[100 101]");
   assert.equal(await page.locator(".questionLi").nth(1).locator(":scope > textarea").inputValue(),"4");
   assert.equal(await page.frameLocator(".questionLi iframe").locator("body").innerText(),"3");
   assert.equal(await page.locator(".questionLi input").inputValue(),"5");
   assert.equal(await page.locator(".questionLi").nth(2).locator(":scope > textarea").inputValue(),"");
   const sent=await worker.evaluate(()=>programRequests);
   assert.deepEqual(sent.map(item=>item.question.answerFieldCount),[1,1,3,1]);
   assert.deepEqual(sent.slice(0,2).map(item=>item.stream),[true,false]);
   await page.locator("#studymate #stop").click();
  });
  await check("work submission waits by default and submits only when explicitly enabled",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?submit=1");await open(page);
   const root=page.locator("#studymate");await setSwitch(root.locator("#submitWork"),false);await root.locator("#quiz").click();await root.locator("#launch").click();
   await page.waitForFunction(()=>document.querySelectorAll(".answerBg input")[1].checked);await page.waitForTimeout(1200);
   assert.equal(await page.evaluate(()=>window.submissionCount||0),0);await root.locator("#stop").click();
   await root.locator("#strategy summary").click();await setSwitch(root.locator("#submitWork"),true);await root.locator("#quiz").click();await root.locator("#launch").click();
   await page.locator("[data-study-submitted]").waitFor();
   assert.equal(await page.evaluate(()=>window.submissionCount),1);assert.equal(await page.evaluate(()=>window.confirmationCount),1);
   await root.locator("#stop").click();
  });
  fs.mkdirSync("test-results",{recursive:true});
  if(!process.env.STUDYMATE_TEST)await page.screenshot({path:"test-results/sidebar.png"});
  await check("nested chapter draft routes to the original frame",async()=>{
    await page.goto(origin+"/nested");await open(page,false);
    await page.locator("#studymate textarea").fill("重答第1题");await page.locator("#send").click();
    await page.locator("[data-magpie-fill]").click();
    await page.frames()[1].waitForFunction(()=>document.querySelectorAll("input")[1].checked);
  });
  await check("disabling submission while running and stopping use acknowledged state",async()=>{
    await page.goto(origin+"/mooc-ans/mooc2/work/dowork?submit=2");await open(page);
    await setSwitch(page.locator("#submitWork"),true);
    await worker.evaluate(()=>{delay=900});await page.locator("#quiz").click();await page.locator("#launch").click();
    await page.locator("#strategy summary").click();await setSwitch(page.locator("#submitWork"),false);
    await page.waitForTimeout(150);
    assert.equal((await state(page)).submitWork,false,"toggle must update worker");
    await page.waitForFunction(()=>document.querySelectorAll(".answerBg input")[1].checked);
    await page.waitForTimeout(1250);assert.equal(await page.evaluate(()=>window.submissionCount||0),0);
    await page.locator("#stop").click();await page.locator("#stop").waitFor({state:"hidden"});
    assert.equal(await page.locator("#course-status").innerText(),"已停止");
    assert.equal(await page.locator("#mini").isVisible(),false);await worker.evaluate(()=>{delay=0});
  });
  await check("workbench screenshots, 320px layout, dock and IME",async()=>{
    await page.goto(origin+"/question");await open(page,false);
    const panel=page.locator("#studymate aside");
    await page.waitForTimeout(350);await panel.screenshot({path:"test-results/chat.png"});
    await page.locator("#min").click();assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).marginRight),"0px");
    await page.locator("#pill").click();
    for(const width of [420,360,320]){
     await page.setViewportSize({width,height:600});
     assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
     for(const css of ["textarea","#send"]){
      const box=await panel.locator(css).boundingBox();assert.ok(box.y+box.height<=600&&box.x+box.width<=width);
     }
    }
    await page.emulateMedia({colorScheme:"dark"});await page.waitForTimeout(300);await panel.screenshot({path:"test-results/compact-dark.png"});
    await panel.locator("textarea").fill("中文输入中");await panel.locator("textarea").dispatchEvent("keydown",{key:"Enter",isComposing:true});
    assert.equal(await panel.locator(".message").count(),0);
    await page.emulateMedia({colorScheme:"light"});await page.setViewportSize({width:1280,height:900});
    const settings=await context.newPage();await settings.goto(worker.url().replace("background.js","api-settings/index.html"));
    await settings.waitForFunction(()=>!document.querySelector("#save-settings").disabled);
    await settings.screenshot({path:"test-results/settings.png",fullPage:true});await settings.close();
  });
  await check("pasted images, failed draft recovery and safe markdown",async()=>{
    await page.goto(origin+"/question");await open(page,false);
    const input=page.locator("#studymate textarea");
    await input.evaluate(async el=>{
      const canvas=document.createElement("canvas"),data=new DataTransfer();
      for(let i=0;i<2;i++)data.items.add(new File([await new Promise(r=>canvas.toBlob(r))],i+".png",{type:"image/png"}));
      el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true}));
    });
    await page.locator("#images button").first().click();
    assert.equal(await page.locator("#images img").count(),1);
    await input.fill("模拟失败");await page.locator("#send").click();
    await page.locator("#images img").waitFor();
    assert.equal(await input.inputValue(),"模拟失败");assert.equal(await worker.evaluate(()=>imageCount),1);
    await input.fill("尝试 Markdown");await page.locator("#send").click();
    assert.equal(await page.locator("#messages pre code").innerText(),"<test>\n");
    assert.equal(await page.locator("#messages strong").innerText(),"重点");
  });
  await check("retry after stop keeps completed questions and literal hashes",async()=>{
   await page.goto(origin+"/sample");
   await page.evaluate(()=>{document.body.innerHTML='<section data-study-question><h3>40. (简答题) 正文含有【填空题】</h3><textarea></textarea></section><section data-study-question><h3>41. (简答题) 临时失败</h3><textarea></textarea></section>'});
   await worker.evaluate(()=>{requests=0;globalThis.didFail=false});await open(page);
   await page.locator("#quiz").click();await page.locator("#launch").click();await page.locator("#cards .error").waitFor();
   assert.equal(await page.locator("section[data-study-question] textarea").first().inputValue(),"C# 示例");
   await page.locator("#stop").click();await page.locator("#stop").waitFor({state:"hidden"});
   await page.locator("#cards .error button").filter({hasText:"重试"}).click();
   await page.waitForFunction(()=>document.querySelectorAll("section[data-study-question] textarea")[1].value);
   assert.equal(await worker.evaluate(()=>requests),3);await page.locator("#stop").click();
  });
  await check("image-only cross origin question uses a restricted image fallback",async()=>{
   await page.bringToFront();await page.goto(origin+"/cross-image");await open(page);
   await page.locator("#quiz").click();await page.locator("#launch").click();await page.locator("#cards .card").filter({hasText:"已填入"}).waitFor();
   assert.equal(await worker.evaluate(()=>globalThis.proxyCalls),1);
   assert.equal(await worker.evaluate(()=>imageCount),1);await page.locator("#stop").click();
  });
  await check("formula text and inaccessible figure crop preserve complete question data",async()=>{
   const foreign="https://formula.invalid/math.png";
   await context.route(foreign,route=>route.fulfill({contentType:"image/png",body:fs.readFileSync(path.join(ext,"icons/32.png"))}));
   await page.goto(origin+"/question?formula=1");
   await page.evaluate(foreign=>{
    document.body.innerHTML=`<section class="questionLi"><h3>99. (单选题) 公式测试 <img src="${foreign}" data-latex="x=2" width="180" height="40"></h3><div data-study-option><input type="radio" name="q">A. 一</div><div data-study-option><input type="radio" name="q">B. 二</div></section>`;
   },foreign);
   await page.waitForFunction(()=>document.querySelector(".questionLi img").naturalWidth>0);
   await open(page,false);await page.locator("#solveNow").click();await page.locator("#map .done").waitFor();
   assert.match((await worker.evaluate(()=>formulaRequest)).question.text,/x=2/);
   assert.equal(await worker.evaluate(()=>formulaRequest.images),0);
   await page.locator("#stop").click();await page.locator("#stop").waitFor({state:"hidden"});
   await page.evaluate(()=>{document.querySelector(".questionLi img").removeAttribute("data-latex");document.querySelectorAll(".questionLi input").forEach(n=>n.checked=false)});
   await page.bringToFront();
   const screenshot="data:image/png;base64,"+(await page.screenshot()).toString("base64");
   await worker.evaluate(data=>{globalThis.realCapture=chrome.tabs.captureVisibleTab;chrome.tabs.captureVisibleTab=async()=>data},screenshot);
   await page.locator("#solveNow").click();await page.waitForFunction(()=>document.querySelectorAll(".questionLi input")[1].checked);await page.locator("#map .done").waitFor();
   assert.deepEqual(await worker.evaluate(()=>formulaRequest.crop),[180,40]);
   assert.equal(await worker.evaluate(()=>formulaRequest.images),1);
   await worker.evaluate(()=>chrome.tabs.captureVisibleTab=realCapture);
   await page.locator("#stop").click();await context.unroute(foreign);
  });
  await check("settings diagnostics query and text test use the chosen model",async()=>{
   const settings=await context.newPage();
   await settings.goto(worker.url().replace("background.js","api-settings/index.html"));
   await settings.waitForFunction(()=>!document.querySelector("#save-settings").disabled);
   await settings.evaluate(()=>{window.fetch=async(url,opt)=>new Response(JSON.stringify(url.endsWith("/models")?{data:[{id:"sample/model"}]}:{choices:[{message:{content:JSON.parse(opt.body).model==="sample/model"?"OK":""}}]}))});
   await settings.locator("#models-button").click();await settings.locator("#status").filter({hasText:"已获取"}).waitFor();
   await settings.locator("#model").fill("sample/model");await settings.locator("#test").click();
   await settings.locator("#status").filter({hasText:"文本可用"}).waitFor();await settings.close()
  });
  await check("ordinary sites are not injected on navigation",async()=>{
   await context.route("https://plain.example.org/**",route=>route.fulfill({body:"<h1>ordinary</h1>",contentType:"text/html"}));
   await page.goto("https://plain.example.org/");
   assert.equal(await page.locator("#studymate").count(),0);
   const m=await worker.evaluate(()=>chrome.runtime.getManifest());
   assert.ok(!m.host_permissions.includes("<all_urls>")&&m.permissions.includes("scripting"));
  });
  await check("toolbar injection creates one workspace on an authorized non-course page",async()=>{
   await context.route("http://127.0.0.1:32145/**",route=>route.fulfill({body:"<h1>ordinary</h1>",contentType:"text/html"}));
   await page.goto("http://127.0.0.1:32145/");
   const toggle=()=>worker.evaluate(async url=>toggleWorkspace((await chrome.tabs.query({})).find(t=>t.url===url)),page.url());
   assert.equal(await page.locator("#studymate").count(),0);
   await toggle();await page.locator("#studymate aside").waitFor();
   await toggle();await page.locator("#studymate aside").waitFor({state:"hidden"});
   assert.equal(await page.locator("#studymate").count(),1);
  });
  await check("read-only course inspection, incomplete resources and hidden video",async()=>{
   await page.goto(origin+"/chapter");
   await page.evaluate(media=>{document.body.innerHTML='<div class="ans-attach-ct"><iframe src="'+media+'/ananas/modules/pdf/index.html"></iframe></div><ul class="prev_ul"><li id="dct1" class="active">课堂</li><li id="dct2">章节测验</li></ul><iframe hidden src="'+media+'/video/plain?hidden=1"></iframe><a href="/bad" data-study-next>下一节</a>'},media);
   await page.waitForLoadState("load");await open(page);
   await page.locator("#diagnostics summary").click();await page.locator("#inspect").click();
   await page.locator("#report").filter({hasText:"待核对 2"}).waitFor();
   assert.ok(!(await state(page))?.running);
   await page.locator("#course").click();await page.locator("#launch").click();
   await page.locator("#todo").filter({hasText:"PDF"}).waitFor();
   await page.waitForTimeout(3600);assert.equal(page.url(),origin+"/chapter");
   assert.ok(await page.frames().find(f=>f.url().includes("hidden=1")).evaluate(()=>document.querySelector("video").paused));
   await page.locator("#stop").click();
  });
  await check("stream updates before completion without hidden fields",async()=>{
   await page.goto(origin+"/chat");await open(page,false);
   await page.locator("#studymate textarea").fill("流式演示");
   await page.locator("#send").click();
   await page.locator("#messages .message").filter({hasText:/^第一段$/}).waitFor();
   await page.locator("#messages .message").filter({hasText:"第一段第二段"}).waitFor();
   assert.doesNotMatch(await page.locator("#messages").innerText(),/PRIVATE/);
  });
  await check("41/42 drafts protect edits and support multiple blanks",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?draft=1");
   await page.evaluate(()=>{document.body.innerHTML='<section class="questionLi"><h3>41. (填空题) 两个空</h3><input type="text"><input type="text"></section><section class="questionLi"><h3>42. (简答题) 解释一下</h3><textarea id="manualAnswer"></textarea></section>'});
   await open(page,false);
   await page.locator("#studymate textarea").fill("重答41题和42题");await page.locator("#send").click();
   const apply=page.locator("[data-magpie-fill]");await apply.nth(1).waitFor();
   await page.locator("#manualAnswer").fill("我的修改");await apply.nth(0).click();await apply.nth(1).click();
   assert.deepEqual(await page.locator(".questionLi input").evaluateAll(nodes=>nodes.map(n=>n.value)),["甲","乙"]);
   assert.equal(await page.locator("#manualAnswer").inputValue(),"我的修改");
   assert.match(await page.locator("#studymate #status").innerText(),/变化/);
  });
  await check("session submission lock survives restart with no success marker",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?submit=3&id=123");
   await page.evaluate(()=>{document.querySelector("[data-study-work-submit]").onclick=()=>window.count=(window.count||0)+1});
   await open(page);await setSwitch(page.locator("#submitWork"),true);
   await page.locator("#quiz").click();await page.locator("#launch").click();
   await page.waitForFunction(()=>window.count===1);await page.locator("#stop").click();
   await page.locator("#launch").click();
   await page.locator("#course-status").filter({hasText:"重复提交"}).waitFor();
   assert.equal(await page.evaluate(()=>window.count),1);await page.locator("#stop").click();
  });
  await check("direct answer entry and question follow scroll",async()=>{
   await page.goto(origin+"/question?follow=1");
   await page.evaluate(()=>{
    document.body.innerHTML=Array.from({length:12},(_,i)=>'<section class="questionLi" style="min-height:550px"><h3>'+(i+1)+'. (单选题) 测试</h3><div data-study-option><input type="radio" name="q'+i+'">A. 一</div><div data-study-option><input type="radio" name="q'+i+'">B. 二</div></section>').join("");
   });
   await open(page,false);
   await page.bringToFront();await worker.evaluate(()=>{delay=450});
   await page.locator("#studymate #solveNow").click();
   await page.waitForFunction(()=>document.querySelectorAll(".questionLi")[5].querySelector("[data-study-result]"),{timeout:15000});
   await page.waitForFunction(()=>scrollY>1800,null,{timeout:15000});
   const s=await state(page);
   assert.ok(s.running&&s.exam&&!s.video&&s.follow&&!s.jump&&!s.submitWork);
   await page.waitForFunction(()=>document.querySelector("#studymate").shadowRoot.querySelector("#scroll").scrollTop>0);
   await page.locator("#studymate #stop").click();
   await page.locator("#studymate #stop").waitFor({state:"hidden"});
   await worker.evaluate(()=>{delay=0});
  });
  await check("skip existing answers and supplement only empty fields",async()=>{
   await page.goto(origin+"/question?existing=1");
   await page.evaluate(()=>{
    document.body.innerHTML=`
     <section class="questionLi"><h3>1. (单选题) 原答案</h3><div data-study-option><input type="radio" name="one" checked>A. 一</div><div data-study-option><input type="radio" name="one">B. 二</div></section>
     <section class="questionLi"><h3>2. (判断题) 原答案</h3><div data-study-option class="check_answer">A. 错</div><div data-study-option>B. 对</div></section>
     <section class="questionLi" style="margin-top:1200px"><h3>3. (单选题) 未完成</h3><div data-study-option><input type="radio" name="three">A. 一</div><div data-study-option><input type="radio" name="three">B. 二</div></section>
     <section class="questionLi"><h3>4. (填空题) 两个空</h3><input type="text" value="原答案"><input type="text"></section>
     <section class="questionLi"><h3>5. (填空题) 已填写</h3><input type="text" value="0"><input type="text" value="原内容"></section>
     <section class="questionLi"><h3>6. (简答题) 已填写</h3><div contenteditable="true">用户原有长答案</div></section>
     <section class="questionLi"><h3>7. (简答题) 空白编辑器</h3><div contenteditable="true"><p><br></p></div></section>
     <section class="questionLi"><h3>8. (多选题) 已填写</h3><div data-study-option><input type="checkbox" checked>A. 一</div><div data-study-option><input type="checkbox" checked>B. 二</div></section>`;
   });
   await open(page,false);await worker.evaluate(()=>{requests=0});
   await page.locator("#studymate #solveNow").click();
   await page.locator("#course-status").filter({hasText:"等待你核对并提交"}).waitFor();
   assert.equal(await worker.evaluate(()=>requests),3);
   assert.ok(await page.locator('input[name=one]').first().isChecked());
   assert.ok(await page.locator('input[name=three]').last().isChecked());
   assert.deepEqual(await page.locator('.questionLi').nth(3).locator('input').evaluateAll(nodes=>nodes.map(n=>n.value)),["原答案","第二空"]);
   assert.equal(await page.locator('.questionLi').nth(5).locator('[contenteditable]').innerText(),"用户原有长答案");
   assert.equal(await page.locator('#studymate #map .existing').count(),5);
   assert.equal(await page.locator('#studymate #map .done').count(),3);
   assert.equal(await page.locator('#studymate #count').innerText(),"8");
   assert.match(await page.locator('#studymate #cards').innerText(),/已补齐/);
   await page.locator("#studymate #stop").click();
   await page.locator("#studymate #stop").waitFor({state:"hidden"});
   await page.locator("#studymate #solveNow").click();
   await page.locator("#course-status").filter({hasText:"无需补答"}).waitFor();
   assert.equal(await worker.evaluate(()=>requests),3);
   assert.equal(await page.locator('#studymate #map .existing').count(),8);
   await page.locator("#studymate #stop").click();
  });
  await check("manually answered question during request is preserved",async()=>{
   await page.goto(origin+"/question?manual=1");await open(page,false);
   await worker.evaluate(()=>{delay=1500;requests=0});
   await page.locator("#studymate #solveNow").click();
   await page.locator("#course-status").filter({hasText:"第 1 题 · 第 1/"}).waitFor();
   await page.locator(".questionLi input").first().check();
   await page.locator("#studymate #map .existing").waitFor();
   assert.ok(await page.locator(".questionLi input").first().isChecked());
   assert.equal(await worker.evaluate(()=>requests),1);
   await page.locator("#studymate #stop").click();
   await worker.evaluate(()=>{delay=0});
  });
  await check("version notice and update package verification with rollback",async()=>{
   const parts=(await worker.evaluate(()=>chrome.runtime.getManifest().version)).split(".").map(Number);parts[2]++;const version=parts.join(".");
   await worker.evaluate(version=>{
    const url=`https://github.com/huanhuan-maker/studymate/releases/download/v${version}/studymate-${version}`;
    globalThis.updateReleases=[{tag_name:"v"+version,draft:false,prerelease:true,body:"更新测试",assets:[
     {name:`studymate-${version}.zip`,state:"uploaded",size:100,browser_download_url:url+".zip"},
     {name:`studymate-${version}-update.json.gz`,state:"uploaded",size:50,digest:"sha256:"+"a".repeat(64),browser_download_url:url+"-update.json.gz"}]}];
   },version);
   const updatePage=await context.newPage();
   await updatePage.goto(worker.url().replace("background.js","updates/index.html"));
   await updatePage.locator("#check").waitFor();await updatePage.locator("#check").click();
   await updatePage.locator("#status").filter({hasText:"发现新版本 v"+version}).waitFor();
   assert.ok(await updatePage.locator("#install").isDisabled());
   assert.equal(await updatePage.locator("#latest").innerText(),"v"+version);
   const marker="studymate-update-check-test-"+Date.now()+".txt";
   fs.writeFileSync(path.join(ext,marker),"running-folder-marker");
   try{assert.equal(await updatePage.evaluate(async name=>(await fetch(chrome.runtime.getURL(name),{cache:"no-store"})).text(),marker),"running-folder-marker")}
   finally{fs.unlinkSync(path.join(ext,marker))}
   const result=await updatePage.evaluate(async version=>{
    let stage="open OPFS";
    try{
    const installer=StudyUpdateInstaller,root=await navigator.storage.getDirectory();
    const encode=value=>btoa(String.fromCharCode(...new TextEncoder().encode(value)));
    const current=chrome.runtime.getManifest();
    const manifest={manifest_version:3,name:current.name,version,background:{service_worker:"background.js"}};
    const make=(files)=>({schema:1,name:current.name,version,files:Object.entries(files).map(([path,value])=>({path,data:encode(value)}))});
    async function pack(bundle){
     const bytes=await new Response(new Blob([JSON.stringify(bundle)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
     const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
     return {bytes,release:{version,bundle:{size:bytes.byteLength,digest:"sha256:"+hash}}};
    }
    const old=JSON.stringify({manifest_version:3,name:current.name,version:current.version,background:{service_worker:"background.js"}});
    async function write(directory,name,value){const w=await (await directory.getFileHandle(name,{create:true})).createWritable();await w.write(value);await w.close()}
    async function read(directory,name){return (await (await directory.getFileHandle(name)).getFile()).text()}
    async function rejects(fn){try{await fn();return false}catch{return true}}
    stage="create fixture";
    const dir=await root.getDirectoryHandle("update-test-"+crypto.randomUUID(),{create:true});
    await write(dir,"manifest.json",old);await write(dir,"background.js","old background");
    const source={"manifest.json":JSON.stringify(manifest),"background.js":"new background","new.js":"new file"};
    const {bytes,release}=await pack(make(source));
    stage="decode bundle";
    const files=await installer.decodeBundle(bytes,release);
    const wrongDigest=await rejects(()=>installer.decodeBundle(bytes,{...release,bundle:{...release.bundle,digest:"sha256:"+"b".repeat(64)}}));
    const bad=await pack(make({...source,"../outside.js":"escape"}));
    const traversal=await rejects(()=>installer.decodeBundle(bad.bytes,bad.release));
    const wrongFolder=await rejects(()=>installer.verifyRoot(dir));
    let failed=false;
    const failing={getDirectoryHandle:dir.getDirectoryHandle.bind(dir),removeEntry:dir.removeEntry.bind(dir),getFileHandle:async(name,options)=>{
     const handle=await dir.getFileHandle(name,options);
     if(name==="manifest.json"&&options?.create&&!failed){failed=true;return {getFile:handle.getFile.bind(handle),createWritable:async()=>{throw Error("simulated disk failure")}}}
     return handle;
    }};
    stage="rollback";
    const rollback=await rejects(()=>installer.applyFiles(failing,files,version));
    const restored=await read(dir,"background.js")==="old background"&&await read(dir,"manifest.json")===old&&await rejects(()=>read(dir,"new.js"));
    stage="successful apply";
    const backup=await installer.applyFiles(dir,files,version);
    stage="verify backup";
    const previous=await dir.getDirectoryHandle(backup);
    return {wrongDigest,traversal,wrongFolder,rollback,restored,updated:await read(dir,"background.js")==="new background"&&JSON.parse(await read(dir,"manifest.json")).version===version,backup:await read(previous,"background.js")==="old background"};
    }catch(error){throw Error(stage+": "+error.name+": "+error.message)}
   },version);
   assert.ok(Object.values(result).every(Boolean),JSON.stringify(result));
   await updatePage.close();await page.bringToFront();await page.goto(origin+"/question?updates=1");await open(page,false);
   await page.locator("#updateNotice").filter({hasText:version}).waitFor();
   await worker.evaluate(async()=>{globalThis.updateReleases=null;await chrome.storage.local.remove("study-update-state")});
  });
  fs.writeFileSync("test-results/browser.json",JSON.stringify({passed,failures},null,2));
  assert.equal(failures.length,0,failures.join("\n"));
 }finally{await context.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
