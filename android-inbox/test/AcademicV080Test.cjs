const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');

const root=path.resolve(__dirname,'../..');
const outputs=path.join(root,'outputs');
const assets=path.join(outputs,'事项收件箱-离线识别');
const read=file=>fs.readFileSync(file,'utf8');
const life=require(path.join(assets,'campus-life'));
const skills=require(path.join(assets,'assistant-skills'));
const core=require(path.join(assets,'assistant-core'));
const academic=require(path.join(assets,'academic'));
const schedule=require(path.join(assets,'schedule'));
const android=path.join(root,'android-inbox');
const java=file=>read(path.join(android,'src/cn/suyan/inbox',file+'.java'));

test('every HTML script, stylesheet and image is allowed by Android and included in the build',()=>{
  const html=read(path.join(outputs,'事项收件箱-交互原型.html'));
  const allowlist=java('MainActivity').match(/\bASSETS\s*=\s*new HashSet<>\(Arrays\.asList\((.*?)\)\);/s)[1];
  const build=read(path.join(android,'build.ps1'));
  const packageList=build.match(/\$assetNames\s*=\s*@\((.*?)\)/s)[1];
  const names=[...new Set([...html.matchAll(/<(?:script|link|img)\b[^>]*?\s(?:src|href)\s*=\s*["']?事项收件箱-离线识别\/([^"'\s>?#]+)/gi)].map(row=>decodeURIComponent(row[1])))];
  assert.ok(names.includes('assistant-skills.js'));
  for(const file of names){
    assert.ok(allowlist.includes('"local-assets/'+file+'"'),file);
    assert.ok(packageList.includes("'"+file+"'"),file);
    assert.ok(fs.existsSync(path.join(assets,file)),file);
  }
  assert.match(build,/\$finalZip\.GetEntry\('assets\/app\/local-assets\/' \+ \$name\)/);
});

test('washer status routes use BA and reserve adds the washer type ID',()=>{
  const source=java('UJingClient');
  assert.match(source,/case "ujing_store":[\s\S]*?app\/washer\/store\/info\?storeId=.*?,auth,false,"BA"\)/);
  assert.match(source,/devices\/reserve\?storeId=.*?&deviceTypeId=.*?,auth,false,"BA"\)/);
  assert.match(source,/case "ujing_device":[\s\S]*?scanWasher\(qr\.isEmpty\(\)\?value:qr,"",true/);
  assert.match(source,/call\("devices\/scanWasherCode",[\s\S]*?auth,false,appCode\)/);
  assert.match(source,/for\(String appCode:new String\[\]\{"BA","ZA"\}\)/);
});

test('saved machine status and QR survive normalization and stale history does not erase them',()=>{
  const qrUrl='https://q.ujing.com.cn/6d/index.html?cd=DEMO103';
  const row={deviceId:'demo-103',qrUrl,name:'103号波轮机',lastStatus:'空闲',
    lastCreateOrderEnabled:false,lastReason:'维护',lastCheckedAt:'2026-12-11T12:43:00.000Z'};
  const normalized=life.normalizeState(JSON.parse(JSON.stringify({ujingMachines:[row]}))).ujingMachines;
  assert.deepEqual(normalized[0],{id:'device:demo-103',deviceNo:'',storeId:'',storeName:'',label:'',...row});
  assert.deepEqual(life.mergeMachines(normalized,[{deviceId:'demo-103'}]),normalized);
  assert.equal(life.washerQr(qrUrl+'&access_token=fixture'),'');
});

test('electricity consumption is yuan and estimated from the daily mean without a price',()=>{
  const today='2026-12-10';
  const power=life.normalizeState({electricity:{balanceYuan:13.91,
    dailyUsage:life.parsePower('日期 20261210 | 用量 3.58').dailyUsage}}).electricity;
  const stats=life.usageStats(power.dailyUsage,today,14);
  assert.equal(life.remainingDays(power.balanceYuan,stats.average),3);
  assert.equal(life.remainingDays(-1,null),0);
  assert.equal(life.remainingDays(7,0),null);
  assert.equal(life.remainingDays(null,1),null);
  const context=skills.modelContext(skills.snapshot({electricity:power},today),today);
  assert.equal(context.electricity.remainingDays,3);
  assert.match(skills.lookup('query_electricity',{query:'14'},{electricity:power},today),/13.91 元.*3.58 元\/天.*估算可用 3 天/);
  assert.deepEqual(skills.interpret('记录电费余额13.91元，当日消费3.58元',{},today).args,
    {date:today,amount:13.91,usage:3.58});
  assert.equal(life.normalizeState({electricity:{pricePerUnit:0.55}}).electricity.pricePerUnit,0.55);
});

test('school timestamps use Shanghai weekdays and a visible week fills missing official weeks',()=>{
  class Xhr{
    constructor(rows){
      this.responseURL='https://jwglnew.hunnu.edu.cn/course/schedule/get-course-tables';
      this.responseType='json';this.response=rows;this.status=200;
    }
    addEventListener(_,callback){this.callback=callback;}
    send(){this.callback();}
  }
  const weekLabel={getClientRects:()=>[{}],closest:()=>null,innerText:'第 14 教学周'};
  const document={querySelectorAll:selector=>selector==='.week-text'?[weekLabel]:[]};
  const context=vm.createContext({window:{},document,getComputedStyle:()=>({visibility:'visible'}),
    location:new URL('https://jwglnew.hunnu.edu.cn/app-web/#/new-course-table'),URL,XMLHttpRequest:Xhr});
  const script=read(path.join(assets,'academic-capture.js'));
  vm.runInContext(script+'("courses","observe")',context);
  const dates=['2026-12-06T16:15:00Z','2026-12-07T00:15:00+08:00',Date.parse('2026-12-06T16:15:00Z'),
    '2026/12/07','2026-12-07 08:00:00'];
  new Xhr(dates.map((date,index)=>({course_name:'课程'+index,date,start_unit:1,end_unit:2}))).send();
  const payload=JSON.parse(vm.runInContext(script+'("courses","read")',context));
  const result=academic.readCourses(payload.tables,schedule,payload);
  assert.equal(result.courses.length,dates.length);
  for(const row of result.courses){
    assert.equal(row.weekday,1);
    assert.equal(row.fromWeek,14);
  }
});

test('schedule comparator sorts by weekday, start, end, start week, end week and name',()=>{
  const base={name:'B',weekday:1,start:'08:00',end:'08:45',fromWeek:1,toWeek:2};
  const input=[{...base,weekday:2},{...base,start:'08:55',end:'09:40'},{...base,end:'09:40'},
    {...base,fromWeek:2},{...base,toWeek:3},base,{...base,name:'A'}];
  assert.deepEqual(schedule.sortCourses(input),[...input].reverse());
  assert.equal(input[0].weekday,2);
});

test('local and model course_clear produce proposals and the confirmed patch preserves the term and prior rows',async()=>{
  const saved={weekStart:'2026-09-07',courses:[{id:'calc',name:'高数',weekday:1,start:'08:00',end:'08:45',fromWeek:1,toWeek:16}]};
  const state={schedule:saved},today='2026-12-11';
  for(const text of ['清空课表','清空全部课程','把课表清了','删除所有课程','换学期清空课表']){
    assert.deepEqual(skills.interpret(text,state,today),{action:'course_clear',args:{count:1}});
  }
  assert.equal(skills.interpret('清空课表',{schedule:{courses:[]}},today).reply,'当前课表已经是空的。');
  const proposed=await core.assistant({...state,message:'请清除本学期的所有教学安排'},async system=>{
    assert.match(system,/course_clear/);
    return {action:'course_clear',args:{count:500}};
  });
  assert.equal(proposed.args.count,1);
  assert.equal(saved.courses.length,1);
  const patch=skills.change('course_clear',proposed.args,state,today);
  assert.deepEqual(patch.schedule,{...saved,courses:[]});
  assert.equal(saved.courses.length,1);
});
