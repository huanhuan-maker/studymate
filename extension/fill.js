globalThis.studyFill=(q,a)=>{
 if(!q.options.length)return magpieQuestionContext.applyDraft(q,a.answer);
 const nodes=[...q.row.querySelectorAll(".answerBg,.mark_letter > li")];
 const clean=t=>t.replace(/^[A-Z][.．、\s)）]+/i,"").replace(/\s+/g,"").trim();
 const target=clean(String(a.option||a.answer||""));
 let indexes=[];
 if(/判断/.test(q.type)||nodes.every(n=>/^(对|错|正确|错误|是|否|true|false)$/i.test(clean(n.innerText)))){
   const yes=/^(对|正确|是|true|√)$/i.test(target),no=/^(错|错误|否|false|×)$/i.test(target);
   if(!yes&&!no)return false;
   indexes=nodes.flatMap((n,i)=>((yes?/^(对|正确|是|true|√)$/i:/^(错|错误|否|false|×)$/i).test(clean(n.innerText))?[i]:[]));
 }else indexes=(target.match(/[A-Z]/g)||[]).map(c=>c.charCodeAt(0)-65);
 if(!indexes.length||indexes.some(i=>!nodes[i]))return false;
 for(const i of indexes){
   const input=nodes[i].querySelector("input");
   if(!input?.checked)nodes[i].click();
 }
 return true;
};
