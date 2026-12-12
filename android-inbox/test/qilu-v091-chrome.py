import hashlib
import importlib.util
import json
import sys
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("v090", Path(__file__).with_name("qilu-v090-chrome.py"))
legacy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)
previous, layout = legacy.previous, legacy.layout
CAPTURE = legacy.CAPTURE
EVIDENCE = previous.OUTPUT / "qilu-v091-evidence"
layout.EVIDENCE = EVIDENCE
START = date(2026, 9, 7)
END = START + timedelta(days=16 * 7 - 1)
ACADEMIC = "https://jwglnew.hunnu.edu.cn"
ENDPOINT = "/app-ws/ws/app-service/student/course/schedule/get-course-tables"
TOKEN = "fixture-academic-token"
SECRET = "fixture-academic-secret"


def electricity(browser, variant):
    host = "https://jfsd.hunnu.edu.cn"
    context = browser.new_context(viewport={"width": 390, "height": 780}, has_touch=True, is_mobile=True)
    context.add_init_script("""window.Date=class extends Date{
      constructor(...args){super(...(args.length?args:['2026-12-11T04:00:00Z']));}
    }""")
    dates = """
      <h2 id="safe-title">查询用量</h2>
      <label>开始日期<input name="start" readonly value="2026-12-11" onclick="openCalendar(this)"></label>
      <label>结束日期<input name="end" readonly value="END_VALUE" onclick="openCalendar(this)"></label>
      <button id="query" onclick="query()">查询</button>
      <button class="payment" onclick="sessionStorage.payment='date-page'">缴费</button>
      <div class="calendar-mask" hidden></div><aside id="calendar" hidden></aside>
      <style>
        body{background:#F5F7F4;font:16px sans-serif;color:#24352b;margin:18px}
        label{display:flex;justify-content:space-between;background:#fff;padding:12px;margin:10px 0}
        #query{background:#1F6E58;color:white;position:fixed;bottom:138px;left:18px;right:18px;padding:12px;border:0;border-radius:8px}
        .calendar-mask{position:fixed;inset:0;background:#0003}
        #calendar{position:fixed;left:0;right:0;bottom:0;background:#F5F7F4;padding:18px;border-top:2px solid #1F6E58}
        header{display:flex;align-items:center;justify-content:center;gap:3px;margin:6px 0 12px;color:#1F6E58}
        .month {margin:0 3px}.year{margin:0 4px}.year-group{margin-right:22px}
        header button{border:0;background:none;color:#1F6E58;padding:1px 3px;cursor:pointer}
        .grid{width:100%;text-align:center;border-spacing:3px;color:#253a31}
        .grid td{height:33px;cursor:pointer}.grid td span{display:inline-grid;place-items:center;width:29px;height:29px;border-radius:50%}
        .outside,.grid td.disabled{color:#aaa}.today span{background:#dedfdd;color:#293d33}.selected span{background:#1F6E58;color:#fff}
      </style>
      <script>
        const months=['一','二','三','四','五','六','七','八','九','十','十一','十二'];
        const popup=document.querySelector('#calendar'), mask=document.querySelector('.calendar-mask');
        const variant='VARIANT';
        const count=key=>sessionStorage[key]=Number(sessionStorage[key]||0)+1;
        let target,year,month;
        function openCalendar(input){
          count(input.name+'Opened');target=input;
          [year,month]=input.value.split('-').map(Number);popup.hidden=mask.hidden=false;render();
        }
        const arrow=(step,points)=>'<button '+(step?'data-step="'+step+'"':'')+
          '><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="'+points+'" fill="currentColor"></path></svg></button>';
        const cell=(day,kind='')=>'<td class="'+kind+'" data-day="'+day+'"><span>'+day+'</span></td>';
        function render(){
          const max=new Date(Date.UTC(year,month,0)).getUTCDate();
          const cells=[cell(28,'outside'),cell(29,'outside'),...Array.from({length:max},(_,i)=>
            cell(i+1,month===12?(i===10?'today':i===0?'selected':i>10?'disabled':''):'')
          )];
          popup.innerHTML='<header><div class="year-group">'+arrow(0,'M11 2L3 8L11 14Z')+
            '<span class="year">'+year+'</span>'+arrow(0,'M5 2L13 8L5 14Z')+'</div>'+
            arrow(-1,'M11 2L3 8L11 14Z')+'<span class="month">'+months[month-1]+'月</span>'+arrow(1,'M5 2L13 8L5 14Z')+'</header>'+
            '<table class="grid"><thead><tr>'+['一','二','三','四','五','六','日'].map(d=>'<th>'+d+'</th>').join('')+
            '</tr></thead><tbody>'+Array.from({length:Math.ceil(cells.length/7)},(_,i)=>'<tr>'+cells.slice(i*7,i*7+7).join('')+'</tr>').join('')+
            '</tbody></table>'+(target.name==='end'&&variant==='confirm'?'<button id="confirm">确定</button>':'');
        }
        const hide=()=>{popup.hidden=mask.hidden=true;};
        popup.addEventListener('click',event=>{
          const control=event.target.closest('button,[data-day]');
          if(!control)return;
          if(control.id==='confirm'){count('dismissed');hide();return;}
          if(control.classList.contains('outside')||control.classList.contains('disabled')){count('wrongDay');return;}
          const {day,step}=control.dataset;
          if(step){
            count('moves');const d=new Date(Date.UTC(year,month-1+Number(step),1));year=d.getUTCFullYear();month=d.getUTCMonth()+1;render();
          }else if(day&&target.name==='start'){
            target.value=[year,month,day].map(n=>String(n).padStart(2,'0')).join('-');hide();
          }
        });
        popup.addEventListener('touchend',event=>{
          const control=event.target.closest('td.today');
          if(!control||target.name!=='end')return;
          count('todayTaps');
          target.value='2026-12-11';
        });
        mask.addEventListener('click',()=>{count('dismissed');if(variant==='overlay')hide();});
        function query(){
          if(document.querySelector('[name=start]').value!=='2026-11-28'||document.querySelector('[name=end]').value!=='2026-12-11')
            throw Error('Wrong query dates');
          count('queries');sessionStorage.overlayAtSubmit=popup.hidden?'closed':'open';
          location.href='/wx/result';
        }
      </script>
    """.replace("END_VALUE", "2026-12-11" if variant == "default-today" else "2026-12-10").replace("VARIANT", variant)
    pages = {
        "/wx/menu": '<h1>宿舍电费</h1><button onclick="location.href=\'/wx/rooms\'">用量查询</button>'
                    '<button onclick="sessionStorage.payment=\'menu\'">立即充值</button>',
        "/wx/rooms": '<h2>用量查询</h2><article><h3>thp01-120</h3><p>表计余额：13.63元</p>'
                     '<button onclick="location.href=\'/wx/dates\'">查询</button></article>',
        "/wx/dates": dates,
        "/wx/result": '<h1>用量结果</h1>' + ''.join(
            f'<p>{date(2026, 11, 28) + timedelta(days=i)} | 用量 {i + 0.25} 元</p>' for i in range(14)
        ),
    }
    context.route(host + "/**", lambda route: route.fulfill(content_type="text/html; charset=utf-8",
                  body='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' + pages[urlsplit(route.request.url).path]))
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(host + "/wx/menu")
    balance, visited = None, set()
    screenshot = False
    for _ in range(50):
        visited.add(urlsplit(page.url).path)
        options = {"days": 14, "room": "thp01-120", "flowId": "v091", "hasBalance": balance is not None}
        reading = json.loads(page.evaluate(CAPTURE + '("electricity","auto",' + json.dumps(options) + ')'))
        balance = reading.get("balanceYuan", balance)
        if not screenshot and reading["phase"] == "usage" and urlsplit(page.url).path == "/wx/dates" and page.locator("#calendar").is_visible():
            if variant != "sticky" or page.evaluate("sessionStorage.todayTaps") == "1":
                page.screenshot(path=EVIDENCE / f"electricity-{variant}-calendar.png")
                screenshot = True
        if reading["phase"] == "complete":
            break
        page.wait_for_timeout(120)
    assert not errors, errors
    assert len(visited) == 4 and reading["phase"] == "complete", (visited, reading)
    assert balance == 13.63 and reading["dailyUsage"] == [
        {"date": (date(2026, 11, 28) + timedelta(days=i)).isoformat(), "amount": i + .25} for i in range(14)
    ]
    assert screenshot
    stats = page.evaluate("Object.fromEntries(Object.entries(sessionStorage))")
    assert stats.get("queries") == stats.get("moves") == stats.get("startOpened") == "1", stats
    assert "payment" not in stats and "wrongDay" not in stats
    if variant == "default-today":
        assert "endOpened" not in stats and "todayTaps" not in stats, stats
    else:
        assert stats.get("endOpened") == stats.get("todayTaps") == stats.get("dismissed") == "1", stats
    assert stats.get("overlayAtSubmit") == ("open" if variant == "sticky" else "closed"), stats
    context.close()
    return {"pages": sorted(visited), "manualClicks": 0, "dailyRows": 14, "queryCount": int(stats["queries"]),
            "calendarMonthMoves": int(stats["moves"]), "endCalendarOpened": int(stats.get("endOpened", 0)),
            "todayTaps": int(stats.get("todayTaps", 0)), "overlayAtSubmit": stats["overlayAtSubmit"], "paymentTouches": 0}


