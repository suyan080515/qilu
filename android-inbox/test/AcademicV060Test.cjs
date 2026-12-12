const assert = require('node:assert/strict');
const test = require('node:test');
const assets = '../../outputs/事项收件箱-离线识别/';
const academic = require(assets+'academic');
const schedule = require(assets+'schedule');
const study = require(assets+'study-progress');

test('captured mobile rows become scheduled courses', () => {
  const table = [['课程名称','星期','时间段','周次','教室'],['人工智能','周一','08:00-09:40','14','至善楼101']];
  assert.equal(academic.readCourses([table],schedule).courses[0].name,'人工智能');
});

test('normalization retains the most recent 400 distinct check-in dates', () => {
  const historyDates = Array.from({length:450},(_,index)=>new Date(Date.UTC(2025,0,1+index)).toISOString().slice(0,10)).reverse();
  const task = study.normalize([{id:'p',title:'学习',tasks:[{id:'t',title:'英语',historyDates,completedOn:'2027-01-01'}]}])[0].tasks[0];
  assert.equal(task.historyDates.length,400);
  assert.equal(task.historyDates.at(-1),'2027-01-01');
});

const life = require(assets+'campus-life');
const generator = require(assets+'qrcode');
const decode = require(assets+'jsqr');

test('an offline QR preserves the device link and identity modules decode', () => {
  const link = 'https://q.ujing.com.cn/6d/index.html?cd=EXAMPLE203';
  const qr = generator(0,'H');
  qr.addData(link);
  qr.make();
  const dimension = (qr.getModuleCount()+8)*5;
  const pixels = new Uint8ClampedArray(dimension*dimension*4).fill(255);
  for(let y=0;y<dimension;y++)for(let x=0;x<dimension;x++){
    const row=Math.floor(y/5)-4,column=Math.floor(x/5)-4;
    if(row>=0&&row<qr.getModuleCount()&&column>=0&&column<qr.getModuleCount()&&qr.isDark(row,column))
      pixels.fill(0,(y*dimension+x)*4,(y*dimension+x)*4+3);
  }
  assert.equal(life.washerQr(decode(pixels,dimension,dimension).data),link);
  assert.equal(life.washerQr('https://not-ujing.online/'), '');
  assert.match(life.identitySvg('XNST-fixture',generator),/<svg[^>]*viewBox="0 0 \d+ \d+"/);
});

test('binding a store machine preserves the same favorite and its store ID', () => {
  const base=life.mergeMachines([],[{deviceId:'wash-203',deviceNo:'203',storeId:'floor-0',deviceName:'203号洗衣机'}]);
  const merged=life.mergeMachines(base,[{deviceId:'wash-203',qrUrl:'https://q.ujing.com.cn/wash/203'}]);
  assert.equal(merged.length,1);
  assert.equal(merged[0].id,base[0].id);
  assert.equal(merged[0].storeId,'floor-0');
  assert.ok(merged[0].qrUrl);
});

test('an identical synced parcel and SMS merge under the existing pickup code', () => {
  const items=life.mergeParcels([], [{code:'1-2-3456',station:'校园服务站',platform:'菜鸟'},
    ...life.parseParcels('【顺丰】快递取件码 1-2-3456，驿站：校园服务站')],()=> 'parcel');
  assert.equal(items.length,1);
  assert.equal(items[0].platform,'菜鸟');
});
