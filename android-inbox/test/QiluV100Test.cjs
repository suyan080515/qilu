const test=require('node:test'), assert=require('node:assert/strict');
const life=require('../../outputs/事项收件箱-离线识别/campus-life');

test('多多驿站与查待收货共用描边按钮组，点击直达原 App', async t=>{
  const panel={}, calls=[];
  let click;
  global.document={body:{append(){}},createElement:()=>({setAttribute(){},addEventListener(){}}),
    addEventListener(type,fn){if(type==='click')click=fn}};
  t.after(()=>{delete global.document});
  const view=life.mount({school:{querySelector:()=>panel},current:()=>'parcels',
    getState:()=>({parcels:[]}),native:{openPickupTarget:target=>calls.push(target)},
    request:async()=>({}),notify:()=>{}});
  await view.refreshExpress();
  const primary=panel.innerHTML.match(/parcel-primary-actions">(.*?)<\/div>/)[1];
  const secondary=panel.innerHTML.match(/parcel-secondary-actions">(.*?)<\/div>/)[1];
  assert.match(primary,/class="outline" data-life="orders" *>查待收货/);
  const station=primary.match(/class="outline" data-life="(pickup)" data-target="(pdd_pending)">多多驿站/);
  assert.ok(station);
  assert.doesNotMatch(secondary,/pdd_pending|多多驿站|查待收货/);
  assert.match(secondary,/粘贴短信 \/ 截图.*手动添加/);
  await click({target:{closest:()=>({dataset:{life:station[1],target:station[2]}})}});
  assert.deepEqual(calls,['pdd_pending']);
});