def term_response(rows=None):
    if rows is not None:
        return {"err_code": "00000", "business_data": {"lessons": rows}}
    return {"err_code": "00000", "business_data": {"semesters": [
        {"id": "old", "startDate": "2025-09-01", "endDate": "2025-11-23", "weeks": 12, "isCurrent": True},
        {"id": "target", "startDate": START.isoformat(), "endDate": END.isoformat(), "weekStartDay": 1},
    ]}}


def lessons(week):
    return [{"course_name": f"项目课程{index:02}", "lesson_id": f"lesson-{index}",
             "date": (START + timedelta(days=(week - 1) * 7 + index % 5)).isoformat(),
             "start_unit": 1, "end_unit": 2, "start_time": "08:00:00", "end_time": "09:40:00",
             "rooms": [{"building": "桃花坪四教", "name": f"桃花坪四教{301 + index}"}]}
            for index in range(40)]


def semester(browser, policy):
    context = browser.new_context()
    requests, signed, failed = [], [], set()
    fixture = """<app-page-common-course-table>
      <ion-title onclick="openPicker()"><span class="week-text">第 7 周</span></ion-title>
      <ion-card>课程名称: 截断污染项 上课时间: 周一 08:00-08:45 周次: 7 教室: 错楼</ion-card>
      <div class="picker-semester-week" hidden></div>
    </app-page-common-course-table><script>
      let next;
      async function getWeek(week,fetchRequest=false){
        const date=new Date(Date.UTC(2026,8,7+(week-1)*7));
        const start=date.toISOString().slice(0,10);
        date.setUTCDate(date.getUTCDate()+6);
        const body=new URLSearchParams({semester_id:'target',biz_type_id:'1',start_date:start,end_date:date.toISOString().slice(0,10),sign:'fixture-initial'});
        const setup={method:'POST',body,headers:{token:'fixture-academic-token'}};
        if(fetchRequest)return fetch(new Request('ENDPOINT',setup));
        return new Promise(resolve=>{
          const xhr=new XMLHttpRequest();xhr.open('POST','ENDPOINT');xhr.responseType='json';
          xhr.setRequestHeader('token','fixture-academic-token');xhr.onload=resolve;xhr.send(body);
        });
      }
      function openPicker(){
        const popup=document.querySelector('.picker-semester-week');
        popup.hidden=false;
        popup.innerHTML='<div class="picker-col week-column">'+Array.from({length:16},(_,i)=>
          '<button class="picker-opt" onclick="next='+(i+1)+'">第 '+(i+1)+' 周</button>').join('')+'</div>'+
          '<button onclick="selectWeek()">确定</button><button onclick="this.parentElement.hidden=true">取消</button>';
      }
      function selectWeek(){
        document.querySelector('.picker-semester-week').hidden=true;
        document.querySelector('.week-text').textContent='第 '+next+' 周';
        getWeek(next);
      }
    </script>""".replace("ENDPOINT", ENDPOINT)

    def route_handler(route):
        request = route.request
        route_path = urlsplit(request.url).path
        if route_path == "/app-web/":
            route.fulfill(content_type="text/html; charset=utf-8", body=fixture)
            return
        if route_path.endswith("/semester/list"):
            route.fulfill(json=term_response())
            return
        assert route_path == ENDPOINT and request.method == "POST", request.url
        pairs = parse_qsl(request.post_data, keep_blank_values=True)
        data = dict(pairs)
        assert request.headers["token"] == TOKEN
        assert data["semester_id"] == "target" and data["biz_type_id"] == "1"
        first, last = date.fromisoformat(data["start_date"]), date.fromisoformat(data["end_date"])
        week = (first - START).days // 7 + 1
        is_whole = (last - first).days > 7
        requests.append("whole" if is_whole else week)
        if data["sign"] != "fixture-initial":
            signed.append("whole" if is_whole else week)
            assert [key for key, _ in pairs] == sorted(data)
            assert data["token"] == TOKEN
            unsigned = {key: value for key, value in data.items() if key not in {"sign", "timestamp", "random"}}
            raw = "|".join([SECRET, *(unsigned[key] for key in sorted(unsigned)), data["timestamp"], data["random"]])
            assert hashlib.md5(raw.encode()).hexdigest().upper() == data["sign"]
        if is_whole:
            assert (first, last) == (START, END)
            rows = [row for number in range(1, 17) for row in lessons(number)] if policy == "bulk" else lessons(1)
        else:
            assert 1 <= week <= 16 and last == first + timedelta(days=6)
            if policy in {"weekly", "partial"} and week == 4 and (policy == "partial" or week not in failed):
                failed.add(week)
                route.fulfill(json={"err_code": "fixture_try_again"})
                return
            rows = lessons(week)
        route.fulfill(json=term_response(rows))

    context.route(ACADEMIC + "/**", route_handler)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(ACADEMIC + "/app-web/#/new-course-table")
    if policy != "picker":
        page.evaluate("value=>localStorage.setItem('currentUser',JSON.stringify(value))", {"token": TOKEN, "dynamicSecret": SECRET})
    page.evaluate(CAPTURE + '("courses","observe")')
    page.evaluate("async fetchRequest=>{await fetch('/app-ws/ws/semester/list');await getWeek(7,fetchRequest);}", policy == "bulk")
    status = []
    for _ in range(125):
        reading = json.loads(page.evaluate(CAPTURE + '("courses","read",{auto:true,accumulate:true})'))
        progress = reading.get("autoProgress")
        if progress and progress["running"]:
            status.append(progress)
        if reading["semesterComplete"] or reading["manualWeeks"]:
            break
        page.wait_for_timeout(100)
    assert not errors, errors
    assert reading["semesterComplete"] is (policy != "partial"), (policy, requests, reading)
    assert reading["source"] == "official" and reading["weekStart"] == START.isoformat() and reading["termWeeks"] == 16
    rows = reading["tables"][0][1:]
    weeks = [number for number in range(1, 17) if policy != "partial" or number != 4]
    assert len(rows) == 40, (policy, len(rows))
    assert {row[3] for row in rows} == {",".join(map(str, weeks))}
    assert all(row[4].startswith("桃花坪四教3") and row[5]["startUnit"] == 1 for row in rows)
    snapshot = json.dumps(reading, ensure_ascii=False)
    assert all(value not in snapshot for value in [SECRET, TOKEN, "截断污染项"])
    if policy == "bulk":
        assert requests == [7, "whole"] and signed == ["whole"]
    elif policy in {"weekly", "partial"}:
        assert requests[:2] == [7, "whole"] and set(requests[2:]) == set(range(1, 17)) - {7}
        assert requests.count(4) == 2 and status and max(progress["week"] for progress in status) >= 10
    else:
        assert not signed and set(requests) == set(range(1, 17)) and requests.count(7) == 1
    context.close()
    return {"requests": requests, "signedRequests": len(signed), "progressSamples": len(status), "complete": reading["semesterComplete"],
            "weeks": weeks, "compactRows": len(rows), "inputOccurrences": 40 * len(weeks),
            "payloadBytes": len(snapshot.encode()), "manualWeekChanges": 0}


