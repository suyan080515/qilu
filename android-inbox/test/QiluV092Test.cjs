const test=require('node:test');
const assert=require('node:assert/strict');
const {consolidateSchedule:run,scheduleFailure}=require('../../outputs/事项收件箱-离线识别/assistant-core');
const row=weekday=>({name:'数学',weekday,start:'08:00',end:'08:45',weeks:[1,2],location:'四教301'});
const body=(...days)=>({weekStart:'2026-09-07',rawCourses:days.map(row)});
const answer=input=>({weekStart:'',courses:JSON.parse(input).rawCourses.map(({weeks,...item})=>({...item,fromWeek:1,toWeek:2}))});
test('one dynamic batch per non-empty weekday, three in flight',async()=>{
  let active=0,peak=0,calls=0;
  const result=await run(body(1,2,2,4,5,6,7),async(system,input,limit,ms)=>{
    const rows=JSON.parse(input).rawCourses;
    assert.equal(new Set(rows.map(r=>r.weekday)).size,1);
    assert.equal(limit,600+120*rows.length);
    assert.equal(ms,75000);
    peak=Math.max(peak,++active);calls++;
    await new Promise(resolve=>setImmediate(resolve));active--;
    return answer(input);
  });
  assert.equal(peak,3);assert.equal(calls,6);
  assert.deepEqual(result.stats,{days:6,cloudDays:6,localDays:0,reasons:[]});
});
for(const [kind,failure,pattern] of [
  ['truncated JSON',()=>'{"courses":[',/无法读取/],
  ['timeout',()=>{throw Error('timeout')},/超时/],
  ['fabricated class',r=>{r.courses[0].name='假课';return r},/不一致/],
  ['missing week',r=>{r.courses[0].toWeek=1;return r},/不一致/],
  ['foreign day',r=>{r.courses[0].weekday=1;return r},/不一致/],
  ['malformed result',r=>{r.courses.push({weekday:8});return r},/无法读取/],
  ['changed time',r=>{r.courses[0].end='09:00';return r},/不一致/]
])test(kind+' only falls back on the affected day',async()=>{
  const result=await run(body(1,2),async(_,input)=>{
    const r=answer(input);return r.courses[0].weekday===2?failure(r):r;
  });
  assert.deepEqual(result.courses,answer(JSON.stringify(body(1,2))).courses);
  assert.deepEqual([result.stats.days,result.stats.cloudDays,result.stats.localDays],[2,1,1]);
  assert.match(result.stats.reasons[0],pattern);
});
test('all failed reports the most frequent specific cause',async()=>{
  await assert.rejects(run(body(1,2,3),async(_,input)=>{throw Error(answer(input).courses[0].weekday===1?'401':'402')}),/余额不足/);
});
test('equivalent rooms, separate contiguous sessions and empty weekStart',async()=>{
  const data=body(2,2);
  Object.assign(data.rawCourses[1],{start:'08:55',end:'09:40'});
  const result=await run(data,async(_,input)=>{
    const r=answer(input);r.courses[0].location='四 教 四教３０１';return r;
  });
  assert.equal(result.weekStart,data.weekStart);assert.equal(result.courses.length,2);
  assert.equal(result.courses[0].location,'四教301');
});
test('safe error categories and no provider body echoed',()=>{
  for(const [msg,re] of [['401',/密钥/],['403',/权限/],['402',/余额/],['429',/过多/],['504',/超时/],
    ['fetch failed',/网络不可用/],['未配置',/开启联网/],['校验失败',/不一致/]])assert.match(scheduleFailure(Error(msg)),re);
  assert.doesNotMatch(scheduleFailure(Error('secret-body')),/secret-body/);
});
test('only allowlisted fields sent, sensitive labels scrubbed',async()=>{
  const data=body(1,2);
  data.rawCourses[1].location='实验楼Cookie=xyz;other=hidden';
  const fakeId='1'.repeat(9);
  Object.assign(data.rawCourses[0],{studentId:fakeId,studentName:'张三',dynamicSecret:'abc',cookie:'xyz',token:'hidden',
    location:'四教 学号:'+fakeId+' 姓名:张三 dynamicSecret=abc token=hidden Cookie:xyz'});
  await run(data,async(_,input)=>{
    assert.doesNotMatch(input,new RegExp(fakeId+'|张三|abc|xyz|hidden|dynamicSecret|cookie|token','i'));
    assert.deepEqual(Object.keys(JSON.parse(input).rawCourses[0]).sort(),['end','location','name','start','weekday','weeks']);
    return answer(input);
  });
});
test('120 second deadline preserves early results and skips queued work',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout']});
  let calls=0;
  const done=run(body(1,2,3,4,5,6,7),(_,input)=>++calls===1?answer(input):new Promise(()=>{}));
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(75000);
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(45000);
  const result=await done;
  assert.equal(result.stats.cloudDays,1);assert.equal(result.stats.localDays,6);
  assert.equal(result.courses.length,7);
});
test('desktop route splits weekdays and parses fenced JSON',async t=>{
  const {createAssistantServer}=await import('../../outputs/事项收件箱-助手服务.mjs');
  let calls=0;
  const server=createAssistantServer({key:'fixture',fetchImpl:async(_,opts)=>{
    calls++;
    const content='```json\n'+JSON.stringify(answer(JSON.parse(opts.body).messages[1].content))+'\n```';
    return Response.json({choices:[{message:{content}}]});
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/schedule-consolidate',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body(1,3))});
  assert.equal((await res.json()).stats.cloudDays,2);assert.equal(calls,2);
});
