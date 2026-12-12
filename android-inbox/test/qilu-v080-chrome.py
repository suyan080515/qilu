import base64
import importlib.util
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("qilu_v060", Path(__file__).with_name("qilu-v060-chrome.py"))
previous = importlib.util.module_from_spec(spec)
spec.loader.exec_module(previous)
layout = previous.layout
EVIDENCE = previous.OUTPUT / "qilu-v080-evidence"
layout.EVIDENCE = EVIDENCE
CAPTURE = previous.CAPTURE
NATIVE = previous.NATIVE.replace("ujing_store:{free:3,total:8,wait:0},", """ujing_store:{free:3,total:8,wait:0},
      status:{enabled:Boolean(window.testAssistantCloud)},\n      completion:{action:'course_clear',args:{}},\n      ujing_status:{connected:!window.testDisconnected},
      ujing_search:{stores:[]},""").replace('      ujing_status:{connected:true,mobile:"138****0103"},\n','')


def count_calls(page, route):
    return page.evaluate("(route)=>testRequests.filter(([key])=>key===route).length", route)


def read_state(page):
    return page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1'))")


def send(page, message):
    page.locator("#assistant-input").fill(message)
    page.locator("#assistant-form button").click()
    page.wait_for_function("!document.querySelector('#assistant-input').disabled")


