const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const assets='../../outputs/事项收件箱-离线识别/';
const academic=require(assets+'academic');
const schedule=require(assets+'schedule');
const core=require(assets+'assistant-core');
const capture=readFileSync(require.resolve(assets+'academic-capture.js'),'utf8');
const read=rows=>academic.readCourses([[['课程名称','星期','时间段','周次','教室'],...rows]],schedule,{source:'official'});
const course=(name,weekday=1,weeks=[1,2])=>({name,weekday,start:'08:00',end:'08:45',weeks,location:'四教301'});
const output=({weeks,...row})=>({...row,fromWeek:weeks[0],toWeek:weeks.at(-1)});

test('MD5 matches Node for empty, Unicode and multi-block messages',()=>{
  const {md5}=vm.runInNewContext(capture+'()', {module:{},TextEncoder});
  for(const input of ['', 'abc','栖麓｜课表😀','x'.repeat(200)])
    assert.equal(md5(input),createHash('md5').update(input).digest('hex'));
});
test('official signing sorts fields and uppercases the digest',()=>{
  const {signQuery}=vm.runInNewContext(capture+'()', {module:{},TextEncoder,URLSearchParams});
  const query=new URLSearchParams(signQuery({token:'fake',semester_id:'s1',end_date:'2026-12-01',biz_type_id:'v1',start_date:'2026-09-07'},'fixture-secret',123456,93));
  assert.equal(query.get('sign'),createHash('md5').update('fixture-secret|v1|2026-12-01|s1|2026-09-07|fake|123456|93').digest('hex').toUpperCase());
  assert.deepEqual([...query.keys()],[...query.keys()].sort());
});
test('same day consecutive periods merge and inherit classroom',()=>{
  const name='计算机组成与体系结构';
  const {courses}=read([[name,'周一','08:00-08:45','10,11',''],[name,'周一','08:55-11:40','4-11','四教302']]);
  assert.deepEqual(courses.map(({start,end,fromWeek,toWeek,location})=>[start,end,fromWeek,toWeek,location]),
    [['08:00','11:40',10,11,'四教302'],['08:55','11:40',4,9,'四教302']]);
});
test('room backfill preserves disjoint weeks and explicit room changes',()=>{
  const {courses}=read([['计算机视觉','周三','08:00-08:45','1',''],['计算机视觉','周三','08:00-08:45','4-12','桃花坪四教桃花坪四教301']]);
  assert.deepEqual(courses.map(({fromWeek,toWeek,location})=>[fromWeek,toWeek,location]),[[1,1,'桃花坪四教301'],[4,12,'桃花坪四教301']]);
  const changed=read([['视觉','周三','08:00-08:45','1',''],['视觉','周三','08:00-08:45','2','301'],['视觉','周三','08:00-08:45','3','302']]);
  assert.deepEqual(changed.courses.map(row=>row.location),['','301','302']);
});
test('600 distinct official records retain all input rows',()=>{
  const rows=Array.from({length:600},(_,i)=>['课程'+i,'周一','08:00-08:45','1','四教']);
  assert.equal(read(rows).courses.length,600);
});
test('cloud payload omits arbitrary fields and redacts credentials in supported strings',async()=>{
  const fakeId='2026'+'0'.repeat(8);
  const row={...course('离散数学'),location:'四教301 学号:'+fakeId+' token=hidden-token',token:'secret-token',studentName:'private-name'};
  await core.consolidateSchedule({weekStart:'2026-09-07',reference:'2026-11-01',note:'password=private-note',rawCourses:[row]},async(system,input)=>{
    const parsed=JSON.parse(input);
    assert.deepEqual(Object.keys(parsed).sort(),['rawCourses','weekStart']);
    assert.deepEqual(Object.keys(parsed.rawCourses[0]).sort(),['end','location','name','start','weekday','weeks']);
    assert.doesNotMatch(input,new RegExp(fakeId+'|hidden-token|secret-token|private-name|private-note'));
    return {courses:[output(parsed.rawCourses[0])]};
  });
});
test('cloud output sorts and keeps the trusted semester start',async()=>{
  const rows=[course('周三课程',3),course('周一课程')];
  const value=await core.consolidateSchedule({weekStart:'2026-09-07',rawCourses:rows},async(_,input)=>({weekStart:'2030-01-01',courses:JSON.parse(input).rawCourses.map(output)}));
  assert.equal(value.weekStart,'2026-09-07');
  assert.deepEqual(value.courses.map(row=>row.name),['周一课程','周三课程']);
});
test('empty or fabricated nonempty cloud output rejects so the local schedule stays usable',async()=>{
  const rows=[course('离散数学',1,[1,3])];
  for(const courses of [[],[output(course('虚构课'))],[output(course('离散数学',1,[1,2,3]))]]) {
    await assert.rejects(core.consolidateSchedule({rawCourses:rows},async()=>({courses})));
  }
});


