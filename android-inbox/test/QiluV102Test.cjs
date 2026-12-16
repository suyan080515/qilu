const test=require('node:test');
const assert=require('node:assert/strict');
const study=require('../../outputs/事项收件箱-离线识别/study-progress.js');
const ai=require('../../outputs/事项收件箱-离线识别/assistant-core.js');
const life=require('../../outputs/事项收件箱-离线识别/campus-life.js');
const sample='5. 背诵段落：↵\n U1（Text A）：Paras. 5/7      U2（Text A）：Paras. 5/6↵\n U4（Text A）：Paras. 5/7      U6（Text A）：Paras. 1/7↵';
const titles=['U1（Text A）：Paras. 5/7','U2（Text A）：Paras. 5/6','U4（Text A）：Paras. 5/7','U6（Text A）：Paras. 1/7'];
const modern='https://q.ujing.com.cn/ucqrc/index.html?cd=760401260802004062';
const legacy='http://q.ujing.com.cn/6d/index.html?cd=ABC-017';

test('双栏背诵任务保持标题、编号、段落、行内顺序和默认周期',()=>{
  const expected={planTitle:'背诵段落',cycle:'once',tasks:titles.map(title=>({title,cycle:'once'}))};
  for(const spaces of ['      ',' ','\t'])assert.deepEqual(study.parseStudyText(sample.replaceAll('      ',spaces)),expected);
  assert.deepEqual(study.parseStudyText('Unit 1 Text A Paras. 5/7 Unit 2 Text A Paras. 5/6').tasks.map(t=>t.title),
    ['Unit 1 Text A Paras. 5/7','Unit 2 Text A Paras. 5/6']);
  assert.equal(study.parseStudyText('Chapter 1 Intro Chapter 2 Practice').tasks.length,2);
  assert.equal(study.parseStudyText('UI (界面设计)').tasks[0].title,'UI (界面设计)');
});

test('真实截图离线 OCR 伪影、中文断词与 Ul 形近字容错',()=>{
  const realOcr='5. 背诵 段落 : «\nUl (Text A) : Paras. 5/7 U2 (Text A) : Paras. 5/6¢\nU4 (Text A) : Paras. 5/7 U6 (Text A) : Paras. 1/7¢';
  const parsed=study.parseStudyText(realOcr);
  assert.equal(parsed.planTitle,'背诵段落');
  assert.equal(parsed.cycle,'once');
  assert.deepEqual(parsed.tasks.map(t=>t.title),[
    'U1 (Text A) : Paras. 5/7',
    'U2 (Text A) : Paras. 5/6',
    'U4 (Text A) : Paras. 5/7',
    'U6 (Text A) : Paras. 1/7'
  ]);
});

