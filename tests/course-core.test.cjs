const test=require("node:test"),assert=require("node:assert/strict");
const core=require("../extension/course-core.js");
const url="https://course.chaoxing.com/mycourse/studentstudy?chapter=1";
function ready(){
 const state=core.create({mode:"course",jump:true},100,"run");
 core.report(state,0,"top",url,{epoch:"run",status:"idle",signature:"main",required:[]},100);
 core.report(state,1,"video","https://video.chaoxing.com/ananas/video",{epoch:"run",status:"ready",signature:"video",media:1},100);
 return state;
}
test("waits for completion to remain stable before navigating",()=>{
 const s=ready();assert.equal(core.decision(s,100).action,"wait");
 s.frames[0].at=s.frames[1].at=3200;
 assert.equal(core.decision(s,3200).action,"next");
});
test("a quiz in a different frame blocks next chapter",()=>{
 const s=ready();core.decision(s,100);
 core.report(s,2,"quiz","https://quiz.chaoxing.com/page/quiz/stu/answerQuestion2",{epoch:"run",status:"answering",questions:1},3100);
 assert.equal(core.decision(s,3200).action,"wait");assert.equal(s.settled,0);
});
test("rejects results from a stopped or replaced run",()=>{
 const s=ready();
 assert.equal(core.report(s,1,"video",url,{epoch:"old",status:"ready"},200),false);
 s.running=false;assert.equal(core.report(s,1,"video",url,{epoch:"run",status:"ready"},200),false);
});
test("a loaded frame without a heartbeat blocks navigation",()=>{
 const s=ready();s.expected=[{frameId:3,documentId:"new"}];
 assert.match(core.decision(s,200).message,/框架/);
});
test("old document IDs cannot satisfy a replaced frame",()=>{
 const s=ready();s.expected=[{frameId:1,documentId:"replacement"}];
 assert.equal(core.decision(s,200).action,"wait");
});
test("a failed fill blocks chapter transitions",()=>{
 const s=ready();s.frames[1].status="error";s.frames[1].message="未选中";
 assert.equal(core.decision(s,200).message,"未选中");
});
test("stale frame heartbeats cannot report completion",()=>{
 const s=ready();assert.equal(core.decision(s,10000).action,"wait");
});
test("jump setting is respected",()=>{
 const s=ready();s.jump=false;assert.match(core.decision(s,200).message,/暂停/);
});
test("empty pages never count as completed lessons",()=>{
 const s=ready();delete s.frames[1];assert.match(core.decision(s,200).message,/未识别/);
});
test("navigation grants have a cooldown",()=>{
 const s=ready();core.decision(s,100);s.frames[0].at=s.frames[1].at=3200;s.navigation={at:3200};
 assert.match(core.decision(s,3200).message,/切换/);
});
test("signed query parameters do not prevent matching a loaded task frame",()=>{
 assert.equal(core.canonical("https://media.chaoxing.com/video/lesson?token=old"),core.canonical("https://media.chaoxing.com/video/lesson?token=new"));
});
test("equal URL paths do not let one video satisfy two expected documents",()=>{
 const s=ready();s.expected=[{frameId:1,documentId:"video"},{frameId:2,documentId:"second-video"}];
 assert.match(core.decision(s,200).message,/框架/);
});

test("outstanding documents and inactive quiz tabs block navigation",()=>{
 for(const reason of ["PDF","未处理测验"]){
 const s=ready();s.frames[0].reason=reason;s.settled=100;
 assert.equal(core.decision(s,4200).message,reason);
 }
});
test("last chapter cannot navigate",()=>{
 const s=ready();s.frames[0].last="末章";s.settled=100;assert.equal(core.decision(s,4200).message,"末章");
});

test("ignore hidden frame descendants and errored auxiliary frames",()=>{
 const frames=[{frameId:0,url},{frameId:1,parentFrameId:0,url:url+"/hidden"},{frameId:2,parentFrameId:1,url},{frameId:3,parentFrameId:0,url,errorOccurred:true},{frameId:4,parentFrameId:0,url}];
 assert.deepEqual(core.activeFrames(frames,{0:{hiddenFrames:[url+"/hidden"]}}).map(f=>f.frameId),[0,4]);
});
test("nested video frame must connect",()=>{
 const s=ready();s.frames[1].required=["https://course.chaoxing.com/missing"];
 s.settled=100;assert.match(core.decision(s,4200).message,/框架加载/);
});
