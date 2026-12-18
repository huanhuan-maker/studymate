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

test("program outputs use actual field layout and report incomplete question details",async()=>{
 const payload={questionText:"写出程序运行结果",questionType:"简答题",programOutput:true,answerFieldCount:1};
 let answer=["[0 1]","[2 3]"];
 const c=setup(async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({kind:"fill",answer,analysis:"代码缺少数组长度。"})}}]})}));
 assert.equal((await c.solveExerciseWithMagpie(payload)).result.answer,"[0 1]\n[2 3]");
 const multiple={...payload,questionType:"填空题",answerFieldCount:3,blankNum:3};
 const mismatch=await c.solveExerciseWithMagpie(multiple);
 assert.equal(mismatch.errNo,-4);assert.match(mismatch.errorMessage,/答题框有 3 个，模型返回 2 项/);
 answer=[0,"[2 3]",5];
 assert.deepEqual(Array.from((await c.solveExerciseWithMagpie(multiple)).result.answer),["0","[2 3]","5"]);
 answer=null;
 const missing=await c.solveExerciseWithMagpie(payload);
 assert.equal(missing.errNo,-4);assert.match(missing.errorMessage,/代码缺少数组长度/);
});

test("empty API answer retries without streaming within configured retry limit",async()=>{
 const streams=[];
 const c=setup(async(url,opts)=>{
  streams.push(JSON.parse(opts.body).stream);
  if(streams.length===1)return new Response('data: {"choices":[{"delta":{"reasoning_content":"PRIVATE"},"finish_reason":"stop"}]}\n\n',{headers:{"Content-Type":"text/event-stream"}});
  return success();
 });
 assert.equal((await c.solveExerciseWithMagpie(question)).errNo,0);
 assert.deepEqual(streams,[true,false]);
 let count=0;const disabled=setup(async()=>{count++;return {ok:true,json:async()=>({choices:[{message:{content:""}}]})}},{retries:0});
 const result=await disabled.solveExerciseWithMagpie(question);
 assert.equal(count,1);assert.match(result.errorMessage,/模型未返回答案.*1 次/);
});