def screenshots(browser):
    results = []
    qr = "https://q.ujing.com.cn/6d/index.html?cd=EXAMPLE203"
    for width in (320, 390, 768, 1440):
        context = browser.new_context(viewport={"width": width, "height": 920})
        context.add_init_script("window.testDisconnected=true;\n"+NATIVE)
        page = context.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.goto(previous.PROTOTYPE.as_uri())
        layout.seed(page)
        page.evaluate("""qr=>{
          const key='deadline-prototype-v1', data=JSON.parse(localStorage.getItem(key));
          const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
          const monday=new Date(day+'T00:00Z');
          monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));
          const base={weekday:1,fromWeek:1,toWeek:16,location:'至善楼 103'};
          data.schedule={weekStart:monday.toISOString().slice(0,10),courses:[
            {...base,id:'evening',name:'机器学习',start:'19:00',end:'19:45'},
            {...base,id:'second-day',name:'数字图像处理',weekday:2,start:'08:00',end:'08:45'},
            {...base,id:'morning',name:'线性代数',start:'08:55',end:'09:40'}]};
          data.electricity={...data.electricity,balanceYuan:13.91,balanceUpdatedAt:day,usageDays:14,
            dailyUsage:Array.from({length:14},(_,i)=>({date:new Date(Date.parse(day)-i*86400000).toISOString().slice(0,10),amount:3.58}))};
          delete data.electricity.pricePerUnit;
          data.ujingFavorites=[{id:'floor-0',name:'1栋-0',free:2,total:8}];
          data.ujingMachines=[{id:'washer203',deviceId:'demo-203',qrUrl:qr,name:'203号波轮机',storeName:'1栋-0',
            lastStatus:'运行中',lastCreateOrderEnabled:false,lastReason:'',lastCheckedAt:'2026-12-10T12:43:00.000Z'}];
          localStorage.setItem(key,JSON.stringify(data));
        }""", qr)
        page.reload()

        layout.campus(page, "schedule")
        assert page.locator(".schedule-course-info strong").all_inner_texts() == ["线性代数", "机器学习", "数字图像处理"]
        results.append(layout.verify_layout(page, width, "schedule-sorted-clear", errors))
        # The native official payload opens the real review form in chronological order.
        page.evaluate("""() => window.__nativeAcademicRows('courses', JSON.stringify({
          source:'official',tables:[[['课程名称','星期','时间段','周次','教室'],
            ['晚课','周一','19:00-19:45','1-16',''],['早课','周一','08:00-08:45','1-16','']]]}))""")
        review = page.locator("dialog[open] [data-schedule-form=review]")
        assert review.locator("[name=name]").evaluate_all("nodes=>nodes.map(n=>n.value)") == ["早课", "晚课"]
        review.get_by_role("button", name="取消").click()

        page.locator(".assistant-fab").click()
        send(page, "电费还剩多少")
        assert "估算可用 3 天" in page.locator("#assistant-log").inner_text()
        send(page, "换学期清空课表")
        proposal = page.locator(".assistant-proposal.course-clear")
        assert "将删除当前全部 3 门课程" in proposal.inner_text()
        before = read_state(page)["schedule"]
        assert len(before["courses"]) == 3
        results.append(layout.verify_layout(page, width, "assistant-send-and-clear", errors))
        proposal.get_by_role("button", name="取消").click()
        assert read_state(page)["schedule"] == before
        previous_status=count_calls(page,"status")
        page.evaluate("window.testAssistantCloud=true; window.__refreshAssistantConnection()")
        page.wait_for_function("n=>testRequests.filter(([key])=>key==='status').length>n", arg=previous_status)
        page.wait_for_timeout(50)
        send(page, "请清除本学期的所有教学安排")
        assert "将删除当前全部 3 门课程" in proposal.inner_text()
        assert count_calls(page,"completion")==1
        proposal.get_by_role("button",name="取消").click()
        send(page, "把课表清了")
        proposal.get_by_role("button", name="确认清空").click()
        assert read_state(page)["schedule"]["courses"] == []
        assert page.locator(".schedule-course").count() == 0
        send(page, "清空课表")
        assert "当前课表已经是空的。" in page.locator("#assistant-log").inner_text()
        page.get_by_role("button", name="撤销上一次删除").click()
        assert read_state(page)["schedule"] == before

        # Fault-inject an unavailable script and verify that the form recovers.
        page.evaluate("window.savedAssistantSkills=InboxAssistantSkills; delete window.InboxAssistantSkills")
        send(page, "查电费")
        assert "夙烟暂时无法处理这条消息" in page.locator("#assistant-log").inner_text()
        page.evaluate("window.InboxAssistantSkills=window.savedAssistantSkills")
        send(page, "电费还剩多少")
        assert "估算可用 3 天" in page.locator(".bubble").last.inner_text()
        page.locator("[data-action=close-assistant]").click()

        clear = page.locator("[data-schedule-action=clear]")
        clear.click()
        dialog = page.locator("dialog[open] [data-schedule-form=clear]")
        assert "全部 3 门课程" in dialog.inner_text()
        dialog.get_by_role("button", name="取消").click()
        assert read_state(page)["schedule"] == before
        clear.click()
        dialog.get_by_role("button", name="确认清空").click()
        assert read_state(page)["schedule"]["courses"] == []

        layout.campus(page, "electricity")
        assert page.locator(".power-chart").get_attribute("aria-label") == "每日用电消费，单位元"
        assert page.locator(".power-axis text").first.text_content() == "元"
        assert (page.locator(".power-chart circle title").first.text_content()).endswith(" · 3.58 元")
        assert page.locator(".power-metrics dd").all_inner_texts() == ["50.12 元", "3.58 元/天", "3 天"]
        page.locator("#feedback").wait_for(state="hidden")
        results.append(layout.verify_layout(page, width, "electricity-yuan", errors))
        page.get_by_role("button", name="手动 / 截图记录").click()
        assert page.get_by_text("当日消费（元）",exact=True).is_visible()
        page.locator("dialog[open]").get_by_role("button", name="关闭").click()

        layout.campus(page, "ujing")
        card = page.locator(".washer-row").first
        assert "运行中" in card.inner_text() and "20:43 更新" in card.inner_text()
        assert count_calls(page, "ujing_device_check") == 0
        results.append(layout.verify_layout(page, width, "ujing-machines-saved", errors))
        layout.action(page, "show-school")
        page.evaluate("window.testDisconnected=false")
        layout.campus(page, "ujing")
        page.wait_for_function("testRequests.filter(([route])=>route==='ujing_device_check').length===1")
        card.get_by_text("空闲", exact=True).wait_for()
        assert read_state(page)["ujingMachines"][0]["lastCreateOrderEnabled"] is True
        card.get_by_role("button", name="刷新状态").click()
        page.wait_for_function("testRequests.filter(([route])=>route==='ujing_device_check').length===2")
        page.get_by_role("button",name="刷新全部").click()
        page.wait_for_function("testRequests.filter(([route])=>route==='ujing_device_check').length===3")
        page.locator("[data-life=refresh]").click()
        page.wait_for_function("testRequests.filter(([route])=>route==='ujing_device_check').length===4")
        assert count_calls(page,"ujing_store") == 1
        assert page.evaluate("testRequests.filter(([key])=>key==='ujing_device_check').map(([,data])=>data.qrUrl)") == [qr]*4
        page.reload()
        layout.campus(page,"ujing")
        assert "空闲" in card.inner_text()
        assert read_state(page)["ujingMachines"][0]["qrUrl"] == qr
        if width == 390:
            # Recreate the same entry from pixels through the actual picker and decoder.
            layout.action(page,"show-school")
            page.evaluate("window.testDisconnected=false")
            layout.campus(page,"ujing")
            card.get_by_role("button",name="刷新状态").wait_for(state="visible")
            card.get_by_role("button",name="编辑").click()
            page.get_by_role("button",name="取消收藏").last.click()
            assert card.count()==0
            page.get_by_role("button",name="识别二维码 / 设备码").click()
            photo=page.evaluate("""qr=>{
              const image=qrcode(0,'H');image.addData(qr);image.make();
              return image.createDataURL(9,36).split(',')[1];
            }""",qr)
            editor=page.locator("dialog[open] [data-life-form=machine-scan]")
            editor.locator("input[type=file]").set_input_files(
                {"name":"washer.gif","mimeType":"image/gif","buffer":base64.b64decode(photo)})
            card.get_by_text("空闲",exact=True).wait_for()
            saved=read_state(page)["ujingMachines"][0]
            assert saved["qrUrl"]==qr and saved["lastCheckedAt"] and saved["lastCreateOrderEnabled"] is True
        assert not errors, errors
        context.close()

    assert all(not (row["overflow"] or row["blue"] or row["errors"]) and row["scrollWidth"] <= row["bounds"]
               for row in results), results
    (EVIDENCE/"layout-checks.json").write_text(json.dumps(results,indent=2),encoding="utf-8")
    return len(results)


