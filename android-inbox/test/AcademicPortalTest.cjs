const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');

const source=fs.readFileSync('android-inbox/src/cn/suyan/inbox/AcademicPortal.java','utf8').replace(/\r\n/g,'\n');
function program(name,mode) {
  const constant=source.split('String '+name+' =')[1].split(/\n\n\s*(?:private|@Override)/)[0];
  return [...constant.matchAll(/"(?:[^"\\]|\\.)*"/g)].map(match=>JSON.parse(match[0]))
    .join('').replace('%s',JSON.stringify(mode));
}

test('the logged-in homepage yields guidance when there is no matching score table',()=>{
  const mock={body:{innerText:'您好，学生同学\n主题设置\n退出'},querySelector:()=>null,querySelectorAll:()=>[]};
  const answer=JSON.parse(vm.runInNewContext(program('READ_VISIBLE_TABLES','grades'),{document:mock}));
  assert.deepEqual(answer,{tables:[],gpa:'',state:'signed-in'});
});

test('a visible grade table retains the official GPA and matching rows',()=>{
  const visible=()=>[{}];
  const rows=[['课程名称','总评成绩','绩点'],['数理示例','92','3.8']]
    .map(cells=>({getClientRects:visible,cells:cells.map(innerText=>({innerText,getClientRects:visible,colSpan:1,rowSpan:1}))}));
  const mock={body:{innerText:'平均绩点：3.82'},querySelector:()=>null,
    querySelectorAll:selector=>selector==='table'?[{rows,getClientRects:visible,querySelector:()=>null}]:[]};
  const answer=JSON.parse(vm.runInNewContext(program('READ_VISIBLE_TABLES','grades'),{document:mock}));
  assert.deepEqual(answer.tables[0],[['课程名称','总评成绩','绩点'],['数理示例','92','3.8']]);
  assert.equal(answer.gpa,'3.82');
});

test('mobile academic navigation uses explicit school HTTPS routes',()=>{
  assert.doesNotMatch(source,/FIND_ACADEMIC_PAGE|roomsMenuOpened/);
  assert.match(source,/browser\.loadUrl\("https:\/\/"\+DATA_HOST\+"\/app-web\/#\/"\+path\)/);
  assert.match(source,/"new-student-exam-grade"/);
  assert.match(source,/"new-course-table"/);
});

test('a percent expression is passed to JavaScript as written instead of formatted as Java',()=>{
  assert.match(program('READ_VISIBLE_TABLES','grades'),/\[\\d\.%\]/);
  assert.match(source,/evaluateJavascript\(READ_VISIBLE_TABLES\.replace\("%s",/);
});
