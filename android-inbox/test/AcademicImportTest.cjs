const assert=require('node:assert/strict');
const test=require('node:test');
const {readGrades,readHunnuCourses}=require('../../outputs/事项收件箱-离线识别/academic.js');

test('grade rows are identified from headers without retaining names or student IDs',()=>{
  const tables=[[['姓名','学号','课程名称','学年学期','最终成绩','学分','绩点'],
    ['示例学生','0000','离散数学','2026-2027-1','92','3','3.7'],
    ['示例学生','0000','大学体育','2026-2027-1','通过','1',''],
    ['','', '合计','','','4','']]];
  assert.deepEqual(readGrades(tables,'3.82'),{
    gpa:'3.82',entries:[
      {name:'离散数学',term:'2026-2027-1',score:'92',credit:'3',point:'3.7'},
      {name:'大学体育',term:'2026-2027-1',score:'通过',credit:'1',point:''}
    ]
  });
});

test('no grading scale is assumed when official GPA is absent',()=>{
  const value=readGrades([[['科目','成绩','学分'],['语言学','优秀','2']]],'');
  assert.equal(value.entries[0].score,'优秀');
  assert.equal(value.entries[0].point,'');
  assert.equal(value.gpa,'');
  assert.deepEqual(readGrades([[['姓名','学号'],['某某','123']]],''),{entries:[],gpa:''});
});

test('HUNNU export preserves merged periods, disjoint weeks and cell-specific rooms',()=>{
  const rows=[
    ['节次','星期一','星期二','星期三','星期四','星期五','星期六','星期日'],
    ['第一节\n(08:00 - 08:45)','离散数学(123456.01) (张老师)\n(1-2 4,四教（桃花坪）401教室)',
      '实训(234567.02) (教师)\n(3,实验室B)\n实训(234567.02) (教师)\n(4,实验室C)'],
    ['第二节\n(08:55 - 09:40)','','']
  ];
  const result=readHunnuCourses([{rows,merges:[{s:{r:1,c:1},e:{r:2,c:1}}]}]);
  assert.deepEqual(result.courses,[
    {name:'离散数学',weekday:1,start:'08:00',end:'09:40',fromWeek:1,toWeek:2,location:'四教（桃花坪）401教室'},
    {name:'离散数学',weekday:1,start:'08:00',end:'09:40',fromWeek:4,toWeek:4,location:'四教（桃花坪）401教室'},
    {name:'实训',weekday:2,start:'08:00',end:'08:45',fromWeek:3,toWeek:3,location:'实验室B'},
    {name:'实训',weekday:2,start:'08:00',end:'08:45',fromWeek:4,toWeek:4,location:'实验室C'}
  ]);
  assert.equal(result.weekStart,'');
});
