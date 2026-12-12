import base64
import importlib.util
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("v080", Path(__file__).with_name("qilu-v080-chrome.py"))
legacy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)
previous, layout = legacy.previous, legacy.layout
EVIDENCE = previous.OUTPUT / "qilu-v090-evidence"
layout.EVIDENCE = EVIDENCE
CAPTURE = previous.CAPTURE
NATIVE = previous.NATIVE.replace(
    'ujing_store:{free:3,total:8,wait:0},',
    '''ujing_store:{free:3,total:8,wait:0},
      ujing_search:{stores:[{id:"floor-1",name:"桃花坪 15栋",free:2,total:6}]},''',
).replace('ujing_running:{},', 'ujing_running:{running:true,deviceId:"demo-203",deviceName:"203号波轮机",minutes:18},'
).replace('if(key==="request")', '''if(key==="requestLaundryLocation")return ()=>{
      window.locationRequests=(window.locationRequests||0)+1;
      setTimeout(()=>window.__nativeLaundryLocation(window.noGps?null:[28.1794,112.9441]),0);
    };
    if(key==="request")''',
).replace(
    'setTimeout(()=>window.__nativeInboxResult(id,200,JSON.stringify(responses[route]||{})),0);',
    '''const denied=route==="express_identity"&&window.identityDenied;
    setTimeout(()=>window.__nativeInboxResult(id,denied?502:200,JSON.stringify(denied?
      {error:"淘宝登录已过期，请重新登录或直接打开淘宝 App 亮码"}:responses[route]||{})),0);''',
)


def visual(browser, official):
    checks = []
    for width in (320, 390, 768, 1440):
        context = browser.new_context(viewport={"width": width, "height": 920})
        context.add_init_script(NATIVE)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.goto(previous.PROTOTYPE.as_uri())
        layout.seed(page)
        page.evaluate("""() => {
          const key='deadline-prototype-v1', state=JSON.parse(localStorage.getItem(key));
          state.ujingMachines=[{id:'washer203',deviceId:'demo-203',name:'203号波轮机',storeName:'1栋-0',
            qrUrl:'https://q.ujing.com.cn/6d/index.html?cd=EXAMPLE203'}];
          state.ujingFavorites=[{id:'floor-0',name:'桃花坪 1栋',free:2,total:8}];
          localStorage.setItem(key,JSON.stringify(state));
        }""")
        page.reload()
        page.locator(".assistant-fab").click()
        for message in ("你是谁？", "你能干什么？", "你好！"):
            legacy.send(page, message)
        log = page.locator("#assistant-log").inner_text()
        assert log.count("我是栖麓的小助手夙烟") == 3 and "我会请你确认" in log
        assert legacy.count_calls(page, "completion") == 0
        checks.append(layout.verify_layout(page, width, "assistant-identity", errors))
        page.keyboard.press("Escape")

        layout.campus(page, "ujing")
        tab = page.locator("#ujing")
        assert tab.get_by_role("button", name="常用机器").get_attribute("aria-pressed") == "true"
        assert tab.get_by_text("我的本层常用机器").is_visible()
        tab.locator(".washer-running").get_by_text("剩 18 分钟").wait_for()
        assert tab.get_by_text("洗完倒计时", exact=True).first.is_visible()
        for removed in ("刷新全部", "无需重扫", "宿舍电费"):
            assert tab.get_by_text(removed).count() == 0
        assert legacy.count_calls(page, "ujing_search") == 0
        checks.append(layout.verify_layout(page, width, "ujing-machines-tab", errors))
        tab.get_by_role("button", name="附近楼层").click()
        tab.get_by_text("桃花坪 15栋").wait_for()
        assert tab.get_by_text("桃花坪 1栋").is_visible()
        assert tab.get_by_text("手动选校区").count() == 0
        assert page.evaluate("testRequests.filter(([r])=>r==='ujing_search').at(-1)[1]") == {
            "keyword": "", "lat": 28.1794, "lng": 112.9441,
        }
        assert page.evaluate("locationRequests") == 1
        tab.locator("[name=keyword]").fill("15栋")
        tab.get_by_role("button", name="搜索", exact=True).click()
        page.wait_for_function("testRequests.some(([r,p])=>r==='ujing_search'&&p.keyword==='15栋')")
        checks.append(layout.verify_layout(page, width, "ujing-nearby-tab", errors))
        page.evaluate("window.noGps=true")
        tab.get_by_role("button", name="定位附近").click()
        tab.get_by_text("手动选校区").wait_for()
        assert tab.locator("details").get_attribute("open") is None

        layout.campus(page, "parcels")
        identity = page.locator('#parcels [data-life="express-identity"][data-platform="taobao"]').first
        page.evaluate("window.identityDenied=true")
        identity.click()
        modal = page.locator(".parcel-identity-dialog")
        modal.locator('[data-life="pickup"].primary').wait_for()
        assert modal.get_by_text("淘宝登录已过期", exact=False).is_visible()
        assert modal.get_by_role("button", name="重试").is_visible()
        assert modal.get_by_role("button", name="重新登录").is_visible()
        checks.append(layout.verify_layout(page, width, "parcels-identity-fallback", errors))
        modal.locator('[data-life="pickup"].primary').click()
        assert page.evaluate("pickupTarget") == "taobao_code"
        page.evaluate("window.identityDenied=false")
        modal.get_by_role("button", name="重试").click()
        modal.locator("[data-identity-image] svg").wait_for()
        assert "剩余" in modal.locator("[data-identity-progress]").inner_text()
        checks.append(layout.verify_layout(page, width, "parcels-identity-live", errors))
        modal.get_by_role("button", name="关闭").click()

        page.evaluate("data=>window.__nativeAcademicRows('courses',JSON.stringify(data))", official)
        review = page.locator("dialog[open] [data-schedule-form=review]")
        assert review.get_by_text("已同步教务官方课表（含完整周次与时间）").is_visible()
        assert review.locator('[name=fromWeek]').first.input_value() == "1"
        assert review.locator('[name=toWeek]').first.input_value() == "16"
        checks.append(layout.verify_layout(page, width, "schedule-full-weeks", errors))
        review.get_by_role("button", name="核对并保存课表").click()
        stored = legacy.read_state(page)["schedule"]["courses"]
        for name, start, end in (("完整课程", 1, 16), ("跨周累加", 13, 15)):
            assert any(row["name"] == name and row["fromWeek"] == start and row["toWeek"] == end for row in stored)
        context.close()

    (EVIDENCE / "layout-checks.json").write_text(json.dumps(checks, ensure_ascii=False, indent=2), encoding="utf-8")
    failures = [row for row in checks if row["overflow"] or row["blue"] or row["errors"] or row["scrollWidth"] > row["bounds"]]
    assert not failures, failures
    return len(checks)


