import importlib.util
import json
import sys
import time
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("qilu_v060", Path(__file__).with_name("qilu-v060-chrome.py"))
previous = importlib.util.module_from_spec(spec)
spec.loader.exec_module(previous)
layout = previous.layout
EVIDENCE = previous.OUTPUT / "qilu-v070-evidence"
layout.EVIDENCE = EVIDENCE
NATIVE = previous.NATIVE.replace('if(key==="smsPermissionStatus")', 'if(key==="academicSignedIn")return ()=>true;\n  if(key==="smsPermissionStatus")')


def captures(browser):
    results = []
    context = browser.new_context()
    with ZipFile(previous.OUTPUT/"栖麓-v0.6.0-Android测试版.apk") as baseline:
        old_capture=baseline.read("assets/app/local-assets/academic-capture.js").decode("utf-8")
    for mode in ("virtual", "static", "network", "baseline-virtual", "baseline-static"):
        old=mode.startswith("baseline-")
        kind=mode.removeprefix("baseline-")
        address = f"https://jfsd.hunnu.edu.cn/wx/{mode}"
        port = "https://jfsd.hunnu.edu.cn/wx/get-usage"
        fixture = previous.ELECTRIC.replace("Date.now=()=>clock;", "")
        if kind != "virtual":
            fixture = fixture.replace('view.addEventListener("scroll",render);\n      view.scrollTop=80;\n      render();', """
              const rows=Array.from({length:13},(_,i)=>({date:new Date(Date.parse(end+"T00:00:00Z")-(i+1)*86400000).toISOString().slice(0,10),usage:i+.25}));
              window.scrolls=0;
              view.addEventListener("scroll",()=>scrolls++);
              if(location.pathname.endsWith("/network"))fetch("/wx/get-usage").then(r=>r.json()).then(()=>{});
              else records.innerHTML=rows.map(row=>"<p>"+row.date+" | "+row.usage+"</p>").join("");
              window.rows=rows;
            """)
            context.route(port, lambda route: route.fulfill(json={"rows":route.request.frame.evaluate("rows")}))
        page = previous.page_fixture(context, address, fixture)
        days = 30 if kind == "virtual" else 14
        capture=old_capture if old else previous.CAPTURE
        has_balance = False
        started = time.monotonic()
        deadline = started + (15 if old else 5)
        while time.monotonic() < deadline:
            value = json.loads(page.evaluate(capture + f'("electricity","auto",{{days:{days},hasBalance:{str(has_balance).lower()}}})'))
            if not has_balance and "14.60" in value["text"]:
                has_balance = True
            if value["phase"] == "complete":
                break
            page.wait_for_timeout(265 if old else 220)
        elapsed = time.monotonic() - started
        assert value["phase"] == "complete", (mode,value)
        assert len(value["dailyUsage"]) == (30 if kind == "virtual" else 13), (mode,value)
        assert page.evaluate("clicks") == dict(balance=1,usage=1,query=1,payment=0)
        assert page.locator("#virtual").evaluate("node=>node.scrollTop") == (80 if kind == "virtual" else 0)
        scrolls=page.evaluate("window.scrolls ?? null")
        if not old:
            if kind != "virtual":
                assert scrolls <= (0 if kind == "network" else 2)
            page.evaluate(capture + '("electricity","stop")')
            assert page.evaluate("window.__qiluElectricity.queryAt") == 0
            assert page.evaluate("Boolean(window.__qiluElectricity.scanning)") is False
        results.append({"case":mode,"seconds":round(elapsed,2),"count":len(value["dailyUsage"]),"scrollEvents":scrolls})
        page.close()
    context.close()
    assert results[0]["seconds"]<results[3]["seconds"]
    assert results[1]["seconds"]<results[4]["seconds"]
    (EVIDENCE/"capture-checks.json").write_text(json.dumps(results,indent=2),encoding="utf-8")
    return results


def submit_chat(page, text):
    page.locator("#assistant-input").fill(text)
    page.locator("#assistant-form button").click()
    page.locator("#assistant-input").wait_for(state="visible")
    page.wait_for_function("!document.getElementById('assistant-input').disabled")


