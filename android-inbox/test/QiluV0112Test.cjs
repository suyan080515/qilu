const test=require('node:test'),assert=require('node:assert/strict');
const life=require('../../outputs/事项收件箱-离线识别/campus-life');

test('多多驿站分站、多件、地址与平台',()=>{
  const rows=life.parseParcels('示例学院东区1栋101多多驿站\n地址：示例东区1栋\n待取件\nA-1234 12-3-4567\n2026-12-12\n手机尾号 1234\n多多买菜（示例西门自提点）\n凭运单号后五位 81920\n凭手机号或运单尾号 81921');
  assert.deepEqual(rows.map(r=>r.code),['A-1234','12-3-4567','81920','81921']);
  assert.ok(rows.every(r=>r.platform==='拼多多'));
  assert.equal(rows[0].station,'示例学院东区1栋101多多驿站');
  assert.equal(rows[1].address,'示例东区1栋');
  assert.equal(rows[2].station,'多多买菜(示例西门自提点)');
  assert.equal(rows[3].codeType,'waybill5');
});
test('多多买菜和自提点隐式码、显式码与手机过滤',()=>{
  const page=life.parseParcels('多多买菜\nB-20408\n示例自提点\n取件码 205-3-4102');
  assert.ok(page.every(r=>r.platform==='拼多多'));
  assert.deepEqual(page.map(r=>r.code),['B-20408','205-3-4102']);
  assert.deepEqual(life.parseParcels('拼多多驿站\n手机号后五位 81920\n手机尾号 1234\n2026-12-12'),[]);
  assert.equal(life.parseParcels('多多驿站\n凭手机号或运单尾号：81920')[0].code,'81920');
});
for(const android of [true,false])test('淘宝未连接时打开官方页 '+android,async()=>{
  let click;
  const calls=[];
  global.document={createElement:()=>({setAttribute(){},addEventListener(){}}),body:{append(){}},
    addEventListener(type,fn){if(type==='click')click=fn;}};
  life.mount({getState:()=>({parcels:[]}),current:()=>'',notify:m=>calls.push(m),
    native:android?{openExpressLogin:mode=>calls.push(mode)}:null});
  await click({target:{closest:()=>({dataset:{life:'orders'}})}});
  assert.deepEqual(calls,[android?'orders':'请在 Android 打开栖麓查看待收货快递']);
});
