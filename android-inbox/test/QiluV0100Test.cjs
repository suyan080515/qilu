const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const assets='../../outputs/事项收件箱-离线识别/';
const academic=require(assets+'academic');
const schedule=require(assets+'schedule');
const X=require(assets+'xlsx.full.min');
const capture=fs.readFileSync(require.resolve(assets+'academic-capture.js'),'utf8');
const {parseEamsTaskActivities:parse,starts,ends}=vm.runInNewContext(capture+'()',{module:{}});
const header=['节次',...'一二三四五六日'.split('').map(day=>'星期'+day)];
const cell=(weeks='1-16',room='甲馆',name='示例')=>name+'(CLASS01) (教师)\n('+weeks+','+room+')';
const result=(...rows)=>academic.readHunnuCourses([[header,...rows]]);
const block=(bits,units,day=0)=>'new TaskActivity("","",1,"示例(ABC01)",2,"甲馆,乙馆","'+bits+'",null);'+
  units.map(unit=>'index = '+day+' * unitCount + '+unit+'; table[index].push(activity);').join('');
function matrix(){
  const rows=[header,...Array.from({length:13},(_,i)=>[i+1,...Array(7).fill('')])];
  for(let i=0;i<29;i++)rows[1+Math.floor(i/7)][1+i%7]=cell('1-16',i?'甲馆':'','示例课程'+(i+1));
  rows[9][3]=cell();rows[11][3]=cell('13-16');
  return {rows,merges:[{s:{r:9,c:3},e:{r:10,c:3}},{s:{r:11,c:3},e:{r:13,c:3}}]};
}
test('31 anonymous intervals preserve merged rows and both Wednesday blocks',()=>{
  const data=academic.readHunnuCourses([matrix()]);
  assert.equal(data.courses.length,31);
  assert.equal(data.source,'hunnu-eams');
  assert.ok(data.fullWeeks&&data.rawCourses.length===31);
  assert.deepEqual(data.courses.filter(c=>c.name==='示例').map(c=>[c.start,c.end,c.fromWeek,c.toWeek]),
    [['16:30','18:10',1,16],['19:00','21:35',13,16]]);
});
test('13 units stay aligned in both readers',()=>{
  assert.equal(starts.length,13);
  assert.equal(starts[6]+'-'+ends[6],'14:30-15:15');
  for(let i=0;i<13;i++){
    const row=result(['第'+(i+1)+'节',cell()]).courses[0];
    assert.equal(row.start,starts[i]);assert.equal(row.end,ends[i]);
  }
});
test('Chinese ordinal and full width delimiters',()=>{
  assert.equal(result(['第一节','示例（ABCDE）\n（1-16，甲馆）']).courses[0].start,'08:00');
});
test('6 to 7 join across a short break',()=>assert.equal(result([6,cell()],[7,cell()]).courses[0].end,'15:15'));
test('10 to 11 stay separate',()=>assert.equal(result([10,cell()],[11,cell()]).courses.length,2));
test('4 to 5 stay separate',()=>assert.equal(result([4,cell()],[5,cell()]).courses.length,2));
test('spaces split weeks but commas preserve multiple classrooms',()=>{
  const data=result([1,cell('9-13 15-16','甲馆,乙馆（实验室）')]);
  assert.deepEqual(data.rawCourses[0].weeks,[9,10,11,12,13,15,16]);
  assert.equal(data.courses[1].location,'甲馆,乙馆（实验室）');
});
test('odd and even courses stacked in one cell',()=>{
  const data=result([1,cell('1-4单周')+'\n'+cell('1-4双周','乙馆','示例二')]);
  assert.deepEqual(data.rawCourses.map(c=>c.weeks),[[1,3],[2,4]]);
});
test('TaskActivity Sunday and single week',()=>{
  const [row]=parse(block('0001',[6],6));
  assert.equal(row.weekday,7);assert.equal(row.name,'示例');assert.equal(row.location,'甲馆,乙馆');
  assert.deepEqual([...row.weeks],[3]);
});
test('TaskActivity consecutive weeks and units',()=>{
  const [row]=parse(block('01111',[5,6,7,7]));
  assert.deepEqual([...row.weeks],[1,2,3,4]);assert.equal(row.start,'13:30');assert.equal(row.end,'16:10');
});
test('TaskActivity gaps and zero-based vector',()=>assert.deepEqual([...parse(block('10101',[0]))[0].weeks],[1,3,5]));
test('TaskActivity meal breaks and invalid indexes',()=>{
  assert.equal(parse(block('011',[3,4,9,10,13])).length,4);
  assert.equal(parse(block('010',[0],7)).length,0);
});
test('script and grid choose fuller coverage without duplication',()=>{
  const grid=[header,[1,cell('1')]];
  const script=[['课程名称','星期','时间段','周次','教室'],['示例','周一','08:00-08:45','1,3,4','甲馆']];
  const data=academic.readCourses([grid,script],schedule,{source:'hunnu-eams',weekStart:'2026-09-07'});
  assert.equal(data.courses.length,2);assert.equal(data.weekStart,'2026-09-07');assert.equal(data.rawCourses.length,1);
});
test('native workbook bridge decodes SheetJS workbook and opens review',async()=>{
  const {rows,merges}=matrix();
  const book=X.utils.book_new(),sheet=X.utils.aoa_to_sheet(rows);
  sheet['!merges']=merges;X.utils.book_append_sheet(book,sheet,'测试');
  const workbookBase64=X.write(book,{type:'base64',bookType:'xlsx'});
  const html=fs.readFileSync(require.resolve('../../outputs/事项收件箱-交互原型.html'),'utf8');
  const window={XLSX:X},document={currentScript:{src:'file:///app/intake-files.js'},createElement:()=>({}),head:{append:e=>e.onload()}};
  vm.runInNewContext(fs.readFileSync(require.resolve(assets+'intake-files.js'),'utf8'),{window,document,URL});
  let reviewed;
  vm.runInNewContext(html.slice(html.indexOf('window.__nativeAcademicRows='),html.indexOf('window.__nativeOpenToday=')),
    {window,File,atob,IntakeFiles:window.IntakeFiles,InboxAcademic:academic,notify:assert.fail,showPage:()=>{},scheduleView:{openReview:data=>reviewed=data}});
  await window.__nativeAcademicRows('courses',JSON.stringify({source:'eams-download',filename:'课表.xlsx',workbookBase64}));
  assert.equal(reviewed.courses.length,31);assert.ok(reviewed.excel);
});

