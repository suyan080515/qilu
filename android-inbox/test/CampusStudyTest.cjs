const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../../outputs/事项收件箱-离线识别/campus-study.js');
const B=require('../../outputs/事项收件箱-离线识别/school-tools.js');
test('room parser keeps explicit availability, capacity and date while excluding occupied rows',()=>{
  const rows=C.parseRooms([[['教学楼','教室','座位数','日期','空闲时段','状态'],['至善楼','302','48','2026-12-10','14:00–17:30','空闲'],['至善楼','303','60','2026-12-10','14:00–18:00','占用']]],'','2026-12-10');
  assert.equal(rows.length,1);assert.equal(rows[0].capacity,48);assert.equal(rows[0].end,'17:30');
  assert.equal(C.filterRooms(rows,{date:'2026-12-10',start:'14:00',end:'17:30'}).length,1);
  assert.equal(C.filterRooms(rows,{date:'2026-12-10',start:'14:00',end:'18:00'}).length,0);
  assert.equal(C.filterRooms(rows,{date:'2026-12-11'}).length,0);
  assert.equal(C.filterRooms(rows,{start:'17:30',end:'17:30'}).length,0);
});
test('room text import and favorites remain stable across refreshed time slots',()=>{
  const [room]=C.parseRooms([],'至善楼 302 48座 14:00-17:30','2026-12-10');
  assert.equal(room.building,'至善楼');assert.equal(room.name,'302');
  const saved=C.toggleFavorite([],room);assert.deepEqual(C.toggleFavorite(saved,{...room,end:'18:00'}),[]);
});
test('malformed or unqualified room data never becomes an available room',()=>{
  assert.equal(C.parseRooms([],'至善楼 302','2026-12-10').length,0);
  assert.equal(C.parseRooms([],'至善楼 302 24:00-25:00','2026-12-10').length,0);
  assert.equal(C.parseRooms([],'至善楼 302 14:00-13:00','2026-12-10').length,0);
  assert.equal(C.parseRooms([[['楼栋','教室','占用时段'],['至善楼','302','14:00–17:30']]],'','2026-12-10').length,0);
});
test('campus has eight supported destinations',()=>{
  const life=require('../../outputs/事项收件箱-离线识别/campus-life.js');
  assert.equal(Object.keys(life.labels).length,8);
  assert.equal(Object.hasOwn(life.labels,'library'),false);
});
test('retired library APIs are absent',()=>{
  for(const key of ['libraryUrl','parseLibrary','reservationTask'])assert.equal(C[key],undefined);
});
test('old library state normalizes without requiring a valid URL or reservation',()=>{
  assert.deepEqual(C.normalizeState({library:{url:'old',reservation:{start:'invalid'}}}),C.normalizeState());
});
test('old state and backups load with optional campus defaults and retain old task IDs',()=>{
  const state={groups:[{id:'g',name:'个人',color:'#1F6E58',priority:'normal'}],tasks:[{id:'t',groupId:'g',title:'旧事项',time:'2026-12-10T15:00',type:'开始',priority:'normal'}],schedule:{weekStart:'',courses:[]},ledger:[],grades:{entries:[]},sort:'time',emphasize:true};
  const legacy=JSON.stringify({format:'suyan-inbox-backup',version:1,createdAt:'2026-12-09T09:00:00Z',data:{...state,library:{url:'https://lib.hunnu.edu.cn/',snapshots:[]}}});
  const restored=B.readBackup(legacy);
  assert.equal(restored.tasks[0].id,'t');assert.deepEqual(C.normalizeState(restored).rooms.favorites,[]);
  const enriched={...state,...C.normalizeState(state)};enriched.rooms.favorites=['至善楼|302'];enriched.library={url:'https://lib.hunnu.edu.cn/'};
  const round=B.readBackup(B.createBackup(enriched));assert.equal(round.rooms.favorites[0],'至善楼|302');assert.equal(round.library,undefined);
  assert.equal(JSON.parse(B.createBackup(enriched)).format,'suyan-inbox-backup');
});

test('Android ignores retired library rows and exposes no library bridge',()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const source=fs.readFileSync('android-inbox/src/cn/suyan/inbox/AcademicPortal.java','utf8').replace(/\r\n/g,'\n');
  const constant=name=>source.split('String '+name+' =')[1].split(/\n\n/)[0]
    .match(/"(?:[^"\\]|\\.)*"/g).map(JSON.parse).join('');
  const visible=()=>[{}];
  const table=matrix=>({getClientRects:visible,querySelector:()=>null,rows:matrix.map(row=>({
    getClientRects:visible,cells:row.map(innerText=>({innerText,getClientRects:visible,colSpan:1,rowSpan:1}))
  }))});
  const run=(mode,tables,innerText='')=>{
    const document={body:{innerText},querySelectorAll:selector=>selector==='table'?tables:[]};
    return JSON.parse(vm.runInNewContext(constant('READ_VISIBLE_TABLES').replace('%s',JSON.stringify(mode)),{document}));
  };
  const room=table([['教学楼','教室','空闲时段'],['至善楼','302','14:00–17:30']]);
  const seats=table([['楼层','剩余空位'],['4F 自习区','36']]);
  assert.equal(run('rooms',[room,seats]).tables.length,0);
  const library=run('library',[room,seats],'2F 自习区 空位：0');
  assert.equal(library.tables.length,0);
  assert.equal(library.text,undefined);
  const activity=fs.readFileSync('android-inbox/src/cn/suyan/inbox/MainActivity.java','utf8');
  assert.doesNotMatch(activity,/openLibrary/);
  assert.doesNotMatch(source,/FIND_ACADEMIC_PAGE/);
  const campusSource=fs.readFileSync('outputs/事项收件箱-离线识别/campus-study.js','utf8');
  assert.doesNotMatch(campusSource,/rooms-import|rooms-portal|receiveNativeRooms/);
});
