const {test}=require("node:test"),assert=require("node:assert/strict");
require("../extension/context-chat/questions.js");
const q=globalThis.magpieQuestionContext;
test("number list, ranges and typo suggestion only",()=>{
 assert.deepEqual(q.parseReference("重答第41、42题").numbers,[41,42]);
 assert.deepEqual(q.parseReference("重新回答41到43题").numbers,[41,42,43]);
 assert.equal(q.suggestNumber(411,new Set([41,42])),41);
 assert.deepEqual(q.parseReference("重答411题").numbers,[411]);
});
