/* Exercise a complete in-place update and extension reload in a disposable
 * profile. Simulate the directory picker/handle grant using a disk fixture. */
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto"),zlib=require("node:zlib");
const {chromium}=require("playwright-core");
(async()=>{
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),"studymate-update-test-"));
 const extension=path.join(temporary,"extension");
 fs.cpSync(path.resolve("extension"),extension,{recursive:true,filter:source=>!/^studymate-update-(?:backup|check)-/.test(path.basename(source))});
 const manifest=JSON.parse(fs.readFileSync(path.join(extension,"manifest.json"),"utf8"));
 const currentVersion=manifest.version,parts=currentVersion.split(".").map(Number);
 parts[2]++;const version=parts.join(".");
 const next={...manifest,version};
 const files=[];
 function walk(directory){
  for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
   const full=path.join(directory,entry.name);
   if(entry.isDirectory()){walk(full);continue}
   const name=path.relative(extension,full).split(path.sep).join("/");
   const data=name==="manifest.json"?Buffer.from(JSON.stringify(next)):fs.readFileSync(full);
   files.push({path:name,data:data.toString("base64")});
  }
 }
 walk(extension);
 files.push({path:"update-fixture.txt",data:Buffer.from("new version file").toString("base64")});
 const bytes=zlib.gzipSync(JSON.stringify({schema:1,name:manifest.name,version,files}));
 const bundleUrl=`https://github.com/huanhuan-maker/studymate/releases/download/v${version}/studymate-${version}-update.json.gz`;
 const release={version,bundle:{url:bundleUrl,size:bytes.length,digest:"sha256:"+crypto.createHash("sha256").update(bytes).digest("hex")}};
 const executablePath=process.env.STUDYMATE_BROWSER;
 let context;
 try{
  context=await chromium.launchPersistentContext(path.join(temporary,"profile"),{headless:true,...(executablePath?{executablePath}:{channel:"chromium"}),args:["--disable-extensions-except="+extension,"--load-extension="+extension]});
  const worker=context.serviceWorkers().find(w=>w.url().endsWith("/background.js"))||await context.waitForEvent("serviceworker");
  // Chromium's command-line load can run with developer mode switched off;
  // a reload is then disabled. Model the actual documented unpacked install.
  const manager=await context.newPage();await manager.goto("chrome://extensions/");
  const developer=manager.locator("#devMode");
  await developer.waitFor();if(!await developer.evaluate(node=>node.checked))await developer.click();
  await manager.waitForFunction(()=>document.querySelector("extensions-manager").shadowRoot.querySelector("extensions-toolbar").shadowRoot.querySelector("#devMode").checked);
  await manager.close();
  const origin=worker.url().replace("background.js","");
  await worker.evaluate(()=>chrome.storage.local.set({"study-update-enabled":false,"update-fixture-setting":"preserved"}));
  const settings=await context.newPage();await settings.goto(origin+"api-settings/index.html");
  await settings.evaluate(()=>magpieApiSettings.save({baseUrl:"http://127.0.0.1:9999/v1",apiKey:"fixture-only",model:"fixture/model",timeoutSeconds:90,retries:1}));
  await settings.close();
  const page=await context.newPage();await page.goto(origin+"updates/index.html");
  await page.exposeFunction("fixtureDisk",(operation,relative,content)=>{
   const file=path.resolve(extension,relative);
   assert.ok(file===extension||file.startsWith(extension+path.sep));
   if(operation==="read")return fs.readFileSync(file).toString("base64");
   if(operation==="write"){fs.writeFileSync(file,Buffer.from(content,"base64"));return}
   if(operation==="remove"){fs.unlinkSync(file);return}
   if(operation==="directory"&&!fs.existsSync(file)&&content)fs.mkdirSync(file);
   if(operation==="file"&&!fs.existsSync(file)&&content)fs.writeFileSync(file,"");
   return fs.existsSync(file)&&(operation==="directory"?fs.statSync(file).isDirectory():fs.statSync(file).isFile());
  });
  const backup=await page.evaluate(async ({release,encoded})=>{
   const decode=value=>Uint8Array.from(atob(value),char=>char.charCodeAt(0));
   class FileHandle{
    constructor(name){this.name=name}
    async getFile(){return new File([decode(await fixtureDisk("read",this.name))],this.name)}
    async createWritable(){let data;return {write:async value=>{data=typeof value==="string"?new TextEncoder().encode(value):value},close:async()=>{let binary="";for(let i=0;i<data.length;i+=8192)binary+=String.fromCharCode(...data.subarray(i,i+8192));await fixtureDisk("write",this.name,btoa(binary))},abort:async()=>{}}}
   }
   class DirectoryHandle{
    constructor(name=""){this.name=name}
    path(name){return this.name?`${this.name}/${name}`:name}
    async queryPermission(){return "granted"}
    async getDirectoryHandle(name,{create=false}={}){const target=this.path(name);if(!await fixtureDisk("directory",target,create))throw new DOMException("missing","NotFoundError");return new DirectoryHandle(target)}
    async getFileHandle(name,{create=false}={}){const target=this.path(name);if(!await fixtureDisk("file",target,create))throw new DOMException("missing","NotFoundError");return new FileHandle(target)}
    async removeEntry(name){await fixtureDisk("remove",this.path(name))}
   }
   const original=fetch;
   window.fetch=(url,options)=>String(url)===release.bundle.url?Promise.resolve(new Response(decode(encoded))):original(url,options);
   return StudyUpdateInstaller.install(new DirectoryHandle(),release);
  },{release,encoded:bytes.toString("base64")});
  assert.equal(JSON.parse(fs.readFileSync(path.join(extension,"manifest.json"),"utf8")).version,version);
  assert.equal(JSON.parse(fs.readFileSync(path.join(extension,backup,"manifest.json"),"utf8")).version,currentVersion);
  assert.equal(fs.readFileSync(path.join(extension,"update-fixture.txt"),"utf8"),"new version file");
  let reloadError="";
  await page.evaluate(()=>chrome.runtime.reload()).catch(error=>{reloadError=error.message});
  const after=await context.newPage();
  let loaded=false,observed="";
  for(let i=0;i<10&&!loaded;i++){
   try{await after.goto(origin+"updates/index.html");observed=await after.evaluate(()=>chrome.runtime?.getManifest()?.version||"no runtime");loaded=observed===version}catch(error){observed=error.message}
   if(!loaded)await new Promise(resolve=>setTimeout(resolve,500));
  }
  if(!loaded){
   await after.goto("chrome://extensions/").catch(()=>{});
   console.log("reload diagnostic",reloadError,observed,await after.locator("extensions-item").evaluateAll(items=>items.map(item=>({id:item.data?.id,name:item.data?.name,state:item.data?.state,version:item.data?.version,disableReasons:item.data?.disableReasons,errors:item.data?.manifestErrors,shadow:item.shadowRoot?.textContent?.slice(0,500)}))).catch(()=>[]));
   console.log("load dialog",await after.locator("extensions-load-error").evaluateAll(items=>items.map(item=>item.shadowRoot?.textContent?.slice(0,1000))).catch(()=>[]));
  }
  assert.ok(loaded,"reload must activate updated manifest");
  await after.locator("#current").filter({hasText:"v"+version}).waitFor();
  assert.equal(await after.evaluate(async()=>(await chrome.storage.local.get("update-fixture-setting"))["update-fixture-setting"]),"preserved");
  await after.goto(origin+"api-settings/index.html");
  assert.equal(await after.evaluate(async()=>(await magpieApiSettings.read()).model),"fixture/model");
  console.log("PASS full release install, extension reload and retained settings");
 }finally{
  if(context)await context.close();
  assert.equal(path.dirname(path.resolve(temporary)),path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporary).startsWith("studymate-update-test-"));
  fs.rmSync(temporary,{recursive:true,force:true,maxRetries:3});
 }
})().catch(error=>{console.error(error);process.exitCode=1});
