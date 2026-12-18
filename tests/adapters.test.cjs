const {test}=require("node:test"),assert=require("node:assert/strict");
require("../extension/adapters.js");
const a=globalThis.StudyAdapter;
test("matches true and false labels in either order",()=>{
 for(const pair of [["对","错"],["✔","✘"],["✓","✗"]]){
  for(const i of [0,1]){
   const options=pair.map((x,k)=>({innerText:(k?"B. ":"A. ")+pair[k^i]}));
   const type=a.typeOf("",options,[]);
   assert.equal(type,"判断题");
   assert.deepEqual(a.indexes({type,options},{answer:"正确"}),[i]);
   assert.deepEqual(a.indexes({type,options},{answer:"错误"}),[1-i]);
   assert.deepEqual(a.indexes({type,options},{answer:""}),[]);
  }
 }
});
test("explicit short answer overrides embedded heading",()=>{
 assert.equal(a.typeOf("40. (简答题) 正文【填空题】",[],[{}]),"简答题");
 assert.equal(a.typeOf("40. 正文【填空题】",[],[{}]),"简答题");
 assert.equal(a.normalizeText("a  b\r\nc "),"a b\nc");
});
test("multiple letters",()=>assert.deepEqual(a.indexes({type:"多选题"},{answer:"AC"}),[0,2]));
