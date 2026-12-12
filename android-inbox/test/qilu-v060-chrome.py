import importlib.util
import json
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "outputs"
ASSETS = OUTPUT / "事项收件箱-离线识别"
EVIDENCE = OUTPUT / "qilu-v060-evidence"
PROTOTYPE = OUTPUT / "事项收件箱-交互原型.html"
CAPTURE = (ASSETS / "academic-capture.js").read_text(encoding="utf-8")
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

helpers_spec = importlib.util.spec_from_file_location("qilu_layout", Path(__file__).with_name("qilu-v050-chrome.py"))
layout = importlib.util.module_from_spec(helpers_spec)
import sys
sys.dont_write_bytecode = True
helpers_spec.loader.exec_module(layout)
layout.EVIDENCE = EVIDENCE

NATIVE = """
window.AndroidInbox=new Proxy({}, {get(value,key) {
  const washer={deviceId:"demo-203",deviceNo:"203",deviceName:"203号波轮机",storeId:"floor-0",storeName:"1栋-0"};
  if(key==="request")return (id,route,input)=>{
    const inputData=JSON.parse(input||"{}");
    const account={taobao:{connected:true,label:"甲***乙"},jd:{connected:true,label:"甲***丙"},pdd:{connected:false}};
    const responses={
      ujing_status:{connected:true,mobile:"138****0103"},
      ujing_history:{machines:[washer,{...washer,deviceId:"demo-204",deviceNo:"204",deviceName:"204号滚筒机"}]},
      ujing_running:{},
      ujing_store:{free:3,total:8,wait:0},
      ujing_device_check:inputData.qrUrl?{...washer,createOrderEnabled:true}:{...washer},
      express_status:account,
      express_identity:{code:"XNST-qilu-fixture-2026",seconds:180,expiresAt:Date.now()+180000},
      express_sync_all:{results:{taobao:{count:1}},items:[{code:"1-2-3456",station:"校园菜鸟驿站",platform:"菜鸟"}]},
      hunnu_campuses:{rows:[{id:"one",name:"二里半",buildings:[{id:"one",name:"至善楼"}]}]},
      hunnu_rooms:{rows:[{date:inputData.date,max_unit:13,rooms:[{room_id:"r1",room_name:"至善楼103教室",
        building_name:"至善楼",room_capacity:52,room_type:"多媒体",occupy_units:"0011000000000"}]}],fetchedAt:Date.now()}
    };
    (window.testRequests||=[]).push([route,inputData]);
    setTimeout(()=>window.__nativeInboxResult(id,200,JSON.stringify(responses[route]||{})),0);
  };
  if(key==="smsPermissionStatus")return ()=>true;
  if(key==="requestSmsScan")return ()=>setTimeout(()=>window.__nativeSmsMessages(
    JSON.stringify(["【顺丰】您的快递已到校园服务站，取件码 2-2-4567"]),true),10);
  if(key==="openAcademic")return (mode,days)=>window.openedAcademic=[mode,days];
  if(key==="openPickupTarget")return target=>window.pickupTarget=target;
  return ()=>false;
}});
"""

COURSES = """
<app-page-common-course-table>{week}<table>
  <tr class="ct-title"><td class="ct-unit"></td>
    <td class="ct-course">周一<br><div class="title-date">12/7</div></td>
    <td class="ct-course">周二<br><div class="title-date">12/8</div></td></tr>
  <tr class="ct-content"><td class="ct-unit">1</td>
    <td class="ct-course" rowspan="2"><div class="ct-cell ct-cell-color-0">离散数学
      <div class="building-room">至善楼103</div><div class="building-group">课程组甲</div><br>
      <span><span>线性代数</span></span><div class="building-room">至善楼105</div><div class="building-group">课程组乙</div>
    </div></td><td class="ct-course"></td></tr>
  <tr class="ct-content"><td class="ct-unit">2</td>
    <td class="ct-course"><div class="ct-cell ct-cell-color-1">计算机网络<div class="building-room">理学院201</div></div></td></tr>
</table></app-page-common-course-table>
"""

