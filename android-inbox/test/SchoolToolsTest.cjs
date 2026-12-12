const assert=require('node:assert/strict');
const test=require('node:test');
const {createBackup,readBackup,compareSchedules,reconcileCourses,reconcileTasks,resemblesRevision,readExams,examEdit,readReceipt,readGradeText}=require('../../outputs/事项收件箱-离线识别/school-tools.js');
const state={
  groups:[{id:'course',name:'课程',color:'#4059BF',priority:'high'}],
  tasks:[{id:'task1',groupId:'course',title:'考试 · 测试',time:'2026-12-10T09:30',type:'开始',priority:'high',alarmEnabled:true}],
  schedule:{weekStart:'2026-12-07',courses:[]},ledger:[],grades:{entries:[],gpa:''},assistantKey:'private',
  sort:'time',emphasize:true
};
test('local backup round-trips the records while omitting connector secrets and rejecting incompatible data',()=>{
  const file=createBackup(state);
  assert.doesNotMatch(file,/assistantKey|private/);
  assert.deepEqual(readBackup(file).tasks,state.tasks);
  assert.throws(()=>readBackup('{"format":"other","version":1}'),/备份/);
  const broken=JSON.parse(file);
  broken.data.tasks[0].groupId='wrong';
  assert.throws(()=>readBackup(JSON.stringify(broken)),/所属分组/);
});

const course=(name,weekday,start,location)=>({name,weekday,start,end:start.replace(/:\d+$/,':50'),fromWeek:1,toWeek:2,location});
test('complete same-term schedule comparison detects time, room and cancellation changes without duplicating weeks',()=>{
  const old={weekStart:'2026-12-07',courses:[course('数学',3,'09:00','301'),course('体育',4,'10:00','体育馆'),course('程序设计',5,'08:00','实验室')]};
  const updated={weekStart:old.weekStart,courses:[course('数学',5,'09:00','301'),course('体育',4,'10:00','操场')]};
  const changes=compareSchedules(old,updated,'2026-12-09T08:00');
  assert.deepEqual(changes.map(row=>[row.kind,row.at,row.count]),[
    ['换教室','2026-12-10T10:00',2],['停课','2026-12-11T08:00',2],['调课','2026-12-11T09:00',2]
  ]);
  assert.throws(()=>compareSchedules(old,{...updated,weekStart:'2026-12-14'},'2026-12-09T08:00'),/同一学期/);
});

test('exam import extracts test date, start time, room and seat without manufacturing missing data',()=>{
  const exams=readExams([[['课程名称','考试日期','考试时间','考场','座位号'],
    ['计算机基础','2026-12-18','14:30-16:30','教学楼304','16']]],'','2026-12-09');
  assert.deepEqual(exams,[{name:'计算机基础',date:'2026-12-18',time:'14:30',end:'16:30',location:'教学楼304 · 座位 16'}]);
  const notices=readExams([], '12月17日 09:00–11:00 数据结构考试，地点：四教404', '2026-12-09');
  assert.equal(notices[0].time,'09:00');
  assert.match(notices[0].name,/数据结构/);
  assert.equal(notices[0].location,'四教404');
});

test('a receipt and explicitly labeled grade text can be recognized without inventing fields',()=>{
  assert.deepEqual(readReceipt('微信支付\n商品说明：晚饭\n实付金额：¥28.50\n交易时间：2026-12-09 16:43'),{
    type:'expense',amount:2850,date:'2026-12-09',note:'晚饭',origin:'wechat'
  });
  assert.equal(readReceipt('支付宝\n实付金额 ¥8.90').date,'');
  assert.deepEqual(readGradeText('课程名称：离散数学，成绩：92，学分：3，绩点：3.7'),[
    ['课程名称','成绩','学分','绩点','学期'],['离散数学','92','3','3.7','']
  ]);
  assert.deepEqual(readGradeText('课程 名 称 : 数学\n成 绩 : 92\n学 分 : 3\n\n绩 点 : 3.7'),[
    ['课程名称','成绩','学分','绩点','学期'],['数学','92','3','3.7','']
  ]);
});

test('a revised second timetable keeps unchanged records and edits only the changed course',()=>{
  const before=[{...course('数学',3,'09:00','301'),id:'m'},{...course('英语',4,'10:00','201'),id:'e'},
    {...course('体育',5,'08:00','体育馆'),id:'p'}];
  const incoming=before.map(row=>({...row,id:row.id+'-import'}));
  incoming[1].location='209';
  const after=reconcileCourses(before,incoming,true);
  assert.equal(after.length,3);
  assert.equal(after[0],before[0]);
  assert.equal(after[2],before[2]);
  assert.deepEqual(after[1],{...before[1],location:'209'});
  assert.deepEqual(reconcileCourses(after,incoming,true),after);
  assert.deepEqual(reconcileCourses(before,[incoming[1]]),after);
});

test('re-importing overlapping tasks updates the changed row without a second reminder ID',()=>{
  const sample=(id,title,time)=>({id,title,time,type:'开始',groupId:'course',priority:'high',alarmEnabled:true});
  const before=[sample('a','小组会','2026-12-10T09:00'),sample('b','实验答疑','2026-12-11T09:00'),sample('c','开题','2026-12-12T09:00')];
  const next=before.map(row=>({...row,id:row.id+'2'}));
  next[1].time='2026-12-11T10:30';
  const result=reconcileTasks(before,next);
  assert.deepEqual([result.added,result.updated,result.skipped],[0,1,2]);
  assert.equal(result.rows[0],before[0]);
  assert.equal(result.rows[1].id,'b');
  assert.equal(result.rows[1].time,'2026-12-11T10:30');
  assert.equal(reconcileTasks(before,[{...next[1],source:'实验答疑时间调整为10:30'}]).updated,1);
});

test('exam rescheduling targets the same exam and pre-fills its new date and time',()=>{
  const task={...state.tasks[0],title:'考试 · 数学',sourceKind:'exam',time:'2026-12-10T09:30'};
  const update=examEdit('我的数学考试从明天9:30调整到后天14:30', [task], '2026-12-09');
  assert.equal(update.id,task.id);
  assert.deepEqual(update.patch,{date:'2026-12-11',time:'14:30'});
  const anonymous=examEdit('我的考试调整了，从明天上午九点半改到后天下午两点半',[task],'2026-12-09');
  assert.deepEqual(anonymous.patch,update.patch);
  const direct=examEdit('我的数学考试从12月10日9点半调到12月11日下午两点半',[task],'2026-12-09');
  assert.deepEqual(direct.patch,update.patch);
});

test('one moved week in a recurring course is recognized even if the original row splits in three',()=>{
  const old={...course('数学',3,'09:00','301'),toWeek:16,id:'math'};
  const next=[{...old,id:'early',toWeek:5},{...old,id:'move',weekday:4,fromWeek:6,toWeek:6},{...old,id:'late',fromWeek:7}];
  assert.equal(resemblesRevision([old],next),true);
  const actual=reconcileCourses([old],next,true);
  assert.equal(actual.length,3);
  assert.equal(actual[0].id,'math');
  assert.deepEqual(actual.filter(row=>row.fromWeek<=6&&row.toWeek>=6).map(row=>row.weekday),[4]);
  const current={weekStart:'2026-12-07',courses:[old]};
  const updated={...current,courses:actual};
  assert.deepEqual(compareSchedules(current,updated,'2026-12-09T08:00').map(row=>[row.kind,row.count]),[['调课',1]]);
  assert.deepEqual(compareSchedules({...current,courses:[old,{...old,id:'duplicate'}]},current,'2026-12-09T08:00'),[]);
});