def electricity(browser, pinned=""):
    origin = "https://jfsd.hunnu.edu.cn"
    context = browser.new_context()
    context.add_init_script("""window.Date=class extends Date{
      constructor(...args){super(...(args.length?args:['2026-12-11T04:00:00Z']));}
    }""")
    pages = {
        "/wx/menu": """<h1>宿舍电费</h1><button onclick="location.href='/wx/rooms'">用量查询</button>
          <button onclick="sessionStorage.payment='attempted'">立即充值</button>""",
        "/wx/rooms": """<header>返回 | 用量查询</header>
          <article><h2>thp01-120</h2><p>电表号：10200120</p><p>表计余额：13.63元</p>
            <div onclick="enter('thp01-120')"><span>查询</span> &gt;</div></article>
          <article><h2>alb10-306</h2><p>电表号：10400306</p><p>表计余额：41.15元</p>
            <p onclick="enter('alb10-306')">查询 &gt;</p></article>
          <article><h2>alb04B-301</h2><p>电表号：10400301</p><p>表计余额：8.20元</p>
            <li onclick="enter('alb04B-301')">查询 ›</li></article>
          <script>function enter(room){sessionStorage.room=room;location.href='/wx/dates';}</script>""",
        "/wx/dates": """<header>返回 | 查询用量 | 回首页</header>
          <div><span>开始日期</span><input name="start" readonly value="2026-12-11" onclick="openCalendar(this)"></div>
          <div><span>结束日期</span><input name="end" readonly value="2026-12-11" onclick="openCalendar(this)"></div>
          <button style="background:#1F6E58;color:white" onclick="query()">查询</button>
          <button onclick="sessionStorage.payment='attempted'">缴费</button>
          <aside id="calendar" hidden></aside>
          <style>
            .grid{display:grid;grid-template-columns:repeat(7,36px);color:#1F6E58}
            .outside{color:#aaa}
            #calendar{border:2px solid #1F6E58;padding:12px}button{cursor:pointer}
          </style>
          <script>
            const months=['一','二','三','四','五','六','七','八','九','十','十一','十二'];
            const popup=document.querySelector('#calendar');
            let target,year,month;
            function openCalendar(input){
              target=input;[year,month]=input.value.split('-').map(Number);popup.hidden=false;render();
            }
            function render(){
              const max=new Date(Date.UTC(year,month,0)).getUTCDate();
              popup.innerHTML='<header><button>◁</button><span>'+year+'</span><button>▷</button>'
                +'<button data-step="-1">◁</button><span>'+months[month-1]+'月</span><button data-step="1">▷</button></header>'
                +'<div class="grid">'+['一','二','三','四','五','六','日'].map(d=>'<span>'+d+'</span>').join('')
                +'<button class="outside">28</button><button class="outside">29</button>'
                +Array.from({length:max},(_,i)=>'<button data-day="'+(i+1)+'">'+(i+1)+'</button>').join('')
                +'<button class="outside">1</button></div>';
            }
            popup.addEventListener('click',event=>{
              const {day,step}=event.target.dataset;
              if(event.target.classList.contains('outside'))sessionStorage.wrongDay='1';
              if(step){
                sessionStorage.moves=String(Number(sessionStorage.moves||0)+1);
                const d=new Date(Date.UTC(year,month-1+Number(step),1));year=d.getUTCFullYear();month=d.getUTCMonth()+1;render();
              }else if(day){
                target.value=[year,month,day].map(n=>String(n).padStart(2,'0')).join('-');
                sessionStorage[target.name]=target.value;popup.hidden=true;
              }
            });
            function query(){
              if(!popup.hidden||sessionStorage.start!=='2026-11-28'||document.querySelector('[name=end]').value!=='2026-12-11')
                throw Error('Date query was not set using the calendar');
              location.href='/wx/result';
            }
          </script>""",
        "/wx/result": """<h1>用量结果</h1><script>
          for(let i=0;i<14;i++){
            const date=new Date(Date.parse(sessionStorage.start)+i*86400000).toISOString().slice(0,10);
            document.write('<p>'+date+' | 用量 '+(i+0.25)+' 元</p>');
          }
        </script>""",
    }
    context.route(origin + "/wx/**", lambda route: route.fulfill(
        content_type="text/html", body="<!doctype html><meta charset='utf-8'>" + pages[route.request.url.removeprefix(origin)]))
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(origin + "/wx/menu")
    balance, phases = None, []
    for _ in range(24):
        options = {"days": 14, "room": pinned, "flowId": "v090", "hasBalance": balance is not None}
        result = json.loads(page.evaluate(CAPTURE + '("electricity","auto",' + json.dumps(options) + ')'))
        balance = result.get("balanceYuan", balance)
        phases.append(result["phase"])
        if result["phase"] == "complete":
            break
        page.wait_for_timeout(235)
    assert not errors, errors
    assert page.url == origin + "/wx/result" and result["phase"] == "complete", (page.url, phases)
    assert balance == (41.15 if pinned else 13.63)
    assert len(result["dailyUsage"]) == 14
    assert result["dailyUsage"][0] == {"date": "2026-11-28", "amount": 0.25}
    assert result["dailyUsage"][-1] == {"date": "2026-12-11", "amount": 13.25}
    keys = page.evaluate("Object.fromEntries(Object.entries(sessionStorage))")
    assert keys["room"] == (pinned or "thp01-120") and keys["moves"] == "1"
    assert "payment" not in keys and "wrongDay" not in keys
    context.close()
    return {"balanceYuan": balance, "selectedRoom": keys["room"], "phases": phases,
            "dailyUsage": result["dailyUsage"], "calendarMonthMoves": int(keys["moves"]), "manualClicks": 0}


