const {test}=require("node:test"),assert=require("node:assert/strict");
require("../extension/updates/release.js");
const update=globalThis.StudyUpdate;
const release=(version,extra={})=>({tag_name:"v"+version,draft:false,prerelease:true,
 assets:[{name:`studymate-${version}.zip`,state:"uploaded",size:100,browser_download_url:`${update.website}/releases/download/v${version}/studymate-${version}.zip`},
 {name:`studymate-${version}-update.json.gz`,state:"uploaded",size:50,digest:"sha256:"+"a".repeat(64),browser_download_url:`${update.website}/releases/download/v${version}/studymate-${version}-update.json.gz`}],...extra});
test("release check includes published previews and compares numeric versions",()=>{
 assert.ok(update.compare("0.4.10","0.4.9")>0);
 assert.equal(update.selectRelease([release("0.4.9"),release("0.4.10"),release("9.9.9",{draft:true})]).version,"0.4.10");
 assert.throws(()=>update.compare("0.04.5","0.4.5"));
});
test("release check only accepts official uploaded assets with checksum for direct update",()=>{
 const valid=release("0.4.6"),wrong=release("0.4.7");
 wrong.assets[0].browser_download_url="https://example.org/extension.zip";
 assert.equal(update.selectRelease([wrong,valid]).version,"0.4.6");
 valid.assets[1].digest=null;
 assert.equal(update.selectRelease([valid]).bundle,null);
});
test("static release channel avoids REST rate limits and falls back when unavailable",async()=>{
 const original=globalThis.fetch,calls=[];
 try{
  const item=release("0.5.1");
  globalThis.fetch=async url=>{calls.push(url);return new Response(JSON.stringify({schema:1,release:item}))};
  assert.equal((await update.latest()).version,"0.5.1");
  assert.equal(calls.length,1);assert.match(calls[0],/raw\.githubusercontent\.com/);
  globalThis.fetch=async url=>{calls.push(url);return url.includes("raw.githubusercontent.com")?new Response("",{status:404}):new Response(JSON.stringify([item]))};
  assert.equal((await update.latest()).version,"0.5.1");
  assert.match(calls.at(-1),/api\.github\.com/);
 }finally{globalThis.fetch=original}
});
