const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const assets = '../../outputs/事项收件箱-离线识别/';
const campus = require(assets+'campus-study');
const life = require(assets+'campus-life');
const school = require(assets+'school-tools');
const study = require(assets+'study-progress');

test('room labels and default sports filtering retain an explicit opt-in', () => {
  const day = '2026-12-10';
  const base = {building_name:'至善楼',room_capacity:52,occupy_units:'0100011001000'};
  const data = [{date:day,max_unit:13,rooms:[
    {...base,room_id:'1',room_name:'至善楼103教室',room_type:'普通'},
    {...base,room_id:'2',room_name:'乒乓球馆',room_type:'普通'},
    {...base,room_id:'3',room_name:'201',room_type:'体育馆'}
  ]}];
  const rooms = campus.normalizeLiveRooms(data,day);
  assert.equal(rooms.length,1);
  assert.equal(campus.roomTitle(rooms[0]),'至善楼103教室');
  assert.equal(campus.roomTitle({building:'至善楼',name:'103教室'}),'至善楼 103教室');
  assert.equal(campus.normalizeLiveRooms(data,day,true).length,3);
  assert.equal(campus.sportsRoom('篮球场','普通'),true);
});

test('study categories, check-in periods, reminder rules and v1 backups', () => {
  const task = {id:'t', title:'背单词', cycle:'daily', historyDates:[], reminderTime:'21:00',alarmEnabled:true};
  const day = '2026-12-10';
  const checked = study.toggle(task,day);
  assert.equal(study.done(checked,day),true);
  assert.equal(study.done(checked,'2026-12-11'),false);
  assert.equal(study.done({...checked,cycle:'weekly'},'2026-12-13'),true);
  assert.equal(study.done({...checked,cycle:'weekly'},'2026-12-14'),false);
  assert.equal(study.done({...checked,cycle:'once'},'2026-12-14'),true);
  assert.equal(study.streak(study.toggle(checked,'2026-12-11'),'2026-12-11'),2);
  assert.equal(study.done(study.toggle(checked,day),day),false);
  const plans = study.replacePlan([],{id:'p',title:'英语',tasks:[checked]});
  assert.equal(study.replacePlan(plans,null,'p').length,0);
  assert.equal(study.replacePlan(plans,{...plans[0],title:'高数'})[0].title,'高数');
  assert.equal(study.alarmRows(plans,day)[0].time,'2026-12-11T21:00');
  const state = {groups:[{id:'one',name:'个人',color:'#1F6E58',priority:'normal'}],tasks:[],studyPlans:study.normalize(plans),
    schedule:{weekStart:'',courses:[]},ledger:[],grades:{entries:[]}};
  assert.deepEqual(school.readBackup(school.createBackup(state)).studyPlans,study.normalize(plans));
  assert.deepEqual(study.normalize(school.readBackup(school.createBackup({...state,studyPlans:undefined})).studyPlans),[]);
});

test('electricity balance, dated usage, overlap, and chart windows', () => {
  const day = '2026-12-11';
  const parsed = life.parsePower('当前余额 ¥14.60 元\n总用量 36.81\n日期 20261210 | 用量 3.16\n日期 2026/12/09 | 用电量 3.30');
  assert.equal(parsed.balanceYuan,14.6);
  assert.equal(parsed.totalUsage,36.81);
  assert.equal(parsed.dailyUsage.length,2);
  assert.equal(life.parsePower('电费余额（元）：−2.67').balanceYuan,-2.67);
  assert.equal(life.parsePower('历史用电 123 度').balanceYuan,null);
  const merged = life.mergeUsage(parsed.dailyUsage,[{date:'2026-12-10',amount:3.17},{date:'2026-11-18',amount:5},{date:'2026-02-30',amount:1}]);
  assert.equal(merged.length,3);
  assert.equal(life.usageStats(merged,day,7).total,6.47);
  assert.equal(life.usageStats(merged,day,14).total,6.47);
  assert.equal(life.usageStats(merged,day,30).total,11.47);
  assert.equal(life.usageStats(merged,day,1).series.length,0);
  const migrated = life.normalizeState({electricity:{readings:[{date:day,amount:14.6,units:12}]}}).electricity;
  assert.equal(migrated.balanceYuan,14.6);
  assert.equal(migrated.readings.length,1);
  assert.match(fs.readFileSync('outputs/事项收件箱-离线识别/campus-life.js','utf8'),/剩余金额<\/p><strong class="life-value">'\+yuan\(balance\)/);
});

test('U净 history bridge and individual washer favorites and all program alarms', () => {
  assert.deepEqual(life.washPrograms.map(row=>row[1]),[10,25,35,45]);
  const rows = life.mergeMachines([],[{deviceId:'103',deviceName:'103号波轮机',storeName:'桃花坪1栋'},{deviceId:'103',deviceName:'103号波轮机'}]);
  assert.equal(rows.length,1);
  assert.equal(rows[0].name,'103号波轮机');
  assert.equal(rows[0].storeName,'桃花坪1栋');
  const qrUrl='https://q.ujing.com.cn/6d/index.html?cd=ABC123';
  const manual=life.mergeMachines(rows,[{deviceId:'103',qrUrl,label:'1楼 · 103号波轮机'}]);
  assert.equal(manual[0].qrUrl,qrUrl);
  assert.equal(manual[0].label,'1楼 · 103号波轮机');
  const client=fs.readFileSync('android-inbox/src/cn/suyan/inbox/UJingClient.java','utf8');
  assert.match(client,/case "ujing_history":/);
  assert.match(client,/historyMachines\(data\)/);
  assert.match(client,/home\/order\/lastRunning/);
  assert.match(client,/app\/washer\/devices\/program\/info\?deviceId=/);
  assert.equal(life.washerQr('https://q.ujing.com.cn@invalid.test/'), '');
});
