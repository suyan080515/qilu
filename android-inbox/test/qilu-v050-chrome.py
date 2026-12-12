import json
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / 'outputs'
EVIDENCE = OUTPUT / 'qilu-v050-evidence'
PROTOTYPE = OUTPUT / '事项收件箱-交互原型.html'
CAPTURE = OUTPUT / '事项收件箱-离线识别' / 'academic-capture.js'
CHROME = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')


def action(page, key):
    page.locator(f'[data-action="{key}"]:visible').first.click()


def campus(page, name):
    action(page, 'show-school')
    page.locator(f'[data-target="{name}"]:visible').first.click()


def verify_layout(page, width, name, warnings):
    result = page.evaluate(r"""() => {
      const bad = new Set(), blues = new Set();
      const bounds = document.documentElement.clientWidth;
      const structural = ['backgroundColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','color'];
      const blue = color => {
        const c = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!c || /,\s*0\)$/.test(color)) return false;
        const [r,g,b] = c.slice(1).map(Number);
        return b>85 && b-r>32 && b-g>23 && Math.max(r,g,b)-Math.min(r,g,b)>36;
      };
      for (const element of document.body.querySelectorAll('*')) {
        const rect=element.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const styles=getComputedStyle(element);
        if (styles.visibility==='hidden'||styles.display==='none')continue;
        if ((rect.left < -1 || rect.right > bounds+1)&&!element.closest('.pet-sprite,[aria-hidden=true]'))bad.add(element.tagName+' '+element.className);
        if (element instanceof SVGElement)continue;
        for (const key of structural) {
          if(key.startsWith('border')&&styles[key.replace('Color','Style')]==='none')continue;
          if(blue(styles[key]))blues.add(key+' '+styles[key]+' '+element.tagName+' '+element.className);
        }
      }
      return {scrollWidth:document.documentElement.scrollWidth,bounds,overflow:[...bad],blue:[...blues]};
    }""")
    result.update(width=width, page=name, errors=list(warnings))
    page.screenshot(path=str(EVIDENCE / f'{width}-{name}.png'), full_page=True, animations='disabled')
    return result


def seed(page):
    page.evaluate("""() => {
      const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
      const today=Date.parse(day);
      const usage=Array.from({length:30},(_,i)=>({date:new Date(today-i*86400000).toISOString().slice(0,10),
        amount:Number((1.7+(i*7%15)/6).toFixed(2))}));
      const data={groups:[{id:'one',name:'课程',color:'#1F6E58',priority:'high'}],tasks:[],studyPlans:[
        {id:'plan', title:'英语四六级背单词', tasks:[
          {id:'words',title:'背 50 个核心词',cycle:'daily',createdOn:day,historyDates:[day],alarmEnabled:true,reminderTime:'08:30'},
          {id:'paper',title:'做一套真题',cycle:'weekly',createdOn:day,historyDates:[]}
        ]}
      ], electricity:{balanceYuan:14.60,balanceUpdatedAt:day,campus:'桃花坪',building:'1栋',room:'103',threshold:20,dailyUsage:usage,pricePerUnit:.55},
      ujingMachines:[{deviceId:'demo-103',name:'103号波轮机',label:'1楼 · 103号波轮机',storeName:'桃花坪 1栋',qrUrl:'https://q.ujing.com.cn/6d/index.html?cd=EXAMPLE103'}]};
      localStorage.setItem('deadline-prototype-v1',JSON.stringify(data));
    }""")
    page.reload()