ELECTRIC = """
<div id="content">
  <form id="balance"><label>宿舍房间<select name="room"><option value="">请选择</option>
    <option value="r1">103室</option><option value="r2">105室</option></select></label><button type="button">余额查询</button></form>
</div>
<button id="payment" type="button">立即缴费</button>
<style>#virtual {height:130px;overflow:auto} #space {height:1200px;position:relative} #records {position:absolute} #records p {height:40px;margin:0}</style>
<script>
let clock=1700000000000;
Date.now=()=>clock;
window.advance=ms=>clock+=ms;
window.clicks={balance:0,usage:0,query:0,payment:0};
const content=document.getElementById("content");
document.getElementById("payment").onclick=()=>clicks.payment++;
document.querySelector("#balance button").onclick=()=>{
  clicks.balance++;window.room=document.querySelector("select").value;
  content.innerHTML='<p>当前余额 ¥14.60 元</p><button type="button">用量查询</button>';
  content.querySelector("button").onclick=()=>{
    clicks.usage++;
    content.innerHTML='<h1>用量查询</h1><form><label>起始日期<input type="text" name="startDate" placeholder="YYYY/MM/DD"></label>'
      +'<label>结束日期<input type="text" name="endDate" placeholder="YYYYMMDD"></label><button type="button">查询</button></form>';
    content.querySelector("button").onclick=()=>{
      clicks.query++;
      window.range=[...content.querySelectorAll("input")].map(node=>node.value);
      const end=range[1].slice(0,4)+"-"+range[1].slice(4,6)+"-"+range[1].slice(6);
      content.insertAdjacentHTML("beforeend",'<div id="virtual" role="list"><div id="space"><div id="records"></div></div></div>');
      const view=document.getElementById("virtual"),records=document.getElementById("records");
      const render=()=>{
        const from=Math.floor(view.scrollTop/40);
        records.style.top=(from*40)+"px";
        records.innerHTML=Array.from({length:Math.min(4,30-from)},(_,index)=>{
          const day=new Date(Date.parse(end+"T00:00:00Z")-(29-from-index)*86400000).toISOString().slice(0,10).replaceAll("-","");
          return "<p>日期 "+day+" | 用量 "+(from+index+0.25)+"</p>";
        }).join("");
      };
      view.addEventListener("scroll",render);
      view.scrollTop=80;
      render();
    };
  };
};
</script>
"""


def page_fixture(context, address, html):
    context.route(address, lambda route: route.fulfill(body="<!doctype html><meta charset=utf-8>" + html, content_type="text/html"))
    page = context.new_page()
    page.goto(address)
    return page


def capture_flows(browser):
    context = browser.new_context()
    cases = []
    for week, expected in (('<div class="week-text"><span>第 14 周</span></div>', 14), ("", 1)):
        address = f"https://jwglnew.hunnu.edu.cn/app-web/?fixture={expected}"
        page = page_fixture(context, address, COURSES.format(week=week))
        result = json.loads(page.evaluate(CAPTURE + '("courses","read")'))
        table = result["tables"][0]
        assert table[1:] == [
            ["离散数学","周一","08:00-09:40",str(expected),"至善楼103"],
            ["线性代数","周一","08:00-09:40",str(expected),"至善楼105"],
            ["计算机网络","周二","08:55-09:40",str(expected),"理学院201"],
        ], table
        cases.append(result)
        page.close()
    node = """
    const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
    const root=path.join(process.cwd(),'outputs','事项收件箱-离线识别');
    const {readCourses}=require(path.join(root,'academic.js')),schedule=require(path.join(root,'schedule.js'));
    for(const capture of JSON.parse(fs.readFileSync(0,'utf8'))) {
      assert(capture.tables.some(table=>table.slice(1).some(row=>row.filter(Boolean).length>=2)));
      assert.equal(readCourses(capture.tables,schedule).courses.length,3);
    }
    """
    subprocess.run(["node","-e",node],input=json.dumps(cases,ensure_ascii=True),text=True,cwd=ROOT,check=True)

    address = "https://jfsd.hunnu.edu.cn/wx/fixture"
    page = page_fixture(context,address,ELECTRIC)
    has_balance = False
    for _ in range(40):
        page.evaluate("advance(750)")
        value = json.loads(page.evaluate(CAPTURE + '("electricity","auto",{days:30,hasBalance:' + json.dumps(has_balance) + '})'))
        has_balance = has_balance or "14.60" in value["text"]
        if value["phase"] == "complete":
            break
        page.wait_for_timeout(45)
    assert value["phase"] == "complete" and len(value["dailyUsage"]) == 30, value
    assert [r["amount"] for r in value["dailyUsage"]] == [i+0.25 for i in range(30)]
    assert page.evaluate("clicks") == dict(balance=1,usage=1,query=1,payment=0)
    assert page.evaluate("room") == "r1"
    assert page.locator("#virtual").evaluate("(node)=>node.scrollTop") == 80
    start, end = page.evaluate("range")
    from datetime import date
    assert (date(int(end[:4]),int(end[4:6]),int(end[6:])) - date.fromisoformat(start.replace("/","-"))).days == 29
    (EVIDENCE/"capture-fixtures.json").write_text(json.dumps({"courses":cases,"electricity":value["dailyUsage"]},ensure_ascii=False,indent=2),encoding="utf-8")
    context.close()


