import importlib.util
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location("old",Path(__file__).with_name("qilu-v0100-chrome.py"))
old=importlib.util.module_from_spec(spec)
spec.loader.exec_module(old)
legacy,layout,previous=old.legacy,old.layout,old.previous
out=previous.OUTPUT/"qilu-v0113-evidence"
layout.EVIDENCE=out
out.mkdir(exist_ok=True)
checks=[]

def watch(page):
    errors=[]
    page.on("pageerror",lambda err:errors.append(str(err)))
    page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
    page.set_default_timeout(4500)
    def audit(name):
        page.wait_for_timeout(180)
        item=layout.verify_layout(page,page.viewport_size["width"],name,errors)
        assert not any(item[key] for key in ("overflow","blue","errors")) and item["scrollWidth"]==item["bounds"],item
        checks.append(item)
        return item
    return audit

def ui(browser,width):
    context=browser.new_context(viewport={"width":width,"height":920},locale="zh-CN",timezone_id="Asia/Shanghai")
    native=legacy.NATIVE.replace("138****0103","示例账号").replace('if(key==="request")','if(key==="openExpressLogin")return mode=>window.openMode=mode;if(key==="request")').replace('if(key==="request")','if(key==="syncTasks")return raw=>window.alarmSnapshot=JSON.parse(raw);if(key==="request")')
    context.add_init_script(native.replace('const denied=route','''if(route==="express_identity"){
      setTimeout(()=>window.__nativeInboxResult(id,200,JSON.stringify({code:"TEST-ONLY",expiresAt:Date.now()+60000,seconds:60})),0);return;
    }if(route==="express_status"){
      const account={connected:!!window.signedIn,label:window.signedIn?"d***o":""};
      setTimeout(()=>window.__nativeInboxResult(id,200,JSON.stringify({taobao:account,pdd:account,jd:account})),0);return;
    }const denied=route'''))
    p=context.new_page()
    p.clock.set_fixed_time("2026-12-12T10:00:00+08:00")
    audit=watch(p)
    p.goto(previous.PROTOTYPE.as_uri())
    p.evaluate('''()=>{
      localStorage.setItem('deadline-prototype-v1',JSON.stringify({tasks:[],parcels:[]}));
    }''')
    p.reload()
    def click(action):
        p.locator('[data-action='+action+']').first.click()
    click('show-mine')
    assert p.locator('#mine .life-service strong').all_text_contents()==['湖南师大教务 / 信息门户','U净洗衣账号','淘宝 / 菜鸟','拼多多','京东','快递短信自动提取']
    for mode in ['taobao','pdd','jd']:
        button=p.locator(f'#mine [data-life=express-connect][data-platform={mode}]')
        assert button.inner_text()=='去登录'
        button.click()
        assert p.evaluate('window.openMode')==mode
    audit('mine-offline')
    p.evaluate(r"""window.__orders(['京东物流\n京东驿站 取件码 Q-0000','拼多多\n多多驿站 取件码 Z-0000','拼多多\n多多驿站 取件码 Z-0000','淘宝 取件码 T-0000'])""")
    assert '已读取 3 页，新增 3 件快递' in p.inner_text('#feedback')
    click('show-school')
    p.locator('[data-target=parcels]').first.click()
    p.locator('#feedback').wait_for(state='hidden',timeout=6000)
    p.click('[data-tab=tools]')
    identity='[data-life=express-identity][data-platform=pdd]'
    p.click(identity)
    p.wait_for_selector('[data-life=pdd-app]')
    audit('pdd-choice')
    p.click('[data-life=pdd-login]')
    assert p.evaluate('window.openMode')=='pdd'
    p.evaluate('window.signedIn=true;window.__nativeExpressChanged(true)')
    p.wait_for_function("window.openMode==='pdd_id'")
    assert '拼多多 已连接' in p.inner_text('.express-platform-status')
    grid=p.locator('.pickup-grid button')
    assert grid.count()==6
    assert len(set(round(el.bounding_box()['y']) for el in grid.all()))==2
    assert len(set(round(el.bounding_box()['x']) for el in grid.all()))==3
    audit('tools')
    p.evaluate("window.openMode=''")
    p.click(identity)
    assert p.evaluate('window.openMode')=='pdd_id'
    p.click('[data-tab=pending]')
    p.evaluate('scrollTo(0,0)')
    body=p.inner_text('body')
    assert all(code in body for code in ['Q-0000','Z-0000','亮京东码','亮拼多多码']),body
    audit('parcels-pending')
    p.click('[data-life=orders]')
    assert p.evaluate("window.openMode==='orders'")
    p.click('.life-parcel [data-life=express-identity][data-platform=pdd]')
    assert p.evaluate("window.openMode==='pdd_id'")
    for platform in ['taobao','jd']:
        p.click(f'.life-parcel [data-life=express-identity][data-platform={platform}]')
        p.wait_for_selector('.parcel-identity-svg')
        p.click('.parcel-identity-dialog [data-life=close]')
    click('show-mine')
    for mode in ['taobao','pdd','jd']:
        assert p.locator(f'#mine [data-life=express-logout][data-platform={mode}]').inner_text()=='退出登录'
    audit('mine')
    context.close()
    print(width,'passed',flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(previous.CHROME),headless=True,args=["--allow-file-access-from-files"])
    for width in (320,390,768,1440):
        ui(browser,width)


    (out/'layout-checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf8')
    print('Chrome',browser.version,len(checks),'audits passed')
    browser.close()