test('检查更新首次失败且无缓存元数据时主按钮可点击重试检查',async t=>{
  const handlers={},dialog={setAttribute(){},addEventListener(){},open:false,close(){}},updatePanel={innerHTML:''};
  const original=global.document;
  global.document={createElement:()=>dialog,getElementById:id=>id==='update'?updatePanel:null,body:{append(){}},addEventListener:(name,fn)=>{handlers[name]=fn;}};
  t.after(()=>{global.document=original;});
  const routes=[];
  let checkedAtMs=Date.now();
  const view=life.mount({native:{},mine:{},updatePanel,school:{querySelector:()=>({})},getState:()=>({parcels:[],electricity:{},ujingMachines:[],ujingFavorites:[]}),
    save:()=>true,current:()=>'update',clockDay:()=>'2026-12-15',nextClasses:()=>[],notify(){},
    request:async route=>{
      routes.push(route);
      if(route==='update_check'&&routes.filter(r=>r==='update_check').length===1)throw new Error('网络暂不可用');
      return {currentName:'1.0.2',currentCode:37,checkedAtMs,available:false,phase:'idle',latest:routes.includes('update_check')&&routes.filter(r=>r==='update_check').length>1?{versionName:'1.0.2',source:'Gitee 国内源'}:null};
    }});
  view.render('update',true);
  await new Promise(r=>setTimeout(r,30));
  assert.match(updatePanel.innerHTML,/data-life="update-main"[^>]*>检查更新<\/button>/);
  assert.doesNotMatch(updatePanel.innerHTML,/data-life="update-main"\s+disabled/);
  await handlers.click({target:{closest:()=>({dataset:{life:'update-main'}})}});
  assert.equal(routes.filter(r=>r==='update_check').length,2);
  view.render('update',true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(routes.filter(r=>r==='update_check').length,2);
  await handlers.click({target:{closest:()=>({dataset:{life:'update-check'}})}});
  assert.equal(routes.filter(r=>r==='update_check').length,3);
  checkedAtMs=Date.now()-61000;
  view.render('update',true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(routes.filter(r=>r==='update_check').length,4);
  assert.equal(routes.filter(r=>r==='update_download').length,0);
});

test('周期、去重、上限和 Word 伪影',()=>{
  const shape=study.parseStudyText('五、每日学习计划：⏎\n- \u200b阅读¶• 阅读\n* 每周整理笔记\n工作日复盘');
  assert.equal(shape.planTitle,'每日学习计划');
  assert.equal(shape.cycle,'daily');
  assert.deepEqual(shape.tasks.map(t=>t.cycle),['daily','weekly','weekdays']);
  assert.equal(study.parseStudyText('(1) 每周复习：\n第一章 巩固 第二章 练习').tasks[1].cycle,'weekly');
  assert.equal(study.parseStudyText('每天学习单词').cycle,'daily');
  assert.equal(study.parseStudyText('每周写周记').cycle,'weekly');
  assert.equal(study.parseStudyText(Array.from({length:100},(_,i)=>'学习'+i).join('\n')).tasks.length,60);
  assert.deepEqual(study.parseStudyText(null).tasks,[]);
});

test('夙烟只返回清洗后的学习字段，并二次拆分模型误合并的条目',async()=>{
  const image='data:image/png;base64,AAAA';
  const result=await ai.extractStudy({image},async(system,input)=>{
    assert.match(system,/左右两列/);
    assert.equal(input[1].image_url.url,image);
    return {planTitle:'背诵段落：',extra:true,tasks:[{title:titles.slice(0,2).join(' '),cycle:'other'},
      {title:titles[0]},{title:'  '},{title:'每周听写',cycle:'weekly',account:'discard'}]};
  });
  assert.deepEqual(result,{planTitle:'背诵段落',tasks:[...titles.slice(0,2).map(title=>({title,cycle:'once'})),{title:'每周听写',cycle:'weekly'}]});
  await assert.rejects(ai.extractStudy({image:'data:text/plain;base64,AAAA'},()=>{}),{status:400});
});

test('桌面 /api/study 使用 POST、模型结果和同源校验',async t=>{
  const {createAssistantServer}=await import('../../outputs/事项收件箱-助手服务.mjs');
  const expected={planTitle:'课堂',tasks:[{title:'巩固第一单元',cycle:'weekly'}]};
  const server=createAssistantServer({key:'fixture',fetchImpl:async(url,options)=>{
    assert.match(JSON.parse(options.body).messages[0].content,/学习计划/);
    return Response.json({choices:[{message:{content:JSON.stringify(expected)}}]});
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port+'/api/study';
  const options={method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:'每周巩固第一单元'})};
  assert.deepEqual(await (await fetch(url,options)).json(),expected);
  assert.equal((await fetch(url)).status,405);
  assert.equal((await fetch(url,{...options,headers:{...options.headers,origin:'https://invalid.test'}})).status,403);
});

test('机身 URL、楼层和设备编号优先级，避免绑定冲突',()=>{
  assert.deepEqual(life.laundryTarget(modern),{kind:'cd',value:'760401260802004062'});
  assert.deepEqual(life.laundryTarget(modern+'&deviceId=D1&storeId=S1'),{kind:'storeId',value:'S1'});
  assert.equal(life.washerCode('760401260802004062'),modern);
  assert.equal(life.washerCode(legacy),legacy);
  assert.equal(life.washerCode(modern),modern);
  assert.equal(life.washerCode(modern+'&access_token=fixture'),'');
  assert.throws(()=>life.scannedMachine(modern,'',{deviceId:'new'},{deviceId:'old'}),/另一台/);
});

test('未登录和桌面直接通过实际扫码提交路径本地收藏，不调用设备查询',async t=>{
  const handlers={},dialog={setAttribute(){},addEventListener(){},open:true,close(){this.open=false;}};
  const original=global.document;
  global.document={createElement:()=>dialog,body:{append(){}},addEventListener:(name,fn)=>{handlers[name]=fn;}};
  t.after(()=>{global.document=original;});
  for(const native of [null,{}]){
    const saved={ujingMachines:[]},notifications=[],requests=[];
    life.mount({native,getState:()=>saved,save:patch=>Object.assign(saved,patch),current:()=>'workspace',
      request:async route=>{requests.push(route);},notify:msg=>notifications.push(msg)});
    for(const qrUrl of [modern,legacy]){
      dialog.open=true;
      const form=new FormData();
      form.append('qrUrl',qrUrl);
      form.append('label',qrUrl===legacy?'宿舍楼':'');
      const controls={setAttribute(){}};
      Object.assign(form,{dataset:{lifeForm:'machine-scan'},elements:{photo:{},qrUrl:{},label:{}},querySelector:()=>controls,isConnected:true});
      const OriginalFormData=global.FormData;
      global.FormData=class {constructor(source){return source;}};
      try {await handlers.submit({target:form,preventDefault(){}});}
      finally {global.FormData=OriginalFormData;}
    }
    assert.deepEqual(requests,[]);
    assert.deepEqual(saved.ujingMachines.map(row=>row.qrUrl),[modern,legacy]);
    assert.deepEqual(saved.ujingMachines.map(row=>row.name),['洗衣机 4062','宿舍楼']);
    assert.match(notifications[0],/可直接去支付宝/);
  }
});

test('未知图片头允许原生识别，超大位图关闭并拒绝',async t=>{
  const oldDetector=global.BarcodeDetector, oldBitmap=global.createImageBitmap;
  t.after(()=>{global.BarcodeDetector=oldDetector;global.createImageBitmap=oldBitmap;});
  let closed=0,width=100;
  global.createImageBitmap=async()=>({width,height:10000,close(){closed++;}});
  global.BarcodeDetector=class {async detect(){return [{rawValue:'https://invalid.test'},{rawValue:modern}];}};
  const blob=new Blob(['unknown-header']);
  assert.equal(await life.decodeWasherPhoto(blob),modern);
  width=10001;
  await assert.rejects(life.decodeWasherPhoto(blob),/像素/);
  assert.equal(closed,2);
});
