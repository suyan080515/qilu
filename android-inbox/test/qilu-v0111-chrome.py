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
out=previous.OUTPUT/"qilu-v0111-evidence"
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
      const tasks=['11T08:30','12T11:30','13T14:00','14T15:00','15T12:00','10T07:00','10T08:00'].map((time,i)=>({
        id:'t'+i,title:['提交实验报告','参加小组讨论','图书归还','项目答辩','复习','整理笔记','交作业'][i],time:'2026-12-'+time,type:'截止',priority:'normal',groupId:'g',done:i>=5,location:'教学楼'}));
      const courses=[[1,1,14],[1,16,16],[2,15,15]].map(([weekday,fromWeek,toWeek],i)=>({id:'c'+i,name:'数据结构',location:'示例楼 301',start:'10:00',end:'11:40',weekday,fromWeek,toWeek}));
      const parcels=InboxLife.parseParcels('【驿小哥】取件码 B-20408，顺丰快递5678，地址：示例校区北门上行50米，示例西门店').concat(InboxLife.parseParcels('淘宝 暂存至示例学院东区1栋101拼多多驿站，运单号后五位 81920'),[{code:'205-3-4102',picked:true,station:'样例站'},{code:'205-3-4103',picked:true,station:'样例站'}]);
      localStorage.setItem('deadline-prototype-v1',JSON.stringify({tasks,groups:[{name:'学习',id:'g',color:'#1F6E58',priority:'normal'}],schedule:{weekStart:'2026-09-07',courses},parcels}));
    }''')
    p.reload()
    def click(action):
        p.locator('[data-action='+action+']').first.click()
    click('show-intake')
    assert p.locator('#intake [data-action=manual-draft]').count()==1
    manual=p.locator('.import-head .intake-manual-btn')
    assert manual.bounding_box()['height']>=40 and manual.bounding_box()['y']<260
    assert not p.locator('.intake-actions [data-action=manual-draft]').count()
    audit('intake')
    click('show-due')
    p.locator('#due .tick').first.click()
    click('show-workspace')
    if not p.locator('[data-task-id=t0]').is_visible():
        p.locator('[data-action=toggle-group]').first.click()
    delta=p.locator('[data-task-id=t0] .tick-icon').evaluate("""svg=>{
      const a=svg.getBoundingClientRect(),b=svg.parentElement.getBoundingClientRect();
      return Math.max(Math.abs(a.x+a.width/2-b.x-b.width/2),Math.abs(a.y+a.height/2-b.y-b.height/2));
    }""")
    assert delta<=1
    audit('tasks-tick')['centerError']=delta
    click('show-due')
    p.locator('#due [data-action=edit-task][data-id=t1]').click()
    switch=p.locator('#dialog [name=alarmEnabled]')
    def color(el):
        p.wait_for_timeout(230)
        return el.evaluate('e=>getComputedStyle(e).backgroundColor')
    for checked,expected in [(False,'rgb(203, 211, 206)'),(True,'rgb(31, 110, 88)')]:
        switch.set_checked(checked)
        assert color(switch)==expected
        assert p.inner_text('.alarm-state')==('已开启' if checked else '已关闭')
        audit('edit-switch-on' if checked else 'edit-switch')
    def center():
        box=p.locator('#confirm-dialog[open]').bounding_box()
        error=max(abs(box['x']+box['width']/2-width/2),abs(box['y']+box['height']/2-460))
        assert error<=1,box
        return error
    click('request-task-delete')
    assert '参加小组讨论' in p.inner_text('#confirm-dialog')
    audit('delete-modal')['centerError']=center()
    p.click('#confirm-dialog .outline')
    assert p.is_visible('#dialog[open]')
    p.fill('#dialog [name=title]','未保存的编辑')
    click('request-task-delete')
    p.evaluate('window.__nativeBackInbox()')
    assert not p.is_visible('#confirm-dialog') and p.input_value('#dialog [name=title]')=='未保存的编辑'
    click('request-task-delete')
    p.click('#confirm-dialog .danger')
    p.wait_for_selector('#dialog[open]',state='detached')
    assert not p.locator('#due [data-id=t1]').count()
    assert p.evaluate("!alarmSnapshot.some(t=>t.id==='t1') && !JSON.parse(localStorage.getItem('deadline-prototype-v1')).tasks.some(t=>t.id==='t1')")
    click('show-school')
    p.locator('[data-target=parcels]').first.click()
    p.locator('#feedback').wait_for(state='hidden',timeout=6000)
    p.evaluate('scrollTo(0,0)')
    assert not p.locator('#life-scan').count()
    assert p.inner_text('[data-life=express-sync]')=='一键查询全部快递'
    assert p.inner_text('[data-life=orders]')=='查淘宝 / 菜鸟驿站'
    assert p.locator('.parcel-code').first.bounding_box()['y']<560
    audit('parcels-pending')
    p.click('[data-life=orders]')
    assert p.evaluate("window.openMode==='orders'")
    p.click('.parcel-tabs [data-tab=tools]')
    assert '拼多多' not in p.inner_text('.express-platform-status')
    assert p.locator('.pickup-grid button').all_text_contents()==['淘宝','菜鸟','拼多多','京东','抖音','得物']
    assert p.locator('.pickup-grid button').evaluate_all('els=>new Set(els.map(e=>e.offsetTop)).size===2 && new Set(els.map(e=>e.offsetLeft)).size===3')
    assert '拼多多身份码' in p.inner_text('.express-identities')
    p.click('.parcel-tabs [data-tab=history]')
    p.click('[data-life=clear-picked]')
    center()
    p.click('#confirm-dialog .danger')
    p.wait_for_selector('[data-life=delete-picked]',state='detached')
    click('show-mine')
    assert p.locator('#mine .life-service strong').all_text_contents()==['湖南师大教务 / 信息门户','U净洗衣账号','淘宝 / 菜鸟','京东','快递短信自动提取']
    assert color(p.locator('#mine .life-switch'))=='rgb(203, 211, 206)'
    audit('mine')
    p.click('#mine .life-switch')
    p.wait_for_selector('#mine .life-switch[aria-checked=true]')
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
