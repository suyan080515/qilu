const assert=require('node:assert/strict');
const fs=require('node:fs');
const test=require('node:test');
const path='../../outputs/事项收件箱-离线识别/';
const campus=require(path+'campus-study');
const life=require(path+'campus-life');
const school=require(path+'school-tools');
const day='2026-12-11';
const row={room_id:'r1',room_name:'205',building_name:'理学院',floor:'2',room_type:'多媒体',room_capacity:60,occupy_units:'0011000011000'};
const sample=rooms=>[{date:day,max_unit:13,rooms}];

test('valid live data preserves all 13 periods and metadata, excluding unknown and virtual rooms',()=>{
  const rooms=campus.normalizeLiveRooms(sample([row,{...row,room_name:'校外实践教室'},{...row,room_capacity:1},
    {...row,room_name:'待定'},{...row,occupy_units:'000000000000'},{...row,occupy_units:'000000000000x'}]),day);
  assert.equal(rooms.length,1);
  assert.equal(rooms[0].floor,'2');assert.equal(rooms[0].capacity,60);assert.equal(rooms[0].type,'多媒体');
  assert.deepEqual(campus.freePeriods(rooms[0].bitmap),[[1,2],[5,8],[11,13]]);
  assert.equal(campus.normalizeLiveRooms(sample([row]),'2026-12-12').length,0);
});

test('all requested disjoint periods must be free and off-hour current mode is distinguishable',()=>{
  const rooms=campus.normalizeLiveRooms(sample([row]),day);
  assert.equal(campus.availableRooms(rooms,[1,2,5,8,13]).length,1);
  assert.equal(campus.availableRooms(rooms,[1,2,3]).length,0);
  assert.equal(campus.availableRooms(rooms,[14]).length,0);
  assert.equal(campus.currentRoomUnit('19:15'),11);
  assert.equal(campus.currentRoomUnit('05:01'),0);
});

test('venue registration creates one valid local task with a 30 minute alarm and survives backup',()=>{
  const task=life.venueTask({name:'南院羽毛球馆',date:'2026-12-12',start:'15:00',end:'16:30',alarm:true},'v1','one',day+'T13:00');
  assert.equal(task.sourceKind,'venue-reservation');assert.equal(task.alarmLeadMinutes,30);assert.equal(task.alarmEnabled,true);
  assert.throws(()=>life.venueTask({name:'球馆',date:day,start:'16:00',end:'15:00'},'v2','one',day+'T13:00'));
  assert.throws(()=>life.venueTask({name:'球馆',date:'2026-02-30',start:'16:00',end:'17:00'},'v2','one',day+'T13:00'));
  const existing={groups:[{id:'one',name:'校园',color:'#1F6E58',priority:'normal'}],tasks:[task],
    schedule:{weekStart:'',courses:[]},grades:{entries:[]},ledger:[]};
  assert.deepEqual(school.readBackup(school.createBackup(existing)).tasks,[task]);
  assert.equal(school.readBackup(school.createBackup(existing)).rooms.campusId,'');
});

test('seven laundry shortcuts, QR and plain identifier handling, and blank keyword route',()=>{
  assert.equal(Object.keys(life.laundryCampuses).length,7);
  assert.deepEqual(life.laundryCampuses['张公岭'],[28.1895,113.0645]);
  assert.deepEqual(life.laundryTarget('https://q.ujing.com.cn/6d/index.html?cd=ABC-017'),{kind:'cd',value:'ABC-017'});
  assert.deepEqual(life.laundryTarget('https://q.ujing.com.cn/?storeId=9604'),{kind:'storeId',value:'9604'});
  assert.deepEqual(life.laundryTarget('https://q.ujing.com.cn/?deviceId=9604'),{kind:'deviceId',value:'9604'});
  assert.deepEqual(life.laundryTarget('1栋-0'),{kind:'keyword',value:'1栋-0'});
  assert.deepEqual(life.laundryTarget('A7209'),{kind:'cd',value:'A7209'});
  assert.equal(life.laundryTarget('https://example.invalid/?cd=%2Fetc'),null);
  const java=fs.readFileSync('android-inbox/src/cn/suyan/inbox/UJingClient.java','utf8');
  assert.match(java,/scope=5000/);
  assert.match(java,/keyword\.isEmpty\(\)\?query:query\+"&keyword="\+encode\(keyword\)/);
});

test('public route validates encoded room results and only accepts building and day selectors',()=>{
  const java=fs.readFileSync('android-inbox/src/cn/suyan/inbox/HunnuClient.java','utf8');
  assert.match(java,/LocalDate\.parse\(input\.getString\("date"\)\)/);
  assert.match(java,/campus\/building\/search/);
  assert.match(java,/occupancy\/search/);
  assert.match(java,/getString\("business_data"\)/);
  assert.match(java,/validBitmap/);
});
