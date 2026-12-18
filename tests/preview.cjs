const {chromium}=require("playwright-core"),{pathToFileURL}=require("node:url"),assert=require("node:assert/strict");
(async()=>{
const browser=await chromium.launch({...(process.env.STUDYMATE_BROWSER?{executablePath:process.env.STUDYMATE_BROWSER}:{channel:"chromium"})});
try{
 const page=await browser.newPage({viewport:{width:1340,height:1050}});
 page.setDefaultTimeout(3500);
 const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.log(e.message)});
 await page.goto(pathToFileURL("dist/StudyMate-Designs.html").href);
 const panels=page.frames().slice(1);assert.equal(panels.length,3);
 for(const f of panels)await f.locator("#stop").waitFor();
 await page.screenshot({path:"dist/compare.png"});
 await page.locator("[data-view=talk]").click();
 for(const f of panels)await f.locator("pre code").waitFor();
 await page.screenshot({path:"dist/compare-chat.png"});
 await page.locator("[data-view=manage]").click();
 for(const f of panels){
  await f.locator("#retry").click();await f.locator("#retry").waitFor({state:"hidden"});
  await f.locator("#stop").click();await f.locator("#launch").waitFor();
  await f.locator("#strategy summary").click();
  assert.ok(await f.locator("aside").evaluate(el=>el.scrollWidth<=el.clientWidth));
 }
 await page.setViewportSize({width:1280,height:800});
 await page.goto(pathToFileURL("dist/StudyMate-D.html").href);
 await page.locator("#stop").waitFor();
 assert.equal(await page.locator("#map button").count(),16);
 await page.screenshot({path:"dist/desk.png"});
 await page.locator("#talk").click();await page.locator("#messages pre code").waitFor();
 await page.screenshot({path:"dist/desk-chat.png"});
 assert.deepEqual(errors,[]);console.log("PASS comparison, chats, retries, stop and options");
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})