def geometry(browser):
    context = browser.new_context()
    address = "https://jwglnew.hunnu.edu.cn/app-web/"
    heading = "<tr class='ct-title'><td class='ct-unit'>节次</td>" + "".join(
        f"<td class='ct-course'>周{day}</td>" for day in "日一二三四五六") + "</tr>"
    def cell(name="", extra=""):
        return f"<td class='ct-course' {extra}>" + (f"<div class='ct-cell'>{name}</div>" if name else "") + "</td>"
    first = "<tr class='ct-content'><td class='ct-unit'>1</td>" + cell("周日实践", "rowspan='2'") + cell("周一数学") + cell()*5 + "</tr>"
    second = "<tr class='ct-content'><td class='ct-unit'>2</td>" + "".join(cell("课程"+day) for day in "一二三四五") + cell() + "</tr>"
    hidden = "<app-page-common-course-table class='ion-page-hidden'><p class='week-text'>第 25 周</p><table>"+heading+first+"</table></app-page-common-course-table>"
    visible = "<app-page-common-course-table><p class='week-text'>第 14 周</p><table>"+heading+first+second+"</table></app-page-common-course-table>"
    fixture = "<style>.ion-page-hidden{position:absolute;visibility:hidden}td{width:90px}</style>"+hidden+visible
    page = previous.page_fixture(context,address,fixture)
    # Geometry must win even if an extra cell is misplaced in the DOM order.
    page.evaluate("""() => {
      let [cell,next]=document.querySelectorAll('app-page-common-course-table:not(.ion-page-hidden) tr.ct-content:last-child td.ct-course');
      const step=next.getBoundingClientRect().left-cell.getBoundingClientRect().left;
      cell.style.transform='translateX('+step+'px)';
      next.style.transform='translateX('+(-step)+'px)';
    }""")
    moved = json.loads(page.evaluate(CAPTURE+'("courses","read")'))["tables"][0][1:]
    assert next(row for row in moved if row[0]=="课程一")[1] == "周二"
    assert next(row for row in moved if row[0]=="课程二")[1] == "周一"
    page.evaluate("document.querySelectorAll('td').forEach(cell=>cell.style.transform='')")
    rows = json.loads(page.evaluate(CAPTURE+'("courses","read")'))["tables"][0][1:]
    assert len(rows)==7 and all(row[3]=="14" for row in rows)
    assert ["周一数学","周一","08:00-08:45","14",""] in rows
    assert [(row[0],row[1]) for row in rows[2:]] == [("课程"+day,"周"+day) for day in "一二三四五"]
    context.close()
    return rows


