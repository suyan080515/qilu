const test=require('node:test'),assert=require('node:assert/strict');
const dir='../../outputs/事项收件箱-离线识别/';
const life=require(dir+'campus-life'),school=require(dir+'school-tools'),schedule=require(dir+'schedule');
const {assistant,extractParcels}=require(dir+'assistant-core');
const today='2026-12-12';
const tasks=Array.from({length:155},(_,i)=>({id:'task-'+i,title:'作业'+i,time:'2026-12-10T09:00',done:i%2===0,priority:'high',group:'学习'}));
const run=(message,taskIds,inspect)=>assistant({message,tasks},async (_,input)=>{
  inspect?.(JSON.parse(input));
  return {action:'delete_batch',taskIds,reply:'已匹配'};
},new Date('2026-12-12T00:00:00Z'));
test('临期含逾期、后天午夜前，排除已完成和第三天',()=>{
  const rows=[tasks[0],tasks[1],{time:'2026-12-14T23:59'},{time:'2026-12-15T00:00'}];
  assert.deepEqual(school.dueTasks(rows,today),rows.slice(1,3));
});
test('临期按时间、截止、优先级排序',()=>{
  const rows=['low','normal','high'].map(priority=>({...tasks[1],priority,type:'截止'}));
  rows.unshift({...tasks[1],type:'开始'});
  assert.deepEqual(school.dueTasks(rows,today),rows.reverse());
});
test('联网清理已完成与150条上下文',async()=>{
  const result=await run('删除所有已完成事项',['task-0'],p=>{
    assert.equal(p.tasks.length,150);assert.equal(p.tasks[0].done,true);assert.equal(p.tasks[0].priority,'high');
  });
  assert.equal(result.action,'delete_batch');
});
test('过期上下文',async()=>assert.equal((await run('清理过期待办',['task-1'],p=>assert.ok(p.tasks[1].overdue))).action,'delete_batch'));
test('分组及日期筛选意图',async()=>assert.equal((await run('把学习分组里12月11日前的提醒全删了',['task-1'],p=>assert.equal(p.tasks[1].group,'学习'))).action,'delete_batch'));
test('最多100个不同ID',async()=>assert.equal((await run('批量删除作业',tasks.map(t=>t.id))).taskIds.length,100));
test('拒绝虚构ID和上下文外ID',async()=>assert.deepEqual((await run('一起删除',['fake','task-151','task-0','task-0'])).taskIds,['task-0']));
test('单条模糊删除降为单选',async()=>assert.equal((await run('删除作业',['task-0','task-1'])).action,'delete'));
const row={id:'a',weekday:1,name:'算法',location:'楼一',start:'10:00',end:'11:40',fromWeek:1,toWeek:16};
const moved={...row,id:'b',weekday:2,fromWeek:15,toWeek:15};
const split=school.reconcileCoursesByWeeks([row],[moved,moved],[15],()=>'c');
test('重读第15周扣掉周一并写入周二',()=>assert.deepEqual(split.map(c=>[c.weekday,c.fromWeek,c.toWeek]),[[1,1,14],[1,16,16],[2,15,15]]));
test('合并概览周次',()=>assert.deepEqual(schedule.overviewCourses(split).map(c=>c.weekLabel),['第 1–14、16 周','第 15 周']));
test('编辑不连续周次',()=>assert.deepEqual(schedule.parseRanges('1-14, 16'),[[1,14],[16,16]]));
test('拒绝逆序周次',()=>assert.throws(()=>schedule.parseRanges('16-14')));
test('完整重传去重',()=>{assert.ok(school.resemblesRevision([row],split));assert.equal(school.reconcileCourses(split,split.concat(split),true).length,3);});
test('拼多多驿站运单凭证',()=>{
  const [p]=life.parseParcels('暂存至示例学院东区1栋101拼多多驿站，到站出示运单号后五位 81920');
  assert.deepEqual([p.code,p.station,p.codeType],['81920','示例学院东区1栋101拼多多驿站','waybill5']);
});
test('驿小哥地址和快递尾号',()=>{
  const [p]=life.parseParcels('【驿小哥】B-20408 顺丰快递5678，地址：示例校区北门上行50米，示例西门店');
  assert.deepEqual([p.code,p.tail,p.address,p.station],['B-20408','5678','示例校区北门上行50米','驿小哥 · 示例西门店']);
});
test('尾号四位与手机号区分',()=>{assert.equal(life.parseParcels('凭单号尾号 4321')[0].code,'4321');assert.equal(life.parseParcels('手机号后四位4321').length,0);});
test('联网截图字段过滤',async()=>{
  const result=await extractParcels({image:'data:image/png;base64,YQ=='},async(_,input)=>{
    assert.equal(input[1].type,'image_url');return {items:[{code:'81920',codeType:'waybill5',name:'匿名',platform:'得物'},{code:'bad'}]};
  });
  assert.equal(result.items.length,1);assert.equal(result.items[0].name,undefined);
});
test('联网短信去除身份及凭据',async()=>{
  const mobile='139'+'0'.repeat(8);
  const text='收件人：模拟甲 '+mobile+' Cookie: fixture';
  const result=await extractParcels({text},async(_,input)=>{
    assert.doesNotMatch(input,new RegExp('模拟甲|'+mobile+'|fixture'));return {items:[{code:'B-20408',address:text}]};
  });
  assert.doesNotMatch(JSON.stringify(result),new RegExp('模拟甲|'+mobile+'|fixture'));
});
const history=[{id:'a',picked:true,pickedAt:'2026-12-01T00:00:00Z'},{id:'b',picked:true},{id:'c',picked:false}];
test('已取单条删除',()=>assert.deepEqual(life.deletePicked(history,'a'),history.slice(1)));
test('清空保留待取',()=>assert.deepEqual(life.deletePicked(history),history.slice(2)));
test('恰好七天保留，旧数据补时间',()=>{const rows=life.prunePickedParcels(history,'2026-12-08T00:00:00Z');assert.equal(rows.length,3);assert.ok(rows[1].pickedAt);});
test('超过七天清除',()=>assert.equal(life.prunePickedParcels(history,'2026-12-08T00:00:01Z').length,2));

test('备份保留完成状态与旧版缺省字段',()=>{
  const data={groups:[{id:'study',name:'学习',color:'#1F6E58',priority:'normal'}],
    tasks:[{...tasks[0],groupId:'study',type:'截止'},{...tasks[1],groupId:'study',type:'截止',done:undefined}],
    schedule:{weekStart:'',courses:[]},ledger:[],grades:{entries:[],gpa:''}};
  const saved=school.readBackup(school.createBackup(data));
  assert.equal(saved.tasks[0].done,true);assert.ok(!saved.tasks[1].done);
});

test('待取和已取分开按驿站分组，恢复后合并到原站点',()=>{
  const rows=life.mergeParcels([],[
    {id:'demo-a',station:'示例西门店',code:'B-20408'},
    {id:'demo-b',station:'示例西门店',code:'205-3-4102',picked:true}
  ]);
  assert.deepEqual(life.groupParcels(rows).map(g=>g.rows.map(p=>p.id)),[['demo-a']]);
  assert.deepEqual(life.groupParcels(rows,true).map(g=>g.rows.map(p=>p.id)),[['demo-b']]);
  const restored=rows.map(p=>({...p,picked:false,pickedAt:undefined}));
  assert.equal(life.groupParcels(restored)[0].rows.length,2);
  assert.equal(life.groupParcels(restored,true).length,0);
});
