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
out=previous.OUTPUT/"qilu-v0101-evidence"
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

def swipe(page,dx,dy=3):
    page.locator(".schedule-swipe").evaluate("""(el,[dx,dy])=>{
      for(const [type,x,y] of [['touchstart',0,0],['touchmove',dx,dy],['touchend',dx,dy]]){
        const touch=new Touch({identifier:1,target:el,clientX:160+x,clientY:300+y});
        el.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==='touchend'?[]:[touch],changedTouches:[touch]}));
      }
    }""",[dx,dy])

def ui(browser,width):
    context=browser.new_context(viewport={"width":width,"height":920},locale="zh-CN",has_touch=True)
    context.add_init_script(legacy.NATIVE)
    p=context.new_page()
    audit=watch(p)
    p.goto(previous.PROTOTYPE.as_uri())
    p.locator('[data-action=show-ledger]').click()
    def click(action):
        p.locator('[data-ledger-action='+action+']').first.click()
    click("add")
    f=p.locator('[data-ledger-form=save]')
    date=f.locator('[name=date]')
    date.fill("2026-12-12")
    f.locator('[name=amount]').fill('23.80')
    p.evaluate('document.activeElement.blur()')
    item=audit('expense')
    item['dateWidth']=date.evaluate('n=>n.clientWidth')
    assert item['dateWidth']>=190 and date.input_value()=='2026-12-12'
    f.locator('[data-value="交通"]').click()
    assert f.locator('[name=category]').input_value()=='交通'
    click('new-category')
    custom=f.locator('.ledger-create input')
    for invalid in ['', '交通','超'*13]:
        custom.fill(invalid)
        click('add-category')
        assert f.locator('[data-ledger-error]').is_visible()
    custom.fill('摄影')
    assert f.locator('[data-ledger-error]').is_hidden()
    audit('custom')
    click('add-category')
    assert f.locator('[data-value="摄影"][aria-pressed=true]').count()==1
    f.locator('[data-value=income]').click()
    assert f.locator('[name=category]').input_value()=='其他收入'
    audit('income')
    f.locator('[data-value=expense]').click()
    f.locator('[data-value="摄影"]').click()
    f.locator('[type=submit]').click()
    click("edit")
    assert f.evaluate('n=>new FormData(n).get("category")')=='摄影'
    assert f.locator('[name=amount]').input_value()=='23.80'
    audit('bill-edit')
    f.locator('[data-ledger-action=cancel]').click()
    p.evaluate("""()=>{
      const key='deadline-prototype-v1',data=JSON.parse(localStorage.getItem(key));
      data.schedule={weekStart:'2026-09-07',courses:Array.from({length:30},(_,i)=>({
        id:'demo-'+i,weekday:i%7+1,name:['高等数学','大学英语','数字图像处理','程序设计','线性代数'][Math.floor(i/7)],
        start:['08:00','10:00','14:30','16:30','19:00'][Math.floor(i/7)],
        end:['09:40','11:40','16:10','18:10','20:40'][Math.floor(i/7)],
        fromWeek:1,toWeek:16,location:'示例楼 '+(301+i)}))};
      localStorage.setItem(key,JSON.stringify(data));
    }""")
    p.reload()
    def jump(day):
        p.evaluate("day=>window.__nativeOpenToday('schedule',day)",day)
    jump('2026-12-12')
    def check(day,week=None):
        assert p.locator('.schedule-strip [aria-pressed=true]').get_attribute('data-day')==str(day)
        assert p.locator('.schedule-course').count()==(5 if day<=2 else 4)
        if week:
            assert p.locator('.schedule-week strong').inner_text()==f'第 {week} 周'
    check(6,14)
    audit('day')
    p.locator('.schedule-strip [data-day="7"]').click()
    check(7,14)
    swipe(p,-70,80)
    check(7,14)
    swipe(p,-80)
    check(1,15)
    swipe(p,80)
    check(7,14)
    p.locator('[data-schedule-action=all]').click()
    p.locator('.schedule-strip [data-day="1"]').click()
    check(1)
    audit('all')
    swipe(p,-55)
    check(2)
    jump('2026-09-07')
    swipe(p,75)
    check(1,1)
    assert p.locator('[data-schedule-action=daily]').get_attribute('aria-selected')=='true'
    p.locator('[data-schedule-action=all]').click()
    p.locator('[data-schedule-action=clear]').click()
    assert p.locator('[data-schedule-form=clear]').is_visible()
    p.keyboard.press('Escape')
    print(width,'ledger / day / all passed',flush=True)
    context.close()

