const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const {extract} = require('../../outputs/事项收件箱-离线识别/assistant-core.js');

const context = {window:{}};
const parserPath = require.resolve('../../outputs/事项收件箱-离线识别/intake-parser.js');
vm.runInNewContext(fs.readFileSync(parserPath,'utf8'),context);
const {textCandidates,sheetCandidates} = context.window.IntakeParser;
const reference = '2026-12-08';

test('online text import keeps a provided location and leaves unspecified places blank', async () => {
  const source = '明天下午3点在桃花坪四教304开会。明天下午5点前提交报告。';
  const {items} = await extract({mode:'text',text:source,reference},async (system) => {
    assert.match(system,/location/);
    return {items:[
      {title:'开会',date:'2026-12-09',time:'15:00',location:' 桃花坪四教304 '},
      {title:'提交报告',date:'2026-12-09',time:'17:00'},
      {title:'晚间活动',location:'待定'}
    ]};
  });
  assert.deepEqual(items.map(item=>item.location),['桃花坪四教304','','']);
});

test('offline text import separates a stated place from the title and keeps it with its own task', () => {
  const source = '明天下午3点在桃花坪四教304开会。明天下午5点前提交报告。';
  const items = textCandidates(source,reference,[]);
  assert.equal(items[0].title,'开会');
  assert.equal(items[0].location,'桃花坪四教304');
  assert.equal(items[0].time,'15:00');
  assert.equal(items[1].location,'');
});

test('offline text recognizes a separate location label and avoids guessing from timing', () => {
  const items = textCandidates('明天15:00开会\n地点：南区图书馆203\n明天16:00在下课后开会',reference,[]);
  assert.equal(items[0].location,'南区图书馆203');
  assert.match(items[0].source,/地点/);
  assert.equal(items[1].location,'');
});

test('an arrival instruction retains an item name when removing the place would empty it', () => {
  const [item] = textCandidates('明天下午3点到学校北门',reference,[]);
  assert.ok(item.title);
  assert.equal(item.location,'学校北门');
});

test('a table can provide its own optional location column', () => {
  const items = sheetCandidates([
    ['事项','时间','地点'],
    ['小组汇报','15:00','实验楼B203'],
    ['提交报告','17:00','']
  ],reference,[],'测试');
  assert.equal(items[0].location,'实验楼B203');
  assert.equal(items[1].location,'');
});
