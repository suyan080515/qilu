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
out=previous.OUTPUT/"qilu-v0112-evidence"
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
    context.add_init_script(legacy.NATIVE.replace("138****0103","示例账号").replace('if(key==="request")','if(key==="openExpressLogin")return mode=>window.openMode=mode;if(key==="request")').replace('if(key==="request")','if(key==="syncTasks")return raw=>window.alarmSnapshot=JSON.parse(raw);if(key==="request")'))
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
    p.evaluate(r"""window.__orders('示例学院东区1栋101多多驿站\n地址：示例东区1栋\nB-20408 205-3-4102\n多多买菜(示例西门店)\n凭运单号后五位 81920')""")
    click('show-school')
    p.locator('[data-target=parcels]').first.click()
    p.locator('#feedback').wait_for(state='hidden',timeout=6000)
    p.evaluate('scrollTo(0,0)')
    assert not p.locator('#life-scan').count()
    assert p.inner_text('[data-life=express-sync]')=='一键查询全部快递'
    assert p.inner_text('[data-life=orders]')=='查驿站 / 待收货'
    assert p.locator('.parcel-code').first.bounding_box()['y']<560
    body=p.inner_text('body')
    assert '扫短信' not in body and '示例学院东区1栋101多多驿站' in body,body
    assert all(code in body for code in ['B-20408','205-3-4102','81920']),body
    audit('parcels-pending')
    p.click('[data-life=orders]')
    assert p.evaluate("window.openMode==='orders'")
    def color(el):
        return el.evaluate('e=>getComputedStyle(e).backgroundColor')
    click('show-mine')
    assert p.locator('#mine .life-service strong').all_text_contents()==['湖南师大教务 / 信息门户','U净洗衣账号','淘宝 / 菜鸟','京东','快递短信自动提取']
    assert color(p.locator('#mine .life-switch'))=='rgb(203, 211, 206)'
    audit('mine')
    p.click('#mine .life-switch')
    p.wait_for_selector('#mine .life-switch[aria-checked=true]')
    p.wait_for_timeout(300)
    assert color(p.locator('#mine .life-switch'))=='rgb(31, 110, 88)'
    context.close()
    print(width,'passed',flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(previous.CHROME),headless=True,args=["--allow-file-access-from-files"])
    for width in (320,390,768,1440):
        ui(browser,width)


    (out/'layout-checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf8')
    print('Chrome',browser.version,len(checks),'audits passed')
    browser.close()
