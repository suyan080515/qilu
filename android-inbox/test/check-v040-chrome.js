const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

const pages=[
  ['tasks','workspace','show-workspace'],['intake','intake','show-intake'],
  ['campus-home','campus-home','show-school'],
  ...['schedule','rooms','parcels','ujing','electricity','library','academic','exams','venues']
    .map(page=>[page==='academic'?'grades':page,page,null]),
  ['ledger','ledger','show-ledger'],['mine','mine','show-mine']
];

async function main() {
  const output=path.resolve('outputs/qilu-v040-evidence');
  await fs.mkdir(output,{recursive:true});
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'qilu-chrome-'));
  const browser=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless=new','--hide-scrollbars','--no-first-run','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
    {stdio:'ignore',windowsHide:true});
  let client;
  try {
    let port;
    for(let tries=0;!port&&tries<100;tries++) {
      port=(await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8').catch(()=>'' )).split('\n')[0];
      if(!port) await wait(70);
    }
    assert.ok(port,'Chrome DevTools did not start');
    const [tab]=await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json());
    client=new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{client.addEventListener('open',resolve,{once:true});client.addEventListener('error',reject,{once:true});});
    const pending=new Map(),errors=[];
    let next=0;
    client.addEventListener('message',event=>{
      const packet=JSON.parse(event.data);
      if(packet.id&&pending.has(packet.id)) {
        pending.get(packet.id)(packet);pending.delete(packet.id);
      } else if(packet.method==='Runtime.exceptionThrown') errors.push(packet.params.exceptionDetails.exception?.description||packet.params.exceptionDetails.text);
      else if(packet.method==='Runtime.consoleAPICalled'&&packet.params.type==='error') errors.push(packet.params.args.map(arg=>arg.value||arg.description).join(' '));
      else if(packet.method==='Log.entryAdded'&&packet.params.entry.level==='error') errors.push(packet.params.entry.text);
    });
    const send=(method,params={})=>new Promise((resolve,reject)=>{
      const id=++next;
      pending.set(id,packet=>packet.error?reject(Error(packet.error.message)):resolve(packet.result));
      client.send(JSON.stringify({id,method,params}));
    });
    const run=async expression=>{
      const value=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(value.exceptionDetails) throw Error(value.exceptionDetails.exception?.description||value.exceptionDetails.text);
      return value.result.value;
    };
    await send('Page.enable');await send('Runtime.enable');await send('Log.enable');

    const seed=await send('Page.addScriptToEvaluateOnNewDocument',{source:
      'localStorage.setItem("deadline-prototype-v1", JSON.stringify(('+fixture.toString()+')()));'});
    const file=pathToFileURL(path.resolve('outputs/事项收件箱-交互原型.html')).href;
    await send('Page.navigate',{url:file});
    for(let i=0;i<50;i++) {
      if(await run('document.body?.dataset.page==="workspace"')) break;
      await wait(100);
    }
    assert.equal(await run('document.body?.dataset.page'),'workspace',errors.join('\n')||'App did not initialize');
    const click=selector=>run('document.querySelector('+JSON.stringify(selector)+').click()');
    const checks=[];
    for(const width of [320,390,768,1440]) {
      const height=width===320?800:width===390?900:1000;
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      for(const [name,page,action] of pages) {
        if(page==='workspace') await click('[data-action=show-tasks]');
        if(action) await click('[data-action="'+action+'"]');
        else {
          await click('[data-action=show-school]');
          await click('.life-tile[data-target="'+page+'"]');
          if(page==='rooms'&&await run('Boolean(document.querySelector("[data-campus=live-demo]"))')) await click('[data-campus=live-demo]');
          if(page==='ujing'&&await run('Boolean(document.querySelector("[data-life=demo]"))')) await click('[data-life=demo]');
        }
        await wait(55);
        const result={name,width,...await run('('+inspect.toString()+')()')};
        checks.push(result);
        assert.equal(result.page,page);
        if((width===390||width===1440)) {
          const image=await send('Page.captureScreenshot',{format:'png'});
          await fs.writeFile(path.join(output,(width===390?'mobile-':'desktop-')+name+'.png'),Buffer.from(image.data,'base64'));
        }
      }
    }

    const flows=[];
    await click('[data-action=show-ledger]');
    assert.ok(await run('document.querySelector("#ledger .ledger-totals").textContent.includes("−¥25.00")'));
    await click('[data-action=show-school]');
    assert.equal(await run('getComputedStyle(document.querySelector(".life-grid")).gridTemplateColumns.split(" ").length'),3);
    await click('.life-tile[data-target=rooms]');
    await click('[data-campus=live-period][data-value=p34]');
    assert.equal(await run('document.querySelectorAll(".campus-occupancy").length'),1);
    assert.equal(await run('document.querySelector(".campus-occupancy").children.length'),13);
    await click('[data-action=show-school]');
    await click('.life-tile[data-target=venues]');
    await click('[data-life=venue-add]');
    await run('(()=>{const f=document.querySelector("[data-life-form=venue]");f.elements.name.value="南院羽毛球馆";f.elements.date.value=new Date(Date.now()+86400000+28800000).toISOString().slice(0,10);f.elements.start.value="15:00";f.elements.end.value="16:00";f.requestSubmit();})()');
    assert.match(await run('document.querySelector("#venues .room-list").textContent'),/南院羽毛球馆.*提前 30 分钟提醒/);
    flows.push('实时教室演示的节次筛选与场馆预约待办闭环通过');
    await click('[data-action=show-school]');
    await click('.life-tile[data-target=parcels]');
    await click('#parcels [data-life=pick]');
    assert.equal(await run('document.querySelectorAll("#parcels > .life-parcel").length'),1);
    await click('[data-life=undo-pick]');
    assert.equal(await run('document.querySelectorAll("#parcels > .life-parcel").length'),2);
    await click('[data-life=parcel-import]');
    await run('document.querySelector("[data-life-form=parcel-import] textarea").value="【京东】快递到天马驿站，取件码 ABC123。";document.querySelector("[data-life-form=parcel-import]").requestSubmit()');
    assert.equal(await run('document.querySelectorAll("#parcels > .life-parcel").length'),3);
    flows.push('快递已取、撤销与批量导入正常');
    await click('[data-action=show-school]');
    await click('.life-tile[data-target=electricity]');
    await click('[data-life=electric-add]');
    await run('document.querySelector("[data-life-form=electric-add] [name=units]").value="12";document.querySelector("[data-life-form=electric-add]").requestSubmit()');
    assert.match(await run('document.querySelector("#electricity .life-badge").textContent'),/低于 20 度/);
    flows.push('录入余量后显示低余额提示');
    await click('[data-action=show-mine]');
    await click('[data-life=manage-categories]');
    await run('document.querySelector("[data-life-form=category] [name=value]").value="猫粮";document.querySelector("[data-life-form=category]").requestSubmit()');
    assert.match(await run('document.querySelector("[data-life-form=category]").textContent'),/猫粮/);
    await click('[data-life=delete-category]');
    assert.doesNotMatch(await run('document.querySelector("[data-life-form=category]").textContent'),/猫粮/);
    await click('[data-life=close]');
    flows.push('从「我的」新增及删除自定义分类');
    await click('[data-action=show-school]');
    await click('.life-tile[data-target=ujing]');
    assert.equal(await run('Math.abs(document.querySelector(".life-laundry-actions").getBoundingClientRect().width-document.querySelector("[data-life=pay]").getBoundingClientRect().width)<1'),true);
    assert.match(await run('document.querySelector("#ujing .power-hero linearGradient").id'),/preview/);
    assert.match(await run('document.querySelector("#ujing [data-target=electricity]").textContent'),/查看电费详情/);
    assert.equal(await run('document.querySelector("#ujing select[name=campus]").options.length'),7);
    assert.equal(await run('document.querySelector("#ujing input[name=keyword]").value'),'');
    await click('[data-life=device-bind]');
    assert.ok(await run('document.querySelector("[data-life-form=device-bind]").checkVisibility()'));
    await click('[data-life=close]');
    await click('[data-life=demo-full]');
    await click('[data-life=watch]');
    assert.match(await run('document.querySelector("[data-life=watch]").textContent'),/停止盯店/);
    await click('[data-life=watch]');
    flows.push('演示满员时可开启并停止盯店');
    await click('[data-life=wash-reminder]');
    await run('document.querySelector("[data-life-form=wash]").requestSubmit()');
    assert.equal(await run('JSON.parse(localStorage.getItem("deadline-prototype-v1")).tasks.at(-1).alarmLeadMinutes'),0);
    flows.push('洗衣倒计时进入事项并使用到点响铃规则');
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:seed.identifier});
    await run('const snapshot=JSON.parse(localStorage.getItem("deadline-prototype-v1"));snapshot.electricity.history=[];localStorage.setItem("deadline-prototype-v1",JSON.stringify(snapshot));');
    await send('Page.reload');
    for(let i=0;i<50;i++) {
      if(await run('document.readyState==="complete"&&document.body?.dataset.page==="workspace"')) break;
      await wait(100);
    }
    await click('[data-action=show-school]');
    await click('.life-tile[data-target=electricity]');
    assert.match(await run('document.querySelector("#electricity .life-badge").textContent'),/暂无读数 · 阈值 20 度/);
    flows.push('核对负结余格式、桌面三列、洗衣按钮、电费渐变和空态');
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:false});
    await click('[data-action=show-school]');
    await click('.life-tile[data-target=venues]');
    await wait(80);
    const venueCapture=await send('Page.captureScreenshot',{format:'png'});
    await fs.writeFile(path.join(output,'mobile-venues-registration.png'),Buffer.from(venueCapture.data,'base64'));
    await click('[data-action=show-school]');
    await click('.life-tile[data-target=ujing]');
    await run('document.querySelector("[data-life-form=search]").scrollIntoView({block:"center"})');
    await wait(80);
    const laundryCapture=await send('Page.captureScreenshot',{format:'png'});
    await fs.writeFile(path.join(output,'mobile-ujing-location.png'),Buffer.from(laundryCapture.data,'base64'));
    await fs.writeFile(path.join(output,'chrome-checks.json'),JSON.stringify({checks,errors,flows},null,2));
    await fs.writeFile(path.join(output,'chrome-flows.txt'),flows.join('\n')+'\n');
    const problems=checks.filter(result=>result.overflow>0||result.blue.length||!result.navOnOneLine);
    console.log(JSON.stringify({checks:checks.length,problems,errors,flows},null,2));
    assert.deepEqual(errors,[]);
    assert.deepEqual(problems,[]);
  } finally {
    client?.close();
    const exited=new Promise(resolve=>browser.once('exit',resolve));
    browser.kill();
    await Promise.race([exited,wait(1500)]);
    await fs.rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:120}).catch(()=>{});
  }
}

