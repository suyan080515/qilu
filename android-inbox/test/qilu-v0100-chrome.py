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
EVIDENCE = previous.OUTPUT / "qilu-v0100-evidence"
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
    checks=[]
    for width in (320,390,768,1440):
        context=browser.new_context(viewport={"width":width,"height":920})
        context.add_init_script(native)
        page=context.new_page()
        page.set_default_timeout(6000)
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
        page.goto(previous.PROTOTYPE.as_uri())
        page.wait_for_function("window.testRequests?.some(([route])=>route==='status')")
        page.wait_for_timeout(150)
        page.add_script_tag(path=str(previous.OUTPUT/"事项收件箱-离线识别"/"xlsx.full.min.js"))
        page.evaluate(r"""async()=>{
          const book=XLSX.utils.book_new(),rows=[['节次',...[...'一二三四五六日'].map(x=>'星期'+x)]];
          const names=['高等数学','程序设计','工程制图','线性代数','现代文学','大学物理','设计基础'];
          for(let unit=1;unit<=5;unit++){
            const row=[unit];
            for(let i=0;i<7;i++){
              if((unit-1)*7+i>=31)break;
              row.push(names[(unit+i)%7]+'（'+unit+'）(TEST01)\n(1-16'+(unit===2?'':',示例楼30'+unit)+')');
            }
            rows.push(row);
          }
          XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'测试');
          await window.__nativeAcademicRows('courses',JSON.stringify({source:'eams-download',filename:'测试.xlsx',
            workbookBase64:XLSX.write(book,{type:'base64',bookType:'xlsx'})}));
        }""")
        form=page.locator('[data-schedule-form=review]')
        rows=form.locator('.schedule-import-row')
        def audit(name):
            page.wait_for_timeout(240)
            item=layout.verify_layout(page,width,name,errors)
            assert not any(item[key] for key in ("overflow","blue","errors")) and item["scrollWidth"]==item["bounds"],item
            checks.append(item)
        assert rows.count()==31 and form.locator('.review-group:visible').count()==7
        assert form.locator('.schedule-import-fields:visible').count()==0
        assert '31 个时段' in form.locator('.review-overview').inner_text()
        assert rows.first.evaluate("n=>n.offsetHeight")<=68
        audit("collapsed")
        edit=rows.first.locator('[data-schedule-action=toggle-row]')
        edit.click()
        rows.first.locator('[name=name]').fill("程序设计实践")
        audit("edit")
        edit.click()
        assert '程序设计实践' in rows.first.inner_text()
        box=rows.nth(1).locator('[data-include]')
        box.uncheck()
        assert '30 条' in form.locator('[type=submit]').inner_text()
        audit("excluded")
        box.check()
        form.locator('[data-schedule-action=consolidate]').click()
        assert form.locator('[type=submit]').is_disabled()
        audit("busy")
        form.get_by_text("夙烟已整理",exact=True).wait_for()
        assert rows.count()==31
        audit("ready")
        form.locator('[type=submit]').click()
        saved=page.evaluate('JSON.parse(localStorage.getItem("deadline-prototype-v1")).schedule')
        assert len(saved["courses"])==31 and saved["courses"][0]["name"]=="程序设计实践"
        page.locator('.term-guide').wait_for()
        audit("guide")
        page.locator('.term-guide button').click()
        page.locator('[data-schedule-form=term]').wait_for()
        context.close()

        context=browser.new_context(viewport={"width":width,"height":920})
        page=context.new_page()
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
        host="https://jwglnew.hunnu.edu.cn/eams/"
        script='new TaskActivity("","","","数学(TEST01)","","甲馆","01111"); index=0*unitCount+0; index=0*unitCount+1;'
        header=''.join('<th>星期'+day+'</th>' for day in '一二三四五六日')
        html=f"""<!doctype html><meta charset="utf-8"><style>body{{color:#1a211e;background:#f5f7f4}}iframe{{width:100%;border:0}}</style>
        第一周起始日期 2026-09-07<iframe srcdoc="<style>table{{font-size:11px}}</style><table><tr><th>节次</th>{header}</tr>
        <tr><td>第一节</td><td rowspan=2>数学(TEST01)<br>(1-4,甲馆)</td><td colspan=6></td></tr>
        <tr><td>第二节</td></tr></table>"></iframe><script type="text/plain">{script}</script>"""
        context.route("**/*",lambda r:r.fulfill(body=script if "!" in r.request.url else html,content_type="text/html; charset=utf-8"))
        page.goto(host+"courseTableForStd.action")
        capture=legacy.CAPTURE+'("courses","read")'
        data=json.loads(page.evaluate(capture))
        assert data["fullWeeks"] and data["source"]=="hunnu-eams" and data["weekStart"]=="2026-09-07"
        assert len(data["tables"])==2 and data["tables"][0][2][1]==data["tables"][0][1][1]
        assert data["tables"][1][1][2]=="08:00-09:40"
        audit("eams")
        page.evaluate("""async()=>{document.body.replaceChildren();await fetch('courseTableForStd!courseTable.action');}""")
        page.wait_for_timeout(150)
        assert json.loads(page.evaluate(capture))["tables"]==data["tables"][1:]
        page.evaluate("""()=>new Promise(resolve=>{
          const request=new XMLHttpRequest();
          request.open('GET','courseTableForStd!courseTable.action');
          request.onloadend=resolve;
          request.send();
        })""")
        assert json.loads(page.evaluate(capture))["tables"]==data["tables"][1:]
        context.close()
    return checks


if __name__=="__main__":
    EVIDENCE.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(executable_path=str(previous.CHROME),headless=True,args=["--allow-file-access-from-files"])
        checks=review(browser)
        print(f"Chrome {browser.version}: {len(checks)} checks passed",flush=True)
        for version in ("091","092"):
            spec=importlib.util.spec_from_file_location("legacy",Path(__file__).with_name("qilu-v"+version+"-chrome.py"))
            old=importlib.util.module_from_spec(spec)
            spec.loader.exec_module(old)
            old.layout.EVIDENCE=EVIDENCE
            audits=old.review(browser)
            print(f"v{version} legacy: {len(audits)} checks passed",flush=True)
            checks.extend(audits)
        (EVIDENCE/"layout-checks.json").write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding="utf-8")
        browser.close()
