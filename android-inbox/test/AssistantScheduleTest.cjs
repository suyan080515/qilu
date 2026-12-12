const assert = require('node:assert/strict');
const test = require('node:test');
const {assistant} = require('../../outputs/事项收件箱-离线识别/assistant-core.js');
const {excludeCourseWeek,replaceCourseOccurrence} = require('../../outputs/事项收件箱-离线识别/schedule.js');

const now = new Date('2026-12-08T16:30:00Z');
const courses = [
  {id:'c1',name:'往周讲座',weekday:3,start:'08:00',end:'09:00',fromWeek:1,toWeek:1},
  {id:'c2',name:'信号处理',weekday:3,start:'09:00',end:'10:30',fromWeek:2,toWeek:3,location:'四教404'},
  {id:'c3',name:'机器人实践',weekday:4,start:'14:00',end:'16:00',fromWeek:2,toWeek:2},
  {id:'invalid',name:'无效课程',weekday:8,start:'15:00',end:'16:00',fromWeek:2,toWeek:2}
];

test('chat uses the personal schedule and resolves course dates using the configured first week', async () => {
  const result = await assistant({
    message:'今天有什么课？下午什么时候适合做实验？',
    schedule:{weekStart:'2026-12-02',courses},
    tasks:[{id:'t1',title:'交实验报告',time:'2026-12-09T18:00',type:'截止'}]
  }, async (system, input) => {
    const payload = JSON.parse(input);
    assert.equal(payload.today,'2026-12-09');
    assert.equal(payload.currentTime,'00:30');
    assert.equal(payload.schedule.weekStart,'2026-12-02');
    assert.deepEqual(payload.schedule.courses.map(course=>course.name),['往周讲座','信号处理','机器人实践']);
    assert.equal(payload.schedule.courses[1].id,undefined);
    const day = date => payload.schedule.days.find(item=>item.date===date);
    assert.equal(day('2026-12-08').week,1);
    assert.equal(day('2026-12-09').week,2);
    assert.deepEqual(day('2026-12-09').courses,[{name:'信号处理',start:'09:00',end:'10:30',location:'四教404'}]);
    assert.deepEqual(day('2026-12-10').courses.map(course=>course.name),['机器人实践']);
    assert.deepEqual(day('2026-12-16').courses.map(course=>course.name),['信号处理']);
    assert.deepEqual(day('2026-12-17').courses,[]);
    assert.equal(payload.tasks[0].type,'截止');
    assert.match(system,/空档/);
    return {reply:'今天 09:00–10:30 在四教404上信号处理，可以考虑下午做实验，记得 18:00 前交报告。',action:'reply'};
  },now);
  assert.equal(result.action,'reply');
  assert.match(result.reply,/四教404/);
});

test('a schedule without a first-week date retains its rules without inventing dated classes', async () => {
  await assistant({message:'参考课表，建议我明天什么时候做实验？',schedule:{courses}}, async (system,input) => {
    const {schedule} = JSON.parse(input);
    assert.equal(schedule.weekStart,null);
    assert.equal(schedule.courses.length,3);
    assert.deepEqual(schedule.days,[]);
    assert.match(system,/第一周起始日期/);
    return {reply:'请先设置第一周起始日期。',action:'reply'};
  },now);
});

function offlineCourseQuery(message,schedule={weekStart:'2026-12-02',courses}) {
  return assistant({message,schedule},async()=>{
    assert.fail('A direct schedule lookup must not call the model');
  },now);
}

test('direct date questions read the personal schedule even when the API is unavailable', async () => {
  const today=await offlineCourseQuery('今天我有什么课？');
  assert.match(today.reply,/12月9日[^\n]*第 2 周/);
  assert.match(today.reply,/09:00–10:30 信号处理[^\n]*四教404/);
  assert.doesNotMatch(today.reply,/往周讲座/);
  assert.equal(today.action,'reply');
  const tomorrow=await offlineCourseQuery('明天我有什么课');
  assert.match(tomorrow.reply,/12月10日[^\n]*第 2 周/);
  assert.match(tomorrow.reply,/14:00–16:00 机器人实践/);
  const nextWeek=await offlineCourseQuery('麻烦帮我查一下下周三有哪几节课');
  assert.match(nextWeek.reply,/12月16日[^\n]*第 3 周/);
  assert.match(nextWeek.reply,/信号处理/);
});

test('asking about classes each day lists the current schedule week in order', async () => {
  const result=await offlineCourseQuery('每天我有什么课');
  assert.match(result.reply,/第 2 周/);
  assert.match(result.reply,/12月9日[^\n]*周三[\s\S]*信号处理[\s\S]*12月10日[^\n]*周四[\s\S]*机器人实践/);
  assert.match(result.reply,/12月11日[^\n]*周五[^\n]*没课/);
  assert.doesNotMatch(result.reply,/往周讲座/);
});

test('direct lookup distinguishes a clear day from a schedule without dates', async () => {
  const clear=await offlineCourseQuery('12月17日有课吗');
  assert.match(clear.reply,/12月17日[^\n]*周四[\s\S]*没课/);
  const missing=await offlineCourseQuery('明天有课吗',{courses});
  assert.match(missing.reply,/第一周起始日期/);
  assert.doesNotMatch(missing.reply,/明天[^\n]*没课/);
  const weekly=await offlineCourseQuery('我每天都有什么课',{courses});
  assert.match(weekly.reply,/第一周起始日期/);
  assert.match(weekly.reply,/周三[\s\S]*信号处理/);
});