function fixture() {
  const now=new Date(Date.now()+8*3600000);
  const days=offset=>new Date(now.getTime()+offset*86400000).toISOString().slice(0,10);
  return {groups:[{id:'course',name:'课程',color:'#1F6E58',priority:'high'}],
    tasks:[{id:'t',groupId:'course',title:'提交课程报告',time:days(1)+'T14:00',type:'截止',priority:'high',sourceKind:'exam'}],
    schedule:{weekStart:days(-1),courses:[{id:'c',weekday:now.getUTCDay()||7,name:'高等数学',start:'23:55',end:'23:59',location:'理学院205',fromWeek:1,toWeek:20}]},
    ledger:[{id:'l',type:'expense',category:'餐饮',amount:2500,date:days(0),note:'午饭'}],grades:{entries:[],gpa:''},
    parcels:[{id:'p1',code:'3-2-1048',station:'南院菜鸟驿站',platform:'淘宝',picked:false},{id:'p2',code:'8-1-5021',station:'南院菜鸟驿站',platform:'拼多多',picked:false}],
    electricity:{campus:'二里半',building:'3 栋',room:'412',threshold:20,history:[73.8,70.7,65.1,62,56.1,52.8,48.6].map((units,i)=>({date:days(i-6),units,amount:null}))}};
}

function inspect() {
  const button=[...document.querySelectorAll('.navigation button')];
  const blue=[];
  const pick=color=>{
    const values=color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if(!values)return false;
    const [red,green,b]=values.slice(1).map(Number);
    return b>red+30&&b>green+24&&green>red-16;
  };
  for(const element of document.querySelectorAll('body *')) {
    if(!element.getClientRects().length||element.closest('.color-popover,.color-picker,.palette,[data-task-id]'))continue;
    const style=getComputedStyle(element);
    if([style.color,style.backgroundColor,style.borderTopColor,style.borderLeftColor].some(pick)) blue.push(element.tagName+'.'+element.className);
  }
  return {page:document.body.dataset.page,overflow:document.documentElement.scrollWidth-innerWidth,blue:[...new Set(blue)].slice(0,10),
    navOnOneLine:button.every(item=>item.getBoundingClientRect().top===button[0].getBoundingClientRect().top)
      &&button.at(-1).getBoundingClientRect().right<=innerWidth};
}

main().catch(error=>{console.error(error);process.exitCode=1;});
