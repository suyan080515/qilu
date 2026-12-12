import base64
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
out=previous.OUTPUT/"qilu-v0110-evidence"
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
    context.add_init_script(legacy.NATIVE.replace('if(key==="request")','if(key==="syncTasks")return raw=>window.alarmSnapshot=JSON.parse(raw);if(key==="request")'))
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
    def count():
        return p.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).tasks.length")
    click('show-due')
    assert [s.split(' ·')[0] for s in p.locator('#due article .urgency').all_text_contents()]==['已逾期','紧迫','明天','后天'],p.locator('body').inner_text()
    assert len(set(p.locator('#task-nav button').evaluate_all('els=>els.map(e=>e.offsetTop)')))==1
    audit('due')
    p.locator('#due .tick').first.click()
    assert p.locator('#due article').count()==3
    assert not p.evaluate("alarmSnapshot.some(t=>t.id==='t0')")
    audit('done')
    click('show-workspace')
    if not p.locator('[data-task-id=t0]').is_visible():
        p.locator('[data-action=toggle-group]').first.click()
    p.click('[data-task-id=t0] .tick')
    assert p.evaluate("alarmSnapshot.some(t=>t.id==='t0')")
    p.click('[data-task-id=t0] .tick')
    audit('tasks')
    click('show-due')
    click('open-assistant')
    p.fill('#assistant-input','删除所有已完成事项')
    p.press('#assistant-input','Enter')
    assert p.locator('[data-batch]').count()==3,p.locator('#assistant-dialog').inner_text()
    p.locator('[data-batch]').first.uncheck()
    audit('batch')
    click('batch-confirm')
    assert count()==5 and p.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).tasks.some(t=>t.id==='t0')")
    click('assistant-undo')
    assert count()==7 and p.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).tasks.filter(t=>t.done).length===3")
    click('close-assistant')
    p.evaluate("window.__nativeOpenToday('schedule','2026-12-12')")
    p.click('[data-schedule-action=all]')
    for day,label in [(1,'第 1–14、16 周'),(2,'第 15 周')]:
        p.click(f'.schedule-strip [data-day="{day}"]')
        assert p.locator('.schedule-course').count()==1 and label in p.locator('.schedule-course').inner_text()
        audit('all'+str(day))
        if day==1:
            p.click('[data-schedule-action=edit]')
            assert p.input_value('[name=ranges]')=='1-14, 16'
            p.fill('[name=ranges]','1-14,16')
            p.click('dialog[open] [type=submit]')
            assert not p.locator('dialog[open]').count()
    p.evaluate('''()=>{
      const key='deadline-prototype-v1',data=JSON.parse(localStorage.getItem(key));
      data.schedule.courses=[{...data.schedule.courses[0],toWeek:16}];
      localStorage.setItem(key,JSON.stringify(data));
    }''')
    p.reload()
    p.evaluate('''()=>window.__nativeAcademicRows('courses',JSON.stringify({
      source:'accumulated',fullWeeks:false,collectedWeeks:[15],weekStart:'2026-09-07',
      tables:[[['课程名称','星期','时间段','周次','教室'],['数据结构','星期二','10:00-11:40','15','示例楼 301']]]
    }))''')
    p.click('[data-schedule-form=review] [type=submit]')
    assert '调课' in p.inner_text('dialog[open]')
    p.click('[data-schedule-form=revision] [type=submit]')
    actual=p.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).schedule.courses.map(c=>[c.weekday,c.fromWeek,c.toWeek])")
    assert sorted(actual)==[[1,1,14],[1,16,16],[2,15,15]],actual
    click('show-school')
    p.locator('[data-target=parcels]').first.click()
    def tab(key,click=True):
        if click:
            p.click(f'.parcel-tabs [data-tab="{key}"]')
        assert p.get_attribute('.parcel-tabs [aria-pressed=true]','data-tab')==key
        tabs=p.locator('.parcel-tabs button')
        assert tabs.all_text_contents()==['待取快递','查件亮码','已取历史']
        assert tabs.evaluate_all('''els=>new Set(els.map(el=>el.offsetTop)).size===1 &&
            Math.max(...els.map(el=>el.offsetWidth))-Math.min(...els.map(el=>el.offsetWidth))<=1 &&
            els.every(el=>el.scrollWidth<=el.clientWidth && getComputedStyle(el).whiteSpace==='nowrap')''')
    def parcel_audit(name):
        p.locator('#feedback').wait_for(state='hidden',timeout=6000)
        p.evaluate('scrollTo(0,0)')
        audit('parcels-'+name)
    tab('pending',False)
    assert p.locator('#parcels .parcel-code').all_text_contents()==['B-20408','81920']
    assert p.locator('.parcel-code').first.bounding_box()['y']<560
    assert p.locator('#parcels .parcel-address svg').count()==2
    assert p.locator('#parcels .pickup-grid,#parcels .express-identities').count()==0
    assert '运单号后5位' in p.inner_text('#parcels')
    p.locator('[data-life=orders]').wait_for()
    assert p.locator('.parcel-station small').all_text_contents()==['1 件','1 件']
    parcel_audit('pending')
    p.locator('[data-life=pick]').first.click()
    assert p.locator('.parcel-code').count()==1
    tab('tools')
    assert p.locator('.express-identities button').count()==3
    assert p.locator('.pickup-grid button').all_text_contents()==['淘宝','菜鸟','拼多多','京东','抖音','得物']
    assert p.locator('.pickup-grid button').evaluate_all('els=>new Set(els.map(e=>e.offsetTop)).size===2 && new Set(els.map(e=>e.offsetLeft)).size===3')
    assert p.locator('#parcels .parcel-code').count()==0
    assert '本机短信' in p.inner_text('#parcels')
    parcel_audit('tools')
    tab('history')
    assert p.locator('[data-life=delete-picked]').count()==3
    tab('pending')
    p.click('[data-life=undo-pick]')
    assert p.locator('.parcel-code').count()==2
    tab('history')
    assert '已取历史 · 共 2 件' in p.inner_text('#parcels')
    parcel_audit('history')
    p.locator('[data-life=pick]').first.click()
    tab('history',False)
    assert p.locator('[data-life=delete-picked]').count()==1
    tab('pending')
    p.locator('[data-life=pick]').last.click()
    tab('history')
    assert p.locator('[data-life=delete-picked]').count()==2
    p.locator('[data-life=delete-picked]').first.click()
    tab('history',False)
    assert p.locator('[data-life=delete-picked]').count()==1
    p.once('dialog',lambda dialog:dialog.accept())
    p.click('[data-life=clear-picked]')
    tab('history',False)
    assert p.locator('[data-life=delete-picked]').count()==0
    assert '暂无已取记录' in p.inner_text('#parcels')
    parcel_audit('cleared')
    click('show-school')
    p.locator('[data-target=parcels]').first.click()
    tab('pending',False)
    assert p.locator('.parcel-code').count()==2
    context.close()
    print(width,'passed',flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(previous.CHROME),headless=True,args=["--allow-file-access-from-files"])
    for width in (320,390,768,1440):
        ui(browser,width)


    (out/'layout-checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf8')
    print('Chrome',browser.version,len(checks),'audits passed')
    browser.close()
