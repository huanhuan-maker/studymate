"""Build a portable offline comparison from the actual sidebar source."""
from pathlib import Path
import json, base64
root=Path(__file__).resolve().parents[1]
ext=root/'extension'
def read(path):return (ext/path).read_text('utf8')
logo='data:image/png;base64,'+base64.b64encode((ext/'icons/32.png').read_bytes()).decode()
css='\n'.join(read('shared/'+name+'.css') for name in ('tokens','panel','workspace'))
ui=read('ui.js').replace('if(window!==top)return;','').replace('const host=', 'const host=')
ui=ui[:ui.index('<link rel=')]+ '<style>'+css+'</style>'+ui[ui.index('<button id="pill"'):]
ui=ui.replace('document.title.trim()','"03   数据分组与聚合"')
ui=ui.replace('const pageTitle=', 'const pageTitle=')
mock=r"""
(()=>{
const look=location.hash.slice(1)||"ledger";
const listeners=[];
const rows=[
 ["D   忽略缺失值","计算分组均值时，NaN 不参与求和，也不计入分母。"],
 ["A   按部门分组","groupby 按相同的键分组，再对每组执行聚合。"],
 ["请求超时","已保留原答案，可单独重试这道题。"],
 ["B、D   合并字段","连接键必须具有相同含义，列名可以不同。"],
 ["正在获取答案…",""]
].map(([text,analysis],i)=>({text,analysis,number:i+1,state:["done","done","error","done","pending"][i],id:String(i)}));
while(rows.length<16)rows.push({number:rows.length+1,state:"waiting"});
let data={epoch:"preview",running:true,rate:1.5,started:Date.now()-223,decision:{message:"正在解答第 5 题"},frames:{0:{results:rows}},log:[{time:Date.now(),message:"已识别 16 道题"}]};
data.started=Date.now()-223000;
const chrome={storage:{local:{get:async()=>({appearance:look,layout:{width:480}}),set:()=>{}}},runtime:{getURL:()=>LOGO,onMessage:{addListener:fn=>listeners.push(fn)},sendMessage:async m=>{
 if(m.study==="diagnose")return {error:"离线演示，请在真实课程中检查"};
 if(m.study==="api-status")return {saved:true,model:"group/group"};
 if(m.study==="course")data.running=m.running;
 if(m.study==="retry")Object.assign(rows[2],{state:"done",text:"C   保留空分组",analysis:"设置 dropna=False 可以保留分组键为空的记录。"});
 if(m.study==="update-config"||m.study==="course")Object.assign(data,m);
 if(m.study==="locate"||m.study==="capture"||m.magpieAction)alert("离线预览不访问网页、模型或个人设置。");
 return data
}}};
let hooks;
const magpieContextChat={create:h=>{hooks=h;return {paste(){},async send(value){h.ask(value);h.reply("这是离线排版预览。正式插件会调用你配置的模型。");return true}}}};
"""
child="""<!doctype html><meta charset=utf-8><title>章节练习</title><body><script>"""+mock.replace("LOGO",json.dumps(logo))+read('shared/markdown.js')+ui+r"""
const r=document.querySelector("#studymate").shadowRoot;
const go=key=>r.getElementById(key).click();
const toggle=()=>listeners.forEach(fn=>fn({study:"toggle"}));
const change=mode=>{
 if(r.querySelector("aside").hidden)toggle();
 if(mode==="reset"){location.reload();return}
 go(mode);
};
window.addEventListener("message",e=>{if(e.source===parent&&["reset","talk","manage"].includes(e.data))change(e.data)});
setTimeout(()=>{
 toggle();
 hooks.ask("第 1 题为什么选择 D？");
 hooks.reply("**D　自动忽略缺失值。**\n\n按部门求平均时，缺失值既不参与求和，也不计入分母。例如成绩为 80、90、NaN，平均值就是 85。\n\n~~~python\ndf.groupby('部门')['分数'].mean()\n~~~\n如果整组都为空，结果仍是 NaN。");
 go("manage");
},10);
})();
</script>""".replace('~',chr(96))
page="""<!doctype html><html lang=zh-CN><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>知伴 · 工作台选型</title>
<style>
*{box-sizing:border-box}body{background:#e9ebee;color:#222b37;margin:0;font:14px/1.55 "Segoe UI","Microsoft YaHei UI",sans-serif}main{max-width:1350px;margin:auto;padding:24px 28px}
nav,section,header{display:flex;align-items:center;gap:9px;flex-wrap:wrap}nav{padding-bottom:18px;border-bottom:1px solid #cbd0d6}b{font-size:17px}small{color:#536071;font-size:12px}nav small{margin-right:auto}
button{border:1px solid #c9cfd6;background:#fff;border-radius:5px;color:#212c36;padding:7px 13px;cursor:pointer}button:hover,button.active{color:white;background:#242c37}
section{align-items:flex-start;gap:20px;flex-wrap:nowrap;overflow:auto}
article{flex:1;min-width:320px}header{margin:16px 0 12px}header button{margin-left:auto;font-size:12px}
iframe{display:block;background:white;border:none;width:100%;height:clamp(650px,calc(100vh - 166px),920px);box-shadow:0 1px 3px #18243418}
.single article{margin:auto;max-width:440px}footer{margin:12px 0;color:#65707d;font-size:12px}
@media(max-width:700px){main{padding:10px}article{min-width:max(320px,100%)}nav small{width:100%}}
</style><main><nav><b>知伴 / 工作台选型</b><small>0.4 · 离线演示</small><button class=active data-view=manage>课程托管</button><button data-view=talk>对话问答</button><button data-view=reset>重置</button></nav><section></section><footer>示例课程与答题数据仅用于预览。可展开策略、切换视图、筛选失败题和模拟重试。选择单看可放大面板。</footer></main>
<script>
const template=TEMPLATE;
const area=document.querySelector("section");
for(const [key,title,caption] of [["ledger","A　序列","明亮 · 紧凑列表"],["graphite","B　监控台","石墨 · 题号矩阵"],["paper","C　书页","暖白 · 长文阅读"]]){
 const el=document.createElement("article");el.innerHTML='<header><b>'+title+'</b><small>'+caption+'</small><button>单看</button></header>';
 const frame=document.createElement("iframe");frame.title=title;frame.srcdoc=template.replace('location.hash.slice(1)',JSON.stringify(key));el.append(frame);area.append(el);
 const btn=el.querySelector("button");
 btn.onclick=()=>{const one=area.classList.toggle("single");for(const item of area.children)item.hidden=one&&item!==el;btn.textContent=one?"对比全部":"单看"};
}
for(const btn of document.querySelectorAll("nav button"))btn.onclick=()=>{
 document.querySelector("nav .active")?.classList.remove("active");(btn.dataset.view==="reset"?document.querySelector("nav button"):btn).classList.add("active");
 for(const frame of document.querySelectorAll("iframe"))if(btn.dataset.view==="reset")frame.srcdoc=frame.srcdoc;else frame.contentWindow.postMessage(btn.dataset.view,"*")
}
</script></html>""".replace('TEMPLATE',json.dumps(child,ensure_ascii=False).replace('</script>',r'<\/script>'))
out=root/'dist'
out.mkdir(exist_ok=True)
(out/'StudyMate-Designs.html').write_text(page,'utf8')
chosen=child.replace('location.hash.slice(1)','"desk"').replace('width:480','width:406')
(out/'StudyMate-D.html').write_text(chosen.replace('<body>',"""<body style="margin:0;font:16px/1.8 system-ui;color:#35302a;background:#fffefb">
<style>main{max-width:730px;margin:auto;padding:6vh 48px}main code{font:15px/1.7 Consolas,monospace}main div{padding:13px 16px;border-top:1px solid #edeae4}main b{display:inline-block;width:38px}main button{cursor:pointer;padding:6px 14px;background:#fffdf9;color:#75442e;border:1px solid #dbd2c4;border-radius:5px}</style>
<main><small style="color:#785b46">数据分析基础　 /　 第三章　 /　 章节练习</small>
<h1 style="font-size:28px;margin:32px 0 8px">分组与聚合</h1>
<p style="color:#796f65;font-size:14px">单选题　·　1 / 16</p>
<p>某部门的三条绩效记录分别为 80、90 和 NaN。运行下面的代码后，缺失值会如何参与平均分计算？</p>
<pre style="background:#f6f4ef;padding:14px;white-space:pre-wrap"><code>df.groupby('部门')['绩效分数'].mean()</code></pre>
<div><b>A</b>以 0 参与计算</div><div><b>B</b>抛出异常</div><div><b>C</b>作为单独的分组</div>
<div style="background:#edf3ec;color:#29563b"><b>D</b>忽略缺失值，只对有效记录求平均</div>
<p style="font-size:14px">本题解析　(80 + 90) ÷ 2 = 85，分母是有效记录数。</p>
<hr style="border:0;border-top:1px solid #e1ded8;margin:36px 0">
<small>知伴 · D 暖白工作台　 /　 离线示例</small>　<button onclick="location.reload()">还原预览</button></main>"""),'utf8')