test('only real task IDs can be used for task operations', async () => {
  const result = await assistant({
    message:'删除交实验报告这条事项',
    schedule:{weekStart:'2026-12-02',courses},
    tasks:[{id:'t1',title:'交实验报告'}]
  }, async () => ({action:'delete',taskIds:['c2','t1']}),now);
  assert.deepEqual(result.taskIds,['t1']);
  assert.equal(result.action,'delete');
});

function courseChat(message,answer) {
  return assistant({
    message,
    schedule:{weekStart:'2026-12-02',courses},
    tasks:[{id:'t1',title:'交实验报告'}]
  },typeof answer==='function'?answer:async()=>answer,now);
}

test('course creation prefills recognized fields without requiring a saved course', async () => {
  const result=await courseChat('下周三添加摄影课，14:00 到 15:00', {
    action:'course_add',targetDate:'2026-12-16',
    coursePatch:{name:'摄影课',start:'14:00',end:'15:00',id:'from-model'}
  });
  assert.equal(result.action,'course_add');
  assert.deepEqual(result.coursePatch,{name:'摄影课',start:'14:00',end:'15:00'});
  assert.equal(result.targetDate,'2026-12-16');
  assert.deepEqual(result.courseIds,[]);
});

test('course changes can select a local course without sending its permanent ID', async () => {
  const result=await courseChat('把信号处理的教室改成四教505', async (system,input)=>{
    assert.match(system,/course_update/);
    const course=JSON.parse(input).schedule.courses.find(row=>row.name==='信号处理');
    assert.equal(course.id,undefined);
    return {action:'course_update',courseNumbers:[course.courseNumber,1000],taskIds:['t1'],
      coursePatch:{location:'四教505',id:'invented',weekStart:'2099-01-01'}};
  });
  assert.equal(result.action,'course_update');
  assert.deepEqual(result.courseIds,['c2']);
  assert.deepEqual(result.taskIds,[]);
  assert.deepEqual(result.coursePatch,{location:'四教505'});
});

test('an ambiguous course operation retains candidates but does not accept fictitious records', async () => {
  const result=await courseChat('删除其中一门课程', {
    action:'course_delete',courseNumbers:[2,2,3,4],coursePatch:{name:'忽略'}
  });
  assert.equal(result.action,'course_delete');
  assert.deepEqual(result.courseIds,['c2','c3']);
  assert.deepEqual(result.coursePatch,{});
});

test('a date-bound deletion only identifies the course that actually occurs on that date', async () => {
  const result=await courseChat('只取消今天的信号处理', {
    action:'course_delete',courseNumbers:[1,2,3],occurrenceDate:'2026-12-09'
  });
  assert.equal(result.action,'course_delete');
  assert.deepEqual(result.courseIds,['c2']);
  assert.equal(result.occurrenceDate,'2026-12-09');
  const invalid=await courseChat('取消周五的信号处理', {
    action:'course_delete',courseNumbers:[2],occurrenceDate:'2026-12-11'
  });
  assert.equal(invalid.action,'reply');
  assert.deepEqual(invalid.courseIds,[]);
});

test('moving one dated class preserves the occurrence date and validates its destination', async () => {
  const result=await courseChat('把今天的信号处理移到周五下午 3 点', {
    action:'course_update',courseNumbers:[2],occurrenceDate:'2026-12-09',targetDate:'2026-12-11',
    coursePatch:{start:'15:00',end:'16:30'}
  });
  assert.equal(result.action,'course_update');
  assert.equal(result.occurrenceDate,'2026-12-09');
  assert.equal(result.targetDate,'2026-12-11');
  assert.deepEqual(result.courseIds,['c2']);
  const invalid=await courseChat('把今天的信号处理移到学期开始前', {
    action:'course_update',courseNumbers:[2],occurrenceDate:'2026-12-09',targetDate:'2026-12-01'
  });
  assert.equal(invalid.action,'reply');
});

test('removing one occurrence keeps earlier and later weeks and can remove an entire single-week record', () => {
  const course={...courses[1],fromWeek:2,toWeek:5};
  const ranges=week=>excludeCourseWeek(course,week).map(row=>[row.fromWeek,row.toWeek]);
  assert.deepEqual(ranges(4),[[2,3],[5,5]]);
  assert.deepEqual(ranges(2),[[3,5]]);
  assert.deepEqual(ranges(5),[[2,4]]);
  assert.deepEqual(ranges(6),[[2,5]]);
  assert.deepEqual(excludeCourseWeek(courses[2],2),[]);
  assert.deepEqual([course.fromWeek,course.toWeek],[2,5]);
});

test('changing only the room still creates an updated single occurrence', () => {
  const course={...courses[1],fromWeek:2,toWeek:5};
  const original={...course,fromWeek:3,toWeek:3};
  assert.equal(replaceCourseOccurrence(course,original,3),null);
  const changed=replaceCourseOccurrence(course,{...original,location:'四教505'},3);
  assert.deepEqual(changed.map(row=>[row.fromWeek,row.toWeek,row.location]),[
    [2,2,'四教404'],[4,5,'四教404'],[3,3,'四教505']
  ]);
  assert.equal(new Set(changed.map(row=>row.id)).size,3);
});