def portals(browser):
    context=browser.new_context(viewport={"width":390,"height":820})
    context.add_init_script(legacy.NATIVE)
    app=context.new_page()
    app_audit=watch(app)
    app.goto(previous.PROTOTYPE.as_uri())
    app.add_script_tag(path=str(previous.OUTPUT/"事项收件箱-离线识别"/"xlsx.full.min.js"))
    workbook=app.evaluate("""()=>{
      const book=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['节次',...[...'一二三四五六日'].map(x=>'星期'+x)],
        [1,'数学(TEST01) (1-16,甲馆)']]),'测试');
      return XLSX.write(book,{type:'base64',bookType:'xlsx'});
    }""")
    page=context.new_page()
    audit=watch(page)
    host='https://jwglnew.hunnu.edu.cn'
    def route(r):
        path=r.request.url.split(host)[1]
        if path=='/eams/export':
            return r.fulfill(body=base64.b64decode(workbook),headers={'Content-Disposition':'attachment; filename="demo.xlsx"'},
                content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        if path.startswith('/app-web/'):
            html="""<div class="week-text">第 1 周</div><table>
            <tr class="ct-title"><td></td><td class="ct-course">周一</td></tr>
            <tr class="ct-content"><td class="ct-unit">13</td><td class="ct-course"><div class="ct-cell">数学<span class="building-room">甲馆</span></div></td></tr></table>"""
        elif path.endswith('courseTableForStd.action'):
            html="""<select><option>示例学期</option></select><a style="color:#1f6e58" href="/eams/export">导出</a>
              <script type="text/plain">new TaskActivity("","","","数学(TEST01)","","甲馆","01111"); index=0*unitCount+0;</script>"""
        else:
            html="""<button onclick="window.calls++;fetch('courseTableForStd.action').then(r=>r.text()).then(t=>document.querySelector('main').innerHTML=t)">我的课表</button><main></main><script>window.calls=0</script>"""
        r.fulfill(body=html,content_type='text/html; charset=utf-8')
    page.route('**/*',route)
    page.goto(host+'/eams/homeExt.action')
    def capture(action,auto=False):
        return json.loads(page.evaluate(legacy.CAPTURE+'("courses","'+action+'",{auto:'+json.dumps(auto)+'})'))
    capture('read')
    assert page.evaluate('calls')==0
    capture('read',True)
    page.locator('select').wait_for()
    data=capture('read',True)
    assert data['fullWeeks'] and data['source']=='hunnu-eams' and page.evaluate('calls')==1
    assert page.url.endswith('homeExt.action')
    audit('shell')
    with page.expect_download() as event:
        page.get_by_text('导出').click()
    assert event.value.path().read_bytes()==base64.b64decode(workbook)
    app.evaluate("v=>window.__nativeAcademicRows('courses',JSON.stringify({workbookBase64:v,filename:'demo.xlsx'}))",workbook)
    app.locator('.schedule-import-row').first.wait_for()
    app.reload()
    page.goto(host+'/app-web/#/new-course-table')
    assert capture('read-week')['collectedWeeks']==[1]
    page.evaluate("document.querySelector('.week-text').innerText='第 3 周'")
    assert capture('read-week')['collectedWeeks']==[1,3]
    data=capture('review-weeks')
    assert data['tables'][0][1][2:4]==['20:50-21:35','1,3']
    audit('mobile')
    app.evaluate("v=>window.__nativeAcademicRows('courses',JSON.stringify(v))",data)
    app.locator('.schedule-import-row').last.wait_for()
    assert app.locator('.schedule-import-row').count()==2
    assert '第 1、3 周' in app.locator('.review-overview').inner_text()
    app_audit('weekly-review')
    context.close()
    print('shell / Excel download / weekly review passed',flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(previous.CHROME),headless=True,args=["--allow-file-access-from-files"])
    for width in (320,390,768,1440):
        ui(browser,width)
    portals(browser)
    checks.extend(old.review(browser))
    (out/'layout-checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf8')
    print('Chrome',browser.version,len(checks),'audits passed')
    browser.close()
