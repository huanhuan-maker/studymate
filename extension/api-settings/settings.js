(() => {
  "use strict";

  const settings = globalThis.magpieApiSettings;
  const form = document.querySelector("#api-settings");
  const saveButton = document.querySelector("#save-settings");
  const restoreButton = document.querySelector("#restore-defaults");
  const toggleKey = document.querySelector("#toggle-key");
  const status = document.querySelector("#status");
  const { baseUrl, apiKey, model, timeoutSeconds, retries, stream } = form.elements;

  function fill(config) {
    baseUrl.value = config.baseUrl;mark();
    apiKey.value = config.apiKey;
    model.value = config.model;
    timeoutSeconds.value = config.timeoutSeconds ?? 90;
    retries.value = config.retries ?? 1;
    stream.setAttribute("aria-checked",config.stream !== false);
  }

  async function grant(base){
    const target=new URL(base);
    const origins=[target.protocol+"//"+target.hostname+"/*"];
    if(!await chrome.permissions.request({origins}))throw Error("未获此服务的访问权限，请允许后重试");
  }
  const providers=document.querySelector("#providers");
  const presets=[
    ["Magpie 本地",settings.defaults.baseUrl,settings.defaults.model],
    ["DeepSeek","https://api.deepseek.com/v1"],
    ["硅基流动","https://api.siliconflow.cn/v1"],
    ["OpenRouter","https://openrouter.ai/api/v1"],
    ["Ollama","http://127.0.0.1:11434/v1"],["自定义",""]
  ];
  let revision=0;
  function mark(){
    revision++;
    for(const [i,b] of [...providers.children].entries()){
      b.setAttribute("aria-pressed",i===5?!presets.slice(0,5).some(p=>p[1]===baseUrl.value):presets[i][1]===baseUrl.value);
    }
  }
  for(const [label,address,name] of presets){
    const button=document.createElement("button");button.type="button";button.textContent=label;
    button.onclick=()=>{
      if(saveButton.disabled||address&&address===baseUrl.value)return;
      baseUrl.value=address;apiKey.value=name?settings.defaults.apiKey:"";model.value=name||"";
      document.querySelector("#models").replaceChildren();mark();showStatus("请核对地址、密钥和模型后保存。")
    };providers.append(button);
  }
  baseUrl.addEventListener("input",()=>{apiKey.value="";document.querySelector("#models").replaceChildren()});
  form.addEventListener("input",mark);
  stream.onclick=()=>{stream.setAttribute("aria-checked",stream.getAttribute("aria-checked")!=="true");showStatus("请保存更改")};
  for(const id of ["test","models-button"]){
    const button=document.getElementById(id);
    button.onclick=async()=>{
      if(saveButton.disabled)return;
      const list=id==="models-button",start=performance.now(),token=++revision;
      button.disabled=true;showStatus(list?"正在读取模型…":"正在测试连接…");
      try{
        const c=settings.normalize({baseUrl:baseUrl.value,apiKey:apiKey.value,model:list?"list":model.value});
        await grant(c.baseUrl);if(token!==revision)return;
        const headers={"Content-Type":"application/json"};
        if(c.apiKey)headers.Authorization="Bearer "+c.apiKey;
        const r=await fetch(c.baseUrl+(list?"/models":settings.route),{
          method:list?"GET":"POST",headers,credentials:"omit",redirect:"error",signal:AbortSignal.timeout(20000),
          body:list?undefined:JSON.stringify({model:c.model,stream:false,messages:[{role:"user",content:"你好，请只回复 OK"}],max_tokens:64})
        });
        if(!r.ok)throw Error([401,403].includes(r.status)?"鉴权失败，请核对密钥":"请求失败 HTTP "+r.status);
        const data=await r.json();if(token!==revision)return;
        const time=Math.round(performance.now()-start)+" ms";
        if(list){
          const names=(data.data||[]).map(item=>item.id).filter(Boolean);if(!names.length)throw Error("列表为空，请手动填写模型名");
          document.querySelector("#models").replaceChildren(...names.map(n=>new Option(n,n)));
          showStatus("已获取 "+names.length+" 个模型 · "+time+" · 点击模型框选择");model.focus();
        }else{
          if(!data.choices?.[0]?.message?.content)throw Error("接口已响应，未收到文本");
          await chrome.storage.session.set({health:{baseUrl:c.baseUrl,model:c.model,latency:time,at:Date.now()}});
          showStatus("连接正常 · "+time+" · 请求获准 · 文本可用 · 图片待验证");
        }
      }catch(e){if(token===revision)showStatus(e.name==="TimeoutError"?"连接超时":e.message==="Failed to fetch"?"无法连接，请检查 API 地址和网关":e.message,true)}
      finally{button.disabled=false}
    }
  }
  function showStatus(message, error = false) {
    status.textContent = message;
    status.classList.toggle("is-error", error);
  }

  toggleKey.addEventListener("click", () => {
    const visible = apiKey.type === "password";
    apiKey.type = visible ? "text" : "password";
    toggleKey.textContent = visible ? "隐藏" : "显示";
    toggleKey.setAttribute("aria-pressed", String(visible));
  });

  form.addEventListener("input", () => showStatus(""));
  restoreButton.addEventListener("click", () => {
    fill(settings.defaults);
    showStatus("已填入默认值。点击保存设置后生效。");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    let config;
    try {
      config = settings.normalize({ baseUrl: baseUrl.value, apiKey: apiKey.value, model: model.value, timeoutSeconds: timeoutSeconds.value, retries: retries.value, stream: stream.getAttribute("aria-checked")==="true" });
    } catch (error) {
      showStatus(error.message, true);
      return;
    }

    saveButton.disabled = true;
    restoreButton.disabled = true;
    [baseUrl, apiKey, model, timeoutSeconds, retries].forEach((input) => { input.readOnly = true; });
    try {
      await grant(config.baseUrl);
      const previous=await settings.read();
      if(config.apiKey!==previous.apiKey)await chrome.storage.session.remove("health");
      fill(await settings.save(config));
      showStatus("已保存。下一次解题会使用这套配置。");
    } catch (error) {
      showStatus(error.message||"未能保存 API 设置，请重试。", true);
    } finally {
      saveButton.disabled = false;
      restoreButton.disabled = false;
      [baseUrl, apiKey, model, timeoutSeconds, retries].forEach((input) => { input.readOnly = false; });
    }
  });

  restoreButton.disabled = true;
  [baseUrl, apiKey, model, timeoutSeconds, retries].forEach(input => { input.readOnly = true; });
  stream.disabled = true;
  settings.read().then(c=>{fill(c);showStatus(c.saved===false?"当前为默认配置，尚未保存":"已保存配置，连接状态待测试")}).catch(() => {
    showStatus("未能读取已保存的设置。可重新填写并保存。", true);
  }).finally(() => {
    saveButton.disabled = false;
    restoreButton.disabled = false;
    [baseUrl, apiKey, model, timeoutSeconds, retries].forEach(input => { input.readOnly = false; });
    stream.disabled = false;
  });
})();