def screenshots(browser):
    report=[]
    for width in (320,390,768,1440):
        context=browser.new_context(viewport={"width":width,"height":920})
        context.add_init_script(NATIVE)
        page=context.new_page()
        page.set_default_timeout(10000)
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
        page.goto(previous.PROTOTYPE.as_uri())
        layout.seed(page)
        page.evaluate("""() => {
          const key='deadline-prototype-v1', data=JSON.parse(localStorage.getItem(key));
          const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
          const now=new Date(today+'T00:00Z');
          now.setUTCDate(now.getUTCDate()-((now.getUTCDay()+6)%7));
          data.schedule={weekStart:now.toISOString().slice(0,10),courses:[{id:'course-fixture',name:'人工智能技术专题与实践',
            weekday:1,start:'14:30',end:'16:05',fromWeek:1,toWeek:16,location:'桃花坪四教(实训楼)402教室'}]};
          data.library={url:'https://lib.hunnu.edu.cn/'};
          localStorage.setItem(key,JSON.stringify(data));
        }""")
        page.reload()
        layout.action(page,"show-school")
        tiles=page.locator(".life-grid .life-tile")
        assert tiles.count()==8
        grid=page.locator(".life-grid").evaluate("node=>getComputedStyle(node).gridTemplateColumns.split(' ').length")
        assert grid==(4 if width>=768 else 2)
        report.append(layout.verify_layout(page,width,"campus",errors))
        layout.campus(page,"schedule")
        assert page.locator(".schedule-header .primary").inner_text()=="同步教务课表"
        assert page.locator(".schedule-actions button").all_inner_texts()==["导入课表","添加课程"]
        actions=page.locator(".schedule-actions button").evaluate_all("nodes=>nodes.map(node=>node.getBoundingClientRect().width)")
        assert abs(actions[0]-actions[1])<=1
        assert page.get_by_text("浏览器打开教务",exact=True).count()==0
        page.mouse.move(2,2)
        report.append(layout.verify_layout(page,width,"schedule",errors))
        page.evaluate("""() => window.__nativeAcademicRows('courses', JSON.stringify({
          source:'official',weekStart:'2026-09-07',tables:[[
            ['课程名称','星期','时间段','周次','教室'],
            ['人工智能技术专题与实践','周一','14:30-16:05','1-8,10-16','桃花坪四教(实训楼)402教室']
          ]]
        }))""")
        course_review=page.locator("dialog[open] [data-schedule-form=review]")
        assert course_review.locator("[name=weekStart]").input_value()=="2026-09-07"
        assert course_review.locator(".schedule-import-row").count()==2
        assert course_review.locator("[name=name]").first.input_value()=="人工智能技术专题与实践"
        course_review.get_by_role("button",name="取消").click()

        layout.campus(page,"parcels")
        page.get_by_role("button",name="一键查询全部快递").click()
        page.get_by_text("1-2-3456",exact=True).wait_for()
        report.append(layout.verify_layout(page,width,"parcels",errors))

        layout.campus(page,"electricity")
        assert page.locator(".power-chart circle").count()==30
        report.append(layout.verify_layout(page,width,"electricity",errors))

        layout.action(page,"show-mine")
        page.get_by_text("甲***丙",exact=False).wait_for()
        services=page.locator(".life-service")
        assert services.count()==6
        assert services.first.get_by_role("button",name="退出登录").count()==1
        assert services.first.get_by_text("已登录 · 课表/成绩/电费",exact=True).count()==1
        boxes=services.locator("button").evaluate_all("nodes=>nodes.map(node=>[node.getBoundingClientRect().right,getComputedStyle(node).whiteSpace])")
        assert max(row[0] for row in boxes)-min(row[0] for row in boxes)<=1, boxes
        assert all(row[1]=="nowrap" for row in boxes[:-1]), boxes
        report.append(layout.verify_layout(page,width,"mine",errors))

        page.locator(".assistant-fab").click()
        for request,answer in [("查一下快递","1-2-3456"),("电费还剩多少","14.60 元"),("学习进度怎么样","英语四六级背单词")]:
            submit_chat(page,request)
            bubbles=page.locator("#assistant-log .bubble").all_inner_texts()
            assert any(answer in bubble for bubble in bubbles),(request,bubbles,errors)
        submit_chat(page,"帮我在期末复习里加一个每天 21:00 背单词")
        assert page.locator("#assistant-log .assistant-proposal").inner_text().find("21:00")>=0
        assert not page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).studyPlans.some(row=>row.title==='期末复习')")
        report.append(layout.verify_layout(page,width,"assistant-capabilities",errors))
        page.get_by_role("button",name="确认执行").click()
        assert page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).studyPlans.find(row=>row.title==='期末复习').tasks[0].reminderTime")=="21:00"
        submit_chat(page,"把背单词打卡")
        assert not page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).studyPlans.find(row=>row.title==='期末复习').tasks[0].historyDates.length")
        page.get_by_role("button",name="确认执行").click()
        assert page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).studyPlans.find(row=>row.title==='期末复习').tasks[0].historyDates.length")==1
        if width==390:
            for request,answer in [("帮我同步快递","短信 1 件"),("1栋洗衣机有空位吗","U净已连接"),
                ("下午 3-4 节哪里有空教室","实时空闲")]:
                submit_chat(page,request)
                assert answer in page.locator("#assistant-log .bubble").last.inner_text()
        context.close()
    (EVIDENCE/"chrome-checks.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    failures=[item for item in report if item["overflow"] or item["scrollWidth"]>item["bounds"] or item["blue"] or item["errors"]]
    assert not failures, failures
    return len(report)


if __name__=="__main__":
    EVIDENCE.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(executable_path=str(previous.CHROME),headless=True)
        print(captures(browser),flush=True)
        print(f"Chrome {browser.version} · {screenshots(browser)} viewport/page checks")
