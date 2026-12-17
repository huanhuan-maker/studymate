const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(type,labels){
 const options=labels.map(innerText=>({innerText,clicked:0,querySelector:()=>null,click(){this.clicked++}}));
 const q={type,options:labels,row:{querySelectorAll:()=>options}};
 const context={magpieQuestionContext:{applyDraft:()=>false}};context.globalThis=context;
 vm.runInNewContext(fs.readFileSync('extension/fill.js','utf8'),context);
 return {options,q,fill:context.studyFill};
}
test('正确 maps to 对 regardless of option order',()=>{
 const {q,options,fill}=fixture('判断题',['A. 错','B. 对']);
 assert.equal(fill(q,{option:'正确'}),true);
 assert.equal(options[0].clicked,0);assert.equal(options[1].clicked,1);
});
test('missing answer does not click a random option',()=>{
 const {q,options,fill}=fixture('判断题',['A. 对','B. 错']);
 assert.equal(fill(q,{answer:''}),false);assert.equal(options[0].clicked,0);
});
test('multiple-choice letters fill all requested options',()=>{
 const {q,options,fill}=fixture('多选题',['A. one','B. two','C. three']);
 assert.equal(fill(q,{option:'AC'}),true);assert.equal(options[0].clicked,1);assert.equal(options[1].clicked,0);assert.equal(options[2].clicked,1);
});
