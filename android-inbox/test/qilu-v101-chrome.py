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
out=previous.OUTPUT/"qilu-v101-evidence"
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
    native=legacy.NATIVE.replace("138****0103","示例账号").replace('if(key==="request")','if(key==="openPickupTarget")return target=>window.pickupTarget=target;if(key==="openExpressLogin")return mode=>window.openMode=mode;if(key==="request")').replace('if(key==="request")','if(key==="syncTasks")return raw=>window.alarmSnapshot=JSON.parse(raw);if(key==="request")')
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
    assert p.evaluate("window.pickupTarget==='pdd_code' && !document.querySelector('dialog[open]')")
    p.evaluate("window.pickupTarget='';window.signedIn=true;window.__nativeExpressChanged(true)")
    p.wait_for_function("document.querySelector('.express-platform-status').innerText.includes('拼多多 已连接')")
    grid=p.locator('.pickup-grid button')
    assert grid.count()==6
    assert len(set(round(el.bounding_box()['y']) for el in grid.all()))==2
    assert len(set(round(el.bounding_box()['x']) for el in grid.all()))==3
    audit('tools')
    p.evaluate("window.openMode=''")
    p.click(identity)
    assert p.evaluate("window.pickupTarget==='pdd_code' && !document.querySelector('dialog[open]')")
    p.click('[data-tab=pending]')
    p.evaluate('scrollTo(0,0)')
    body=p.inner_text('body')
    assert all(code in body for code in ['Q-0000','Z-0000','亮京东码','亮拼多多码','亮淘宝码','一键查询全部快递','查待收货','多多驿站','粘贴短信 / 截图','手动添加']),body
    item=audit('parcels-pending')
    buttons=p.locator('.parcel-primary-actions button').evaluate_all("""els=>els.map(el=>{
      const r=el.getBoundingClientRect(), s=getComputedStyle(el);
      return {label:el.innerText,kind:el.className,x:r.x,y:r.y,w:r.width,h:r.height,
        fits:el.scrollWidth<=el.clientWidth && s.whiteSpace==='nowrap',
        style:[s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight,s.borderRadius,s.border]};
    })""")
    item['buttons']=buttons
    main,a,b=buttons
    assert [a['label'],b['label']]==['查待收货','多多驿站']
    assert a['kind']==b['kind']=='outline' and main['kind']=='primary'
    assert a['style']==b['style'] and a['h']==b['h'] and all(x['fits'] for x in buttons),buttons
    assert a['y']==b['y'] and abs(a['w']-b['w'])<1 and a['x']+a['w']<b['x'],buttons
    if width<560:
        assert main['y']+main['h']<a['y'] and main['x']==a['x'] and abs(main['w']+main['x']-b['x']-b['w'])<1
    else:
        assert main['y']==a['y'],buttons
    assert p.locator('.parcel-secondary-actions button').all_inner_texts()==['粘贴短信 / 截图','手动添加']
    station=p.locator('[data-life=pickup][data-target=pdd_pending]')
    assert station.inner_text()=='多多驿站'
    station.click()
    assert p.evaluate("window.pickupTarget==='pdd_pending'")
    p.click('[data-life=orders]')
    assert p.evaluate("window.openMode==='orders'")
    p.click('.life-parcel [data-life=express-identity][data-platform=pdd]')
    assert p.evaluate("window.pickupTarget==='pdd_code' && !document.querySelector('dialog[open]')")
    for platform in ['taobao','jd']:
        p.click(f'.life-parcel [data-life=express-identity][data-platform={platform}]')
        p.wait_for_selector('.parcel-identity-svg')
        p.click('.parcel-identity-dialog [data-life=close]')
    p.locator('[data-life=pick]').first.click()
    p.wait_for_selector('[data-life=undo-pick]')
    p.evaluate('scrollTo(0,0)')
    audit('undo')
    p.click('[data-life=undo-pick]')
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