def screenshots(browser):
    report = []
    for width in (320,390,768,1440):
        ctx = browser.new_context(viewport={"width":width,"height":900}, permissions=["clipboard-read","clipboard-write"])
        ctx.add_init_script(NATIVE)
        page = ctx.new_page()
        page.set_default_timeout(8000)
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
        page.goto(PROTOTYPE.as_uri())
        layout.seed(page)
        editor = page.locator("dialog[open]")
        layout.campus(page,"ujing")
        page.get_by_role("button",name="从洗衣记录导入").click()
        check=editor.get_by_role("checkbox").first
        assert check.evaluate("node=>[node.offsetWidth,node.offsetHeight]") == [44,24]
        check.check()
        report.append(layout.verify_layout(page,width,"ujing-import-modal",errors))
        editor.get_by_role("button",name="收藏选中机器").click()
        page.get_by_text("所在楼层当前空闲 3/8 台",exact=False).wait_for()
        report.append(layout.verify_layout(page,width,"ujing-machines",errors))
        page.locator(".washer-row").filter(has_text="203号波轮机").get_by_role("button",name="拍照 / 选图扫机身二维码").click()
        photo = page.evaluate("""() => {
          const q=qrcode(0,'H');q.addData('https://q.ujing.com.cn/6d/index.html?cd=EXAMPLE203');q.make();
          return q.createDataURL(9,36).split(',')[1];
        }""")
        import base64
        editor.locator("input[type=file]").set_input_files({"name":"washer.gif","mimeType":"image/gif","buffer":base64.b64decode(photo)})
        page.locator(".washer-row").filter(has_text="203号波轮机").get_by_role("button",name="去支付宝付款此机").wait_for()
        assert page.locator(".washer-row").filter(has_text="203号波轮机").count() == 1

        layout.campus(page,"rooms")
        page.get_by_role("button",name="至善楼",exact=True).click()
        busy=page.locator(".campus-occupancy span:not(.free)").first
        assert busy.evaluate("node=>getComputedStyle(node).color") == "rgb(91, 102, 96)"
        report.append(layout.verify_layout(page,width,"rooms",errors))

        layout.campus(page,"parcels")
        page.get_by_role("button",name="一键查询全部快递").click()
        page.get_by_text("淘宝 / 菜鸟 1 件 · 短信 1 件",exact=True).wait_for()
        page.get_by_text("1-2-3456",exact=True).wait_for()
        page.get_by_text("2-2-4567",exact=True).wait_for()
        report.append(layout.verify_layout(page,width,"parcels",errors))
        page.get_by_role("button",name="淘宝 / 菜鸟身份码").click()
        editor.get_by_role("img",name="快递身份码").wait_for()
        report.append(layout.verify_layout(page,width,"parcels-identity",errors))
        editor.get_by_role("button",name="关闭").click()

        layout.campus(page,"electricity")
        page.locator("[data-life=power-window][data-days='30']").click()
        assert page.locator(".power-chart circle").count() == 30
        page.locator("[data-life=electric-portal]").first.click()
        assert page.evaluate("openedAcademic") == ["electricity",30]
        report.append(layout.verify_layout(page,width,"electricity",errors))

        layout.action(page,"show-mine")
        page.get_by_text("甲***乙",exact=False).wait_for()
        report.append(layout.verify_layout(page,width,"mine",errors))
        ctx.close()
    (EVIDENCE/"chrome-checks.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    failures=[item for item in report if item["overflow"] or item["scrollWidth"]>item["bounds"] or item["blue"] or item["errors"]]
    assert not failures, failures
    return len(report)


if __name__ == "__main__":
    EVIDENCE.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(executable_path=str(CHROME),headless=True)
        capture_flows(browser)
        count=screenshots(browser)
        print(f"Chrome {browser.version}: {count} viewport/page combinations with no overflow, structural blue or console errors.")
