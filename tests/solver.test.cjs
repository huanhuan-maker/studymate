const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
function setup(fetch,config={}){
 const timers=[];
 const context={fetch,AbortController,AbortSignal,TypeError,URL,console,TextDecoder,Uint8Array,
  setTimeout:fn=>{queueMicrotask(fn);return 1},clearTimeout:()=>{},
  magpieApiSettings:{read:async()=>({baseUrl:"http://127.0.0.1:1/v1",model:"mock",timeoutSeconds:90,retries:1,...config}),recordRequest:async()=>{},route:"/chat/completions"},
  chrome:{runtime:{onMessage:{addListener:()=>{}},getURL:s=>s}}};
 context.globalThis=context;vm.runInNewContext(fs.readFileSync("extension/solver.js","utf8"),context);
 return context;
}
const success=()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({kind:"choice",answer:["D"],analysis:"均值计算默认忽略缺失值，只用非空数据计算。"})}}]})});
const question={questionText:"计算方式",questionType:"单选题",options:["A. 1","B. 2","C. 3","D. 4"]};
test("retries timeout and preserves concise answer explanation",async()=>{
 let count=0;const c=setup(async()=>{if(++count===1)throw new DOMException("timeout","TimeoutError");return success()});
 const r=await c.solveExerciseWithMagpie(question);assert.equal(r.errNo,0);assert.equal(count,2);assert.match(r.result.analysis,/缺失值/);
});
test("repeated timeout gives attempts and duration in the error",async()=>{
 let count=0;const c=setup(async()=>{count++;throw new DOMException("timeout","TimeoutError")});
 const r=await c.solveExerciseWithMagpie(question);assert.equal(r.errNo,-4);assert.equal(count,2);assert.match(r.errorMessage,/90 秒.*2 次/);
});
test("authentication failure is never retried",async()=>{
 let count=0;const c=setup(async()=>{count++;return {ok:false,status:401}});
 const r=await c.solveExerciseWithMagpie(question);assert.equal(count,1);assert.match(r.errorMessage,/401/);
});
test("503 is retried, disabled retry setting is respected",async()=>{
 let count=0;const c=setup(async()=>{count++;return {ok:false,status:503}},{retries:0});
 await c.solveExerciseWithMagpie(question);assert.equal(count,1);
});
test("cancelled runs do not call the model",async()=>{
 let count=0;const c=setup(async()=>{count++;return success()});const abort=new AbortController();abort.abort();
 const r=await c.solveExerciseWithMagpie(question,"exercise",abort.signal);assert.equal(count,0);assert.equal(r.errNo,-4);
});
test("streamed UTF-8 chunks include answer content and exclude private reasoning fields",async()=>{
 const answer=JSON.stringify({kind:"choice",answer:["D"],analysis:"仅使用非空值。"});
 const data=[
  "data: "+JSON.stringify({choices:[{delta:{reasoning_content:"PRIVATE_REASONING"}}]}),
  ...[answer.slice(0,15),answer.slice(15)].map(content=>"data: "+JSON.stringify({choices:[{delta:{content}}]})),
  "data: [DONE]",""
 ].join("\r\n");
 const bytes=new TextEncoder().encode(data);
 const c=setup(async()=>new Response(new ReadableStream({start(controller){for(let i=0;i<bytes.length;i+=7)controller.enqueue(bytes.slice(i,i+7));controller.close()}}),{headers:{"Content-Type":"text/event-stream"}}));
 const r=await c.solveExerciseWithMagpie(question);assert.equal(r.errNo,0);assert.equal(r.result.analysis,"仅使用非空值。");assert.ok(!JSON.stringify(r).includes("PRIVATE_REASONING"));
});
test("truncated SSE is retried rather than treated as a complete answer",async()=>{
 let count=0;const c=setup(async()=>{if(++count===1)return new Response('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n',{headers:{"Content-Type":"text/event-stream"}});return success()});
 const r=await c.solveExerciseWithMagpie(question);assert.equal(count,2);assert.equal(r.errNo,0);
});

test("literal hash stays within the original blank",async()=>{
 const c=setup(async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({kind:"fill",answer:["C#","B"]})}}]})}));
 const r=await c.solveExerciseWithMagpie({questionText:"请填空",questionType:"填空题",blankNum:2});
 assert.equal(r.result.answer[0],"C#");assert.equal(r.result.answer.length,2);
});

test("shared blank editor accepts multiple logical answers but distinct fields remain strict",async()=>{
 let sent;
 const c=setup(async(url,opts)=>{
  sent=JSON.parse(JSON.parse(opts.body).messages.at(-1).content.split("\n").at(-1));
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({kind:"fill",answer:["C#","'first'"],analysis:"按空位顺序填写。"})}}]})};
 });
 const payload={questionText:"填空 __\n第二空 __",questionType:"填空题",blankNum:1};
 const shared=await c.solveExerciseWithMagpie({...payload,sharedBlankEditor:true});
 assert.equal(shared.errNo,0);
 assert.deepEqual(Array.from(shared.result.answer),["C#","'first'"]);
 assert.equal(sent.blankCount,0);
 assert.equal(sent.sharedBlankEditor,true);
 assert.equal(sent.text,payload.questionText);
 assert.equal((await c.solveExerciseWithMagpie(payload)).errNo,-4);
});
