const test=require('node:test'),assert=require('node:assert/strict');
const life=require('../../outputs/事项收件箱-离线识别/campus-life');
test('京东和拼多多待收货页按平台识别',()=>{
  for(const title of ['京东物流','京东','京东快递','京东驿站','拼多多','多多驿站','多多买菜']){
    for(const text of ['取件码 Z-0000','运单号后五位 00000']){
      const rows=life.parseParcels(title+'\n待收货\n查看物流\n'+text);
      assert.equal(rows.length,1);
      assert.equal(rows[0].platform,title.startsWith('京东')?'京东':'拼多多');
      assert.equal(rows[0].codeType,text.includes('运单')?'waybill5':'pickup');
    }
  }
});
test('三平台账号管理与拼多多原 App 亮码',async()=>{
  const calls=[],mine={},dialog={setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false}};
  let connected=false;
  global.document={body:{append(){}},createElement:()=>dialog,addEventListener(){}};
  const view=life.mount({mine,getState:()=>({parcels:[]}),current:()=>'',native:{
    academicSignedIn:()=>false,todayWidgetInstalled:()=>false,alarmPermission:()=>false,
    openExpressLogin:m=>calls.push(m),openPickupTarget:m=>calls.push(m)},
    request:async()=>Object.fromEntries(['taobao','pdd','jd'].map(key=>[key,{connected,label:'d***o'}]))});
  for(connected of [false,true]){
    await view.refreshExpress(connected);
    view.render('mine');
    assert.doesNotMatch(mine.innerHTML,/打开 App/);
    for(const platform of ['taobao','pdd','jd'])
      assert.ok(mine.innerHTML.includes('data-life="express-'+(connected?'logout':'connect')+'" data-platform="'+platform+'">'+(connected?'退出登录':'去登录')));
    await view.showIdentity('pdd');
    assert.ok(!dialog.open);
  }
  assert.deepEqual(calls,['pdd_code','pdd_code']);
});
test('批量正文各页独立解析，合并去重，卡片按平台亮码',()=>{
  const panel={},state={parcels:[]},messages=[];
  let serial=0;
  global.document={body:{append(){}},createElement:()=>({setAttribute(){},addEventListener(){}}),addEventListener(){}};
  const view=life.mount({school:{querySelector:()=>panel},current:()=>'',getState:()=>state,newId:()=>String(++serial),
    save:p=>Object.assign(state,p),notify:m=>messages.push(m)});
  const pages=['京东驿站\n取件码 Q-0000','拼多多\n取件码 Z-0000','淘宝 取件码 T-0000','菜鸟 取件码 C-0000'];
  view.importOrders([...pages,pages[0]]);
  assert.deepEqual(messages,['已读取 4 页，新增 4 件快递']);
  assert.notEqual(state.parcels[0].station,state.parcels[1].station);
  view.importOrders(pages);
  assert.equal(messages.at(-1),'已读取 4 页，新增 0 件快递');
  view.render('parcels');
  assert.match(panel.innerHTML,/data-life="pickup" data-target="pdd_pending">多多驿站/);
  const actions=[...panel.innerHTML.matchAll(/data-life="express-identity" data-platform="(\w+)">(亮[^<]+码)/g)];
  assert.deepEqual(actions.map(m=>m[1]+m[2]).sort(),['jd亮京东码','pdd亮拼多多码','taobao亮淘宝码','taobao亮淘宝码']);
});
