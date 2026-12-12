const assert=require('node:assert/strict');
const fs=require('node:fs');
const test=require('node:test');
const vm=require('node:vm');
const paths='../../outputs/事项收件箱-离线识别/';
const life=require(paths+'campus-life.js');
const ledger=require(paths+'ledger.js');
const school=require(paths+'school-tools.js');
const source=fs.readFileSync('android-inbox/src/cn/suyan/inbox/AcademicPortal.java','utf8').replace(/\r\n/g,'\n');

test('custom categories cover entry, local assistant queries and removed historical categories',()=>{
  let categories=ledger.changeCategory({},'expense','猫粮');
  categories=ledger.changeCategory(categories,'income','奖学金');
  assert.throws(()=>ledger.changeCategory(categories,'expense',' 猫粮 '),/已有/);
  assert.throws(()=>ledger.changeCategory(categories,'expense','甲'.repeat(13)),/1–12/);
  const date='2026-12-11';
  const {change}=ledger.interpret('今天猫粮花了 65 元',[],date,categories);
  const old=change.entry;
  assert.equal(old.category,'猫粮');
  assert.equal(old.amount,6500);
  assert.match(ledger.interpret('查今天猫粮花了多少',[old],date,categories).reply,/65\.00/);
  assert.equal(ledger.interpret('收到奖学金200元',[],date,categories).change.entry.category,'奖学金');
  categories=ledger.changeCategory(categories,'expense','猫粮',true);
  assert.deepEqual(categories.expense,[]);
  assert.equal(ledger.validateEntry({...old,note:'历史退款'},categories,old).category,'猫粮');
  assert.throws(()=>ledger.validateEntry(old,categories),/请选择分类/);
});

test('multiple parcel platforms preserve station and carrier, ignore phone suffix and deduplicate by station',()=>{
  const rows=life.parseParcels('【淘宝】中通快递到南院菜鸟驿站，取件码 3-2-1048，手机尾号 2041。\n【拼多多】包裹到南院菜鸟驿站，提货码 AB123456。\n【抖音】取件地址：天马快递驿站，凭 12-3-45 取件。\n【京东】您的包裹取货码 123456。');
  assert.deepEqual(rows.map(row=>row.platform),['淘宝','拼多多','抖音','京东']);
  assert.equal(rows[0].station,'南院菜鸟驿站');assert.equal(rows[0].courier,'中通');assert.equal(rows[0].tail,'');
  let id=0;
  const merged=life.mergeParcels([],[...rows,...rows,{...rows[0],station:'其他驿站'}],()=>String(++id));
  assert.equal(merged.length,5);
  assert.equal(life.groupParcels(merged)[0].rows.length,2);
  assert.equal(life.groupParcels([...merged.slice(1),{...merged[0],picked:true}],true)[0].rows[0].code,'3-2-1048');
});

test('laundry normalizes live store counts and restores unique favorites',()=>{
  const store={id:'415',name:'4F',storeInfo:[{category:1,num:4,access:2},{category:2,num:5,access:5}]};
  const saved=life.normalizeState({ujingFavorites:[store,{...store,token:'private'},null]});
  assert.deepEqual(saved.ujingFavorites,[{id:'415',name:'4F',free:2,total:4,wait:0}]);
  assert.equal(life.normalizeStore({...store,total:5,free:99,wait:12}).free,5);
});

test('power consumption uses observed seven-day intervals, excludes recharge and preserves zero',()=>{
  const history=[{date:'2026-12-04',units:78},{date:'2026-12-08',units:61.2},{date:'2026-12-11',units:48.6}];
  const summary=life.electricityStats(history,'2026-12-11');
  assert.ok(Math.abs(summary.average-4.2)<.0001);
  assert.equal(summary.remaining,11);
  assert.equal(summary.series.length,3);
  const power=life.normalizeState({electricity:{threshold:12,history:[...history,{date:'2026-12-12',units:0}]}}).electricity;
  assert.equal(power.threshold,12);assert.equal(power.history.at(-1).units,0);
  assert.ok(life.electricityStats(power.history,'2026-12-12').unitLatest.units<power.threshold);
  assert.equal(life.electricityStats([{date:'2026-12-10',units:0},{date:'2026-12-11',units:48}],'2026-12-11').average,null);
});

test('old backup defaults new fields and new backup keeps campus data without native tokens',()=>{
  const original={groups:[{id:'one',name:'课程',color:'#1F6E58',priority:'normal'}],tasks:[],
    schedule:{weekStart:'',courses:[]},ledger:[],grades:{entries:[],gpa:''}};
  const old=school.readBackup(school.createBackup(original));
  assert.deepEqual(old.parcels,[]);assert.deepEqual(old.ledgerCategories,{expense:[],income:[]});
  assert.deepEqual(old.ujingFavorites,[]);assert.equal(old.electricity.threshold,20);
  const backup=school.createBackup({...original,ledgerCategories:{expense:['猫粮']},
    parcels:[{code:'3-2-1048',id:'p',station:'南院菜鸟驿站'}],ujingToken:'private',webViewCookies:'private',parcelSmsAuto:true});
  assert.doesNotMatch(backup,/private|parcelSmsAuto/);
  assert.equal(school.readBackup(backup).parcels[0].code,'3-2-1048');
  assert.deepEqual(school.readBackup(backup).ledgerCategories,{expense:['猫粮'],income:[]});
});

test('portal uses native navigation, school-only HTTP, cookie persistence and nested electricity capture',()=>{
  assert.match(source,/MIXED_CONTENT_COMPATIBILITY_MODE/);
  assert.match(source,/setAcceptThirdPartyCookies\(view,true\)/);
  assert.match(source,/CookieManager\.getInstance\(\)\.flush\(\)/);
  assert.match(source,/return !allowedPortalPage\(request\.getUrl\(\)\)/);
  assert.match(source,/promotePopup\(child\);return false;/);
  for(const method of ['onJsAlert','onJsConfirm','onJsPrompt','onCreateWindow']) assert.match(source,new RegExp(method));
  const security=fs.readFileSync('android-inbox/res/xml/network_security_config.xml','utf8');
  assert.match(security,/<base-config cleartextTrafficPermitted="false"/);
  assert.match(security,/<domain-config cleartextTrafficPermitted="true">\s+<domain includeSubdomains="true">hunnu.edu.cn/);
  const constant=source.split('String READ_VISIBLE_TABLES =')[1].split(/\n\n\s*@Override/)[0];
  const script=[...constant.matchAll(/"(?:[^"\\]|\\.)*"/g)].map(match=>JSON.parse(match[0])).join('').replace('%s','"electricity"');
  let document={body:{innerText:'剩余电量：48.6 度'},querySelectorAll:()=>[]};
  for(let i=0;i<6;i++) {
    const child=document;
    document={body:{innerText:''},querySelectorAll:selector=>selector==='frame,iframe'?[{contentDocument:child}]:[]};
  }
  assert.match(JSON.parse(vm.runInNewContext(script,{document})).text,/48\.6 度/);
});