def official_courses(browser):
    context = browser.new_context()
    home = "https://jwglnew.hunnu.edu.cn"
    row = {"courseName": "完整课程", "weekday": 1, "startTime": "08:00", "endTime": "08:45", "rooms": ["至善楼103"]}
    rows = [dict(row, weeks=",".join(map(str, range(1, 17)))),
            dict(row, courseName="跨周累加", weeks=[13], startTime="08:55", endTime="09:40")]
    envelope = {"data": {"rows": rows}, "term": {"startDate": "2026-09-07", "endDate": "2027-01-25",
                "cur_semester_id": "fixture", "weeks": 20}, "badge": "😍"}
    encoded = base64.urlsafe_b64encode(json.dumps(envelope, ensure_ascii=False).encode()).decode().rstrip("=")
    assert "-" in encoded or "_" in encoded
    context.route(home + "/app-ws/**", lambda route: route.fulfill(json={
        "business_data": (encoded[:15] + " \n" + encoded[15:]) if route.request.url.endswith("latest") else
        {"lessonRows": [dict(rows[1], weeks=[14, 15])]},
    }))
    page = previous.page_fixture(context, home + "/app-web/", """<h1>课表</h1><p class="week-text">第 13 周</p>
        <button id="next" onclick="document.querySelector('.week-text').textContent='第 14 周';fetch('/app-ws/course-info/next')">下一周</button>""")
    page.evaluate(CAPTURE + '("courses","observe")')
    page.evaluate("async()=>{await fetch('/app-ws/course-info/latest');}")
    page.wait_for_function("window.__qiluCourseCapture.rows.size===2")
    page.get_by_role("button", name="下一周").click()
    page.wait_for_function("window.__qiluCourseCapture.rows.size===3")
    result = json.loads(page.evaluate(CAPTURE + '("courses","read",{accumulate:true})'))
    assert result["source"] == "official" and result["fullWeeks"]
    assert result["termWeeks"] == 20 and result["weekStart"] == "2026-09-07"
    assert [row[3] for row in result["tables"][0][1:] if row[0] == "跨周累加"] == ["13,14,15"]
    context.close()
    return result


if __name__ == "__main__":
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=str(previous.CHROME), headless=True, args=["--allow-file-access-from-files"])
        official = official_courses(browser)
        captures = {"official": official, "electricity": electricity(browser), "electricityBoundRoom": electricity(browser, "alb10-306"),
                    "electricityLegacy": legacy.electricity_three_pages(browser), "visibleCourseGeometry": legacy.geometry(browser)}
        (EVIDENCE / "capture-checks.json").write_text(json.dumps(captures, ensure_ascii=False, indent=2), encoding="utf-8")
        count = visual(browser, official)
        print(f"Chrome PASS: {count} screenshots and layout checks, four-page electricity flow, legacy flow, official courses and visible geometry.")
        browser.close()

