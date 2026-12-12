import importlib.util
import json
import sys
from datetime import date
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("v090", Path(__file__).with_name("qilu-v090-chrome.py"))
legacy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)
previous, layout = legacy.previous, legacy.layout
EVIDENCE = previous.OUTPUT / "qilu-v092-evidence"
layout.EVIDENCE = EVIDENCE
START = date(2026, 9, 7)

def review(browser):
    native = legacy.NATIVE.replace("const denied=route", """if(route==='status'){setTimeout(()=>window.__nativeInboxResult(id,200,'{"enabled":true}'),0);return;}
      if(route==='completion'){
        const rows=JSON.parse(inputData.input).rawCourses;
        if(inputData.timeoutMs!==80000||new Set(rows.map(r=>r.weekday)).size!==1)throw Error('batch');
        const error=window.mode==='key'?'API 密钥无效或已撤销。':
          window.mode==='timeout'||window.mode==='partial'&&rows[0].weekday===2?'夙烟未及时响应，可以重试或切换离线识别。':'';
        const courses=rows.map(({weeks,...row})=>({...row,fromWeek:weeks[0],toWeek:weeks.at(-1)}));
        setTimeout(()=>window.__nativeInboxResult(id,error?502:200,JSON.stringify(error?{error}:{weekStart:'',courses})),360);
        return;
      }
      const denied=route""")
    data = {"source":"official","weekStart":START.isoformat(),"fullWeeks":True,"tables":[[
        ["课程名称","星期","时间段","周次","教室"],
        ["计算机组成与体系结构","周一","08:00-09:10","1-16","至善楼103"],
        ["离散数学","周二","09:20-10:45","1-16","四教301"],
    ]]}
    checks = []
    for width in (320,390,768,1440):
        context = browser.new_context(viewport={"width":width,"height":920})
        context.add_init_script(native)
        page = context.new_page()
        page.set_default_timeout(4000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type=="error" else None)
        page.goto(previous.PROTOTYPE.as_uri())
        page.wait_for_function("window.testRequests?.some(([route])=>route==='status')")
        page.wait_for_timeout(100)
        form = page.locator('form[data-schedule-form="review"]')
        retry = form.get_by_role("button", name="夙烟联网整理")
        for mode,expected in [
            ("timeout","联网整理超时，已保留当前课表，可重试。"),
            ("key","API 密钥无效或无权限，请到夙烟联网设置检查。"),
            ("partial","已由夙烟整理 1 天，另 1 天保留本地结果。"),
            ("success","已由夙烟联网整理全学期课表，请核对保存。"),
            ("single","已由夙烟联网整理（当前仅含第 14 周，完整课表可重新同步）")]:
            page.evaluate("mode=>window.mode=mode",mode)
            if mode=="timeout":
                page.evaluate("data=>window.__nativeAcademicRows('courses',JSON.stringify(data))",data)
            else:
                if mode=="single":
                    for toggle in form.locator("[data-schedule-action=toggle-row]").all():
                        toggle.click()
                    for field in form.locator('[name=fromWeek],[name=toWeek]').all():
                        field.fill("14")
                retry.click()
                assert form.get_by_role("button",name="整理中…").is_disabled()
            page.get_by_text(expected,exact=True).wait_for()
            assert retry.is_enabled() and form.locator(".schedule-import-row").count()==2
            if mode in ("timeout","key"):
                assert form.locator('[data-schedule-cloud-status]').evaluate("e=>getComputedStyle(e).color")=="rgb(201, 138, 44)"
            checks.append(layout.verify_layout(page,width,mode,errors))
        form.get_by_role("button",name="核对并保存课表").click()
        saved=page.evaluate('JSON.parse(localStorage.getItem("deadline-prototype-v1")).schedule')
        assert len(saved["courses"])==2 and all(r["fromWeek"]==r["toWeek"]==14 for r in saved["courses"])
        context.close()
    for check in checks:
        assert not any(check[key] for key in ("overflow","blue","errors")) and check["scrollWidth"]==check["bounds"],check
    return checks


if __name__ == "__main__":
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=str(previous.CHROME), headless=True,
                                            args=["--allow-file-access-from-files"])
        checks = review(browser)
        (EVIDENCE / "layout-checks.json").write_text(json.dumps(checks, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Chrome {browser.version}: {len(checks)} responsive screenshot audits passed.")
        browser.close()
