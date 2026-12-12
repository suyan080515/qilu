(function () {
  'use strict';

  const dayMillis=86400000;
  const weekdays=['','周一','周二','周三','周四','周五','周六','周日'];
  const clockPattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const declaredWeek=/(?:第一周|第\s*1\s*周)[^\d\n]{0,16}(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})/;
  const weekdayPattern=/(?:星期|礼拜|周)\s*([一二三四五六日天1-7])/;
  const rangeSyntax='[-‐‑–—−~～至到]';
  const rangePattern=new RegExp('([01]?\\d|2[0-3])\\s*:\\s*([0-5]\\d)\\s*'+rangeSyntax+'\\s*([01]?\\d|2[0-3])\\s*:\\s*([0-5]\\d)');
  const weeksPattern=new RegExp('(?:第\\s*)?(\\d{1,3})\\s*(?:周?\\s*'+rangeSyntax+'\\s*(?:第\\s*)?(\\d{1,3})\\s*)?周');
  const relativeDay={'前天':-2,'昨天':-1,'今天':0,'今日':0,'明天':1,'明日':1,'后天':2,'大后天':3};
  const relativeWeek={'每天':0,'每日':0,'本周':0,'这周':0,'这一周':0,'本星期':0,'这个星期':0,'下周':1,'下星期':1,'上周':-1,'上星期':-1};
  const scopedWeekday=/^([本这上下]?)(?:周|星期|礼拜)([一二三四五六日天1-7])$/;
  const namedDate=/^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]?$/;
  const numericDate=/^(?:(\d{4})[-/])?(\d{1,2})[-/](\d{1,2})$/;
  const lookupPeriod=[...Object.keys(relativeDay),...Object.keys(relativeWeek),
    scopedWeekday.source.slice(1,-1),namedDate.source.slice(1,-1),numericDate.source.slice(1,-1)].join('|');
  const courseQuestion=new RegExp('^我?(?<period>'+lookupPeriod+')?我?(?:的|都)?'
    +'(?:(?:还)?(?:有(?:没有|什么|哪些|几节|哪几节)?|要?上(?:什么|哪些|几节|哪几节)?)(?:课|课程)(?:安排)?'
    +'|(?:几|什么时)点?上课|什么时候上课|课表|课程表|课程安排|课程|的课)(?:吗|呢|呀|啊|嘛)?$');
  const toISO=epoch=>new Date(epoch).toISOString().slice(0,10);
  const pad=value=>String(value).padStart(2,'0');
  const field=value=>String(value??'').trim();
  const escape=value=>field(value).replace(/[&<>"']/g,mark=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[mark]);

  function dateMillis(day) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
    const epoch=Date.parse(day+'T00:00:00Z');
    return Number.isFinite(epoch)&&toISO(epoch)===day?epoch:NaN;
  }

  function weekNumber(weekStart,date) {
    const elapsed=dateMillis(date)-dateMillis(weekStart);
    return Number.isFinite(elapsed)&&elapsed>=0?Math.floor(elapsed/(7*dayMillis))+1:0;
  }

  function courseDateFields(weekStart,date) {
    const week=weekNumber(weekStart,date);
    if(!week||week>5200) return null;
    return {weekday:new Date(dateMillis(date)).getUTCDay()||7,fromWeek:week,toWeek:week};
  }

  function occurrenceWeek(weekStart,course,date) {
    const fields=courseDateFields(weekStart,date);
    if(!fields||course.weekday!==fields.weekday) return 0;
    return course.fromWeek<=fields.fromWeek&&fields.fromWeek<=course.toWeek?fields.fromWeek:0;
  }

  function excludeCourseWeek(course,week) {
    if(week<course.fromWeek||week>course.toWeek) return [course];
    const remaining=[];
    if(course.fromWeek<week) remaining.push({...course,toWeek:week-1});
    if(week<course.toWeek) remaining.push({...course,id:remaining.length?newId():course.id,fromWeek:week+1});
    return remaining;
  }

  function sortCourses(courses) {
    return [...courses].sort((a,b)=>
      (a.weekday||8)-(b.weekday||8)||field(a.start).localeCompare(field(b.start))
      ||field(a.end).localeCompare(field(b.end))||(a.fromWeek||0)-(b.fromWeek||0)
      ||(a.toWeek||0)-(b.toWeek||0)||field(a.name).localeCompare(field(b.name),'zh-CN'));
  }

  function coursesFor(weekday,week,courses) {
    return sortCourses(courses.filter(course=>course.weekday===weekday&&course.fromWeek<=week&&course.toWeek>=week));
  }

  function calendarWeek(weekStart,number,courses) {
    const start=dateMillis(weekStart)+(number-1)*7*dayMillis;
    if(!Number.isFinite(start)||!Number.isSafeInteger(number)||number<1) return [];
    return Array.from({length:7},(_,offset)=>{
      const time=start+offset*dayMillis;
      const weekday=new Date(time).getUTCDay()||7;
      return {date:toISO(time),weekday,courses:coursesFor(weekday,number,courses)};
    });
  }

  function scheduleCourses(schedule) {
    const courses=[];
    const records=Array.isArray(schedule?.courses)?schedule.courses:[];
    for(const [index,course] of records.entries()) {
      if(!course||typeof course.name!=='string') continue;
      const {weekday,start,end,fromWeek,toWeek}=course;
      const name=course.name.trim().slice(0,80);
      if(!name||!Number.isInteger(weekday)||weekday<1||weekday>7) continue;
      if(typeof start!=='string'||typeof end!=='string'||!clockPattern.test(start)||!clockPattern.test(end)||start>=end) continue;
      if(!Number.isInteger(fromWeek)||!Number.isInteger(toWeek)||fromWeek<1||toWeek<fromWeek||toWeek>5200) continue;
      const location=typeof course.location==='string'?course.location.trim().slice(0,80):'';
      courses.push({courseNumber:index+1,name,weekday,start,end,fromWeek,toWeek,location});
    }
    return courses;
  }

  function assistantContext(schedule,today) {
    const weekStart=Number.isFinite(dateMillis(schedule?.weekStart))?schedule.weekStart:null;
    const courses=scheduleCourses(schedule);
    if(!weekStart||!courses.length) return {weekStart,courses,days:[]};

    const todayMillis=dateMillis(today);
    const weekday=new Date(todayMillis).getUTCDay()||7;
    const monday=todayMillis-(weekday-1)*dayMillis;
    const days=Array.from({length:14},(_,offset)=>{
      const date=toISO(monday+offset*dayMillis);
      const week=weekNumber(weekStart,date);
      const classes=coursesFor(offset%7+1,week,courses)
        .map(({name,start,end,location})=>({name,start,end,location}));
      return {date,week:week||null,courses:classes};
    });
    return {weekStart,courses,days};
  }

  function lookupDate(period,today,weekStart) {
    const now=dateMillis(today);
    if(relativeDay[period]!==undefined) return toISO(now+relativeDay[period]*dayMillis);
    const weekday=period.match(scopedWeekday);
    if(weekday) {
      const target=weekday[2]==='天'?7:weekdays.indexOf('周'+weekday[2]);
      const day=target>0?target:Number(weekday[2]);
      const offset=(day-(new Date(now).getUTCDay()||7)+7)%7;
      if(!weekday[1]) return toISO(now+offset*dayMillis);
      const current=weekNumber(weekStart,today);
      const monday=now-((new Date(now).getUTCDay()+6)%7)*dayMillis;
      const start=current?dateMillis(weekStart)+(current-1)*7*dayMillis:monday;
      const startDay=new Date(start).getUTCDay()||7;
      const shift=weekday[1]==='下'?7:weekday[1]==='上'?-7:0;
      return toISO(start+(shift+(day-startDay+7)%7)*dayMillis);
    }
    const date=period.match(namedDate)||period.match(numericDate);
    return date?[date[1]||today.slice(0,4),pad(date[2]),pad(date[3])].join('-'):today;
  }

  function courseLine(course) {
    return course.start+'–'+course.end+' '+course.name+' · '+(course.location||'地点未记录');
  }

  function courseLookup(message,schedule,today) {
    const query=message.normalize('NFKC').trim().replace(/[\s，,。！？?!]+$/g,'').replace(/\s+/g,'')
      .replace(/^(?:请问|麻烦|请)?(?:能不能|能否|可以)?(?:帮我|给我)?(?:查一下|查一查|查查|查询|查下|查|看一下|看看|看)?/,'');
    const match=query.match(courseQuestion);
    if(!match||!Number.isFinite(dateMillis(today))) return null;
    const period=match.groups.period||'今天';
    const courses=scheduleCourses(schedule);
    if(!courses.length) return '课程表里还没有课程。添加课程或导入课表后，就可以在这里查。';

    const weekStart=schedule?.weekStart;
    const hasStart=Number.isFinite(dateMillis(weekStart));
    if(relativeWeek[period]!==undefined) {
      if(!hasStart) {
        const lines=weekdays.slice(1).flatMap((day,index)=>{
          const rows=courses.filter(course=>course.weekday===index+1).sort((a,b)=>a.start.localeCompare(b.start));
          return rows.length?[day,...rows.map(course=>courseLine(course)+' · '+courseWeeks(course))]:[];
        });
        return ['请先在课程表设置「第一周起始日期」，才能确定本周实际有哪些课。已录入的每周安排如下。',...lines].join('\n');
      }
      const week=weekNumber(weekStart,today);
      if(!week||week+relativeWeek[period]<1) return '课表的第一周从 '+weekStart+' 开始。';
      const current=week+relativeWeek[period];
      const days=calendarWeek(weekStart,current,courses);
      const lines=days.flatMap(day=>{
        const label=briefDate(day.date)+' '+weekdays[day.weekday];
        return day.courses.length?[label,...day.courses.map(courseLine)]:[label+' · 没课'];
      });
      return ['第 '+current+' 周课程（'+briefDate(days[0].date)+'–'+briefDate(days[6].date)+'）',...lines].join('\n');
    }

    const date=lookupDate(period,today,weekStart);
    const milliseconds=dateMillis(date);
    if(!Number.isFinite(milliseconds)) return '请确认要查询的日期，例如「12月9日有什么课」。';
    if(!hasStart) return '课程表里已有课程。请先设置「第一周起始日期」，我才能确定这一天是否上课。';
    const weekday=new Date(milliseconds).getUTCDay()||7;
    const week=weekNumber(weekStart,date);
    const label=briefDate(date)+' '+weekdays[weekday];
    if(!week) return label+'在第一周起始日期之前，课程表还没开始。';
    const rows=coursesFor(weekday,week,courses);
    const heading=label+' · 第 '+week+' 周';
    return rows.length?[heading,...rows.map(courseLine)].join('\n'):heading+'，这一天没课。';
  }

  function parseText(input) {
    const raw=field(input).normalize('NFKC');
    const anchor=raw.match(declaredWeek);
    const iso=anchor?[anchor[1],pad(anchor[2]),pad(anchor[3])].join('-'):'';
    const courses=[];
    let activeWeekday=0;
    let pending=null;
    const flush=()=>{
      if(pending?.name) courses.push(pending);
      pending=null;
    };
    for(let line of raw.split(/[\r\n;；]+/)) {
      line=line.trim();
      if(!line||declaredWeek.test(line)||/^(?:课表|课程表|今日课程|今天|\d+\s*节课|\d{1,2}\s*[月/]\s*\d{1,2}\s*日?)$/.test(line)) continue;
      const dayMark=line.match(weekdayPattern);
      if(dayMark) {
        const key=dayMark[1]==='天'?'日':dayMark[1];
        activeWeekday=Number(key)||' 一二三四五六日'.indexOf(key);
        line=line.replace(dayMark[0],' ').trim();
        if(!line) {flush();continue;}
      }
      const clock=line.match(rangePattern);
      const single=clock?null:line.match(/([01]?\d|2[0-3])\s*:\s*([0-5]\d)/);
      const weeks=line.match(weeksPattern);
      const hasAlternation=/(?:单周|双周|单数周|双数周)/.test(line);
      const explicitPlace=line.match(/(?:上课地点|地点|教室)\s*[:：]\s*(.+)$/);
      let location=explicitPlace?.[1]||'';
      if(explicitPlace) line=line.replace(explicitPlace[0],' ');
      if(weeks&&!location) {
        const tail=line.slice(line.indexOf(weeks[0])+weeks[0].length).trim();
        const head=line.slice(0,line.indexOf(weeks[0]));
        if(tail&&/(?:教室|校区|教学楼|实验楼|体育馆|球场|操场|[一二三四五六]教|\d{3,4})/.test(tail)&&/[\p{L}]/u.test(head.replace(rangePattern,''))) {
          location=tail;
          line=head+weeks[0];
        }
      }
      if(weeks) line=line.replace(weeks[0],' ');
      if(clock||single) line=line.replace((clock||single)[0],' ');
      const name=line.replace(/^(?:课程名称|课程|科目)\s*[:：]\s*/,'').replace(/(?:第\s*\d+(?:\s*[-–—至]\s*\d+)?\s*节|[单双](?:数)?周)/g,' ').replace(/^[\s,，、|·:：-]+|[\s,，、|·:：-]+$/g,'').trim();
      const start=clock||single?pad((clock||single)[1])+':'+(clock||single)[2]:'';
      const end=clock?pad(clock[3])+':'+clock[4]:'';
      const fromWeek=weeks&&!hasAlternation?Number(weeks[1]):0;
      const toWeek=weeks&&!hasAlternation?Number(weeks[2]||weeks[1]):0;
      if(!name&&!start&&!fromWeek&&!location) continue;
      const looksLikePlace=/^(?:地点|教室)|(?:教学楼|实验楼|体育馆|球场|操场|[一二三四五六]教|教室)/.test(name);
      if(pending&&name&&!start&&!fromWeek&&looksLikePlace) {pending.location=location||name;continue;}
      if(pending&&name) flush();
      if(!pending) pending={name:'',weekday:activeWeekday,start:'',end:'',fromWeek:0,toWeek:0,location:''};
      if(name) pending.name=name.slice(0,80);
      if(start){pending.start=start;pending.end=end;}
      if(fromWeek){pending.fromWeek=fromWeek;pending.toWeek=toWeek;}
      if(location) pending.location=location.slice(0,80);
    }
    flush();
    return {weekStart:Number.isFinite(dateMillis(iso))?iso:'',courses:courses.slice(0,100)};
  }

  function sourceType(file) {
    if(!file) return '';
    if(file.type.startsWith('image/')||/\.(?:png|jpe?g|webp|bmp|gif|heic)$/i.test(file.name)) return 'image';
    if(/\.(?:xlsx|xls|csv|tsv)$/i.test(file.name)) return 'table';
    if(/\.txt$/i.test(file.name)) return 'text';
    if(/\.docx?$/i.test(file.name)||/wordprocessingml\.document|application\/msword/.test(file.type)) return 'word';
    return 'unsupported';
  }

  function parseTable(rows) {
    const category=/^(?:课程(?:名称|名)?|科目|名称|course(?: name)?)$/i;
    const head=rows.findIndex(row=>row.some(cell=>category.test(field(cell))));
    if(head<0) return null;
    const labels=rows[head].map(cell=>field(cell).normalize('NFKC').replace(/\s+/g,' '));
    const column=pattern=>labels.findIndex(cell=>pattern.test(cell));
    const indexes={
      name:column(category),day:column(/^(?:星期(?:几)?|周几|周[一二三四五六日]|weekday|day)$/i),
      start:column(/^(?:开始(?:时间)?|上课时间|start(?: time)?)$/i),end:column(/^(?:结束(?:时间)?|下课时间|end(?: time)?)$/i),
      time:column(/^(?:(?:上课)?时间|起止时间|时间段|time)$/i), weeks:column(/^(?:周次|周数|周次范围|上课周|weeks?)$/i),
      from:column(/^(?:开始周|起始周|起始周次|from week)$/i),to:column(/^(?:结束周|结束周次|截止周|to week)$/i),
      place:column(/^(?:上课地点|地点|教室|location|room)$/i)
    };
    if(indexes.day<0) return null;
    const clock=value=>{
      const mark=value.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
      return mark?pad(mark[1])+':'+mark[2]:'';
    };
    const count=value=>/^\d{1,4}$/.test(value)?Number(value):0;
    return rows.slice(head+1).flatMap(row=>{
      const value=key=>field(row[indexes[key]]).normalize('NFKC');
      const name=value('name');
      if(!name||category.test(name)) return [];
      const day=value('day');
      const dayToken=day.match(weekdayPattern)?.[1];
      const weekday=Number(dayToken)||Number(day)||' 一二三四五六日'.indexOf(dayToken==='天'?'日':dayToken);
      const range=value('time').match(rangePattern)||value('start').match(rangePattern);
      const start=clock(value('start'))||(range?pad(range[1])+':'+range[2]:'');
      const end=clock(value('end'))||(range?pad(range[3])+':'+range[4]:'');
      const weekLabel=value('weeks');
      const alternation=/[单双](?:数)?周/.test(weekLabel);
      const weeks=(weekLabel.includes('周')?weekLabel:weekLabel+'周').match(weeksPattern);
      const fromWeek=alternation?0:count(value('from'))||Number(weeks?.[1]||0);
      const toWeek=alternation?0:count(value('to'))||Number(weeks?.[2]||weeks?.[1]||0);
      return [{name:name.slice(0,80),weekday:weekday>0&&weekday<8?weekday:0,start,end,fromWeek,toWeek,location:value('place').slice(0,80)}];
    }).slice(0,100);
  }

  async function readDocument(file,kind) {
    if(kind==='word') {
      const doc=await IntakeFiles.wordContent(file);
      return {text:doc.text,prose:doc.blocks.filter(block=>!block.rows).map(block=>block.text).join('\n'),
        tables:doc.blocks.filter(block=>block.rows).map(block=>block.rows)};
    }
    const sheets=await IntakeFiles.tableRows(file);
    const text=sheets.map(({name,rows})=>'工作表 '+name+'\n'+rows.map(row=>row.join('\t')).join('\n')).join('\n\n');
    return {text,prose:'',tables:sheets.map(sheet=>sheet.rows),worksheets:sheets};
  }

  const action=(key,label,styles='plain',extra='')=>`<button type="button" class="${styles}" data-schedule-action="${key}" ${extra}>${label}</button>`;
  const monthDay=day=>day.slice(5).split('-').map(Number).join('/');
  const briefDate=day=>day.slice(5).split('-').map(Number).map((part,index)=>part+(index?'日':'月')).join('');
  const courseKey=course=>JSON.stringify([course.name,course.weekday,course.start,course.end,course.fromWeek,course.toWeek]);
  const newId=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);

  function replaceCourseOccurrence(course,replacement,week) {
    const occurrence={...course,fromWeek:week,toWeek:week};
    if(courseKey(replacement)===courseKey(occurrence)&&replacement.location===(course.location||'')) return null;
    const remaining=excludeCourseWeek(course,week);
    const updated=remaining.length?{...replacement,id:newId()}:replacement;
    return [...remaining,updated];
  }

  const courseWeeks=course=>course.fromWeek===course.toWeek?'第 '+course.fromWeek+' 周':'第 '+course.fromWeek+'–'+course.toWeek+' 周';
  function courseDetails(course) {
    return [weekdays[course.weekday]+' '+course.start+'–'+course.end,courseWeeks(course),course.location].filter(Boolean).join(' · ');
  }

  function mount({panel,getData,saveData,clockDay,clockNow,notify,android,cloudAvailable,extractCloud,consolidateCloud}) {
    let activeWeek=null;
    let allCourses=false,selectedDay=null,allDay=null;
    const weekdayFor=date=>new Date(dateMillis(date)).getUTCDay()||7;
    const shortDate=date=>date.slice(5).split('-').map(Number).join('/');
    let pendingRevision=null, clearSnapshot=null, reviewData=null;
    const dialog=document.createElement('dialog');
    dialog.className='schedule-dialog';
    dialog.setAttribute('aria-labelledby','schedule-dialog-title');
    document.body.append(dialog);

    function render() {
      const {weekStart,courses}=getData();
      const today=clockDay();
      const current=weekNumber(weekStart,today);
      const selected=activeWeek??(current||1);
      const todayDay=weekdayFor(today);
      const days=weekStart&&!allCourses?calendarWeek(weekStart,selected,courses):
        weekdays.slice(1).map((_,i)=>({weekday:i+1,courses:sortCourses((allCourses?overviewCourses(courses):courses).filter(c=>c.weekday===i+1))}));
      if(allCourses&&!allDay)allDay=days.find(d=>d.weekday===todayDay&&d.courses.length)?.weekday
        ||days.find(d=>d.courses.length)?.weekday||todayDay;
      const chosen=allCourses?allDay:selectedDay||todayDay;
      const day=days.find(d=>d.weekday===chosen);
      const guide=courses.length&&!weekStart;
      const starts=weekStart?'第 1 周起于 '+escape(weekStart):'设置第一周起始日期后，按周查看课程。';
      const strip=days.map(d=>{
        const label=weekdays[d.weekday];
        const content=allCourses?label+'<strong>'+d.courses.length+'</strong>':
          label.slice(1)+(d.date?'<strong>'+Number(d.date.slice(-2))+'</strong>':'')+'<i></i>';
        return action('weekday',content,d.courses.length?'has-class':'',
          `data-day="${d.weekday}" aria-label="${label} ${d.courses.length} 门" aria-pressed="${chosen===d.weekday}"`);
      }).join('');
      const returnToday=!allCourses&&(chosen!==todayDay||selected!==(current||1));
      panel.innerHTML=`<section class="panel schedule-panel" aria-labelledby="schedule-title">
        <header class="schedule-header"><h2 id="schedule-title">课程表</h2><button type="button" class="primary" data-action="academic-course-portal">同步教务课表</button></header>
        <div class="schedule-actions">${action('import','导入课表','outline')}${action('add','添加课程','outline')}</div>
        <div class="schedule-term ${guide?'term-guide':''}"><p>${guide?'设置第一周起始日期后，即可按周查看课程并在桌面小组件显示今日安排':starts}</p>${action('term',guide?'立即设置':weekStart?'修改':'设置第一周','text-button')}</div>
        <div class="schedule-switch">
          <div role="tablist" aria-label="查看方式">
            ${action('daily','按天查看','','role="tab" aria-selected="'+!allCourses+'"')}
            ${action('all','全部课程','','role="tab" aria-selected="'+allCourses+'"')}
          </div>
          ${allCourses&&courses.length?action('clear','清空课表','text-button schedule-clear'):returnToday?action('current','回今天','text-button'):''}
        </div>
        ${weekStart&&!allCourses?`<div class="schedule-week" aria-label="周次选择">
          ${action('previous','‹ 上周','plain',selected<=1?'disabled':'')}
          <p><strong>第 ${selected} 周</strong><span>${shortDate(days[0].date)}–${shortDate(days[6].date)}</span></p>
          ${action('next','下周 ›','plain')}
        </div>`:''}
        <div class="schedule-strip${allCourses?' semester-strip':''}">${strip}</div>
        <div class="schedule-swipe">${day.courses.length?dayMarkup(day,today):
          `<div class="schedule-empty"><strong>${weekdays[chosen]}没课</strong><p>左右滑动查看其他天</p></div>`}</div>
      </section>`;
    }

    let gesture=null;
    panel.addEventListener('touchstart',event=>{
      gesture=event.touches.length===1&&event.target.closest('.schedule-swipe')?event.touches[0]:null;
    },{passive:true});
    panel.addEventListener('touchmove',event=>{
      if(event.touches.length!==1)gesture=null;
    },{passive:true});
    panel.addEventListener('touchcancel',()=>{gesture=null;});
    panel.addEventListener('touchend',event=>{
      if(!gesture)return;
      const end=event.changedTouches[0],dx=end.clientX-gesture.clientX,dy=end.clientY-gesture.clientY;
      gesture=null;
      if(Math.abs(dx)<48||Math.abs(dx)<=Math.abs(dy)*1.3)return;
      const step=dx<0?1:-1;
      if(allCourses)allDay=(allDay+step+6)%7+1;
      else{
        const {weekStart}=getData(),today=clockDay();
        const date=selectedDay||weekdayFor(today);
        const days=weekStart?calendarWeek(weekStart,activeWeek??(weekNumber(weekStart,today)||1),[]):null;
        if(days&&(step<0?days[0]:days[6]).weekday===date){
          const next=(activeWeek??(weekNumber(weekStart,today)||1))+step;
          if(next<1)return;
          activeWeek=next;
        }
        selectedDay=(date+step+6)%7+1;
      }
      render();
    },{passive:true});

    function dayMarkup(day,today) {
      return `<section class="schedule-day${day.date===today?' schedule-today':''}">
        <h3>${weekdays[day.weekday]}${day.date?` <span>${monthDay(day.date)}</span>`:''}${day.date===today?' <span>今天</span>':''}</h3>
        <ul>${day.courses.map(course=>`<li class="schedule-course">
          <span class="schedule-clock"><strong>${escape(course.start)}</strong><span>${escape(course.end)}</span></span>
          <div class="schedule-course-info"><strong>${escape(course.name)}</strong><p>${course.location?`${escape(course.location)} · `:''}${course.weekLabel||courseWeeks(course)}</p></div>
          ${action('edit','编辑','text-button',`data-course="${escape(course.id)}" aria-label="编辑课程 ${escape(course.name)}"`)}
        </li>`).join('')}</ul></section>`;
    }

    function closeDialog() {
      if(!dialog.open) return false;
      pendingRevision=null;
      clearSnapshot=null;
      dialog.close();
      dialog.replaceChildren();
      return true;
    }

    function open(title,kind,fields,controls) {
      dialog.innerHTML=`<form class="editor schedule-form" data-schedule-form="${kind}"><header class="editor-header"><h2 id="schedule-dialog-title">${title}</h2>
        ${action('cancel','取消','text-button')}</header>${fields}<p class="field-error" data-schedule-error role="alert" hidden></p>
        <footer class="actions schedule-form-actions">${controls}</footer></form>`;
      if(!dialog.open) dialog.showModal();
      return dialog.querySelector('form');
    }

    const submit=title=>`<button type="submit" class="primary">${title}</button>`;
    const dateInput=weekStart=>`<label class="field">第一周起始日期<input class="input" name="weekStart" type="date" value="${escape(weekStart)}"></label>`;
    const hint=text=>`<p class="schedule-hint">${text}</p>`;
    const fieldInput=(label,name,type,value,extra='')=>`<label class="field">${label}<input class="input" name="${name}" type="${type}" value="${escape(value)}" ${extra}></label>`;

    function courseFields(course={}) {
      const dayOptions=weekdays.slice(1).map((day,index)=>`<option value="${index+1}"${course.weekday===index+1?' selected':''}>${day}</option>`).join('');
      return `${fieldInput('课程名称','name','text',course.name,'maxlength="80" required enterkeyhint="next"')}
        <label class="field">星期<select class="input" name="weekday" required><option value="">请选择星期</option>${dayOptions}</select></label>
        <div class="schedule-pair">${fieldInput('开始时间','start','time',course.start,'required')}${fieldInput('结束时间','end','time',course.end,'required')}</div>
        <div class="schedule-pair">${fieldInput('起始周','fromWeek','number',course.fromWeek||'','inputmode="numeric" min="1" step="1" required')}${fieldInput('结束周','toWeek','number',course.toWeek||'','inputmode="numeric" min="1" step="1" required')}</div>
        ${fieldInput('上课地点（选填）','location','text',course.location,'maxlength="80" enterkeyhint="done"')}`;
    }

    function openCourse(course,{patch={},occurrenceDate='',targetDate=''}={}) {
      const {weekStart}=getData();
      const occurrence=occurrenceDate?courseDateFields(weekStart,occurrenceDate):null;
      const target=targetDate?courseDateFields(weekStart,targetDate):null;
      const fields={...course,...occurrence,...patch,...target};
      const scope=occurrenceDate?hint(`只修改 ${escape(occurrenceDate)} 这一次，其他周的安排照常。`):'';
      const before=course&&(Object.keys(patch).length||targetDate)
        ?hint(`原安排：${escape(course.name)} · ${escape(courseDetails(course))}`):'';
      const remove=course&&!occurrenceDate?action('remove','删除课程','text-button schedule-remove',`data-course="${escape(course.id)}"`):'';
      const form=open(course?'编辑课程':'添加课程','course',scope+before+courseFields(fields),remove+submit('保存课程'));
      if(course) form.dataset.course=course.id;
      if(course?.segments?.length>1){
        form.dataset.segments=JSON.stringify(course.segments);
        const pair=form.querySelector('[name=fromWeek]').closest('.schedule-pair');
        pair.hidden=true;
        pair.insertAdjacentHTML('afterend',fieldInput('周次（逗号分隔）','ranges','text',course.ranges,'required'));
      }
      if(occurrenceDate) form.dataset.occurrenceDate=occurrenceDate;
    }

    function openClear() {
      const {courses}=getData();
      if(!courses.length)return;
      clearSnapshot=courses;
      open('清空课表','clear',hint('确定清空当前全部 '+courses.length+' 门课程？适合换学期后重新同步教务课表。'),
        '<button type="submit" class="primary schedule-danger">确认清空</button>');
    }

    function openRemoval(course,occurrenceDate='') {
      const scope=occurrenceDate?`确定删除 ${escape(occurrenceDate)} 的「${escape(course.name)}」？其他周的安排照常。`
        :`确定删除「${escape(course.name)}」的这条安排？`;
      const details=hint(scope)+hint(escape(courseDetails(course)))+(course.segments?hint('删除全部所列周次：'+course.weekLabel):'');
      const form=open('删除课程','remove',details,'<button type="submit" class="primary schedule-danger">确认删除</button>');
      form.dataset.course=course.id;
      if(course.segments)form.dataset.segments=JSON.stringify(course.segments);
      if(occurrenceDate) form.dataset.occurrenceDate=occurrenceDate;
    }

    function openAssistantChange({action,courseId,coursePatch,occurrenceDate,targetDate}) {
      const {courses,weekStart}=getData();
      const course=courses.find(item=>item.id===courseId);
      if(targetDate&&!courseDateFields(weekStart,targetDate)) return false;
      if(action==='course_add') {
        openCourse(null,{patch:coursePatch,targetDate});
        return true;
      }
      if(!course||occurrenceDate&&!occurrenceWeek(weekStart,course,occurrenceDate)) return false;
      if(action==='course_delete') openRemoval(course,occurrenceDate);
      else if(action==='course_update') openCourse(course,{patch:coursePatch,occurrenceDate,targetDate});
      else return false;
      return true;
    }

    function openImport() {
      open('导入课表','import',`
        <label class="field">课表文件<input class="schedule-file" name="file" type="file" accept="image/*,.xlsx,.xls,.csv,.tsv,.txt,.docx${android?',.doc':''}"></label>
        <button type="button" class="text-button" data-action="excel-browser">去浏览器下载课表 Excel</button>
        ${hint('支持截图、Excel 和 Word。旧版 .doc 使用联网识别。')}
        <label class="field">或粘贴课表文字<textarea class="textarea" name="text" placeholder="例如 周三 14:30-16:10 离散数学 1–16 周" maxlength="14000" rows="4"></textarea></label>
        ${cloudAvailable()?'<label class="toggle"><input type="checkbox" name="cloud" checked>使用夙烟联网识别</label>':''}
        ${hint('课程表只有节次时，请在核对时补上具体时间。')}
        <p data-schedule-progress class="schedule-hint" role="status" hidden></p>`,submit('识别课表'));
    }

    function cloudSuccess(data,result,rows){
      const stats=result.stats;
      const week=rows[0]?.weeks?.[0];
      const single=week&&rows.every(row=>row.weeks.length===1&&row.weeks[0]===week);
      const note=single?'（当前仅含第 '+week+' 周，完整课表可重新同步）':'';
      if(stats?.localDays)return '已由夙烟整理 '+stats.cloudDays+' 天，另 '+stats.localDays+' 天保留本地结果。'+note;
      if(single)return '已由夙烟联网整理'+note;
      return data.fullWeeks?'已由夙烟联网整理本学期课表，请核对保存。':'已由夙烟联网整理课表，请核对保存。';
    }

    async function reviewAcademic(data) {
      if(!cloudAvailable()||!data.rawCourses?.length){openReview(data);return;}
      const form=open('核对课表','academic-wait',
        '<p class="schedule-hint" role="status">正在用夙烟联网整理'+(data.fullWeeks?'本学期':'')+'课表…</p>','');
      const current=()=>dialog.open&&dialog.querySelector('form')===form;
      try{
        const result=await consolidateCloud({weekStart:data.weekStart,rawCourses:data.rawCourses});
        if(current())openReview({...data,...result,reviewNote:cloudSuccess(data,result,data.rawCourses)});
      }catch(error){
        if(current())openReview({...data,cloudError:true,reviewNote:InboxAssistant.scheduleFailure(error)});
      }
    }

    async function consolidateDraft(form,button) {
      const status=form.querySelector('[data-schedule-cloud-status]');
      if(!status||button.disabled)return;
      if(!cloudAvailable()){
        status.hidden=false;status.classList.add('cloud-error');
        status.textContent='请先在夙烟中开启联网。';
        return;
      }
      const checked=[...form.querySelectorAll('.schedule-import-row')].filter(row=>row.querySelector('[data-include]').checked);
      const submitButton=form.querySelector('[type=submit]');
      let locked=[],requestStarted=false;
      try{
        const rawCourses=checked.map(row=>{
          const {id,fromWeek,toWeek,...course}=readCourse(row);
          if(toWeek>52)throw new Error('联网整理支持第 1 至 52 周。');
          return {...course,weeks:Array.from({length:toWeek-fromWeek+1},(_,index)=>fromWeek+index)};
        });
        if(!rawCourses.length)throw new Error('请选择要整理的课程。');
        const weekStart=form.elements.weekStart.value;
        const complete=form.elements.complete?.checked;
        locked=[...form.querySelectorAll('input,select,[data-schedule-action=toggle-row]')].filter(field=>!field.disabled);
        for(const field of locked)field.disabled=true;
        button.disabled=true;button.textContent='整理中…';
        status.classList.remove('cloud-error');
        submitButton.disabled=true;
        status.hidden=false;
        status.textContent='正在用夙烟联网整理课表…';
        const data=reviewData;
        requestStarted=true;
        const result=await consolidateCloud({weekStart,rawCourses});
        if(dialog.open&&dialog.querySelector('form')===form){
          openReview({...data,...result,rawCourses,cloudError:false,reviewNote:cloudSuccess(data,result,rawCourses)});
          const completeField=dialog.querySelector('[name=complete]');
          if(completeField&&complete!=null)completeField.checked=complete;
        }
      }catch(error){
        status.hidden=false;
        status.classList.add('cloud-error');
        status.textContent=requestStarted?InboxAssistant.scheduleFailure(error):error.message;
        status.scrollIntoView({block:'nearest'});
      }finally{
        for(const field of locked)field.disabled=false;
        button.disabled=false;button.textContent='夙烟联网整理';submitButton.disabled=false;
      }
    }

    function openReview(data) {
      reviewData=data;
      const {courses,weekStart,source,fullWeeks,rawCourses,reviewNote}=data;
      const sorted=sortCourses(courses);
      const fields=[1,2,3,4,5,6,7,0].map(day=>{
        const group=sorted.filter(course=>(weekdays[course.weekday]?Number(course.weekday):0)===day);
        return `<section class="review-group" data-day="${day}" ${group.length?'':'hidden'}>
          <h3>${weekdays[day]||'待补充星期'}</h3>
          ${group.map(course=>`<fieldset class="schedule-import-row">
            <div class="review-line"><input type="checkbox" data-include checked>
              <div class="review-summary"></div>${action('toggle-row','编辑','text-button','aria-expanded="false"')}</div>
            <div class="schedule-import-fields" hidden>${courseFields(course)}</div></fieldset>`).join('')}</section>`;
      }).join('');
      const partial=['visible','official','accumulated'].includes(source)&&!fullWeeks;
      const single=partial&&courses.every(c=>c.fromWeek===courses[0].fromWeek&&c.toWeek===c.fromWeek);
      const badge=data.cloudError||!reviewNote?(single?'单周课表':partial?'已读周次':data.excel?'Excel 课表':fullWeeks?'教务本学期':'导入课表'):'夙烟已整理';
      const overview=`<div class="review-overview"><strong></strong><span class="${single?'single':''}">${badge}</span></div>`;
      const saved=getData();
      const revision=Boolean(saved.weekStart)&&globalThis.InboxSchool.resemblesRevision(saved.courses,courses);
      const replace=saved.courses.length&&(!source||['official','accumulated','hunnu-eams'].includes(source)&&fullWeeks===true)?`<label class="toggle"><input type="checkbox" name="complete" ${revision?'checked':''}>这份是同一学期的完整课表</label>
        ${hint('核对完整课表时可预览停课。')}`:'';
      const visibleNote=source==='hunnu-eams'?hint('请核对周次、时间和教室。'):source==='official'&&fullWeeks===true?hint('已同步教务官方课表（含完整周次与时间）')
        :source==='accumulated'&&fullWeeks===true?hint('已读取本学期课表，请核对周次与时间。')
        :source==='accumulated'||source==='official'?hint('已读取选中周次，请核对缺漏。')
        :source==='visible'?hint('已读取教务页面当前显示的周次。请核对周次。'):'';
      const canConsolidate=Boolean(rawCourses?.length&&consolidateCloud);
      const controls=(canConsolidate?action('consolidate','夙烟联网整理','outline'):'')+submit('核对并保存课表');
      const status='<p class="schedule-hint'+(data.cloudError?' cloud-error':'')+'" data-schedule-cloud-status role="status" '+(reviewNote?'':'hidden')+'>'+escape(reviewNote||'')+'</p>';
      const form=open('核对课表','review',overview+dateInput(weekStart||saved.weekStart||'')+(reviewNote?'':visibleNote)+status+replace+fields,controls);
      dialog.scrollTop=0;
      for(const row of form.querySelectorAll('.schedule-import-row'))refreshRow(row);
      refreshOverview(form);
      if(source)form.dataset.captureSource=['accumulated','official','hunnu-eams'].includes(source)?(fullWeeks===true?'official':'visible'):source;
    }

    function draftValues(row){
      return Object.fromEntries([...row.querySelectorAll('[name]')].map(input=>[input.name,input.value.trim()]));
    }

    function refreshRow(row){
      const {name,start,end,location,fromWeek,toWeek}=draftValues(row);
      const span=fromWeek&&toWeek?(fromWeek===toWeek?fromWeek:fromWeek+'–'+toWeek)+' 周':'待补周次';
      row.querySelector('.review-summary').innerHTML=`<div><b>${escape(name||'待填课程')}</b><span>${escape(span)}</span></div>
        <small>${escape(start||'--:--')}–${escape(end||'--:--')} · ${location?escape(location):'<em>未填教室</em>'}</small>`;
      row.querySelector('[data-include]').setAttribute('aria-label','保留'+name);
    }

    function refreshOverview(form){
      const selected=[...form.querySelectorAll('[data-include]:checked')].map(box=>draftValues(box.closest('fieldset')));
      const intervals=[];
      for(const {fromWeek,toWeek} of selected.sort((a,b)=>a.fromWeek-b.fromWeek)){
        const from=Number(fromWeek),to=Number(toWeek);
        if(!(from>=1&&to>=from))continue;
        const last=intervals.at(-1);
        if(last&&from<=last.to+1)last.to=Math.max(last.to,to);
        else intervals.push({from,to});
      }
      const summary=intervals.map(({from,to})=>from===to?from:from+'–'+to).join('、');
      const range=summary?' · 第 '+summary+' 周':'';
      form.querySelector('.review-overview strong').textContent='共 '+new Set(selected.map(c=>c.name)).size+' 门课 · '+selected.length+' 个时段'+range;
      form.querySelector('[type=submit]').textContent='核对并保存课表（'+selected.length+' 条）';
    }

    function expandRow(row,expanded){
      const toggle=row.querySelector('[data-schedule-action="toggle-row"]');
      toggle.setAttribute('aria-expanded',String(expanded));
      toggle.textContent=expanded?'收起':'编辑';
      row.querySelector('.schedule-import-fields').hidden=!expanded;
      if(expanded)return;
      refreshRow(row);
      const {weekday,start}=draftValues(row);
      const group=toggle.form.querySelector('[data-day="'+(weekday||0)+'"]');
      const prior=row.parentElement;
      const next=[...group.querySelectorAll('fieldset')].find(item=>item!==row&&draftValues(item).start>start);
      group.insertBefore(row,next||null);
      group.hidden=false;
      prior.hidden=!prior.querySelector('fieldset');
      refreshOverview(toggle.form);
    }

    dialog.addEventListener('invalid',event=>{
      const row=event.target.closest('.schedule-import-row');
      if(row)expandRow(row,true);
    },true);

    function showError(form,message) {
      const region=form.querySelector('[data-schedule-error]');
      region.hidden=false;
      region.textContent=message;
      region.scrollIntoView({block:'nearest'});
    }

    function readCourse(container,id) {
      const get=name=>field(container.querySelector(`[name="${name}"]`).value);
      const name=get('name');
      const weekday=Number(get('weekday'));
      const start=get('start');
      const end=get('end');
      const fromWeek=Number(get('fromWeek'));
      const toWeek=Number(get('toWeek'));
      if(!name) throw new Error('请填写课程名称。');
      if(!Number.isInteger(weekday)||weekday<1||weekday>7) throw new Error(`${name}还需要选择星期。`);
      if(!clockPattern.test(start)||!clockPattern.test(end)||start>=end) throw new Error(`${name}的结束时间须晚于开始时间。`);
      if(!Number.isSafeInteger(fromWeek)||!Number.isSafeInteger(toWeek)||fromWeek<1||toWeek<fromWeek||toWeek>5200) throw new Error(`${name}的周次须在 1 至 5200 之间，且结束周须大于或等于起始周。`);
      return {id:id||newId(),name,weekday,start,end,fromWeek,toWeek,location:get('location')};
    }

    function done(data,message,changes=[],reminders=true) {
      const persisted=saveData({...data,courses:sortCourses(data.courses)},changes,reminders);
      closeDialog();
      render();
      notify(persisted===false?'本次修改未能写入本地存储。':message);
    }

    async function recognize(form,sharedFile) {
      let text=field(form.elements.text.value);
      const file=sharedFile||form.elements.file.files[0];
      const kind=sourceType(file);
      if(!text&&!file) {showError(form,'请选择课表文件，或粘贴课表文字。');return;}
      if(file&&(kind==='unsupported'||file.size>12*1024*1024)) {showError(form,'请选择 12 MB 以内的截图、Excel 或 Word。');return;}
      const button=form.querySelector('button[type="submit"]');
      const progress=form.querySelector('[data-schedule-progress]');
      button.disabled=true;
      form.querySelector('[data-schedule-error]').hidden=true;
      progress.hidden=false;
      progress.textContent='正在读取课表…';
      try {
        if(kind==='text') text=[text,await file.text()].filter(Boolean).join('\n');
        const cloud=form.elements.cloud?.checked&&cloudAvailable();
        const document=kind==='table'||(kind==='word'&&(!cloud||!android))?await readDocument(file,kind):null;
        const campus=document?.worksheets?globalThis.InboxAcademic?.readHunnuCourses(document.worksheets):null;
        if(campus?.courses.length) {
          if(dialog.open&&dialog.querySelector('form')===form) openReview({...campus,excel:true});
          return;
        }
        let result;
        if(cloud) result=await extractCloud({text:[text,document?.text].filter(Boolean).join('\n'),file,kind,reference:clockDay(),weekStart:getData().weekStart});
        else {
          const ocr=kind==='image'?await globalThis.IntakeFiles.imageText(file,status=>{progress.textContent=status;}):'';
          result=parseText([text,document?.prose,ocr].filter(Boolean).join('\n'));
          if(document) {
            result.weekStart=result.weekStart||parseText(document.text).weekStart;
            for(const table of document.tables) {
              result.courses.push(...(parseTable(table)??parseText(table.map(row=>row.join(' ')).join('\n')).courses));
            }
            result.courses=result.courses.slice(0,100);
          }
        }
        if(!dialog.open||dialog.querySelector('form')!==form) return;
        if(!result.courses.length) {showError(form,'没有读到课程，可以换一份课表，或粘贴包含星期和时间的文字。');return;}
        openReview(result);
      } catch(error) {
        showError(form,error.message||'课表识别失败，请重试。');
      } finally {
        button.disabled=false;
        progress.hidden=true;
      }
    }

    function reviewRevision(next,changes) {
      pendingRevision={next,changes};
      const detail=changes.length?`<ul class="academic-grades">${changes.slice(0,50).map(change=>{
        const summary=row=>row?row.date+' '+row.start+' · '+(row.location||'地点未记录'):'';
        const note=[summary(change.before),summary(change.after)].filter(Boolean).join(' → ');
        return `<li><div><strong>${escape(change.kind)} · ${escape(change.name)}</strong><small>${escape(note)}${change.count>1?' · 共 '+change.count+' 次':''}</small></div></li>`;
      }).join('')}</ul>`:'';
      const select=changes.some(change=>change.kind!=='新增')?`<label class="toggle"><input type="checkbox" name="alarms" checked>给每项调课、停课或换教室安排一次闹铃</label>`:'';
      const count=changes.length?`共发现 ${changes.length} 项后续变动。闹铃设在最近一次受影响课程前 30 分钟。`:'其余课程使用本次核对的安排。';
      open('核对课表异动','revision',hint(count)+detail+select,submit('应用课表更新'));
    }

    panel.addEventListener('click',event=>{
      const button=event.target.closest('button[data-schedule-action]');
      if(!button) return;
      const {weekStart,courses}=getData();
      const week=activeWeek??(weekNumber(weekStart,clockDay())||1);
      switch(button.dataset.scheduleAction) {
        case 'previous': activeWeek=Math.max(1,week-1);render();break;
        case 'next': activeWeek=week+1;render();break;
        case 'current': activeWeek=null;selectedDay=null;render();break;
        case 'daily': allCourses=false;render();break;
        case 'all': if(!allCourses)allDay=null;allCourses=true;render();break;
        case 'weekday':
          if(allCourses)allDay=Number(button.dataset.day);
          else selectedDay=Number(button.dataset.day);
          render();break;
        case 'clear': openClear();break;
        case 'term': open('设置第一周','term',dateInput(weekStart)+hint('从当天起，每 7 天进入下一周。'),submit('保存日期'));break;
        case 'add': openCourse();break;
        case 'edit': {
          const course=(allCourses?overviewCourses(courses):courses).find(item=>item.id===button.dataset.course);
          if(course) openCourse(course);
          break;
        }
        case 'import': openImport();break;
      }
    });

    dialog.addEventListener('click',event=>{
      const button=event.target.closest('button[data-schedule-action]');
      if(!button) return;
      const key=button.dataset.scheduleAction;
      const courseId=button.dataset.course;
      if(key==='cancel') closeDialog();
      if(key==='toggle-row')expandRow(button.closest('fieldset'),button.getAttribute('aria-expanded')!=='true');
      if(key==='consolidate')void consolidateDraft(button.form,button);
      if(key==='remove') {
        const rows=getData().courses;
        const course=(button.form?.dataset.segments?overviewCourses(rows):rows).find(item=>item.id===courseId);
        if(!course) return;
        openRemoval(course);
      }
    });

    dialog.addEventListener('change',event=>{
      const row=event.target.closest('.schedule-import-row');
      if(!row)return;
      refreshRow(row);
      refreshOverview(event.target.form);
      if(!event.target.matches('[data-include]')) return;
      row.classList.toggle('excluded',!event.target.checked);
      if(!event.target.checked&&event.target.form.elements.complete)event.target.form.elements.complete.checked=false;
      for(const field of event.target.closest('fieldset').querySelectorAll('.schedule-import-fields input,.schedule-import-fields select')) field.disabled=!event.target.checked;
    });

    dialog.addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.target;
      const data=getData();
      try {
        switch(form.dataset.scheduleForm) {
          case 'term': {
            const weekStart=form.elements.weekStart.value;
            if(!Number.isFinite(dateMillis(weekStart))) throw new Error('请选择第一周起始日期。');
            activeWeek=null;
            allCourses=false;
            done({...data,weekStart},'第一周已设置');
            break;
          }
          case 'course': {
            const {course:courseId,occurrenceDate}=form.dataset;
            const original=data.courses.find(item=>item.id===courseId);
            if(courseId&&!original) throw new Error('这条课程安排已不存在。');
            let course=readCourse(form,courseId);
            let courses;
            if(occurrenceDate) {
              const week=occurrenceWeek(data.weekStart,original,occurrenceDate);
              if(!week) throw new Error('这一天的课程安排已变动，请重新查询。');
              if(course.fromWeek!==course.toWeek) throw new Error('修改单次课程时，起始周和结束周须相同。');
              const changed=replaceCourseOccurrence(original,course,week);
              if(!changed) {
                closeDialog();
                notify('课程安排没有变化。');
                break;
              }
              course=changed[changed.length-1];
              courses=data.courses.flatMap(item=>item.id===courseId?changed:[item]);
            } else if(form.dataset.segments){
              const ids=JSON.parse(form.dataset.segments);
              const edited=parseRanges(form.elements.ranges.value).map(([fromWeek,toWeek],i)=>({...course,id:ids[i]||newId(),fromWeek,toWeek}));
              courses=data.courses.filter(c=>!ids.includes(c.id));
              if(edited.some(c=>courses.some(old=>courseKey(old)===courseKey(c))))throw Error('已有相同安排。');
              courses.push(...edited);course=edited[0];
            } else courses=original?data.courses.map(item=>item.id===courseId?course:item):[...data.courses,course];
            if(courses.some(item=>item.id!==course.id&&courseKey(item)===courseKey(course))) throw new Error('课表里已有这门课程的相同安排。');
            selectedDay=allDay=course.weekday;
            if(!data.weekStart||!(course.fromWeek<=(activeWeek??(weekNumber(data.weekStart,clockDay())||1))&&course.toWeek>=(activeWeek??(weekNumber(data.weekStart,clockDay())||1)))) allCourses=true;
            done({...data,courses},'课程已保存');
            break;
          }
          case 'clear': {
            if(data.courses!==clearSnapshot)throw new Error('课表已变化，请重新核对后清空。');
            done({...data,courses:[]},'课表已清空');
            break;
          }
          case 'remove': {
            const {course:courseId,occurrenceDate}=form.dataset;
            const original=data.courses.find(course=>course.id===courseId);
            if(!original) throw new Error('这条课程安排已不存在。');
            const week=occurrenceDate?occurrenceWeek(data.weekStart,original,occurrenceDate):0;
            if(occurrenceDate&&!week) throw new Error('这一天的课程安排已变动，请重新查询。');
            const remaining=week?excludeCourseWeek(original,week):[];
            const ids=form.dataset.segments?JSON.parse(form.dataset.segments):[courseId];
            const courses=data.courses.flatMap(course=>ids.includes(course.id)?remaining:[course]);
            done({...data,courses},week?'已删除这一次课程':'课程已删除');
            break;
          }
          case 'import': await recognize(form);break;
          case 'revision': {
            if(!pendingRevision) throw new Error('请重新核对课表。');
            const {next,changes}=pendingRevision;
            done(next,'课表已更新',changes,Boolean(form.elements.alarms?.checked));
            break;
          }
          case 'review': {
            const rows=Array.from(form.querySelectorAll('.schedule-import-row'));
            const chosen=rows.filter(row=>row.querySelector('[data-include]').checked);
            if(!chosen.length) throw new Error('至少勾选一门要保存的课程。');
            const weekStart=form.elements.weekStart.value||data.weekStart;
            if(weekStart&&!Number.isFinite(dateMillis(weekStart))) throw new Error('请选择有效的第一周起始日期。');
            const complete=Boolean(form.elements.complete?.checked);
            if(complete&&(!weekStart||weekStart!==data.weekStart||chosen.length!==rows.length)) throw new Error('完整课表更新需要同一学期的第一周起始日期，并保留全部课程。');
            const incoming=chosen.map(row=>{
              try{return readCourse(row);}
              catch(error){expandRow(row,true);row.scrollIntoView({block:'center'});throw error;}
            });
            const weeks=reviewData?.collectedWeeks;
            const weekly=!complete&&Array.isArray(weeks)&&weeks.length>0;
            if(weekly&&incoming.some(c=>!weeks.some(w=>c.fromWeek<=w&&w<=c.toWeek)))throw Error('课程周次不在已读范围内。');
            const courses=weekly
              ?globalThis.InboxSchool.reconcileCoursesByWeeks(data.courses,incoming,weeks,newId)
              :mergeImportedCourses(data.courses,incoming,form.dataset.captureSource,complete);
            if(courses.length===data.courses.length&&courses.every(row=>data.courses.includes(row))&&weekStart===data.weekStart) throw new Error('课表内容相同，已有课程已保留。');
            const next={weekStart,courses};
            const changes=data.courses.length&&weekStart&&weekStart===data.weekStart
              ?globalThis.InboxSchool.compareSchedules(data,next,clockNow(),complete||weekly):[];
            activeWeek=null;
            selectedDay=allDay=null;
            allCourses=false;
            if(data.courses.length&&(complete||changes.some(change=>change.kind!=='新增'))) reviewRevision(next,changes);
            else done(next,'课表已保存');
            break;
          }
        }
      } catch(error) {showError(form,error.message);}
    });
    return {render,closeDialog,openAssistantChange,openReview,reviewAcademic,receiveFile(file){openImport();return recognize(dialog.querySelector('form'),file);},
      showDay(date){selectedDay=weekdayFor(date);activeWeek=weekNumber(getData().weekStart,date)||null;allCourses=false;render();}};
  }

  function mergeImportedCourses(previous,incoming,source,complete) {
    const school=typeof module==='object'&&module.exports?require('./school-tools.js'):globalThis.InboxSchool;
    if(complete||!['official','visible'].includes(source))return school.reconcileCourses(previous,incoming,complete);
    const room=value=>field(value).normalize('NFKC').replace(/^(.{2,20}?)\1/,'$1');
    const covers=(full,part)=>full.weekday===part.weekday&&room(full.location)===room(part.location)
      &&full.start===part.start&&full.end===part.end&&full.fromWeek<=part.fromWeek&&full.toWeek>=part.toWeek
      &&(full.name===part.name||/(?:\.{3}|…)$/.test(part.name)&&full.name.startsWith(part.name.replace(/(?:\.{3}|…)$/,'')));
    if(source==='visible')return school.reconcileCourses(previous,incoming.filter(row=>!previous.some(old=>covers(old,row))));
    const retained=[...previous],newRows=[];
    for(const row of incoming) {
      const covered=retained.filter(old=>covers(row,old));
      const exact=covered.find(old=>old.name===row.name&&old.fromWeek===row.fromWeek&&old.toWeek===row.toWeek);
      if(exact&&covered.length===1)continue;
      if(covered.length){
        const preserved=exact||covered[0],index=retained.indexOf(preserved);
        retained[index]=exact||{...row,id:preserved.id};
        for(const extra of covered)if(extra!==preserved)retained.splice(retained.indexOf(extra),1);
      }else if(!retained.some(old=>covers(old,row)))newRows.push(row);
    }
    return school.reconcileCourses(retained,newRows);
  }

  function parseRanges(value){
    const spans=value.split(/[,，、]/).map(part=>{
      const m=part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
      if(!m||+m[1]<1||+(m[2]||m[1])<+m[1]||+(m[2]||m[1])>5200)throw Error('请填写有效周次，例如 1-14, 16');
      return [+m[1],+(m[2]||m[1])];
    }).sort((a,b)=>a[0]-b[0]);
    const merged=[];
    for(const [a,b] of spans){
      const last=merged.at(-1);
      if(last&&a<=last[1]+1)last[1]=Math.max(last[1],b);
      else merged.push([a,b]);
    }
    return merged;
  }
  function overviewCourses(courses){
    const groups=new Map();
    for(const c of courses){
      const key=JSON.stringify([c.name,c.weekday,c.start,c.end,c.location||'']);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(c);
    }
    return [...groups.values()].map(rows=>{
      const spans=parseRanges(rows.map(c=>c.fromWeek+'-'+c.toWeek).join(','));
      const ranges=spans.map(([a,b])=>a===b?a:a+'-'+b).join(', ');
      return {...rows[0],segments:rows.map(c=>c.id),ranges,weekLabel:'第 '+ranges.replaceAll(', ','、').replaceAll('-','–')+' 周'};
    });
  }
  const api={overviewCourses,parseRanges,mount,sortCourses,weekNumber,calendarWeek,assistantContext,courseLookup,courseDetails,courseDateFields,occurrenceWeek,excludeCourseWeek,replaceCourseOccurrence,parseText,parseTable,mergeImportedCourses};
  if(typeof module==='object'&&module.exports) module.exports=api;
  else globalThis.InboxSchedule=api;
})();
