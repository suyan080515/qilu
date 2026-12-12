const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const dir='../../outputs/事项收件箱-离线识别/';
const script=fs.readFileSync(require.resolve(dir+'academic-capture.js'),'utf8');
const ledger=require(dir+'ledger'),academic=require(dir+'academic');
function fixture(eams=false){
  const visible={getClientRects:()=>[{}],closest:()=>null};
  const week={...visible,innerText:'第 1 周'};
  const card={...visible,innerText:'周一 08:00-08:45',querySelector:()=>({...visible,innerText:'数学'})};
  const location=new URL('https://jwglnew.hunnu.edu.cn/'+(eams?'eams/homeExt.action':'app-web/#/new-course-table'));
  const window={clicks:0},menu={click:()=>window.clicks++};
  const document={defaultView:window,querySelector:s=>s.startsWith('a[')?menu:null,
    querySelectorAll:s=>s==='.week-text'?[week]:s.startsWith('ion-card,')?[card]:[]};
  const capture=vm.runInNewContext(script,{window,location,document,getComputedStyle:()=>({visibility:'visible'})});
  return {window,read:(n,action='read-week',auto=false)=>{
    week.innerText='第 '+n+' 周';
    return JSON.parse(capture('courses',action,{auto}));
  }};
}
test('shell opens once across repeated automatic ticks',()=>{
  const f=fixture(true);for(let i=0;i<5;i++)f.read(1,'read',true);
  assert.equal(f.window.clicks,1);
});
test('manual shell leaves menu alone',()=>{
  const f=fixture(true);f.read(1,'read');assert.equal(f.window.clicks,0);
});
test('weekly snapshot deduplicates repeated weeks and sorts',()=>{
  const f=fixture();f.read(1);f.read(4);f.read(3);
  assert.deepEqual(f.read(3),{state:'week-added',addedWeek:3,collectedWeeks:[1,3,4],rowCount:3});
  assert.equal(f.window.__qiluCourseCapture.scan,undefined);
});
test('review merges contiguous weeks only and excludes unselected current week',()=>{
  const f=fixture();[1,3,4].forEach(n=>f.read(n));
  const data=f.read(5,'review-weeks');
  assert.equal(data.tables[0][1][3],'1,3,4');
  assert.deepEqual(academic.readCourses(data.tables,null,data).courses.map(c=>[c.fromWeek,c.toWeek]),[[1,1],[3,4]]);
});
test('review fallback captures one visible week and never guesses missing week',()=>{
  const f=fixture();assert.equal(f.read(0).state,'week-missing');
  assert.deepEqual(f.read(7,'review-weeks').collectedWeeks,[7]);
});
test('only matching official rows replace visible entries',()=>{
  const f=fixture();f.read(1);
  f.window.__qiluCourseCapture.rows.set('a',{weeks:[2],row:['官方','周一','08:00-08:45','2','甲']});
  f.read(2);assert.deepEqual(f.read(4,'review-weeks').tables[0].slice(1).map(r=>r[0]),['数学','官方']);
});
for(const value of ['','餐饮','超'.repeat(13)])test('reject invalid category '+value,()=>{
  assert.throws(()=>ledger.changeCategory({},'expense',value));
});
function editor(){
  const events={},dialog={setAttribute(){},showModal(){},addEventListener:(name,fn)=>events[name]=fn};
  global.document={createElement:()=>dialog,body:{append(){}}};
  const old={id:'old',type:'expense',category:'旧分类',amount:1500,date:'2026-12-12'};
  let categories={};
  const api=ledger.mount({panel:{addEventListener(){}},getData:()=>[old],clockDay:()=>old.date,
    getCategories:()=>categories,saveCategories:v=>categories=v});
  delete global.document;
  const input={value:'手作',focus(){}},nodes={'.ledger-create input':input,'.ledger-create':{querySelector:()=>input},'.ledger-chips':{},'[data-ledger-error]':{}};
  const elements={type:{value:'expense'},category:{value:'其他支出'}};
  const form={elements,querySelector:s=>nodes[s],querySelectorAll:()=>[]};
  return {api,dialog,elements,nodes,click:(ledgerAction,value)=>events.click({target:{closest:()=>({form,dataset:{ledgerAction,value}})}})};
}
test('type segments reset category and render income chips',()=>{
  const f=editor();f.click('pick-type','income');
  assert.equal(f.elements.type.value,'income');assert.equal(f.elements.category.value,'其他收入');
  assert.match(f.nodes['.ledger-chips'].innerHTML,/生活费/);
});
test('category chip updates FormData-compatible values',()=>{
  const f=editor();f.click('pick-category','交通');
  const data=new FormData();
  for(const [name,field] of Object.entries(f.elements))data.set(name,field.value);
  data.set('amount','12.34');data.set('date','2026-12-12');data.set('note','');
  const entry=ledger.validateEntry(Object.fromEntries(data),{});
  assert.equal(entry.category,'交通');assert.equal(entry.amount,1234);
});
test('inline category auto-selects and closes',()=>{
  const f=editor();f.click('new-category');f.click('add-category');
  assert.equal(f.elements.category.value,'手作');assert.equal(f.nodes['.ledger-create'].hidden,true);
});
test('existing orphan category survives assistant edit',()=>{
  const f=editor();f.api.review({kind:'edit',ids:['old'],selectedId:'old',patch:{}});
  assert.match(f.dialog.innerHTML,/type="hidden" name="category" value="旧分类"/);
  assert.match(f.dialog.innerHTML,/value="15.00"/);
});
test('assistant add preserves income selection',()=>{
  const f=editor();f.api.review({kind:'add',entry:{type:'income',category:'工资'}});
  assert.match(f.dialog.innerHTML,/name="category" value="工资"/);
});
