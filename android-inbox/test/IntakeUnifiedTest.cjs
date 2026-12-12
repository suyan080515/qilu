const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const root=path.resolve(__dirname,'../../outputs');
const html=fs.readFileSync(path.join(root,'事项收件箱-交互原型.html'),'utf8').replace(/\r\n/g,'\n');
function fn(name,next) {return html.slice(html.indexOf('  '+name),html.indexOf('  '+next,html.indexOf('  '+name)));}
function setup(overrides={}) {
  const context={window:{},URL:{revokeObjectURL(){},createObjectURL(){return 'blob:preview';}},
    intake:{text:'',file:null,reference:'2026-12-09',phase:'input',imageUrl:''},
    state:{groups:[]},cloudEnabled:false,cloudPreferred:false,android:false,
    clockDay:()=> '2026-12-09',drawIntake(){},displayProgress(){},showPage(){},id:()=> 'test-id',...overrides};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root,'事项收件箱-离线识别/intake-parser.js'),'utf8'),context);
  context.IntakeParser=context.window.IntakeParser;
  context.IntakeFiles={
    tableCandidates:async()=>[{title:'表格事项',date:'2026-12-10',time:'09:00'}],
    wordContent:async()=>({blocks:[],text:'明天9点提交报告'}),
    wordCandidates:()=>[{title:'Word事项',date:'2026-12-10',time:'09:00'}],
    imageText:async()=> '明天9点参加会议',
    tableRows:async()=>[{name:'sheet',rows:[['事项','时间'],['表格事项','明天9点']]}]
  };
  context.window.IntakeFiles=context.IntakeFiles;
  vm.runInContext(fn('function intakeFileMode(','function drawIntake(')+
    fn('async function extract(','function updateReview(')+
    fn('function shareToIntake(','async function routeSharedFile('),context);
  return context;
}
const file=(name,type='',size=100)=>({name,type,size,text:async()=> '明天9点提交报告'});
test('file classification covers every supported extension and MIME fallback',()=>{
  const c=setup();
  for(const [name,type,mode] of [['a.PNG','','image'],['a.xls','','table'],['a.XLSX','','table'],['a.csv','','table'],['a.tsv','','table'],['a.DOCX','','word'],['a.doc','','word'],['a.txt','','text-file'],['upload','image/jpeg','image'],['upload','application/vnd.ms-excel','table'],['upload','text/plain','text-file']])
    assert.equal(c.intakeFileMode(file(name,type)),mode,name);
  assert.equal(c.intakeFileMode(file('a.exe','application/octet-stream')),null);
});
test('text-only and TXT-only use the existing date and location parser',async()=>{
  for(const source of ['paste','txt']) {
    const c=setup();
    if(source==='paste') c.intake.text='明天9点在实验楼203开会';else c.intake.file=file('notice.txt');
    await c.extract();
    assert.equal(c.intake.phase,'review');assert.equal(c.intake.items.length,1);
    assert.equal(c.intake.items[0].time,'09:00');assert.equal(c.intake.busy,false);
  }
});
test('table, Word, TXT and image candidates merge with pasted messages',async()=>{
  for(const name of ['tasks.xls','tasks.docx','tasks.txt','tasks.png']) {
    const c=setup();c.intake.file=file(name);c.intake.text='明天17点提交总结';
    await c.extract();assert.equal(c.intake.phase,'review',name);assert.equal(c.intake.items.length,2,name);
    assert.equal(c.intake.items[1].time,'17:00');
  }
});
test('pasted CSV remains structured and retains its room column',async()=>{
  const c=setup();c.intake.text='事项,时间,地点\n汇报,明天15:00,实验楼203';
  await c.extract();assert.equal(c.intake.items[0].location,'实验楼203');
});
test('cloud receives the file and pasted text as separate supported payloads',async()=>{
  const calls=[];
  const c=setup({cloudEnabled:true,cloudPreferred:true,callAssistant:async(_,payload)=>{
    calls.push(payload);return {items:[{title:'联网事项',date:'2026-12-10',time:'09:00'}]};
  }});
  c.intake.file=file('tasks.csv');c.intake.text='明天17点提交总结';
  await c.extract();assert.deepEqual(calls.map(p=>p.mode),['table','text']);assert.equal(c.intake.items.length,2);
});
test('Android Word still uses the native completion and merges pasted text',async()=>{
  const c=setup({android:true,cloudEnabled:true,cloudPreferred:true,cloudWordUpload:true,wordCompletion:async()=>()=>{},
    InboxAssistant:{extract:async()=>({items:[{title:'Word事项',date:'2026-12-10',time:'09:00'}]})},
    callAssistant:async()=>({items:[{title:'文字事项',date:'2026-12-10',time:'17:00'}]})});
  c.intake.file=file('tasks.doc');c.intake.text='明天17点提交总结';
  await c.extract();assert.equal(c.intake.items.length,2);
});
test('OCR without dated candidates fills the textarea and keeps existing notes',async()=>{
  const c=setup();c.IntakeFiles.imageText=async()=> '需要完成实验报告';
  c.intake.file=file('a.png');c.intake.text='请补充日期';
  await c.extract();assert.match(c.intake.text,/需要完成实验报告\n请补充日期/);
  assert.equal(c.intake.file,null);assert.match(c.intake.error,/补充日期/);
});
test('size limits and invalid input reject before parsing without losing either source',async()=>{
  for(const [name,size] of [['a.docx',12*1024*1024+1],['a.xls',18*1024*1024+1]]) {
    const c=setup();c.intake.file=file(name,'',size);c.intake.text='明天17点提交总结';
    await c.extract();assert.match(c.intake.error,/文件超过/);assert.ok(c.intake.file);assert.ok(c.intake.text);
  }
  const c=setup();await c.extract();assert.match(c.intake.error,/请选择文件/);
});
test('read failure retains the file and supplementary text for retry',async()=>{
  const c=setup();c.IntakeFiles.wordContent=async()=>{throw new Error('文档读取失败');};
  c.intake.file=file('a.docx');c.intake.text='明天17点提交总结';
  await c.extract();assert.equal(c.intake.phase,'input');assert.ok(c.intake.file);assert.ok(c.intake.text);assert.equal(c.intake.busy,false);
});
test('share entry resets stale review state and prepares an image preview',()=>{
  const c=setup();c.intake.phase='review';c.intake.items=[{}];
  c.shareToIntake(file('a.png'),'image','明天17点提交总结');
  assert.equal(c.intake.phase,'input');assert.equal(c.intake.items.length,0);assert.equal(c.intake.imageUrl,'blob:preview');assert.ok(c.intake.text);
});
function navigationSetup() {
  const c=setup();
  const controls=new Map();
  const control=key=>{if(!controls.has(key))controls.set(key,{hidden:false,attrs:{},setAttribute(k,v){this.attrs[k]=v;}});return controls.get(key);};
  Object.assign(c,{currentPage:'workspace',lastTaskPage:'workspace',minePanel:{},InboxLife:{labels:{schedule:'课程表',rooms:'空闲教室'}},lifeView:{render(){},close:()=>false},
    workspace:{},intakePanel:{},studyPanel:{},studyView:{render(){},close:()=>false},schedulePanel:{},academicPanel:{},examPanel:{},roomsPanel:{},libraryPanel:{},ledgerPanel:{},
    schoolPanel:{querySelector:control},document:{body:{dataset:{}},querySelector:control,getElementById:control},
    restorePetPosition(){},draw(){},scheduleView:{render(){},closeDialog:()=>false},ledgerView:{render(){},closeDialog:()=>false},
    day:{format:()=>'12月10日'},campusView:{render(){},close:()=>false},academicView:{render(){}},examView:{render(){},close:()=>false},backupView:{close:()=>false},
    confirmDialog:{open:false},assistantDialog:{open:false},dialog:{open:false},shareDialog:{open:false},android:{exitUi(){}},
  });
  c.window.scrollTo=()=>{};
  vm.runInContext(fn('function showPage(','function shareToIntake('),c);
  const start=html.indexOf('    window.__nativeBackInbox=');
  vm.runInContext(html.slice(start,html.indexOf('    window.__nativeInboxShare=',start)),c);
  return {c,control};
}
test('intake is under the four-item main navigation and remains selected when restored',()=>{
  const {c,control}=navigationSetup();
  assert.equal((html.match(/<nav class="navigation"[\s\S]*?<\/nav>/)||[''])[0].match(/<button/g).length,4);
  c.showPage('intake');assert.equal(c.lastTaskPage,'intake');
  assert.equal(control('[data-action=show-tasks]').attrs['aria-pressed'],'true');
  assert.equal(control('[data-action=show-intake]').attrs['aria-pressed'],'true');
  assert.equal(control('[data-action=show-workspace]').attrs['aria-pressed'],'false');
  c.intake.phase='review';c.intake.items=[{title:'未保存'}];
  c.showPage('ledger');assert.equal(control('task-nav').hidden,true);
  c.showPage(c.lastTaskPage);assert.equal(c.currentPage,'intake');assert.equal(c.intake.phase,'review');assert.equal(c.intake.items[0].title,'未保存');
});
test('native back leaves review first, then returns to the task list without deleting input',()=>{
  const {c,control}=navigationSetup();c.intake.text='明天9点开会';c.showPage('intake');c.intake.phase='review';
  c.window.__nativeBackInbox();assert.equal(c.intake.phase,'input');assert.equal(c.currentPage,'intake');
  c.window.__nativeBackInbox();assert.equal(c.currentPage,'workspace');assert.equal(c.lastTaskPage,'workspace');assert.ok(c.intake.text);
  assert.equal(control('[data-action=show-tasks]').attrs['aria-pressed'],'true');
});
test('assistant draft appends text and keeps a selected file for joint recognition',()=>{
  const c=setup();c.intake.file=file('通知.txt');c.intake.text='已有补充';
  Object.assign(c,{action:'assistant-draft',assistant:{pending:{action:'draft',draftText:'明天9点开会'}},assistantDialog:{close(){}}});
  const start=html.indexOf("    if(action==='assistant-draft'");
  vm.runInContext('(function(){'+html.slice(start,html.indexOf('\n  });\n  dialog.addEventListener',start))+'})()',c);
  assert.equal(c.intake.file.name,'通知.txt');assert.equal(c.intake.text,'已有补充\n明天9点开会');assert.equal(c.assistant.pending,null);
});
test('sharing an unsupported PDF renders a safe badge, clear error and disabled extraction',()=>{
  const c=setup();c.shareToIntake(file('通知.pdf','application/pdf'),'document');
  assert.match(c.intake.error,/请选择截图、Excel/);
  Object.assign(c,{currentPage:'intake',restorePetPosition(){},apiHere:false,encoded:String,attr:String,
    document:{body:{dataset:{}}},intakePanel:{innerHTML:''}});
  vm.runInContext(fn('function drawIntake(','function options('),c);c.drawIntake();
  assert.match(c.intakePanel.innerHTML,/file-badge">文件</);
  assert.doesNotMatch(c.intakePanel.innerHTML,/undefined/);
  assert.match(c.intakePanel.innerHTML,/data-action="extract" disabled/);
});
test('undated image OCR keeps successfully parsed supplementary text in review',async()=>{
  const c=setup();c.IntakeFiles.imageText=async()=> '需要完成实验报告';
  c.intake.file=file('截图.png','image/png');c.intake.text='明天17点提交总结';
  await c.extract();assert.equal(c.intake.phase,'review');assert.equal(c.intake.items.length,1);
  assert.equal(c.intake.items[0].time,'17:00');assert.equal(c.intake.items[0].title,'提交总结');
});