def flows(page):
    action(page,'show-tasks')
    action(page,'show-study')
    button=page.get_by_role('button',name='背 50 个核心词')
    button.click()
    assert button.get_attribute('aria-pressed') == 'false'
    page.get_by_role('button',name='新建分类').click()
    editor=page.locator('dialog[open]')
    editor.locator('[name=title]').fill('高数期末复习')
    editor.get_by_role('button',name='保存').click()
    card=page.locator('[data-plan]').filter(has_text='高数期末复习')
    card.get_by_role('button',name='添加子任务').click()
    editor.locator('[name=title]').fill('做一套极限题')
    editor.locator('[name=cycle]').select_option('daily')
    editor.locator('[name=reminderTime]').fill('21:00')
    editor.locator('[name=alarmEnabled]').check()
    editor.get_by_role('button',name='保存').click()
    card.get_by_role('button',name='做一套极限题').click()
    assert card.get_by_role('progressbar').get_attribute('aria-valuenow') == '100'
    page.reload()
    action(page,'show-study')
    assert card.get_by_role('progressbar').get_attribute('aria-valuenow') == '100'
    page.once('dialog',lambda dialog:dialog.accept())
    card.get_by_role('button',name='编辑分类').click()
    editor.get_by_role('button',name='删除').click()
    assert card.count() == 0

    campus(page,'electricity')
    for amount in ('3.16','3.17'):
        page.locator('[data-life=electric-add]').click()
        editor.locator('[name=usage]').fill(amount)
        editor.get_by_role('button',name='保存').click()
    assert page.locator('#electricity .life-value').inner_text() == '¥14.60'
    model=page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).electricity")
    assert len(model['dailyUsage']) == 30 and model['dailyUsage'][-1]['amount'] == 3.17
    page.locator('[name=days]').fill('1')
    page.get_by_role('button',name='应用',exact=True).click()
    assert page.locator('.power-chart circle').count() == 1

    campus(page,'ujing')
    page.get_by_role('button',name='手动添加',exact=True).click()
    editor.locator('[name=label]').fill('2楼 · 203号波轮机')
    editor.locator('[name=qrUrl]').fill('https://q.ujing.com.cn/6d/index.html?cd=EXAMPLE203')
    editor.get_by_role('button',name='保存').click()
    assert page.locator('.washer-row').filter(has_text='2楼 · 203号波轮机').count() == 1
    page.locator('[data-life=wash-preset][data-minutes="10"]').click()
    task=page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).tasks.at(-1)")
    assert task['alarmEnabled'] and task['title'] == '单脱水完成，记得取衣'

    campus(page,'rooms')
    page.locator('[data-campus=live-demo]').click()
    assert page.locator('.room-list li .campus-occupancy').count() > 0
    assert page.locator('.campus-occupancy span').first.evaluate("(node) => getComputedStyle(node).backgroundColor") == 'rgb(31, 110, 88)'
    assert not page.get_by_text('离线教室快照').count()
    with page.expect_popup() as popup:
        page.locator('[data-campus=borrow-room]').click()
    popup.value.close()


