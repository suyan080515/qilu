"""Offline Chrome regression. Android and cloud responses are deterministic test doubles."""
import importlib.util
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("layout", Path(__file__).with_name("qilu-v050-chrome.py"))
layout = importlib.util.module_from_spec(spec)
spec.loader.exec_module(layout)
OUT = layout.OUTPUT/"qilu-v102-evidence"
OUT.mkdir(exist_ok=True)
layout.EVIDENCE = OUT
CHECKS = []
QR = ["https://q.ujing.com.cn/ucqrc/index.html?cd=760401260802004062",
      "https://q.ujing.com.cn/ucqrc/index.html?cd=760401260802003941"]
SAMPLE = "5. 背诵段落：↵\n U1（Text A）：Paras. 5/7      U2（Text A）：Paras. 5/6↵\n U4（Text A）：Paras. 5/7      U6（Text A）：Paras. 1/7↵"

NATIVE = """
window.calls=[];
window.buildInfo={currentName:'1.0.2',currentCode:37,available:false,phase:'idle',lastCheckedAt:'2026-12-15 18:05',
  latest:{versionName:'1.0.2',source:'Gitee 国内源',notes:['学习进度支持拍照导入双栏任务','U净洗衣机支持免登录收藏二维码'],apkSize:8647319,sha256:'a'.repeat(64)}};
window.AndroidInbox=new Proxy({}, {get(target,key){
  if(key==='openUJingPay')return (target,qr)=>window.pay=[target,qr];
  if(key!=='request')return ()=>false;
  return (id,route,raw)=>{
    const body=JSON.parse(raw||'{}');
    calls.push([route,body.target||'']);
    let data={},status=200;
    if(route==='status')data={enabled:!!window.cloud};
    if(route==='completion'){
      if(window.cloudFail){status=502;data={error:'连接中断'};}
      else data={planTitle:'图片学习',tasks:[{title:'Unit 1 Text A Unit 2 Text B',cycle:'daily'}]};
    }
    if(route==='ujing_status')data={connected:!!window.signed};
    if(route==='ujing_device_check'){status=502;data={error:'未查询到设备详情'};}
    if(route==='update_check'){
      buildInfo.available=true;
      buildInfo.latest.versionName='1.0.3';
    }
    if(route==='update_download')Object.assign(buildInfo,{phase:'downloading',percent:42,downloadedBytes:3631874,
         totalBytes:8647319,mirror:'国内加速镜像 1'});
    if(['update_status','update_download','update_check'].includes(route))data=buildInfo;
    if(route==='update_install')data=window.allowed?{launched:true}:{needsPermission:true,message:'请允许「栖麓」安装应用更新，授权后返回点击安装即可。'};
    setTimeout(()=>window.__nativeInboxResult(id,status,JSON.stringify(data)),20);
  };
}});
"""

# Use the same bundled QR encoder and a real JPEG input. Force the jsQR path.
SCANNER = """async ([value,small])=>{
  Object.defineProperty(window,'BarcodeDetector',{value:undefined,configurable:true});
  const qr=qrcode(0,'H');qr.addData(value);qr.make();
  const n=qr.getModuleCount(), canvas=document.createElement('canvas');
  canvas.width=small?860:2560;canvas.height=small?920:3200;
  const ctx=canvas.getContext('2d'),cell=small?8:12,size=cell*n;
  ctx.fillStyle='#ced4d0';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.translate(canvas.width*.71,canvas.height*.72);
  ctx.rotate(small?-.085:.12);ctx.transform(1,.04,.12,1,0,0);
  ctx.translate(-size/2,-size/2);
  ctx.fillStyle='white';ctx.fillRect(-cell*5,-cell*5,size+cell*10,size+cell*10);
  ctx.fillStyle='#17231d';
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(qr.isDark(i,j))ctx.fillRect(j*cell,i*cell,cell,cell);
  ctx.fillStyle='white';ctx.fillRect(size/2-cell*3.5,size/2-cell*3,cell*7,cell*6);
  ctx.fillStyle='#17231d';ctx.font='bold '+cell*4+'px sans-serif';ctx.textAlign='center';ctx.fillText('4G',size/2,size/2+cell*1.5);
  const blur=document.createElement('canvas');blur.width=canvas.width;blur.height=canvas.height;
  const draw=blur.getContext('2d');draw.filter='blur(1.1px)';draw.drawImage(canvas,0,0);
  const jpg=await new Promise(resolve=>blur.toBlob(resolve,'image/jpeg',.86));
  const app=new Uint8Array(60002);app.set([255,226,234,96]);
  const blob=small?jpg:new Blob([jpg.slice(0,2),app,app,app,app,app,jpg.slice(2)],{type:'image/jpeg'});
  const file=new File([blob],'washer.jpg',{type:'image/jpeg'});
  if(small)return await InboxLife.decodeWasherPhoto(file);
  const transfer=new DataTransfer();transfer.items.add(file);
  const input=document.querySelector('.washer-photo');
  input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  return [document.querySelector('[data-scan-status]').textContent,input.disabled];
}"""

