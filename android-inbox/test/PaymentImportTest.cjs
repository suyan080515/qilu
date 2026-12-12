const assert=require('node:assert/strict');
const test=require('node:test');
const {readStatements,newStatements}=require('../../outputs/事项收件箱-离线识别/payment-import.js');

test('WeChat statement headers, amount, food category and completed outflow are read locally',()=>{
  const rows=[
    ['微信支付账单明细'],['昵称：示例'],['导出时间：2026-12-09'],
    ['交易时间','交易类型','交易对方','商品','收/支','金额(元)','支付方式','当前状态','交易单号','商户单号','备注'],
    ['2026-12-08 12:15:15','商户消费','第一食堂','午饭','支出','¥28.50','零钱','支付成功','000000001','X',''],
    ['2026-12-08 12:17:15','转账','朋友','/','不计收支','¥12','零钱','已转账','000000002','X',''],
    ['2026-12-08 12:20:15','商户消费','示例商家','奶茶','支出','¥11','零钱','已取消','000000003','X',''],
    ['2026-12-08 12:15:15','商户消费','第一食堂','午饭','支出','¥28.50','零钱','支付成功','000000001','X','']
  ];
  const report=readStatements([rows]);
  assert.equal(report.entries.length,1);
  assert.equal(report.entries[0].origin,'wechat');
  assert.equal(report.entries[0].amount,2850);
  assert.equal(report.entries[0].date,'2026-12-08');
  assert.equal(report.entries[0].category,'餐饮');
  assert.equal(report.skipped,2);
  assert.equal(report.duplicates,1);
  assert.deepEqual(newStatements(report.entries,report.entries),[]);
});

test('Alipay orders keep expenses and refund income separate even with the same order number',()=>{
  const rows=[
    ['支付宝交易流水证明'],
    ['交易时间','交易分类','交易对方','对方账号','商品说明','收/支','金额','收/付款方式','交易状态','交易订单号','商家订单号','备注'],
    ['2026/12/8 18:00:00','日用百货','淘宝商城','私人帐号','耳机','支出','129.00','余额','交易成功','123056782','M',''],
    ['2026/12/9 09:00:00','退款','淘宝商城','私人帐号','耳机退款','收入','29.00','余额','退款成功','123056782','M',''],
    ['2026/12/9 11:00:00','转账','个人','私人帐号','余额互转','不计收支','200.00','余额','交易成功','123000444','M','']
  ];
  const {entries,skipped}=readStatements([rows]);
  assert.equal(skipped,1);
  assert.deepEqual(entries.map(row=>[row.origin,row.type,row.category,row.amount]),[
    ['alipay','expense','网购',12900],['alipay','income','退款',2900]
  ]);
  assert.notEqual(entries[0].sourceKey,entries[1].sourceKey);
  assert.doesNotMatch(JSON.stringify(entries),/私人帐号/);
});

test('ambiguous generic statements require the source and non-bill tables are rejected',()=>{
  const generic=[['日期','金额','收支'],['2026-12-09','9.00','支出']];
  assert.throws(()=>readStatements([generic]),/选择/);
  assert.equal(readStatements([generic],'wechat').entries[0].amount,900);
  assert.throws(()=>readStatements([[['课程名称','成绩'],['高等数学','80']]],'alipay'),/表头/);
});