def native_bridge_flows(browser):
    context=browser.new_context()
    context.add_init_script("""window.AndroidInbox=new Proxy({}, {get(value, key){
      const orders={running:true,deviceId:'demo-103',deviceName:'103号波轮机',storeName:'桃花坪1栋',minutes:15};
      const qr='https://q.ujing.com.cn/6d/index.html?cd=EXAMPLE103';
      const machine={deviceId:'demo-103',deviceName:'103号波轮机',storeName:'桃花坪1栋',qrUrl:qr};
      if(key==='request')return (id,route,input)=>{
        const room={room_id:'r1',room_name:'至善楼103教室',building_name:'至善楼',room_capacity:52,
          room_type:'多媒体',occupy_units:'0011000000000'};
        const data={
          ujing_status:{connected:true,mobile:'138****0103'},ujing_running:orders,ujing_history:{machines:[machine]},
          ujing_device_check:{...machine,createOrderEnabled:true},
          hunnu_campuses:{rows:[{id:'one',name:'二里半校区',buildings:[{id:'one',name:'至善楼'}]}]},
          hunnu_rooms:{rows:[{date:JSON.parse(input).date,max_unit:13,rooms:[room]}],fetchedAt:Date.now()}
        };
        const offline=window.qiluRoomOffline&&route.startsWith('hunnu_');
        setTimeout(()=>window.__nativeInboxResult(id,offline?500:200,JSON.stringify(offline?{error:'离线'}:data[route]||{})),0);
      };
      if(key==='openAcademic')return mode=>window.openedAcademic=mode;
      if(key==='openUJingPay')return (target,qr)=>window.openedWasher=[target,qr];
      return ()=>false;
    }});""")
    page=context.new_page()
    page.goto(PROTOTYPE.as_uri())
    page.evaluate("""() => {
      const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
      window.__nativeAcademicRows('electricity',JSON.stringify({amount:14.6}));
      window.__nativeAcademicRows('electricity',JSON.stringify({dailyUsage:[{date:day,amount:3.16}]}));
      window.__nativeAcademicRows('electricity',JSON.stringify({dailyUsage:[{date:day,amount:3.17}]}));
    }""")
    assert page.locator('#electricity .life-value').inner_text() == '¥14.60'
    model=page.evaluate("JSON.parse(localStorage.getItem('deadline-prototype-v1')).electricity")
    assert model['dailyUsage'][0]['amount'] == 3.17 and len(model['dailyUsage']) == 1

    campus(page,'ujing')
    page.get_by_text('剩 15 分钟',exact=False).first.wait_for()
    page.get_by_role('button',name='从洗衣记录导入').click()
    editor=page.locator('dialog[open]')
    editor.get_by_role('checkbox').check()
    editor.get_by_role('button',name='收藏选中机器').click()
    washer=page.locator('.washer-row').filter(has_text='103号波轮机')
    washer.get_by_role('button',name='去支付宝付款此机').click()
    assert page.evaluate('window.openedWasher') == ['alipay','https://q.ujing.com.cn/6d/index.html?cd=EXAMPLE103']
    page.get_by_role('button',name='支付宝扫一扫',exact=True).click()
    assert page.evaluate('window.openedWasher') == ['alipay','']
    page.get_by_role('button',name='打开 U净 App',exact=True).click()
    assert page.evaluate('window.openedWasher') == ['ujing','']

    campus(page,'rooms')
    page.get_by_role('button',name='至善楼',exact=True).click()
    page.get_by_role('heading',name='至善楼103教室').wait_for()
    page.get_by_role('button',name='借教室申请').click()
    assert page.evaluate('window.openedAcademic') == 'borrow-room'
    page.reload()
    page.evaluate('window.qiluRoomOffline=true')
    campus(page,'rooms')
    page.get_by_text('上次查询缓存',exact=False).wait_for()
    page.get_by_role('heading',name='至善楼103教室').wait_for()
    context.close()