STUDY_IMAGE = """()=>{
  const canvas=document.createElement('canvas');canvas.width=1650;canvas.height=420;
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1650,420);
  ctx.fillStyle='black';ctx.font='44px "Microsoft YaHei", sans-serif';
  ctx.fillText('5. 背诵段落：',60,78);
  for(const [i,text] of ['U1 (Text A): Paras. 5/7','U2 (Text A): Paras. 5/6','U4 (Text A): Paras. 5/7','U6 (Text A): Paras. 1/7'].entries()){
    ctx.fillText(text,i%2?860:60,i<2?204:330);
  }
  const transfer=new DataTransfer();
  const pixels=Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),c=>c.charCodeAt(0));
  transfer.items.add(new File([pixels],'study.png',{type:'image/png'}));
  const input=document.querySelector('[data-study-import] [name=image]');
  input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
}"""


def run(browser, width):
    context = browser.new_context(viewport={"width": width, "height": 920}, locale="zh-CN", timezone_id="Asia/Shanghai")
    context.add_init_script(NATIVE)
    page = context.new_page()
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda log: errors.append(log.text) if log.type == 'error' else None)
    page.goto(layout.PROTOTYPE.as_uri())
    page.evaluate("localStorage.setItem('deadline-prototype-v1',JSON.stringify({groups:[{id:'one',name:'课程',color:'#1F6E58'}],tasks:[],parcels:[],studyPlans:[],ledgerCategories:{expense:['宵夜','社团'],income:[]}}))")
    page.reload()
    click = page.click
    state = lambda: page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1'))")
    def audit(name):
        page.wait_for_timeout(200)
        result = layout.verify_layout(page, width, name, errors)
        assert not any(result[key] for key in ('overflow', 'blue', 'errors')) and result['scrollWidth'] == result['bounds'], result
        assert page.evaluate("""()=>[...document.querySelectorAll('dialog[open],dialog[open] form,.ledger-dialog-head,.category-add,.study-heading,#update')]
          .filter(el=>el.clientWidth).every(el=>el.scrollWidth<=el.clientWidth+1)"""), name
        CHECKS.append(result)

    click('[data-action=show-mine]')
    click('[data-life=manage-categories]')
    assert page.locator('.category-defaults span').count() == 10
    audit('expense')
    click('[data-life=category-tab][data-type=income]')
    assert page.locator('.category-defaults span').count() == 5
    audit('income-empty')
    field = '[data-life-form=category] [name=value]'
    page.eval_on_selector(field, """el=>{
      const data=new DataTransfer();data.setData('text/plain','这是一个明显超过十二个字的分类名称');
      el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    }""")
    assert '最多 12 字' in page.inner_text('[data-life-error]') and not page.input_value(field)
    page.fill(field, '奖学金')
    page.press(field, 'Enter')
    assert state()['ledgerCategories']['income'] == ['奖学金']
    assert page.input_value(field) == ''
    audit('income-added')
    page.fill(field, '工资')
    page.press(field, 'Enter')
    assert '已有' in page.inner_text('[data-life-error]')
    click('[data-life=delete-category]')
    assert page.locator('[data-type=income][aria-pressed=true]').count() == 1
    assert state()['ledgerCategories'] == {'expense': ['宵夜','社团'], 'income': []}, state()['ledgerCategories']
    click('[data-life=close]')

    click('[data-action=show-tasks]')
    click('[data-action=show-study]')
    click('[data-study=scan-import]')
    assert page.locator('[data-study-import] [name=cloud]').count() == 0
    page.fill('[data-study-import] textarea', SAMPLE)
    audit('study-input')
    click('[data-study-import] [type=submit]')
    assert page.input_value('[name=planName]') == '背诵段落'
    assert page.locator('.study-review-rows li').count() == 4
    assert not state()['studyPlans']
    audit('study-review')
    click('[data-period=weekly]')
    assert page.eval_on_selector_all('.study-review-rows select', 'els=>els.every(el=>el.value==="weekly")')
    page.locator('.study-review-rows select').first.select_option('daily')
    page.locator('.study-review-rows [type=checkbox]').last.uncheck()
    click('[data-add-row]')
    page.locator('.study-review-rows [data-remove]').last.click()
    assert '3 项' in page.inner_text('[data-study-review] [type=submit]')
    click('[data-study-review] [type=submit]')
    assert [row['cycle'] for row in state()['studyPlans'][0]['tasks']] == ['daily','weekly','weekly']
    click('[data-study=scan-plan]')
    page.fill('[data-study-import] textarea', SAMPLE)
    click('[data-study-import] [type=submit]')
    assert page.input_value('[name=planId]') == state()['studyPlans'][0]['id']
    assert '1 项' in page.inner_text('[data-study-review] [type=submit]')
    click('[data-study-review] [type=submit]')
    assert len(state()['studyPlans'][0]['tasks']) == 4
    audit('study-saved')

    if width == 390:
        page.evaluate("window.cloud=true;window.__refreshAssistantConnection()")
        page.wait_for_timeout(120)
        for fail in (False,True):
            page.evaluate("value=>window.cloudFail=value", fail)
            click('[data-study=scan-import]')
            assert page.is_checked('[name=cloud]')
            page.evaluate(STUDY_IMAGE)
            click('[data-study-import] [type=submit]')
            page.wait_for_selector('[data-study-review]', timeout=40000)
            number = page.locator('.study-review-rows li').count()
            if fail:
                print('Offline OCR task count:', number, flush=True)
                assert number == 4 and '本机识别' in page.inner_text('[data-study-review]'), page.eval_on_selector_all('.study-review-rows input.input','els=>els.map(el=>el.value)')
                assert page.input_value('[name=planName]') == '背诵段落'
                cells = page.eval_on_selector_all('.study-review-rows input.input','els=>els.map(el=>el.value)')
                for cell,unit,paras in zip(cells,['U1','U2','U4','U6'],['5/7','5/6','5/7','1/7']):
                    assert unit in cell and paras in cell, cell
                audit('study-local-ocr')
            else:
                assert number == 2
            click('[data-again]')
            click('[data-dismiss]')
            assert len(state()['studyPlans']) == 1

    layout.campus(page,'ujing')
    click('[data-life=machine-scan]')
    audit('washer')
    page.fill('[name=qrUrl]','https://example.invalid/washer')
    click('[data-life-form=machine-scan] [type=submit]')
    assert '有效设备码' in page.inner_text('[data-life-error]')
    assert not state().get('ujingMachines')
    page.fill('[name=qrUrl]','')
    assert page.evaluate(SCANNER,[QR[1],True]) == QR[1]
    assert page.evaluate(SCANNER,[QR[0],False]) == ['正在识别机身二维码…',True]
    page.wait_for_selector('.washer-row', timeout=25000)
    assert state()['ujingMachines'][0]['qrUrl'] == QR[0]
    assert page.evaluate("!calls.some(x=>x[0]==='ujing_device_check')")
    click('[data-life=machine-pay]')
    assert page.evaluate('window.pay') == ['alipay',QR[0]]
    audit('washer-saved')
    page.evaluate('window.signed=true')
    click('[data-action=show-mine]')
    page.wait_for_timeout(100)
    layout.campus(page,'ujing')
    page.wait_for_timeout(100)
    click('[data-life=machine-scan]')
    page.fill('[name=qrUrl]',QR[1])
    click('[data-life-form=machine-scan] [type=submit]')
    page.wait_for_selector('dialog[open]',state='hidden')
    assert state()['ujingMachines'][1]['qrUrl'] == QR[1]
    assert page.evaluate("calls.some(x=>x[0]==='ujing_device_check')")

    click('[data-action=show-mine]')
    page.locator('#feedback').wait_for(state='hidden',timeout=6000)
    click('[data-target=update]')
    page.wait_for_selector('.update-status-card h2:text("已是最新")')
    assert page.locator('[data-life=update-main]').is_disabled()
    audit('latest')
    click('[data-life=update-check]')
    page.wait_for_selector('.update-status-card h2:text("发现新版本")')
    assert page.inner_text('[data-life=update-main]') == '下载并安装'
    assert page.locator('[data-life=update-link][data-target=gitee]').count() == 0
    audit('available')
    page.evaluate("buildInfo.latest.giteeApkUrl='https://gitee.com/serenitysuyan515/qilu/releases/download/v1.0.3/v1.0.3.apk'")
    click('[data-life=update-check]')
    page.wait_for_selector('[data-life=update-link][data-target=gitee]')
    for target in ('gitee','fast','github'):
        click('[data-life=update-link][data-target='+target+']')
        page.wait_for_timeout(60)
    assert page.evaluate("calls.filter(x=>x[0]==='update_open_url').map(x=>x[1])") == ['gitee','fast','github']
    click('[data-life=update-main]')
    page.wait_for_selector('.update-progress[aria-valuenow="42"]')
    audit('progress')
    page.evaluate("buildInfo.phase='ready'")
    page.wait_for_selector('.update-hint')
    page.wait_for_timeout(500)
    assert page.evaluate("calls.filter(x=>x[0]==='update_install').length") == 1
    assert '请允许' in page.inner_text('.update-hint')
    audit('permission')
    page.evaluate('window.allowed=true')
    click('[data-life=update-main]')
    page.wait_for_selector('.update-hint:text("已打开系统安装器")')
    page.evaluate('window.__nativeBackInbox()')
    assert page.is_visible('#mine') and '有新版本' in page.inner_text('[data-target=update]')
    click('[data-target=update]')
    click('.update-heading [data-target=mine]')
    assert page.is_visible('#mine')
    # An abandoned download must never launch an installer from a different screen.
    if width == 390:
        page.evaluate("Object.assign(buildInfo,{phase:'error',error:'安装包校验失败，请重新下载。'})")
        click('[data-target=update]')
        page.wait_for_selector('.update-status-card [role=alert]')
        audit('verification-failure')
        page.evaluate("buildInfo.error=''")
        click('[data-life=update-main]')
        page.wait_for_selector('.update-progress[aria-valuenow="42"]')
        page.evaluate('window.__nativeBackInbox()')
        page.evaluate("buildInfo.phase='ready'")
        page.wait_for_timeout(700)
        assert page.evaluate("calls.filter(x=>x[0]==='update_install').length") == 2
    assert not errors, errors
    context.close()
    print(width, 'passed', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=str(layout.CHROME),args=['--allow-file-access-from-files'])
        for w in (320,390,768,1440):
            run(browser,w)
        (OUT/'layout-checks.json').write_text(json.dumps(CHECKS,ensure_ascii=False,indent=2),encoding='utf-8')
        print('Chrome', browser.version, len(CHECKS), 'audits passed')
        browser.close()
