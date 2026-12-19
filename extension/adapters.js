/* DOM-only adapters. No platform progress endpoints or account APIs. */
(()=>{
 const CHAOXING_SELECTORS={
  tasks:".ans-attach-ct,.ans-job",finished:".ans-job-finished",tabs:".prev_ul li,[id^=dct][role=tab],li[id^=dct]",
  success:"[data-study-submitted],.submission-success,.submit-success,.work-submit-success",
  quiz:".ans-videoquiz,.quiz-question,.ans-videoquiz-content,.vjs-question",
  options:"[data-study-option],.answerBg,.mark_letter>li,.ans-videoquiz-opt li,.quiz-options>li,label.option,.ans-videoquiz-option,.vjs-question-option",
  rows:".questionLi,.ans-videoquiz,.ans-videoquiz-content,.vjs-question,[data-study-question],.quiz-question,.question-item",
  confirm:".ans-videoquiz-submit,.quiz-submit,[data-study-quiz-submit],button[type=submit]",
  submit:"[data-study-work-submit],#submitFocus .submitBtn",dialog:"[role=dialog],.layui-layer-dialog,.popDiv"
 };
 const normalizeText=s=>s.replace(/\r\n/g,"\n").replace(/[ \t]+/g," ").trim();
 const text=n=>(n?.innerText??n?.textContent??"").trim();
 const visible=n=>!!n&&n.getClientRects().length>0&&getComputedStyle(n).display!=="none"&&getComputedStyle(n).visibility!=="hidden";
 const first=(root,selectors)=>[...root.querySelectorAll(selectors)].find(visible);
 const clean=s=>String(s).replace(/^[A-Z][.．、\s)）]+/i,"").replace(/\s+/g,"").trim();
 function formulaText(image){
  const latex=(image.getAttribute("data-latex")||image.getAttribute("data-tex")||"").trim();
  if(latex)return latex.slice(0,3000);
  const alt=(image.getAttribute("alt")||"").trim();
  return alt.length<=3000&&/\\[a-zA-Z]+|[=√∑∫≤≥]|\b(?:np|pd)\.[a-z]/.test(alt)?alt:"";
 }
 function questionText(node,original=node){
  const formulas=[...original.querySelectorAll("img")].filter(visible).map(formulaText).filter(Boolean);
  return [text(node),...formulas.map((formula,i)=>`公式 ${i+1}：${formula}`)].filter(Boolean).join("\n");
 }
 function typeOf(stem,options,fields,label=""){
  const match=(label||stem.replace(/^(?:第\s*)?\d+[题.．、\s]*\s*/,"")).match(/^(?:[(（【]?\s*)(单选题|多选题|判断题|填空题|简答题|论述题|名词解释|计算题)/);
  // Some imported questions carry contradictory labels. Use the actual controls.
  if(options.length){
   if(options.every(n=>/^(对|错|正确|错误|是|否|true|false|√|✓|✔|✗|✘|×)$/i.test(clean(text(n)))))return "判断题";
   return options.some(n=>n.querySelector('input[type="checkbox"],.num_option_dx'))||match?.[1]==="多选题"?"多选题":"单选题";
  }
  return match? (match[1]==="填空题"?"填空题":"简答题"):fields.length>1?"填空题":"简答题";
 }
 function fieldsOf(row){
  const fields=[];
  for(const node of row.querySelectorAll('textarea,input[type="text"],[contenteditable="true"],iframe')){
   if(!visible(node))continue;
   if(node.tagName==="IFRAME"){
    try{const body=node.contentDocument?.body;if(body?.isContentEditable)fields.push(body)}catch{}
   }else if(!node.disabled&&!node.readOnly)fields.push(node);
  }
  return fields.filter(n=>!fields.some(other=>other!==n&&other.contains(n)));
 }
 function questions(){
  const result=[];
  const rows=[...document.querySelectorAll(CHAOXING_SELECTORS.rows)].filter(visible);
  for(const [i,row] of rows.entries()){
   if(result.some(q=>q.row.contains(row)))continue;
   const heading=first(row,'[data-study-stem],.ans-videoquiz-title,h3,.question-stem,.mark_name,.questionStem,.topic')||row;
   const source=heading===row?row.cloneNode(true):heading;
   if(source!==heading)source.querySelectorAll("[data-study-result],textarea,[contenteditable],.edui-editor").forEach(n=>n.remove());
   const stem=questionText(source,heading).replace(/\r\n?/g,"\n");const images=[...heading.querySelectorAll("img")].filter(n=>visible(n)&&!formulaText(n));if(!stem&&!images.length)continue;
   const options=[...row.querySelectorAll(CHAOXING_SELECTORS.options)].filter(visible);
   for(const option of options)for(const img of option.querySelectorAll("img"))if(visible(img)&&!formulaText(img)&&!images.includes(img))images.push(img);
   const fields=options.length?[]:fieldsOf(row);
   const number=Number(stem.match(/^(?:第\s*)?(\d+)[.．、题\s]/)?.[1])||i+1;
   const popup=row.matches(CHAOXING_SELECTORS.quiz)||!!row.closest('[role="dialog"],[data-study-popup],.videoquiz,.ans-videoquiz-wrap');
   const label=text(heading.querySelector(".colorShallow"));
   const displayedType=label||stem.replace(/^(?:第\s*)?\d+[题.．、\s]*/,"").match(/^[（(]([^）)]+)[）)]/)?.[1]||"";
   const programOutput=!options.length&&(/程序阅读与运行结果分析题|程序运行结果分析题|程序输出题/.test(displayedType)||/写出(?:下列|以下)程序的运行结果/.test(stem));
   const type=programOutput?(fields.length>1?"填空题":"简答题"):typeOf(stem,options,fields,label);
   // A rich-text or multiline answer box can hold all blanks of a question.
   // Its physical field count does not establish the number of logical blanks.
   const sharedBlankEditor=type==="填空题"&&fields.length===1&&(fields[0].tagName==="TEXTAREA"||fields[0].isContentEditable);
   const optionTexts=options.map(node=>questionText(node));
   const signature=JSON.stringify([row.id||row.dataset.id||i,stem,optionTexts,type,fields.length,sharedBlankEditor,programOutput,images.map(n=>n.src)]);
   result.push({row,number,stem,type,options,optionTexts,fields,popup,signature,editor:fields.length===1?fields[0]:null,
    programOutput,sharedBlankEditor,blankCount:type==="填空题"&&!sharedBlankEditor?fields.length:0,
    submit:first(row,CHAOXING_SELECTORS.confirm),
    image:images[0],images,encrypted:!!row.querySelector(".font-cxsecret")||row.matches(".font-cxsecret")});
  }
  return result;
 }
 function selected(node){
  const input=node.matches('input')?node:node.querySelector('input[type="radio"],input[type="checkbox"]');
  return input?.checked||node.getAttribute("aria-checked")==="true"||node.getAttribute("aria-selected")==="true"||node.matches(".selected,.checked,.check_answer")||
   !!node.querySelector('.check_answer,[aria-checked="true"],.selected,.checked');
 }
 // Inspect the live answer controls. Answer-sheet colors and stored model results
 // alone cannot establish that the user has filled a question.
 function fieldHasAnswer(field){
  const value=String(field.value??field.innerText??field.textContent??"");
  return !!value.replace(/[\s\u200B\uFEFF]/g,"")||
   !!(field.isContentEditable&&field.querySelector("img[src],audio[src],video[src],math"));
 }
 function answered(q){
  if(q.options.length)return q.options.some(selected);
  return q.fields.length>0&&q.fields.every(fieldHasAnswer);
 }
 // Read the site's own sheet without adding classes to it. Only use a white
 // tile as a warning when multiple answered choices have a matching blue fill.
 function sheetWarnings(questions){
  const warnings=new Set(),sheet=document.querySelector("#topicNumberScroll");
  if(!sheet||!questions.some(q=>q.fields.length))return warnings;
  const cells=new Map();
  for(const item of sheet.querySelectorAll('li[id^="answerSheet"]')){
   const number=Number(text(item));
   if(number)cells.set(number,cells.has(number)?null:item);
  }
  const colors=new Map(),blank=[];
  for(const q of questions){
   const cell=cells.get(q.number);
   if(!cell||q.popup||!visible(cell)||!answered(q))continue;
   const label=cell.getAttribute("aria-label")||cell.title||"";
   if(q.fields.length&&/未作答|未答题|未完成/.test(label)){warnings.add(q.number);continue}
   if(/已作答|已答题|已完成/.test(label))continue;
   const bg=getComputedStyle(cell).backgroundColor;
   const [r,g,b,a=1]=bg.match(/[\d.]+/g)?.map(Number)||[];
   if(q.options.length&&a>0&&b-r>15&&b>=g)colors.set(bg,(colors.get(bg)||0)+1);
   if(q.fields.length&&(a===0||Math.min(r,g,b)>=248))blank.push(q.number);
  }
  if([...colors.values()].some(count=>count>=2))for(const number of blank)warnings.add(number);
  return warnings;
 }
 function indexes(q,a){
  const value=String(a.option??a.answer??"").trim();
  if(q.type==="判断题"){
   const yes=/^(正确|对|是|true|√|✓|✔)$/i.test(value),no=/^(错误|错|否|false|✗|✘|×)$/i.test(value);
   if(!yes&&!no)return [];
   return q.options.flatMap((n,i)=>((yes?/^(正确|对|是|true|√|✓|✔)$/i:/^(错误|错|否|false|✗|✘|×)$/i).test(clean(text(n)))?[i]:[]));
  }
  return [...new Set(value.match(/[A-Z]/g)||[])].map(s=>s.charCodeAt(0)-65);
 }
 async function write(field,value){
  if(!field?.isConnected||typeof value!=="string")return false;
  if(globalThis.StudyEditor){const result=await StudyEditor.write(field,value);if(result.handled)return result.ok}
  if(field.matches('input[type="text"]')){
   field.focus({preventScroll:true});
   const view=field.ownerDocument.defaultView;Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype,"value").set.call(field,value);
   for(const type of ["input","change"])field.dispatchEvent(new view.Event(type,{bubbles:true}));
   field.blur();
   return field.value===value;
  }
  return magpieQuestionContext.insertText(field,value,true);
 }
 async function fill(q,a,{preserveExisting=false}={}){
  if(!q.row.isConnected)return {ok:false,message:"题目已离开当前页面"};
  const current=questions().find(v=>v.row===q.row);
  if(!current||current.signature!==q.signature)return {ok:false,message:"题干或选项已变化，未填入旧答案"};
  q=current;
  if(preserveExisting&&answered(q))return {ok:true,existing:true};
  if(q.options.length){
   const wanted=indexes(q,a);
   if(!wanted.length||wanted.some(i=>!q.options[i])||(q.type!=="多选题"&&wanted.length!==1))return {ok:false,message:"答案与选项未匹配"};
   for(const [i,node] of q.options.entries()){
    const checked=selected(node),want=wanted.includes(i);
    if(want&&!checked||(q.type==="多选题"&&!want&&checked))(node.hasAttribute("onclick")?node:node.querySelector('input[type="radio"],input[type="checkbox"],label,.num_option')||node).click();
   }
   for(let attempt=0;attempt<20;attempt++){
    const actual=q.options.flatMap((node,i)=>selected(node)?[i]:[]);
    if(actual.length===wanted.length&&wanted.every(i=>actual.includes(i)))return {ok:true};
    await new Promise(r=>setTimeout(r,80));
   }
   return {ok:false,message:"选项状态未确认，请核对页面"};
  }
  let values=Array.isArray(a.answer)?a.answer:q.type==="填空题"?String(a.option||"").split("#"):[String(a.answer??"")];
  if(q.sharedBlankEditor){
   if(typeof a.answer==="string")values=[a.answer];
   if(!values.length||values.some(value=>typeof value!=="string"||!value.trim()))return {ok:false,message:"缺少有效的填空答案"};
   values=[values.join("\n")];
  }
  if(q.fields.length!==values.length||!values.length)return {ok:false,message:"空位或编辑器数量不匹配"};
  const written=[];
  for(let i=0;i<values.length;i++){
   if(preserveExisting&&fieldHasAnswer(q.fields[i]))continue;
   if(!await write(q.fields[i],values[i]))return {ok:false,syncFailed:true,message:"编辑器未确认写入，请核对答案并暂存"};
   written.push(i);
  }
  if(preserveExisting&&!written.length)return {ok:true,existing:true};
  const ok=written.every(i=>normalizeText(q.fields[i].value??text(q.fields[i]))===normalizeText(values[i]))&&
   (!preserveExisting||q.fields.every(fieldHasAnswer));
  return {ok,syncFailed:!ok,preservedCount:values.length-written.length,written:written.map(index=>({index,value:values[index]})),message:"答案写入后校验未通过"};
 }
 function requiredFrames(){
  return [...document.querySelectorAll('iframe')].filter(f=>visible(f)&&
   (f.matches('#iframe,[data-study-task-frame]')||f.closest('.ans-attach-ct')||/\/ananas\/|\/video\/|\/work\/|\/quiz\//.test(f.src)))
   .map(f=>f.src).filter(s=>/^https?:/.test(s));
 }
 function nextChapter(){
  const exact=first(document,'[data-study-next],#prevNextFocusNext,.orientationright');
  if(exact&&!exact.matches('[disabled],[aria-disabled="true"],.disabled'))return exact;
  const labelled=[...document.querySelectorAll('a,button,[role="button"]')].find(n=>visible(n)&&!n.matches('[disabled],[aria-disabled="true"],.disabled')&&/^(下一节|下一章节|下一个任务|下一章)$/.test(text(n)));
  if(labelled)return labelled;
  const catalog=first(document,'[data-study-catalog],.posCatalog,.course-catalog');
  if(!catalog)return null;
  const links=[...catalog.querySelectorAll('a[href]')].filter(visible);
  const active=links.findIndex(n=>n.getAttribute("aria-current")==="page"||n.matches(".active,.posCatalog_active")||n.closest(".posCatalog_active"));
  const next=links[active+1];
  if(active>=0&&next){const url=new URL(next.href,location.href);if(url.origin===location.origin&&/\/course|\/mycourse|\/studentstudy|\/learn/.test(url.pathname))return next}
  return null;
 }
 function blocker(){
  return first(document,'[data-study-blocker],.yidun_popup,.nc_wrapper,.verify-wrap,.captcha-container')?
   "检测到验证窗口，请完成页面验证后继续":"";
 }
 function submitWork(){
  if(!/\/work\/|\/exam\//.test(location.pathname))return null;
  const explicit=first(document,CHAOXING_SELECTORS.submit);
  if(explicit&&!/暂存|保存|草稿|取消/.test(text(explicit))&&!explicit.matches(":disabled,[aria-disabled=true],.disabled"))return explicit;
  return [...document.querySelectorAll('button,a,[role="button"]')].find(n=>visible(n)&&/^(提交作业|提交答案|提交试卷|交卷)$/.test(text(n)));
 }
 function confirmWork(){
  const dialog=first(document,CHAOXING_SELECTORS.dialog);
  if(!dialog||!/提交|交卷/.test(text(dialog))||/暂存|保存草稿/.test(text(dialog)))return null;
  return [...dialog.querySelectorAll('button,a,[role="button"]')].find(n=>visible(n)&&/^(确定|确认提交|确定提交|确认交卷)$/.test(text(n))&&!n.matches(":disabled,.disabled,[aria-disabled=true]"))||null;
 }
 function workSubmitted(){return !!first(document,CHAOXING_SELECTORS.success)}
 function completed(node){
  const container=node.closest(CHAOXING_SELECTORS.tasks);
  return !!(container?.matches(CHAOXING_SELECTORS.finished)||container?.querySelector(CHAOXING_SELECTORS.finished))
 }
 function inspectTasks(questions){
  const allFrames=[...document.querySelectorAll("iframe")].filter(f=>/^https?:/.test(f.src));
  const unique=f=>allFrames.filter(n=>n.src===f.src).length===1;
  const finishedFrames=allFrames.filter(f=>unique(f)&&completed(f)).map(f=>f.src);
  const hiddenFrames=allFrames.filter(f=>unique(f)&&(!visible(f)||!f.offsetWidth||!f.offsetHeight)).map(f=>f.src);

  const missingNumbers=[...document.querySelectorAll('#topicNumberScroll li[id^=answerSheet]')].map(n=>Number(text(n))).filter(n=>n&&!questions.some(q=>q.number===n));
  const unfinished=[...document.querySelectorAll("iframe")].filter(f=>visible(f)&&/\/ananas\/modules\/(pdf|ppt|doc|audio|read)\//i.test(f.src)&&!completed(f));
  const tabs=[...document.querySelectorAll(CHAOXING_SELECTORS.tabs)].filter(n=>visible(n)&&/作业|测验/.test(text(n))&&!n.matches('.active,.current,.on,[aria-selected=true],.ans-job-finished')&&!n.querySelector(CHAOXING_SELECTORS.finished));
  const todo=[...unfinished.map(f=>"待查看 · "+f.src.match(/modules\/(\w+)/)?.[1].toUpperCase()),...tabs.map(n=>"待核对 · "+text(n).slice(0,25)),...missingNumbers.map(n=>"未识别 · 第 "+n+" 题")];
  return {todo,hiddenFrames,finishedFrames,missingNumbers,reason:missingNumbers.length?"未识别题号 "+missingNumbers.join("、"):unfinished.length?"本节有未完成的文档或音频任务":tabs.length?"请核对作业或测验标签页":""};
 }
 const api={CHAOXING_SELECTORS,completed,inspectTasks,typeOf,answered,sheetWarnings,fieldHasAnswer,indexes,normalizeText,questions,fill,selected,requiredFrames,nextChapter,blocker,visible,text,fieldsOf,write,submitWork,confirmWork,workSubmitted};
 globalThis.StudyAdapter=api;
})();
