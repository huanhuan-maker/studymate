/* Real Chromium extension tests. All websites, media and model answers are local fixtures. */
const {chromium}=require("playwright-core"),assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const origin="https://course.chaoxing.com",media="https://media.chaoxing.com";
const executablePath=process.env.STUDYMATE_BROWSER;
const failures=[],passed=[];
async function run(){
 const ext=path.resolve("extension");
 const context=await chromium.launchPersistentContext("",{headless:true,...(executablePath?{executablePath}:{channel:"chromium"}),
  args:["--disable-extensions-except="+ext,"--load-extension="+ext,"--autoplay-policy=no-user-gesture-required"],
  viewport:{width:1280,height:900}});
 try{
  const worker=context.serviceWorkers().find(w=>w.url().endsWith("/background.js"))||await context.waitForEvent("serviceworker");
  // A short recording exercises an actual HTMLVideoElement decoder and ended event.
  const maker=await context.newPage();
  const bytes=await maker.evaluate(async()=>{
   const canvas=document.createElement("canvas");canvas.width=80;canvas.height=60;
   const stream=canvas.captureStream(8),recorder=new MediaRecorder(stream,{mimeType:"video/webm"});
   const chunks=[];recorder.ondataavailable=e=>chunks.push(e.data);
   const done=new Promise(resolve=>recorder.onstop=async()=>resolve(Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))));
   recorder.start();let x=0;const timer=setInterval(()=>{const c=canvas.getContext("2d");c.fillStyle=x++%2?"green":"blue";c.fillRect(0,0,80,60)},80);
   await new Promise(r=>setTimeout(r,850));recorder.stop();clearInterval(timer);stream.getTracks().forEach(t=>t.stop());return done;
  });
  await maker.close();const clip=Buffer.from(bytes);
  await worker.evaluate(()=>{
   globalThis.requests=0;globalThis.delay=0;globalThis.failuresLeft=0;
   const original=fetch;
   globalThis.fetch=async(url,opts)=>{
    if(!String(url).includes("/chat/completions"))return original(url,opts);
    requests++;
    if(delay)await new Promise(r=>setTimeout(r,delay));
    if(failuresLeft-->0)return new Response("",{status:503});
    const body=JSON.parse(opts.body),content=body.messages.at(-1).content;
    const text=typeof content==="string"?content:content[0].text;
    let referred;try{const parsed=JSON.parse(text);if(parsed.questions?.length)referred=parsed.questions}catch{}
    const choice=referred?{text:"第二个选项符合条件。",drafts:referred.map(q=>({number:q.number,answer:"B"}))}:text.includes("单选")?{kind:"choice",answer:["B"],analysis:"根据题目条件，第二个选项符合要求。"}:
     text.includes("多选")?{kind:"choice",answer:["A","C"],analysis:"第一和第三项均满足条件。"}:text.includes("填空")?{kind:"fill",answer:["第一空","第二空"],analysis:"分别填写对应概念。"}:
     text.includes("简答")?{kind:"text",answer:"当 a < b 时成立。",analysis:"比较两个值的大小即可。"}:{kind:"judgment",answer:true,analysis:"按定义判断，此说法成立。"};
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(choice)}}]}));
   };
  });
  await context.route("https://**.chaoxing.com/**",async route=>{
   const url=new URL(route.request().url()),chapter=url.searchParams.get("chapter")||"1";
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
  const open=async p=>{
   await worker.evaluate(async url=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===url);await chrome.tabs.sendMessage(tab.id,{study:"toggle"},{frameId:0})},p.url());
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
   const root=page.locator("#studymate");await root.locator("#jump").check();await root.locator("#course").click();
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
   await page.locator("#studymate #quiz").click();
   await page.waitForTimeout(1200);await page.locator("#studymate #stop").click();
   await page.waitForTimeout(2200);
   assert.equal(await page.locator('[data-study-question] input:checked').count(),0);
   await worker.evaluate(()=>{delay=0});
  });
  await check("verification dialog blocks playback and chapter navigation",async()=>{
   await page.goto(origin+"/blocked");await open(page);await page.locator("#studymate #jump").check();await page.locator("#studymate #course").click();
   await page.waitForTimeout(4500);assert.equal(page.url(),origin+"/blocked");
   assert.equal(await page.locator("video").evaluate(v=>v.paused),true);
   assert.match((await state(page)).decision.message,/验证/);
   await page.locator("#studymate #stop").click();
  });
  await check("503 retry yields an answer and concise explanation",async()=>{
   await worker.evaluate(()=>{failuresLeft=1;requests=0});
   await page.goto(origin+"/question");await open(page);await page.locator("#studymate #quiz").click();
   await page.locator('[data-study-question] input').nth(1).waitFor();
   await page.waitForFunction(()=>document.querySelectorAll('[data-study-question] input')[1].checked,{timeout:12000});
   assert.equal(await worker.evaluate(()=>requests),2);
   await page.waitForFunction(()=>document.querySelector("[data-study-result]")?.innerText.includes("解题依据"));
   assert.match(await page.locator("[data-study-result]").innerText(),/解题依据/);
   await page.locator("#studymate #stop").click();
  });
  await check("settings save custom timeout and retry without losing model",async()=>{
   const settings=await context.newPage();await settings.goto(worker.url().replace("background.js","api-settings/index.html"));
   await settings.locator("#timeout-seconds").fill("150");await settings.locator("#retries").fill("2");await settings.locator("#save-settings").click();
   await settings.reload();assert.equal(await settings.locator("#timeout-seconds").inputValue(),"150");assert.equal(await settings.locator("#model").inputValue(),"group/group");await settings.close();
  });
  await check("stopping one tab does not stop another tab",async()=>{
   await page.goto(origin+"/course?chapter=2");await open(page);await page.locator("#studymate #video").click();
   const other=await context.newPage();await other.goto(origin+"/question");await open(other);
   await other.locator("#studymate #quiz").click();await other.locator("#studymate #stop").click();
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
   await page.goto(origin+"/parallel");await open(page);await page.locator("#studymate #video").click();
   await page.waitForFunction(()=>document.querySelectorAll("iframe").length===2);
   await Promise.all(page.frames().filter(f=>f.url().startsWith(media+"/video/plain")).map(f=>f.waitForFunction(()=>document.querySelector("video")?.ended,{timeout:12000})));
   assert.equal(await page.evaluate(()=>overlap),false);
   const s=await state(page);assert.ok(Object.values(s.frames).filter(f=>f.media).length>=2);
   await page.locator("#studymate #stop").click();
  });
  await check("manual video quiz confirmation pauses, then resumes across chapters",async()=>{
   await page.goto(origin+"/course?chapter=1");await open(page);
   const root=page.locator("#studymate");await root.locator("#submitQuiz").uncheck();await root.locator("#jump").check();await root.locator("#course").click();
   const frame=page.frames().find(f=>f.url().startsWith(media+"/video/lesson"));
   await frame.waitForFunction(()=>document.querySelectorAll(".ans-videoquiz input")[1]?.checked,{timeout:12000});
   await page.waitForTimeout(500);assert.equal(await frame.locator("video").evaluate(v=>v.paused),true);assert.equal(page.url(),origin+"/course?chapter=1");
   await frame.locator(".ans-videoquiz-submit").click();await page.waitForURL("**/course?chapter=2",{timeout:16000});
   await open(page);await page.locator("#studymate #stop").click();
  });
  await check("question-number chat generates and fills a choice draft",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork");await open(page);
   const root=page.locator("#studymate");await root.locator("textarea").fill("重新回答第1题");await root.locator("#send").click();
   await root.locator("[data-magpie-fill]").click();
   await page.waitForFunction(()=>document.querySelectorAll(".answerBg input")[1].checked);
   await root.getByText("已填入第 1 题",{exact:true}).waitFor();
   assert.match(await root.locator("#messages").innerText(),/已填入第 1 题/);
  });
  await check("fill-in answers map to each actual blank",async()=>{
   await page.goto(origin+"/blanks");await open(page);await page.locator("#studymate #quiz").click();
   await page.waitForFunction(()=>document.querySelectorAll('[data-study-question] input')[1].value==="第二空");
   assert.equal(await page.locator('[data-study-question] input').nth(0).inputValue(),"第一空");
   await page.locator("#studymate #stop").click();
  });
  await check("multiple-choice filling removes an extra previously checked option",async()=>{
   await page.goto(origin+"/multi");await open(page);await page.locator("#studymate #quiz").click();
   await page.waitForFunction(()=>document.querySelectorAll('[data-study-question] input')[2].checked);
   const selected=await page.locator('[data-study-question] input').evaluateAll(nodes=>nodes.map(n=>n.checked));
   assert.deepEqual(selected,[true,false,true]);await page.locator("#studymate #stop").click();
  });
  await check("rich text bridge synchronizes the editor and hidden form field",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?rich=1");await open(page);
   await page.locator("#studymate #quiz").click();
   await page.waitForFunction(()=>document.querySelector("#saved").value.includes("a < b"));
   assert.equal(await page.locator("#saved").inputValue(),"当 a < b 时成立。");
   await page.locator("#studymate #stop").click();
  });
  await check("work submission waits by default and submits only when explicitly enabled",async()=>{
   await page.goto(origin+"/mooc-ans/mooc2/work/dowork?submit=1");await open(page);
   const root=page.locator("#studymate");await root.locator("#submitWork").uncheck();await root.locator("#quiz").click();
   await page.waitForFunction(()=>document.querySelectorAll(".answerBg input")[1].checked);await page.waitForTimeout(1200);
   assert.equal(await page.evaluate(()=>window.submissionCount||0),0);await root.locator("#stop").click();
   await root.locator("#submitWork").check();await root.locator("#quiz").click();
   await page.locator("[data-study-submitted]").waitFor();
   assert.equal(await page.evaluate(()=>window.submissionCount),1);assert.equal(await page.evaluate(()=>window.confirmationCount),1);
   await root.locator("#stop").click();
  });
  fs.mkdirSync("test-results",{recursive:true});
  await page.screenshot({path:"test-results/sidebar.png"});
  fs.writeFileSync("test-results/browser.json",JSON.stringify({passed,failures},null,2));
  assert.equal(failures.length,0,failures.join("\n"));
 }finally{await context.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
