const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const assets='../../outputs/事项收件箱-离线识别/';
const capture=fs.readFileSync(require.resolve(assets+'academic-capture.js'),'utf8');
const academic=require(assets+'academic');
const schedule=require(assets+'schedule');
const core=require(assets+'assistant-core');
const skills=require(assets+'assistant-skills');

test('identity, capabilities and greetings are answered locally',()=>{
  for(const message of ['你是谁？','你能干什么呀？','你好！','哈喽，','在吗？','可以介绍一下自己吗','怎么用','你有什么功能']){
    const result=skills.interpret(message,{});
    assert.equal(result.action,'reply');
    assert.match(result.reply,/夙烟.*课.*待办.*学习进度.*快递.*电费.*空教室.*U净.*成绩.*花了多少.*确认/);
  }
});

test('cloud replies read all supported fields and give useful guidance when empty',async()=>{
  const now=new Date('2026-12-11T06:00:00Z');
  for(const field of ['reply','message','text','answer']){
    const result=await core.assistant({message:'讲个小故事'},async system=>{
      assert.match(system,/非空的字符串/);
      return {reply:'  ',[field]:'小故事'};
    },now);
    assert.equal(result.reply,'小故事');
  }
  const empty=await core.assistant({message:'讲个小故事'},async()=>({reply:''}),now);
  assert.match(empty.reply,/换个问法/);
  assert.doesNotMatch(empty.reply,/哪条事项/);
});

test('same-origin app-ws decodes URL-safe envelope and accumulates precise weeks',()=>{
  class Xhr {
    constructor(url,response){this.responseURL=url;this.response=response;this.responseType='json';this.status=200;}
    addEventListener(_,handle){this.complete=handle;}
    send(){this.complete();}
  }
  const home='https://jwglnew.hunnu.edu.cn';
  const sandbox=vm.createContext({window:{},document:{querySelectorAll:()=>[]},
    location:new URL(home+'/app-web/#/new-course-table'),URL,TextDecoder,atob,XMLHttpRequest:Xhr});
  vm.runInContext(capture+'("courses","observe")',sandbox);
  const row={courseName:'完整课程',weekday:1,startTime:'08:00',endTime:'08:45',rooms:['至善楼103']};
  const weeks=Array.from({length:16},(_,i)=>i+1);
  const encoded=Buffer.from(JSON.stringify({data:{records:[{...row,weeks:weeks.join(',')},
    {...row,courseName:'数组课程',weeks},{...row,courseName:'区间课程',weeks:'1-16'},
    {...row,courseName:'单双周课程',weeks:'1,3,5,7,9,11,13,15'},{...row,courseName:'累加课',weeks:13}]},
    badge:'😍',term:{startDate:'2026-09-07',endDate:'2027-01-25',weeks:20,cur_semester_id:'demo'} })).toString('base64url');
  assert.match(encoded,/[-_]/);
  new Xhr(home+'/app-ws/course-info',{business_data:encoded.slice(0,10)+'\n '+encoded.slice(10)}).send();
  new Xhr(home+'/app-ws/courses-next',{business_data:JSON.stringify({lessonList:[{...row,courseName:'累加课',weekIndexes:[14,15]}]})}).send();
  new Xhr('https://other.invalid/app-ws/rows',[{...row,courseName:'外站'}]).send();
  const payload=JSON.parse(vm.runInContext(capture+'("courses","read",{accumulate:true})',sandbox));
  assert.equal(payload.source,'official');
  assert.equal(payload.fullWeeks,true);
  assert.equal(payload.weekStart,'2026-09-07');
  assert.equal(payload.termEnd,'2027-01-25');
  assert.equal(payload.semesterId,'demo');
  assert.equal(payload.termWeeks,20);
  const {courses}=academic.readCourses(payload.tables,schedule,payload);
  for(const name of ['完整课程','数组课程','区间课程','累加课']){
    const {fromWeek,toWeek}=courses.find(course=>course.name===name);
    assert.deepEqual([fromWeek,toWeek],name==='累加课'?[13,15]:[1,16]);
  }
  assert.deepEqual(courses.filter(course=>course.name==='单双周课程').map(({fromWeek,toWeek})=>[fromWeek,toWeek]),
    [1,3,5,7,9,11,13,15].map(week=>[week,week]));
  assert.ok(!courses.some(course=>course.name==='外站'));
});
