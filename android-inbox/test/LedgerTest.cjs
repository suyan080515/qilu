const assert=require('node:assert/strict');
const test=require('node:test');
const {validateEntry,summarize,interpret}=require('../../outputs/事项收件箱-离线识别/ledger.js');
const today='2026-12-09';

const records=[
  {id:'lunch',type:'expense',category:'餐饮',note:'午饭',amount:2850,date:today},
  {id:'tea',type:'expense',category:'餐饮',note:'奶茶',amount:900,date:'2026-12-08'},
  {id:'shop',type:'expense',category:'网购',note:'网购耳机',amount:12900,date:today},
  {id:'salary',type:'income',category:'工资',note:'兼职工资',amount:20000,date:today},
  {id:'past',type:'expense',category:'餐饮',note:'午饭',amount:500,date:'2026-11-30'}
];

test('money uses integer fen and December separates dining from shopping',()=>{
  const dec=summarize(records,'2026-12-01','2026-12-31');
  assert.deepEqual(dec,{income:20000,expense:16650,balance:3350,categories:[['网购',12900],['餐饮',3750]]});
  assert.equal(validateEntry({type:'expense',category:'餐饮',date:today,amount:'0.29'}).amount,29);
  for(const amount of ['0','-1','1.001','1e3']) assert.throws(()=>validateEntry({type:'expense',category:'餐饮',date:today,amount}));
});

test('local assistant prepares correct dated and categorized transactions',()=>{
  const dining=interpret('昨天午饭花了28.50元',[],today);
  assert.equal(dining.change.kind,'add');
  assert.deepEqual(dining.change.entry,{type:'expense',category:'餐饮',note:'午饭',amount:2850,date:'2026-12-08'});
  const shopping=interpret('记一笔网购129元，耳机',[],today);
  assert.equal(shopping.change.entry.category,'网购');
  assert.equal(shopping.change.entry.amount,12900);
  assert.equal(interpret('今天收到生活费1000元',[],today).change.entry.type,'income');
});

test('category questions use only matching records and the requested month',()=>{
  assert.match(interpret('这个月餐饮花了多少',records,today).reply,/餐饮支出[^\n]*37\.50/);
  assert.match(interpret('本月网购花了多少',records,today).reply,/网购支出[^\n]*129\.00/);
  assert.match(interpret('查询上个月账单',records,today).reply,/5\.00/);
  assert.match(interpret('本月吃饭花了多少钱',records,today).reply,/餐饮支出[^\n]*37\.50/);
  assert.match(interpret('本月餐饮和网购各花了多少',records,today).reply,/网购[^\n]*129\.00[\s\S]*餐饮[^\n]*37\.50/);
  assert.equal(interpret('这周有什么课',records,today),null);
  assert.equal(interpret('提醒我明晚交报名费100元',records,today),null);
  assert.equal(interpret('把明天的摄影课改到晚上',records,today),null);
});

test('edits and deletes return review targets without writing data',()=>{
  assert.deepEqual(interpret('把今天午饭那笔改成25元',records,today).change,{kind:'edit',ids:['lunch'],patch:{amount:2500}});
  assert.deepEqual(interpret('删除昨天奶茶那笔',records,today).change,{kind:'delete',ids:['tea']});
  assert.deepEqual(interpret('把午饭那笔删掉',records,today).change.ids,['lunch','past']);
  assert.deepEqual(interpret('把网购耳机那笔分类改为数码',records,today).change.patch,{category:'数码'});
  assert.equal(records[0].amount,2850);
});