function calendarFixture(endIsToday) {
  const location=new URL('https://jfsd.hunnu.edu.cn/wx/dates');
  const counters={opened:0,dismissed:0,queries:0,touches:0};
  let now=Date.parse('2026-12-11T04:00:00Z'),popupOpen=false;
  class FixtureDate extends Date {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  }
  class Element {
    constructor(tagName,innerText='',attributes={}){
      Object.assign(this,{tagName,innerText,attributes,children:[],childElementCount:0});
    }
    getClientRects(){return this===box||box.contains(this)?popupOpen?[{}]:[]:[{}];}
    getBoundingClientRect(){return {left:0,top:0,width:20,height:20};}
    closest(selector){
      return ['BUTTON','TD'].includes(this.tagName)&&/button|td/i.test(selector)?this:null;
    }
    hasAttribute(key){return Object.hasOwn(this.attributes,key);}
    getAttribute(key){return this.attributes[key]??null;}
    matches(selector){return this===mask&&selector.includes('.calendar-mask');}
    contains(other){return this===other||this.children.includes(other);}
    click(){this.onClick?.();}
    dispatchEvent(event){this.onEvent?.(event);}
    add(children){this.children=children;this.childElementCount=children.length;for(const child of children)child.parentElement=this;}
    querySelectorAll(){return this.children;}
  }
  class FixtureInput extends Element {
    constructor(name,value){
      super('INPUT');
      Object.assign(this,{name,value,placeholder:'',type:'text',readOnly:true});
    }
    get value(){return this.raw;}
    set value(value){this.raw=value;}
  }
  const body=new Element('MAIN','查询用量');
  const start=new FixtureInput('start','2026-12-01');
  const end=new FixtureInput('end',endIsToday?'2026-12-11':'2026-12-10');
  const query=new Element('BUTTON','查询');
  query.onClick=()=>{counters.queries++;assert.equal(end.value,'2026-12-11');};
  const payment=new Element('BUTTON','立即缴费');
  payment.onClick=()=>counters.touches++;
  const box=new Element('DIV'),mask=new Element('DIV');
  mask.onClick=()=>counters.dismissed++;
  const year=new Element('SPAN','2026'),month=new Element('SPAN','十二月');
  const days=Array.from({length:31},(_,i)=>new Element('TD',String(i+1),{class:i===10?'today':i>10?'disabled':''}));
  days[10].onClick=()=>{end.value='2026-12-11';};
  box.add([year,month,...days]);
  box.parentElement=body;
  end.onClick=()=>{counters.opened++;popupOpen=true;};
  class FixtureEvent {
    constructor(type){this.type=type;}
  }
  const document={body,activeElement:null,dispatchEvent(){},
    querySelectorAll(selector){
      if(selector.startsWith('input:not'))return [start,end];
      if(selector.startsWith('.picker-mask'))return [mask];
      if(selector.startsWith('a,button'))return [query,payment];
      if(selector.startsWith('button,a'))return [query,payment,...box.children];
      return [];
    }};
  const context=vm.createContext({window:{},document,location,Intl,Date:FixtureDate,URL,
    XMLHttpRequest:class{send(){}},HTMLInputElement:FixtureInput,Event:FixtureEvent,KeyboardEvent:FixtureEvent,MouseEvent:FixtureEvent,
    getComputedStyle:node=>({visibility:'visible',color:node===days[10]?'rgb(160, 160, 160)':'rgb(33, 41, 35)'})});
  return {counters,read:()=>JSON.parse(vm.runInContext(capture+'("electricity","auto",{days:11,hasBalance:true})',context)),
    advance:ms=>now+=ms,get open(){return popupOpen;}};
}

test('matching readonly end date submits without opening the calendar',()=>{
  const fixture=calendarFixture(true);
  assert.equal(fixture.read().phase,'querying');
  assert.deepEqual(fixture.counters,{opened:0,dismissed:0,queries:1,touches:0});
});
test('sticky today picker attempts dismissal once then submits across the overlay',()=>{
  const fixture=calendarFixture(false);
  assert.equal(fixture.read().phase,'usage');
  assert.equal(fixture.open,true);
  fixture.advance(300);
  assert.equal(fixture.read().phase,'usage');
  fixture.advance(151);
  assert.equal(fixture.read().phase,'querying');
  assert.deepEqual(fixture.counters,{opened:1,dismissed:1,queries:1,touches:0});
});
