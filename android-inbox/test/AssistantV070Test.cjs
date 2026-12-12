const assert=require('node:assert/strict');
const test=require('node:test');
const assets='../../outputs/事项收件箱-离线识别/';
const skills=require(assets+'assistant-skills');
const assistant=require(assets+'assistant-core');
const backups=require(assets+'school-tools');
const today='2026-12-11';
const state={
  groups:[{id:'course',name:'课程'}],
  tasks:[{id:'exam',title:'考试 · 高数',sourceKind:'exam',time:today+'T15:00',location:'至善楼101',groupId:'course'},
    {id:'venue',title:'场馆预约 · 体育馆',sourceKind:'venue-reservation',time:today+'T16:00',location:'体育馆'}],
  studyPlans:[{id:'review',title:'期末复习',tasks:[{id:'words',title:'背单词',cycle:'daily',createdOn:today,historyDates:[]}]}],
  parcels:[{id:'parcel',code:'1-2-3456',station:'校园菜鸟',platform:'菜鸟',picked:false}],
  electricity:{balanceYuan:14.60,threshold:20,dailyUsage:[{date:today,amount:2.5}]},
  grades:{gpa:'3.8',entries:[{name:'高数',score:'92'}]},
  ledger:[{id:'meal',type:'expense',category:'餐饮',date:today,amount:2800}]
};

test('offline dispatch reads campus and personal modules',()=>{
  const examples=[
    ['查一下快递','query_parcels',/1-2-3456/],['电费还剩多少','query_electricity',/14\.60 元/],
    ['学习进度怎么样','query_study',/期末复习/],['本月花了多少钱','query_ledger',/28\.00 元/],
    ['看看成绩','query_grades',/GPA 3\.8/],['近期考试','query_exams',/至善楼101/],
    ['场馆预约','query_venues',/体育馆/],['今天待办地点','query_tasks',/至善楼101/],
    ['1栋洗衣机有空位吗','query_laundry'],['现在至善楼有没有空教室','query_rooms'],
    ['帮我同步快递','sync_parcels'],['亮淘宝身份码','open_identity'],['打开拼多多取件码','open_identity']
  ];
  for(const [message,action,expected] of examples){
    const request=skills.interpret(message,state,today);
    assert.equal(request?.action,action,message);
    if(expected)assert.match(skills.lookup(action,request.args,state,today,'09:00'),expected,message);
  }
});

test('study proposals are inert until applied and support reversals',()=>{
  const before=structuredClone(state);
  const add=skills.interpret('帮我在期末复习里加一个每天 21:00 做真题',state,today);
  assert.equal(add.action,'study_add_task');
  assert.deepEqual(state,before);
  const updated={...state,...skills.change(add.action,add.args,state,today,()=> 'paper')};
  assert.equal(updated.studyPlans[0].tasks[1].reminderTime,'21:00');
  let action=skills.interpret('把背单词打卡',updated,today);
  assert.deepEqual(updated.studyPlans[0].tasks[0].historyDates,[]);
  const checked={...updated,...skills.change(action.action,action.args,updated,today)};
  assert.deepEqual(checked.studyPlans[0].tasks[0].historyDates,[today]);
  action=skills.interpret('删除学习任务 做真题',checked,today);
  assert.equal(skills.change(action.action,action.args,checked,today).studyPlans[0].tasks.length,1);
  assert.equal(checked.studyPlans[0].tasks.length,2);
});

test('parcels and campus write operations provide structured confirmation data',()=>{
  const add=skills.interpret('添加取件码 2-2-4567，驿站：学校驿站',state,today);
  const added={...state,...skills.change(add.action,add.args,state,today,()=> 'p2')};
  assert.equal(added.parcels.length,2);
  const pick=skills.interpret('把 1-2-3456 标为已取',added,today);
  assert.equal(added.parcels[0].picked,false);
  const picked={...added,...skills.change(pick.action,pick.args,added,today)};
  assert.equal(picked.parcels[0].picked,true);
  const remove=skills.interpret('删除快递 1-2-3456',picked,today);
  assert.equal(skills.change(remove.action,remove.args,picked,today).parcels.length,1);
  for(const [message,expected] of [['35 分钟后提醒我取衣服','wash_timer'],['登记 体育馆 明天 14:30-16:05','venue_add'],
    ['记录电费 15 元','electricity_record']])assert.equal(skills.interpret(message,state,today).action,expected);
});

const syntheticMobile='138'+'0'.repeat(8);

test('online payload excludes private fields and credentials and validators reject invented IDs',async()=>{
  const jwt=['eyJ'+'A'.repeat(6),'B'.repeat(10),'C'.repeat(9)].join('.');
  const marker='sample-only-key-data';
  const context=skills.snapshot({...state,ujingFavorites:[{name:'一栋',free:2,mobile:syntheticMobile,token:marker}],
    studyPlans:[{...state.studyPlans[0],title:'复习 '+syntheticMobile,cookie:marker}]},today);
  const request={message:'安排复杂事项，手机号 '+syntheticMobile,context:{...context,authorization:marker},
    recent:[{role:'user',text:'Cookie: PRIVATE-VALUE '+jwt}],tasks:[{id:'real',title:'课',location:'Bearer PRIVATE-VALUE'}]};
  const result=await assistant.assistant(request,(system,raw)=>{
    for(const word of [marker,syntheticMobile,'PRIVATE-VALUE',jwt])assert.ok(!raw.includes(word));
    const sent=JSON.parse(raw);
    for(const key of ['studyPlans','parcels','electricity','laundry','rooms','grades','exams','venues','ledgerSummary'])assert.ok(key in sent);
    assert.match(system,/study_add_task/);
    return {action:'study_toggle_task',args:{planId:'review',id:'invented',done:true}};
  },new Date(today+'T01:00Z'));
  assert.equal(result.action,'reply');
  const valid=await assistant.assistant(request,()=>({action:'study_toggle_task',args:{planId:'review',id:'words',done:true}}),new Date(today+'T01:00Z'));
  assert.equal(valid.action,'study_toggle_task');
  assert.equal(state.studyPlans[0].tasks[0].historyDates.length,0);
});

test('legacy backup nested connector properties are removed during deserialization and export',()=>{
  const task={id:'test',groupId:'g',title:'旧事项',time:today+'T15:00',type:'开始',priority:'normal',connector:{pt_key:'fixture-private',mobile:syntheticMobile}};
  const data={groups:[{id:'g',name:'课程',color:'#1F6E58',priority:'normal'}],tasks:[task],
    schedule:{weekStart:'',courses:[]},ledger:[],grades:{entries:[]},library:{token:'fixture-private'}};
  const older=JSON.stringify({format:'suyan-inbox-backup',version:1,data});
  const restored=backups.readBackup(older);
  assert.equal(restored.tasks[0].title,'旧事项');
  assert.deepEqual(restored.tasks[0].connector,{});
  assert.equal(restored.library,undefined);
  assert.doesNotMatch(backups.createBackup(data),new RegExp('fixture-private|'+syntheticMobile));
});
