const test=require('node:test'),assert=require('node:assert/strict');
const life=require('../../outputs/事项收件箱-离线识别/campus-life');
global.qrcode=require('../../outputs/事项收件箱-离线识别/qrcode');

test('待取和查件入口按平台分流，网页提示使用 Android',async()=>{
  const panel={},calls=[],image={replaceChildren(){this.innerHTML=''}};
  let click,close;
  const dialog={setAttribute(){},addEventListener(_,fn){close=fn},showModal(){this.open=true},
    querySelector:key=>key==='[data-identity-image]'?image:{}};
  global.document={body:{append(){}},createElement:()=>dialog,addEventListener(type,fn){if(type==='click')click=fn}};
  const act=(life,extra={})=>click({target:{closest:()=>({dataset:{life,...extra}})}});
  const opts={school:{querySelector:()=>panel},current:()=>'parcels',notify:m=>calls.push(m),
    getState:()=>({parcels:[]}),native:{openPickupTarget:t=>calls.push(t),openExpressLogin:m=>calls.push(m)},
    request:async(route,args)=>{
      if(route==='express_status')return Object.fromEntries(['taobao','jd','pdd'].map(k=>[k,{connected:true}]));
      assert.equal(route,'express_identity');
      calls.push(args.platform);
      return {code:'TEST-ONLY',seconds:60,expiresAt:Date.now()+60000};
    }};
  const view=life.mount(opts);
  await view.refreshExpress();
  assert.match(panel.innerHTML,/data-life="orders"\s*>查待收货/);
  assert.match(panel.innerHTML,/data-life="pickup" data-target="pdd_pending">多多驿站/);
  await act('orders');
  await act('pickup',{target:'pdd_pending'});
  await act('express-identity',{platform:'pdd'});
  assert.ok(!dialog.open);
  await act('parcel-tab',{tab:'tools'});
  assert.match(panel.innerHTML,/data-platform="pdd".*拼多多身份码/);
  await act('express-identity',{platform:'pdd'});
  assert.ok(!dialog.open);
  for(const platform of ['taobao','jd']){
    await act('express-identity',{platform});
    try{
      assert.ok(dialog.open);
      assert.match(image.innerHTML,/parcel-identity-svg/);
    }finally{dialog.open=false;close();}
  }
  assert.deepEqual(calls,['orders','pdd_pending','pdd_code','pdd_code','taobao','jd']);
  await life.mount({...opts,native:null}).showIdentity('pdd');
  assert.equal(calls.at(-1),'请在 Android 打开栖麓或从原 App 亮码。');
});