def capture_fixtures(browser):
    context=browser.new_context()
    page=context.new_page()
    address='https://jwglnew.hunnu.edu.cn/app-web/'
    script=CAPTURE.read_text(encoding='utf-8')
    samples={
        'grades':('<app-page-student-exam-grade><div class="left-gpa-content">3.82</div>'
                  '<ion-item-group class="semester-lesson-grade-box"><div class="semester-box-content">2026-2027 秋</div>'
                  '<div class="lesson-grade"><div class="lesson-name">离散数学</div><div>学分：3 绩点：3.8</div><div class="score">92</div></div></ion-item-group></app-page-student-exam-grade>'),
        'courses':('<app-page-common-course-table><p class="week-text">第16周</p><table>'
                   '<tr class="ct-title"><td class="ct-unit"></td><td class="ct-course">周一<div class="title-date">12-07</div></td><td class="ct-course">周二</td></tr>'
                   '<tr class="ct-content"><td class="ct-unit">1</td><td class="ct-course" rowspan="2"><div>离散数学<div class="building-room">至善楼103</div></div></td><td class="ct-course"></td></tr>'
                   '<tr class="ct-content"><td class="ct-unit">2</td><td class="ct-course"><div>线性代数</div></td></tr></table></app-page-common-course-table>'),
        'exams':'<div class="task-item-box"><div class="task-name">离散数学</div><div class="task-time">2026-12-11 08:00-10:00</div><div class="task-place">至善楼103</div></div>',
        'login':'<input type="password"><ion-card>课程名称：离散数学<br>总评成绩：92</ion-card>',
    }
    for mode,body in samples.items():
        html='<!doctype html><meta charset=utf-8>'+body
        page.route(address,lambda route:route.fulfill(body=html,content_type='text/html'))
        page.goto(address)
        value=json.loads(page.evaluate(f'{script}({json.dumps(mode if mode!="login" else "grades")}, "read")'))
        page.unroute(address)
        if mode=='login':
            assert value['state']=='login' and not value['tables']
        elif mode=='courses':
            assert value['tables'][0][1] == ['离散数学','周一','08:00-09:40','16','至善楼103']
            assert value['tables'][0][2][0:2] == ['线性代数','周二']
        else:
            assert value['tables'][0][1][0]=='离散数学'
    electricity='https://jfsd.hunnu.edu.cn/wx/electricity'
    page.route(electricity,lambda route:route.fulfill(body='<!doctype html><meta charset=utf-8><button type=button>用量查询</button><button type=button>充值</button>',content_type='text/html'))
    page.goto(electricity)
    page.locator('button').evaluate_all("(nodes) => nodes.forEach(node => node.onclick = () => window.chosen=node.innerText)")
    assert json.loads(page.evaluate(f'{script}("electricity", "usage")')) is True
    assert page.evaluate('window.chosen') == '用量查询'
    context.close()
    return [*samples,'usage-menu']


def main():
    report=[]
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(executable_path=str(CHROME),headless=True)
        for width in (320,390,768,1440):
            context=browser.new_context(viewport={'width':width,'height':900})
            page=context.new_page()
            page.set_default_timeout(10000)
            errors=[]
            page.on('pageerror',lambda error:errors.append(str(error)))
            page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
            context.route('https://jwglnew.hunnu.edu.cn/**',lambda route:route.fulfill(status=200,body='test'))
            page.goto(PROTOTYPE.as_uri())
            seed(page)
            for name,key in [('tasks','show-workspace'),('study-progress','show-study'),('intake','show-intake'),
                             ('ledger','show-ledger'),('mine','show-mine'),('campus-home','show-school')]:
                action(page,key)
                if name=='study-progress':
                    assert page.locator('#task-nav button').evaluate_all("(nodes) => new Set(nodes.map(node => node.offsetTop)).size") == 1
                report.append(verify_layout(page,width,name,errors))
            for name in ('schedule','rooms','library','academic','exams','parcels','ujing','electricity','venues'):
                campus(page,name)
                if name=='rooms':
                    page.locator('[data-campus=live-demo]').click()
                if name=='electricity':
                    for span in (7,14,30):
                        page.locator(f'[data-life=power-window][data-days="{span}"]').click()
                        assert page.locator('.power-chart circle').count()==span
                        report.append(verify_layout(page,width,f'{name}-{span}',errors))
                else:
                    report.append(verify_layout(page,width,name,errors))
            if width==390:
                flows(page)
            assert not errors,errors
            context.close()
        (EVIDENCE/'chrome-checks.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
        fixtures=capture_fixtures(browser)
        native_bridge_flows(browser)
        info=f'{browser.version}\n{len(report)} viewport/page combinations\nIonic capture fixtures: {", ".join(fixtures)}\nStudy CRUD and persistence, electricity native merge and chart control, washer binding, history, payment arguments and alarms, and room occupancy, offline cache and borrow link passed.\n'
        (EVIDENCE/'chrome-flows.txt').write_text(info,encoding='utf-8')
        print(info)
    failures=[item for item in report if item['overflow'] or item['scrollWidth']>item['bounds'] or item['blue'] or item['errors']]
    assert not failures,failures


if __name__=='__main__':
    main()
