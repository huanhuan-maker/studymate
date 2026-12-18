(()=>{
 const node=(tag,text="")=>{const n=document.createElement(tag);n.textContent=text;return n};
 globalThis.studyMarkdown=value=>{
  const out=document.createDocumentFragment();
  let code=null,list=null;
  for(const line of String(value).split(/\r?\n/)){
   if(/^\s*```/.test(line)){
    list=null;
    if(code){code=null;continue}
    const box=node("pre"),copy=node("button","复制代码"),body=node("code");code=body;
    copy.onclick=()=>navigator.clipboard.writeText(body.textContent).then(()=>copy.textContent="已复制",()=>copy.textContent="复制失败");
    box.append(copy,body);out.append(box);continue;
   }
   if(code){code.append(line+"\n");continue}
   const m=line.match(/^(#{1,6}|>|[-*+]|\d+\.)\s+(.*)/),tag=m?.[1]||"";
   const kind=tag.startsWith("#")?"h4":tag===">"?"blockquote":tag?"li":"div";
   const n=node(kind);
   if(kind==="li"){
    const type=/^\d/.test(tag)?"ol":"ul";
    if(list?.localName!==type){list=node(type);out.append(list)}
    list.append(n)
   }else{list=null;out.append(n)}
   for(const part of (m?.[2]??line).split(/(\*\*[^*]+\*\*|`[^`]+`)/g)){
    if(part.startsWith("**")&&part.endsWith("**"))n.append(node("strong",part.slice(2,-2)));
    else if(part.startsWith("`")&&part.endsWith("`")&&part.length>2)n.append(node("code",part.slice(1,-1)));
    else n.append(part);
   }
  }
  return out;
 }
})();