test('desktop title without code and immediately following week pair',()=>{
  assert.equal(result([7,'实验课程\n(1-8,西馆)']).courses[0].name,'实验课程');
});
test('empty EAMS layout and unrelated origin cannot deliver a semester',()=>{
  const document={querySelectorAll:()=>[],body:{innerText:'第一周起始日期 2026-02-31'}};
  for(const host of ['jwglnew.hunnu.edu.cn','outside.invalid']){
    const reading=JSON.parse(vm.runInNewContext(capture+'("courses","read")',{document,location:new URL('https://'+host+'/eams/courseTableForStd.action')}));
    assert.deepEqual(reading.tables,[]);
    assert.ok(!reading.fullWeeks);
  }
});
test('collapsed review saves only checked rows and sends the edited draft to consolidation',async()=>{
  const listeners={},dialog={open:true,setAttribute(){},addEventListener:(name,fn)=>listeners[name]=fn,close(){this.open=false;},replaceChildren(){}};
  const document={createElement:()=>dialog,body:{append(){}}};
  const context={document,InboxSchool:require(assets+'school-tools')};
  vm.runInNewContext(fs.readFileSync(require.resolve(assets+'schedule.js'),'utf8'),context);
  const items=[true,false].map((checked,i)=>{
    const values={name:'测试'+i,weekday:'2',start:'10:00',end:'10:45',fromWeek:'1',toWeek:'2',location:''};
    const fields=Object.entries(values).map(([name,value])=>({name,value}));
    const summary={},box={checked,setAttribute(){},closest:()=>row};
    const row={querySelectorAll:()=>fields,querySelector:key=>key==='[data-include]'?box:key==='.review-summary'?summary:
      fields.find(f=>key==='[name="'+f.name+'"]'),fields,summary,box};
    return row;
  });
  const submit={},status={classList:{remove(){},add(){}},scrollIntoView(){}},overview={};
  const form={elements:{weekStart:{value:''}},dataset:{scheduleForm:'review',captureSource:'official'},
    querySelectorAll:key=>key==='.schedule-import-row'?items:key==='[data-include]:checked'?[items[0].box]:[],
    querySelector:key=>key==='[type=submit]'?submit:key==='.review-overview strong'?overview:status};
  let saved,payload;
  context.InboxSchedule.mount({panel:{addEventListener(){}},getData:()=>({courses:[],weekStart:''}),saveData:value=>saved=value,
    clockDay:()=> '2026-09-07',notify(){},cloudAvailable:()=>true,consolidateCloud:async value=>{payload=value;return {};}});
  items[0].fields[0].value='编辑后';
  listeners.change({target:{form,closest:()=>items[0],matches:()=>false}});
  assert.match(items[0].summary.innerHTML,/编辑后/);
  assert.match(submit.textContent,/1 条/);
  dialog.querySelector=()=>null;
  listeners.click({target:{closest:()=>({form,dataset:{scheduleAction:'consolidate'}})}});
  await Promise.resolve();
  assert.equal(payload.rawCourses.length,1);
  assert.equal(payload.rawCourses[0].name,'编辑后');
  await listeners.submit({target:form,preventDefault(){}});
  assert.equal(saved.courses.length,1);
  assert.equal(saved.courses[0].name,'编辑后');
});
