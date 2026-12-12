const test=require('node:test'),assert=require('node:assert/strict');
const life=require('../../outputs/事项收件箱-离线识别/campus-life');
test('多站多码、日期与手机尾号',()=>{
  const rows=life.parseParcels('示例西门菜鸟驿站\n手机尾号 1234\n205-3-4102 B-20408\n2026-12-12\n示例学院东区1栋101拼多多驿站\n本人收件尾号 2345\n取件码 81920');
  assert.deepEqual(rows.map(r=>[r.station,r.code,r.tail]),[
    ['示例西门菜鸟驿站','205-3-4102',''],['示例西门菜鸟驿站','B-20408',''],['示例学院东区1栋101拼多多驿站','81920','']]);
  assert.equal(life.parseParcels('快递取件码 B-20408\n运单尾号 81920')[0].tail,'81920');
  assert.equal(life.parseParcels('快递 手机号尾号 1234，运单尾号 81920，取件码 B-20408')[0].tail,'81920');
});
function fixture(connected,granted,prior){
  global.document={createElement:()=>({setAttribute(){},addEventListener(){}}),body:{append(){}},addEventListener(){}};
  const mine={},state={parcels:[]},calls=[];
  const view=life.mount({mine,getState:()=>state,current:()=>'',notify(){},newId:()=>String(state.parcels.length),
    save:patch=>Object.assign(state,patch),native:{
      academicSignedIn:()=>false,todayWidgetInstalled:()=>false,alarmPermission:()=>false,
      smsPermissionStatus:()=>prior,requestSmsScan(){
        calls.push('sms');
        if(granted===null)return;
        queueMicrotask(()=>view.receiveSms(['示例西门菜鸟驿站 取件码 B-20408'],granted));
      }
    },request:async route=>{
      calls.push(route);
      if(route==='express_status')return {taobao:{connected}};
      return {results:{taobao:{count:1}},items:[{code:'205-3-4102',station:'示例东门店'}]};
    }});
  return {mine,view,calls,state};
}
test('我的三项快递账号',()=>{
  const {mine,view}=fixture(false,false,false);
  view.render('mine');
  assert.match(mine.innerHTML,/拼多多/);
  assert.deepEqual([...mine.innerHTML.matchAll(/data-platform="(\w+)"/g)].map(m=>m[1]),['taobao','pdd','jd']);
});
for(const [connected,granted,prior] of [[true,false,false],[true,true,true],[false,true,false],[false,true,true]]){
  test('一键查件 '+JSON.stringify({connected,granted,prior}),async()=>{
    const {view,calls,state}=fixture(connected,granted,prior);
    const result=await view.syncExpress();
    assert.equal(calls.filter(c=>c==='sms').length,1);
    assert.equal(calls.includes('express_sync_all'),connected);
    assert.ok(result.includes(granted?'短信 1 件':'短信未授权'),result);
    assert.equal(state.parcels.length,Number(connected)+Number(granted));
  });
}
test('短信超时后仍可返回云端结果并再次查询',async t=>{
  const {view,calls}=fixture(true,null,false);
  t.mock.method(global,'setTimeout',(fn,ms)=>{assert.equal(ms,9000);queueMicrotask(fn);});
  for(let i=0;i<2;i++)assert.equal(await view.syncExpress(),'淘宝 / 菜鸟 1 件 · 短信扫描超时');
  assert.equal(calls.filter(c=>c==='sms').length,2);
});
test('站名在行首时保留分店名',()=>{
  const rows=life.parseParcels('菜鸟驿站（示例西门店）\nB-20408\n服务站（示例东门店）\n205-3-4102');
  assert.deepEqual(rows.map(r=>r.station),['菜鸟驿站(示例西门店)','服务站(示例东门店)']);
});