def electricity_three_pages(browser):
    context = browser.new_context()
    origin = "https://jfsd.hunnu.edu.cn"
    context.route(origin+"/wx/**", lambda route: route.fulfill(content_type="text/html", body=pages[route.request.url.removeprefix(origin)]))
    head = "<!doctype html><meta charset='utf-8'>"
    pages = {
        "/wx/menu": head+"""
            <button onclick="location.href='/wx/balance'">余额查询</button>
            <li onclick="location.href='/wx/usage'">用量查询</li>
            <button onclick="sessionStorage.payment='clicked'">立即缴费</button>""",
        "/wx/balance":head+"""
            <header><span onclick="location.href='/wx/menu'">返回</span></header><p>剩余金额 13.91 元</p>""",
        "/wx/no-back":head+"<p>当前余额 13.91 元</p>",
        "/wx/usage":head+"""
            <h1>用量查询</h1>
            <label>起始日期<input name="start" type="date"></label><label>结束日期<input name="end" type="date"></label>
            <button onclick="query()">查询</button><div id="days"></div>
            <script>
            function query(){
              const [start,end]=[...document.querySelectorAll('input')].map(n=>n.value);
              const first=Date.parse(start), last=Date.parse(end);
              if((last-first)/86400000!==13) throw Error('Expected 14 days');
              document.querySelector('#days').innerHTML=Array.from({length:14},(_,index)=>
                '<p>日期 '+new Date(first+index*86400000).toISOString().slice(0,10)+' | 用量 3.58 元</p>').join('');
            }
            </script>""",
    }
    page = context.new_page()
    page.goto(origin+"/wx/menu")
    balance = False
    phases = []
    for _ in range(24):
        options = {"days":14,"flowId":"fixture","hasBalance":balance}
        data = json.loads(page.evaluate(CAPTURE+'("electricity","auto",'+json.dumps(options)+')'))
        phases.append(data["phase"])
        if "13.91 元" in data["text"]:
            balance = True
        if data["phase"]=="complete":
            break
        page.wait_for_timeout(230)
    assert balance and data["phase"]=="complete", phases
    assert len(data["dailyUsage"])==14 and all(row["amount"]==3.58 for row in data["dailyUsage"])
    assert page.url==origin+"/wx/usage"
    assert page.evaluate("sessionStorage.payment ?? null") is None
    assert page.evaluate("sessionStorage.getItem('qilu-electricity-return-fixture')")=="1"
    page.goto(origin+"/wx/balance")
    page.evaluate(CAPTURE+'("electricity","auto",{days:14,flowId:"fixture",hasBalance:true})')
    assert page.url==origin+"/wx/balance"

    page.goto(origin+"/wx/menu")
    page.goto(origin+"/wx/no-back")
    page.evaluate(CAPTURE+'("electricity","auto",{days:14,flowId:"history",hasBalance:true,canReturn:true})')
    page.wait_for_url(origin+"/wx/menu")
    assert page.evaluate("sessionStorage.getItem('qilu-electricity-return-history')")=="1"

    unrelated="https://outside.invalid/"
    context.route(unrelated,lambda route: route.fulfill(body=head+"<p>Previous host</p>",content_type="text/html"))
    outsider=context.new_page()
    outsider.goto(unrelated)
    outsider.goto(origin+"/wx/no-back")
    outsider.evaluate(CAPTURE+'("electricity","auto",{days:14,flowId:"outside",hasBalance:true,canReturn:false})')
    outsider.wait_for_timeout(250)
    assert outsider.url==origin+"/wx/no-back"
    assert outsider.evaluate("sessionStorage.getItem('qilu-electricity-return-outside')") is None
    context.close()
    return {"phases":phases,"dailyUsage":data["dailyUsage"],"sameHostHistoryFallback":True,
            "offHostHistoryBlocked":True,"singleReturnAcrossDocuments":True}


if __name__ == "__main__":
    EVIDENCE.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=str(previous.CHROME), headless=True, args=["--allow-file-access-from-files"])
        fixture_results = {"geometry":geometry(browser),"electricity":electricity_three_pages(browser)}
        (EVIDENCE/"capture-checks.json").write_text(json.dumps(fixture_results,ensure_ascii=False,indent=2),encoding="utf-8")
        print(f"Chrome PASS: {screenshots(browser)} layout captures, three-page electricity flow, weekday geometry, and UI interactions.")
        browser.close()
