(function () {
  'use strict';

  const {sortCourses}=typeof module==='object'&&module.exports?require('./schedule.js'):globalThis.InboxSchedule;
  const clean=value=>String(value??'').trim();
  const normalize=value=>clean(value).normalize('NFKC').replace(/\s+/g,'');
  const escape=value=>clean(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const gradeNumber=value=>/^\d{1,3}(?:\.\d{1,4})?$/.test(value)?value:'';
  const nameHeader=/^(?:课程|课程名称|课程名|科目|科目名称)$/;
  const scoreHeader=/^(?:成绩|课程成绩|总成绩|总评成绩|最终成绩|修读成绩|成绩\(原始\)|考核结果|分数)$/;
  const identity=row=>JSON.stringify([row.term,row.name,row.score,row.credit,row.point]);

  function readGrades(tables,officialGpa) {
    const records=new Map();
    for(const table of tables) {
      const index=table.findIndex(row=>row.some(value=>nameHeader.test(normalize(value)))&&row.some(value=>scoreHeader.test(normalize(value))));
      if(index<0) continue;
      const headers=table[index].map(normalize);
      const column=pattern=>headers.findIndex(value=>pattern.test(value));
      const nameIndex=column(nameHeader);
      const scoreIndex=column(scoreHeader);
      const termIndex=column(/^(?:学年学期|学年\/学期|学期|开课学期|修读学期|考试学期)$/);
      const creditIndex=column(/^(?:学分|课程学分|获得学分|修读学分)$/);
      const pointIndex=column(/^(?:绩点|课程绩点|学分绩点|成绩绩点)$/);
      for(const row of table.slice(index+1)) {
        const name=clean(row[nameIndex]).slice(0,100);
        const score=clean(row[scoreIndex]).slice(0,30);
        if(!name||!score||nameHeader.test(normalize(name))||/^(?:小计|合计|总计|平均分)$/.test(name)) continue;
        const entry={name,score,term:clean(row[termIndex]).slice(0,40),
          credit:gradeNumber(normalize(row[creditIndex])),point:gradeNumber(normalize(row[pointIndex]))};
        records.set(identity(entry),entry);
      }
    }
    return {entries:[...records.values()],gpa:records.size?gradeNumber(normalize(officialGpa)):''};
  }

  const weekDays='一二三四五六日';
  function weekday(value) {
    const mark=normalize(value).match(/^(?:星期|周)([一二三四五六日天])$/);
    return mark?weekDays.indexOf(mark[1]==='天'?'日':mark[1])+1:0;
  }
  const starts=['08:00','08:55','10:00','10:55','12:45','13:30','14:30','15:25','16:30','17:25','19:00','19:55','20:50'];
  const ends=['08:45','09:40','10:45','11:40','13:30','14:15','15:15','16:10','17:15','18:10','19:45','20:40','21:35'];
  const clockMinutes=time=>Number(time.slice(0,2))*60+Number(time.slice(3));
  const timeSlot=/([01]?\d|2[0-3]):([0-5]\d)\s*[-–—~至]\s*([01]?\d|2[0-3]):([0-5]\d)/;
  const courseCode=/^(.+?)\s*[（(]([A-Z0-9][A-Z0-9_.-]{2,})[)）](?:\s*[（(].*[)）])?$/i;
  const weekSpan='(?:第?\\d{1,2}(?:\\s*[-–—~至]\\s*\\d{1,2})?\\s*周?)';
  const weekDetail=new RegExp('^('+weekSpan+'(?:[\\s,，、]+'+weekSpan+')*)(?:\\s*([单双])(?:数)?周)?(?:\\s*[,，;；]\\s*(.*))?$');

  function hunnuCell(value) {
    const records=[];
    let course=null;
    const lines=clean(value).split(/\r?\n|(?<=[)）])\s*(?=[（(]第?\d{1,2}(?![\d.]))/).map(clean).filter(Boolean);
    for(const [index,line] of lines.entries()){
      const header=/^[（(]第?\d/.test(line)?null:line.match(courseCode);
      if(header) {course={name:header[1].trim().slice(0,80),code:header[2]};continue;}
      if(!/^[（(].*[)）]$/.test(line)){
        // Some desktop tables omit the code and print the title above the week details.
        if(!course?.code&&/^[（(]第?\d/.test(lines[index+1]||'')&&!/^(?:教师|老师)[:：]/.test(line))
          course={name:line.slice(0,80),code:''};
        continue;
      }
      if(!course)continue;
      const detail=line.slice(1,-1).trim().replace(/[（(]([单双])周?[)）]/,'$1周').match(weekDetail);
      if(!detail) continue;
      const weeks=new Set();
      for(const span of detail[1].matchAll(/(\d{1,2})(?:\s*[-–—~至]\s*(\d{1,2}))?/g)) {
        const start=Number(span[1]),end=Number(span[2]||span[1]);
        if(start<1||end>52||end<start) continue;
        for(let week=start;week<=end;week++) {
          if(!detail[2]||week%2===(detail[2]==='单'?1:0)) weeks.add(week);
        }
      }
      if(weeks.size) records.push({...course,weeks:[...weeks],location:clean(detail[3]).slice(0,80)});
    }
    return records;
  }

  function readHunnuCourses(worksheets) {
    const runs=new Map();
    for(const [sheetIndex,sheet] of worksheets.entries()) {
      const {rows,merges=[]}=Array.isArray(sheet)?{rows:sheet}:sheet;
      const header=rows.findIndex(row=>row.some(value=>/节次/.test(value))&&row.filter(value=>weekday(value)).length>=5);
      if(header<0) continue;
      const columns=rows[header].map(weekday);
      const merged=new Map();
      for(const {s,e} of merges) {
        if(s.c!==e.c||!columns[s.c]||s.r<=header) continue;
        for(let row=s.r+1;row<=Math.min(e.r,rows.length-1);row++) merged.set(row+':'+s.c,rows[s.r]?.[s.c]);
      }
      for(let index=header+1;index<rows.length;index++) {
        const row=rows[index];
        const clock=clean(row[0]).match(timeSlot);
        const label=normalize(row[0]).replace(/^第|节$/g,'');
        const unit=/^\d{1,2}$/.test(label)?Number(label)-1:'一 二 三 四 五 六 七 八 九 十 十一 十二 十三'.split(' ').indexOf(label);
        const start=clock?clock[1].padStart(2,'0')+':'+clock[2]:starts[unit];
        const end=clock?clock[3].padStart(2,'0')+':'+clock[4]:ends[unit];
        if(!start||!end)continue;
        if(start>=end) continue;
        for(let column=1;column<columns.length;column++) {
          const day=columns[column];
          if(!day) continue;
          for(const course of hunnuCell(row[column]||merged.get(index+':'+column))) {
            for(const week of course.weeks) {
              const key=JSON.stringify([sheetIndex,course.code,course.name,day,course.location,week]);
              if(!runs.has(key)) runs.set(key,[]);
              const slots=runs.get(key);
              const last=slots[slots.length-1];
              if(last?.index===index) continue;
              if(last?.index===index-1&&last.end<=start&&clockMinutes(start)-clockMinutes(last.end)<=25) {
                last.end=end;
                last.index=index;
              } else slots.push({name:course.name,weekday:day,start,end,location:course.location,week,index});
            }
          }
        }
      }
    }
    const grouped=new Map();
    for(const slots of runs.values()) {
      for(const {name,weekday,start,end,location,week} of slots) {
        const key=JSON.stringify([name,weekday,start,end,location]);
        if(!grouped.has(key)) grouped.set(key,{name,weekday,start,end,location,weeks:new Set()});
        grouped.get(key).weeks.add(week);
      }
    }
    const courses=[];
    for(const {weeks,...course} of grouped.values()) {
      let current=null;
      for(const week of [...weeks].sort((a,b)=>a-b)) {
        if(current&&week===current.toWeek+1) current.toWeek=week;
        else {current={...course,fromWeek:week,toWeek:week};courses.push(current);}
      }
    }
    const rawCourses=[...grouped.values()].map(({weeks,...row})=>({...row,weeks:[...weeks].sort((a,b)=>a-b)}));
    return {courses:sortCourses(courses),rawCourses,weekStart:'',source:'hunnu-eams',fullWeeks:true};
  }

  function officialWeeks(detail) {
    const weeks=new Set();
    const description=normalize(detail);
    const globalParity=description.match(/\(([单双])(?:数)?周?\)$/)?.[1];
    for(const piece of description.split(/[,、;]+/)){
      const span=piece.match(/^第?(\d{1,2})(?:[-–—~至](\d{1,2}))?周?(?:\(?([单双])(?:数)?周?\)?)?$/);
      if(!span)continue;
      const from=Number(span[1]),to=Number(span[2]||span[1]),parity=span[3]||(description.includes(',')?globalParity:'');
      if(from<1||to>52||from>to)continue;
      for(let week=from;week<=to;week++)if(!parity||week%2===(parity==='单'?1:0))weeks.add(week);
    }
    return [...weeks].sort((a,b)=>a-b);
  }

  function backfillRooms(rows) {
    const matches=new Map();
    const keys=row=>[JSON.stringify([row.name,row.weekday,row.start,row.end]),
      ...(row.lessonId?['lesson:'+row.lessonId]:[])];
    for(const row of rows)if(row.location)for(const key of keys(row)){
      if(!matches.has(key))matches.set(key,new Set());
      matches.get(key).add(row.location);
    }
    for(const row of rows)if(!row.location){
      const rooms=new Set(keys(row).flatMap(key=>[...(matches.get(key)||[])]));
      if(rooms.size===1)row.location=[...rooms][0];
    }
  }

  function readOfficialCourses(tables) {
    const rawCourses=[];
    for(const [header,...rows] of tables) {
      if(header?.join('|')!=='课程名称|星期|时间段|周次|教室')continue;
      for(const [rawName,day,time,detail,room,metadata] of rows) {
        const name=clean(rawName),timing=clean(time).match(timeSlot),dayNumber=weekday(day);
        if(!name||!dayNumber||!timing)continue;
        const start=timing[1].padStart(2,'0')+':'+timing[2],end=timing[3].padStart(2,'0')+':'+timing[4];
        const weeks=officialWeeks(detail);
        if(start>=end||!weeks.length)continue;
        const location=clean(room).split(' / ').map(value=>value.replace(/^(.{2,20}?)\1/,'$1')).join(' / ');
        rawCourses.push({name,weekday:dayNumber,start,end,weeks,location,lessonId:metadata?.lessonId||''});
      }
    }
    return consolidateLocal(rawCourses);
  }

  function consolidateLocal(rawCourses) {
    const days=new Map();
    const work=rawCourses.map(row=>({...row}));
    backfillRooms(work);
    for(const {weeks,...row} of work)for(const week of weeks){
      const key=week+'|'+row.weekday;
      if(!days.has(key))days.set(key,[]);
      days.get(key).push({...row,week});
    }
    const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
    const perWeek=[];
    for(const day of days.values()){
      const joined=[];
      for(const row of day.sort((a,b)=>a.start.localeCompare(b.start)||b.end.localeCompare(a.end))){
        const eligible=joined.filter(previous=>!previous.location||!row.location||previous.location===row.location);
        const included=eligible.find(previous=>previous.name===row.name&&previous.end>=row.end);
        const adjacent=eligible.find(previous=>(previous.name===row.name||row.lessonId&&row.lessonId===previous.lessonId)
          &&previous.end<=row.start&&minutes(row.start)-minutes(previous.end)<=25);
        const previous=included||adjacent;
        if(!previous){joined.push(row);continue;}
        if(!included)previous.end=row.end;
        previous.location||=row.location;
      }
      perWeek.push(...joined);
    }
    backfillRooms(perWeek);
    const groups=new Map();
    for(const {week,lessonId,...row} of perWeek){
      const key=JSON.stringify(row);
      if(!groups.has(key))groups.set(key,{...row,weeks:new Set()});
      groups.get(key).weeks.add(week);
    }
    const courses=[];
    for(const {weeks,...course} of groups.values()){
      let interval;
      for(const week of [...weeks].sort((a,b)=>a-b)){
        if(interval&&interval.toWeek+1===week)interval.toWeek=week;
        else {interval={...course,fromWeek:week,toWeek:week};courses.push(interval);}
      }
    }
    return {courses:sortCourses(courses),rawCourses:rawCourses.map(({lessonId,...row})=>row)};
  }

  function readCourses(tables,schedule,metadata={}) {
    if(['official','accumulated'].includes(metadata.source))return {...readOfficialCourses(tables),
      weekStart:/^\d{4}-\d{2}-\d{2}$/.test(metadata.weekStart||'')?metadata.weekStart:'',source:metadata.source,fullWeeks:metadata.fullWeeks,collectedWeeks:metadata.collectedWeeks};
    const hunnu=readHunnuCourses(tables);
    if(metadata.source==='hunnu-eams'){
      const script=readOfficialCourses(tables);
      // Compare occupied minutes across all weeks, independent of how intervals were split.
      const coverage=result=>result.courses.reduce((sum,row)=>sum+(clockMinutes(row.end)-clockMinutes(row.start))*(row.toWeek-row.fromWeek+1),0);
      const quality=result=>result.courses.reduce((sum,row)=>sum+(row.location?1:0),0);
      const difference=coverage(script)-coverage(hunnu);
      const chosen=difference>0||difference===0&&quality(script)>=quality(hunnu)?script:hunnu;
      if(chosen.courses.length)return {...chosen,weekStart:/^\d{4}-\d{2}-\d{2}$/.test(metadata.weekStart)?metadata.weekStart:'',
        source:'hunnu-eams',fullWeeks:true};
    }
    if(hunnu.courses.length) return hunnu;
    const courses=new Map();
    const add=rows=>{
      for(const row of rows) {
        if(courses.size>=100) break;
        if(row.name&&row.weekday) courses.set(JSON.stringify(row),row);
      }
    };
    const days='一二三四五六日';
    for(const table of tables) {
      const list=schedule.parseTable(table);
      const courses=Array.isArray(list)?list:list?.courses;
      if(Array.isArray(courses)&&courses.length) { add(courses); continue; }
      const header=table.findIndex(row=>row.filter(value=>/^(?:星期|周)[一二三四五六日天]$/.test(normalize(value))).length>=4);
      if(header<0) continue;
      const columns=table[header].map(value=>{
        const mark=normalize(value).match(/^(?:星期|周)([一二三四五六日天])$/);
        return mark?days.indexOf(mark[1]==='天'?'日':mark[1])+1:0;
      });
      for(const row of table.slice(header+1)) {
        const rowTime=row.filter((_,index)=>!columns[index]).join(' ').match(timeSlot)?.[0]||'';
        for(const [index,value] of row.entries()) {
          const weekday=columns[index];
          if(!weekday||!/[\p{L}]/u.test(value)) continue;
          const label='周'+days[weekday-1];
          const parsed=schedule.parseText(label+' '+clean(value)+(rowTime?'\n'+rowTime:'')).courses;
          add(parsed.filter(course=>course.weekday===weekday&&/[\p{L}]/u.test(course.name)));
        }
      }
    }
    return {courses:sortCourses(courses.values()),weekStart:metadata.weekStart||'',source:metadata.source};
  }

  function mount({panel,getData,saveData,openPortal,notify}) {
    let pending=null;
    let term='';
    function render() {
      const data=pending||getData();
      const terms=[...new Set(data.entries.map(row=>row.term).filter(Boolean))].sort().reverse();
      if(term&&!terms.includes(term)) term='';
      const select=terms.length?'<label class="field">学期<select class="input" data-academic-term><option value="">全部学期</option>'
        +terms.map(value=>'<option '+(value===term?'selected':'')+'>'+escape(value)+'</option>').join('')+'</select></label>':'';
      const rows=data.entries.filter(row=>!term||row.term===term);
      const gradeRows=rows.length?'<ul class="academic-grades">'+rows.map(row=>
        '<li><div><strong>'+escape(row.name)+'</strong><small>'+escape([row.term,row.credit?row.credit+' 学分':'',row.point?'绩点 '+row.point:''].filter(Boolean).join(' · '))
        +'</small></div><strong>'+escape(row.score)+'</strong></li>').join('')+'</ul>':'<p class="ledger-empty">导入成绩后，可在这里按学期查看。</p>';
      const review=pending?'<p class="academic-status">已识别 '+data.entries.length+' 条成绩，请核对。</p>'
        +'<div class="academic-actions"><button class="primary" data-academic-action="save">保存成绩</button><button class="plain" data-academic-action="cancel">取消导入</button></div>':'';
      panel.innerHTML='<section class="panel ledger-section"><div class="ledger-detail-heading"><h2>已修课程</h2>'
        +'<button class="outline" data-academic-action="browser">浏览器打开教务</button></div>'
        +'<div class="academic-actions"><button class="plain" data-academic-action="grades">App 内试读成绩页</button></div>'
        +'<label class="field">导入成绩文件<input class="academic-file" type="file" data-academic-file accept="image/*,.xlsx,.xls,.csv,.tsv,.docx,.txt"></label>'
        +'<details><summary>粘贴成绩内容</summary><label class="field">成绩文字<textarea class="textarea" data-academic-text rows="3"></textarea></label>'
        +'<button class="outline" data-academic-action="paste">识别成绩</button></details>'
        +'<p class="academic-status field-error" role="alert" data-academic-error hidden></p>'
        +(data.gpa?'<p class="academic-status">教务页显示的绩点 <strong>'+escape(data.gpa)+'</strong></p>':'')
        +review+select+gradeRows+'</section>';
    }
    function receive(tables,gpa) {
      if(!Array.isArray(tables)) return false;
      const result=readGrades(tables,gpa);
      if(!result.entries.length) return false;
      pending=result;
      term='';
      render();
      return true;
    }
    function error(message) {
      const notice=panel.querySelector('[data-academic-error]');
      notice.textContent=message;
      notice.hidden=false;
    }
    async function receiveFile(file) {
      try {
        const material=await globalThis.InboxSchool.material(file,status=>error(status),1500);
        const more=globalThis.InboxSchool.readGradeText(material.text);
        if(!receive([...material.tables,...(more.length?[more]:[])],'')) {
          error('没有读到可辨认的课程名称和成绩。可换清晰截图、粘贴带字段名称的文字，或导入成绩表。');
        }
      } catch(failure) {error(failure.message||'读取文件失败。');}
    }
    panel.addEventListener('click',event=>{
      const action=event.target.closest('[data-academic-action]')?.dataset.academicAction;
      if(action==='grades'||action==='browser') openPortal(action);
      if(action==='paste') {
        const text=panel.querySelector('[data-academic-text]').value;
        const rows=globalThis.InboxSchool.readGradeText(text);
        if(!receive([rows],'')) error('请保留课程名称和成绩，例如「课程名称：离散数学，成绩：92」。');
      }
      if(action==='cancel') {pending=null;render();}
      if(action==='save'&&pending) {
        const previous=getData();
        const merged=new Map(previous.entries.map(row=>[identity(row),row]));
        for(const row of pending.entries) merged.set(identity(row),row);
        if(!saveData({entries:[...merged.values()],gpa:pending.gpa||previous.gpa})) {error('保存失败，请重试。');return;}
        pending=null;
        render();
        notify('成绩已保存到本机');
      }
    });
    panel.addEventListener('change',async event=>{
      const input=event.target;
      if(input.matches('[data-academic-term]')) {term=input.value;render();return;}
      if(!input.matches('[data-academic-file]')||!input.files.length) return;
      await receiveFile(input.files[0]);
    });
    return {render,receive,receiveFile};
  }

  const api={consolidateLocal,readGrades,readCourses,readHunnuCourses,mount};
  if(typeof module==='object'&&module.exports) module.exports=api;
  else globalThis.InboxAcademic=api;
})();
