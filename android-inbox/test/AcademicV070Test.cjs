const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const assets='../../outputs/事项收件箱-离线识别/';
const capture=fs.readFileSync(require.resolve(assets+'academic-capture.js'),'utf8');
const academic=require(assets+'academic');
const schedule=require(assets+'schedule');

test('school JSON passes from XHR capture through the native payload to the calendar',()=>{
  class Xhr {
    constructor(url,response){this.responseURL=url;this.responseType='json';this.response=response;this.status=200;}
    addEventListener(name,fn){this.complete=fn;}
    send(){this.complete?.();}
  }
  const encode=data=>({err_code:'00000',business_data:Buffer.from(JSON.stringify(data),'utf8').toString('base64')});
  const home='https://jwglnew.hunnu.edu.cn';
  const context=vm.createContext({window:{},document:{querySelectorAll:()=>[]},
    location:new URL(home+'/app-web/#/new-course-table'),URL,TextDecoder,atob,XMLHttpRequest:Xhr});
  vm.runInContext(capture+'("courses","observe")',context);
  const first={course_name:'人工智能技术专题与实践',date:'2026-12-07',start_time:'14:30:00',end_time:'16:10:00',
    start_unit:7,end_unit:8,weeks:'1-16',lesson_id:'test',rooms:[{building:'桃花坪四教(实训楼)',name:'桃花坪四教(实训楼)402教室'}]};
  new Xhr(home+'/course/schedule/get-course-tables',encode([first,{...first,date:'2026-12-14'},
    {...first,course_name:'数字图像处理实验',weeks:'1-8,10-16'},
    {...first,course_name:'机器学习研讨',weeks:'1-7(单)',start_time:null,end_time:null}])).send();
  new Xhr('https://outside.invalid/course/schedule/get-course-tables',encode([{...first,course_name:'污染项'}])).send();
  new Xhr(home+'/semester/get-current-semester',encode({startDate:'2026-09-07'})).send();
  const payload=JSON.parse(vm.runInContext(capture+'("courses","read")',context));
  assert.equal(payload.source,'official');
  const result=academic.readCourses(payload.tables,schedule,payload);
  assert.equal(result.weekStart,'2026-09-07');
  assert.deepEqual(result.courses.map(({name,fromWeek,toWeek})=>[name,fromWeek,toWeek]),[
    ['机器学习研讨',1,1],['数字图像处理实验',1,8],['人工智能技术专题与实践',1,16],
    ['机器学习研讨',3,3],['机器学习研讨',5,5],['机器学习研讨',7,7],['数字图像处理实验',10,16]
  ]);
  assert.deepEqual(result.courses.find(row=>row.name===first.course_name),{name:'人工智能技术专题与实践',weekday:1,start:'14:30',end:'16:10',location:'桃花坪四教(实训楼)402教室',fromWeek:1,toWeek:16});
  assert.equal(result.courses.at(-1).end,'16:10');
  assert.equal(schedule.calendarWeek(result.weekStart,9,result.courses)[0].courses.length,1);
});

test('a visible single-week row and exact official full-term course do not coexist',()=>{
  const exact={id:'full',name:'人工智能技术专题与实践',weekday:1,start:'14:30',end:'16:05',location:'桃花坪四教(实训楼)402教室',fromWeek:1,toWeek:16};
  const visible={...exact,id:'visible',name:'人工智能技...',fromWeek:14,toWeek:14};
  assert.deepEqual(schedule.mergeImportedCourses([exact],[visible],'visible'),[exact]);
  assert.deepEqual(schedule.mergeImportedCourses([visible],[exact],'official'),[{...exact,id:'visible'}]);
  assert.deepEqual(schedule.mergeImportedCourses([visible,exact],[exact],'official'),[exact]);
});