def review(browser):
    native = legacy.NATIVE.replace("const denied=route", """if(route==='status'){setTimeout(()=>window.__nativeInboxResult(id,200,'{"enabled":true}'),0);return;}
      if(route==='completion'){
        const value=JSON.parse(inputData.input);
        window.modelPayload=value;
        const first=value.rawCourses[0];
        const second=value.rawCourses.find(row=>row.name===first.name&&row.start!==first.start);
        const result=second?{name:first.name,weekday:first.weekday,start:'08:00',end:'10:45',fromWeek:1,toWeek:1,location:'至善楼103'}:
          {...first,fromWeek:first.weeks[0],toWeek:first.weeks.at(-1)};
        setTimeout(()=>window.__nativeInboxResult(id,window.modelSuccess?200:502,JSON.stringify(window.modelSuccess?
          {weekStart:'2031-01-01',courses:[result],summary:'已整理'}:{error:'fixture offline'})),480);
        return;
      }
      const denied=route""")
    data = {"source": "official", "weekStart": START.isoformat(), "fullWeeks": True, "tables": [[
        ["课程名称", "星期", "时间段", "周次", "教室"],
        ["计算机组成与体系结构", "周一", "08:00-09:10", "1", "至善楼103"],
        ["计算机组成与体系结构", "周一", "09:20-10:45", "1", "至善楼103"],
    ]]}
    checks = []
    for width in (320, 390, 768, 1440):
        context = browser.new_context(viewport={"width": width, "height": 920})
        context.add_init_script(native)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.goto(previous.PROTOTYPE.as_uri())
        page.wait_for_function("window.testRequests?.some(([route])=>route==='status')")
        page.wait_for_timeout(100)
        separate = json.loads(json.dumps(data))
        separate["tables"][0][2][2] = "08:55-10:45"
        # Screenshot a local fallback, then exercise manual consolidation on the editable draft.
        page.evaluate("data=>window.__nativeAcademicRows('courses',JSON.stringify(data))", separate)
        page.get_by_text("正在用夙烟联网整理全学期课表…").wait_for()
        checks.append(layout.verify_layout(page, width, "review-loading", errors))
        page.get_by_text("网络不可用，已保留当前课表。", exact=False).wait_for()
        form = page.locator('form[data-schedule-form="review"]')
        retry = form.get_by_role("button", name="夙烟联网整理")
        assert retry.is_visible() and retry.evaluate("node=>node.classList.contains('outline')")
        assert form.locator(".schedule-import-row").count() == 2
        checks.append(layout.verify_layout(page, width, "review-before-cloud", errors))
        page.evaluate("window.modelSuccess=true")
        retry.click()
        page.get_by_text("已由夙烟联网整理（当前仅含第 1 周，完整课表可重新同步）").wait_for()
        assert form.locator('[name=start]').input_value() == "08:00" and form.locator('[name=end]').input_value() == "10:45"
        assert form.locator('[name=weekStart]').input_value() == START.isoformat()
        checks.append(layout.verify_layout(page, width, "review-after-cloud", errors))
        assert set(page.evaluate("window.modelPayload")) == {"weekStart", "rawCourses"}
        assert all(set(row) == {"name","weekday","start","end","weeks","location"} for row in page.evaluate("window.modelPayload.rawCourses"))
        page.evaluate("data=>window.__nativeAcademicRows('courses',JSON.stringify(data))", separate)
        page.get_by_text("已由夙烟联网整理（当前仅含第 1 周，完整课表可重新同步）").wait_for()
        assert form.locator(".schedule-import-row").count() == 1
        form.get_by_role("button", name="核对并保存课表").click()
        saved = page.evaluate('JSON.parse(localStorage.getItem("deadline-prototype-v1")).schedule')
        assert saved["weekStart"] == START.isoformat() and len(saved["courses"]) == 1 and saved["courses"][0]["end"] == "10:45"
        context.close()
    for check in checks:
        assert not any(check[key] for key in ("overflow", "blue", "errors")) and check["scrollWidth"] == check["bounds"], check
    return checks


if __name__ == "__main__":
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=str(previous.CHROME), headless=True,
                                            args=["--allow-file-access-from-files"])
        captures = {"electricity": {variant: electricity(browser, variant) for variant in ("default-today", "sticky", "confirm", "overlay")},
                    "courses": {policy: semester(browser, policy) for policy in ("bulk", "weekly", "picker", "partial")}}
        (EVIDENCE / "capture-checks.json").write_text(json.dumps(captures, ensure_ascii=False, indent=2), encoding="utf-8")
        checks = review(browser)
        (EVIDENCE / "layout-checks.json").write_text(json.dumps(checks, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Chrome {browser.version}: four electricity flows, four semester policies, {len(checks)} responsive screenshot audits passed.")
        browser.close()
