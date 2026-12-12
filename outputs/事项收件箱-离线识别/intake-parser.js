/* Deterministic local extraction for the prototype. */
window.IntakeParser = (() => {
  const weekDays = '日一二三四五六';
  const deadline = /截止|截至|之前|以前|前(?:$|[，；。])|提交|上交|交(?:作业|报告|材料)|报名截止|DDL|due/i;
  const aliases = {
    course: /课程|上课|实验|作业|答辩|课题|考试|老师|课堂|教学|学习|报告|课件|选课/,
    club: /社团|协会|招新|团委|志愿|例会|排练|活动|社员|部门/,
    personal: /体检|就医|买菜|生日|快递|健身|出行|个人|车票|理发/
  };
  const pad = value => String(value).padStart(2, '0');
  const clean = value => String(value ?? '').normalize('NFKC').trim();
  const locationLabel = /(?:会议地点|活动地点|集合地点|地点|地址|场地|会场|位置)\s*:\s*([^,，。；;)\n]+)/;
  const inlinePlace = /[在于到去]\s*([^,，。；;]{1,100}?)(?=\s*(?:开会|参加|集合|签到|举行|召开|进行|上课|考试|报到|面试|答辩|办理|领取|交接|面谈|见面|吃饭)|\s*$)/g;
  const placeName = /教学楼|[一二三四五六七八九十\d]+教|实验[室楼]|办公室|会议室|活动室|阅览室|报告厅|礼堂|会场|教室|图书馆|体育馆|球场|操场|宿舍|餐厅|食堂|咖啡|校区|校门|[东西南北正]门|中心|广场|医院|地铁站|腾讯会议|飞书会议|钉钉会议|^(?:[A-Z]{0,4}\s*\d{2,6})(?:室|房间)?$/i;
  const locationValue = value => {
    const label=clean(value);
    return /^(?:无|未知|未提供|未记录|待定|地点待定|不详|TBD|N\/A|[-—]+)$/i.test(label)?'':label.slice(0,100);
  };
  const isoDay = date => date.toISOString().slice(0,10);
  function locationClause(value) {
    const labeled=value.match(locationLabel);
    if(labeled) return {value:locationValue(labeled[1]),clause:labeled[0]};
    for(const match of value.matchAll(inlinePlace)) {
      const name=locationValue(match[1]);
      if(name&&placeName.test(name)&&!/^(?:完成|结束|下课|放学|上课|开会)/.test(name)) return {value:name,clause:match[0]};
    }
    return {value:'',clause:''};
  }
  function clockNumber(token) {
    if(/^\d+$/.test(token)) return +token;
    const digit=value=>'零一二三四五六七八九'.indexOf(value==='两'?'二':value);
    if(!token.includes('十')) return digit(token);
    const [tens,ones]=token.split('十');
    return (tens?digit(tens):1)*10+(ones?digit(ones):0);
  }
  function dayAt(year, month, day) {
    if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) return '';
    const value = new Date(Date.UTC(year,month-1,day));
    return value.getUTCMonth() === month-1 && value.getUTCDate() === day ? isoDay(value) : '';
  }
  function dateObject(day) {
    const bits=String(day||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return bits && dayAt(+bits[1],+bits[2],+bits[3])===day ? new Date(day+'T00:00:00Z') : null;
  }
  function offset(day, count) { return isoDay(new Date(day.getTime()+count*86400000)); }
  function parseMoment(input, reference, inheritedDate='') {
    const text=clean(input);
    const base=dateObject(reference);
    let mark=text.match(/(?<!\d)(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?/);
    let date='', kind='';
    if (mark) { date=dayAt(+mark[1],+mark[2],+mark[3]); kind='explicit'; }
    else if ((mark=text.match(/(?:(去年|今年|明年|后年)\s*)?(?<![\d/.-])(\d{1,2})\s*(?:月|[./-])\s*(\d{1,2})\s*[日号]?(?![\d/.-])/))) {
      const yearOffset=({去年:-1,明年:1,后年:2})[mark[1]]||0;
      date=base ? dayAt(base.getUTCFullYear()+yearOffset,+mark[2],+mark[3]) : ''; kind='year';
    } else if ((mark=text.match(/大后天|后天|明天|今天|昨天/))) {
      date=base ? offset(base,({昨天:-1,今天:0,明天:1,后天:2,大后天:3})[mark[0]]) : ''; kind='relative';
    } else if ((mark=text.match(/(?:(上|本|这|下)\s*)?(?:周|星期|礼拜)\s*([一二三四五六七日天1-7])/))) {
      let weekday=weekDays.indexOf(mark[2].replace('天','日'));
      if (weekday<0) weekday=mark[2]==='七'?0:+mark[2]%7;
      const mondayDistance=base ? (base.getUTCDay()+6)%7 : 0;
      let distance=(weekday+6)%7-mondayDistance;
      if(!mark[1]&&distance<0) distance+=7;
      date=base ? offset(base,distance+({上:-7,下:7}[mark[1]]||0)) : '';
      kind='relative';
    }
    const clock=text.match(/(?:(上午|下午|晚上|傍晚|中午|凌晨|早上)\s*)?(?<!\d)(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*(?:[:：]\s*(\d{2})(?::\d{2})?(?!\d)|(?:点|时)(?:(半)|\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})\s*分?)?)/);
    let time='', clockText='';
    if (clock) {
      clockText=clock[0];
      let h=clockNumber(clock[2]);
      const m=clock[4]?30:clockNumber(clock[3]||clock[5]||'0');
      if (/下午|晚上|傍晚/.test(clock[1]||'') && h<12) h+=12;
      if (/凌晨|早上|上午/.test(clock[1]||'') && h===12) h=0;
      if (clock[1]==='中午' && h<11) h+=12;
      if(h>=0 && h<24 && m>=0 && m<60) time=pad(h)+':'+pad(m);
    }
    if(!mark && inheritedDate) date=inheritedDate;
    if(!mark && !date && time && base) {date=reference;kind='reference';}
    return {date,time,kind,dateText:mark?.[0]||'',clockText};
  }
  function inferGroup(title,source,groups,groupHint='') {
    const hint=clean(groupHint);
    const exact=groups.find(group=>clean(group.name)===hint);
    if(hint) return {groupId:exact?.id||'', suggestedName:exact?.name||hint, reason:'表格分组列'};
    const text=title+' '+source;
    const named=groups.find(group=>group.id!=='inbox'&&group.name!=='未分组'&&group.name.length>1&&text.includes(group.name));
    if(named) return {groupId:named.id,suggestedName:named.name,reason:'匹配分组名称'};
    const hits=Object.entries(aliases).filter(([,rx])=>rx.test(text));
    if(hits.length===1) {
      const match=groups.find(group=>group.id===hits[0][0])||groups.find(group=>hits[0][1].test(group.name));
      if(match) return {groupId:match.id,suggestedName:match.name,reason:'匹配事项关键词'};
    }
    return {groupId:'',suggestedName:'',reason:hits.length>1?'有多个可能分组':'没有匹配到现有分组'};
  }
  function candidate(title,moment,source,groups,hints={}) {
    const type=hints.type|| (deadline.test(source)?'截止':'开始');
    const priority=clean(hints.priority).includes('重要')||/紧急|务必|最迟|高优先/.test(source) ? 'high' : /较低|低优先/.test(hints.priority||'')?'low':'normal';
    return {title:title.slice(0,100),date:moment.date,time:moment.time,location:locationValue(hints.location),type,priority,source,dateInferred:moment.kind==='reference',
      warning:!moment.date?(moment.kind==='relative'||moment.kind==='year'?'需要参考日期或手动填写日期':'缺少日期'):!moment.time?'缺少具体时间':'',
      ...inferGroup(title,source,groups,hints.group)};
  }
  function taskTitle(value) {
    return value.replace(/^\s*(?:\d+[.)、]\s*|[•・-]\s*)/,'').replace(/^[\s：:，,、前到于请定在]+/,'')
      .replace(/[\s，,。;；]+$/,'').trim();
  }
  function textCandidates(text,reference,groups) {
    const results=[];
    let headingDate='';
    let previous=null;
    for(const line of clean(text).split(/\r?\n|[。；;]/)) {
      if(!line.trim()){headingDate='';previous=null;continue;}
      const labeled=line.trim().match(locationLabel);
      if(labeled?.index===0&&labeled[0]===line.trim()) {
        const place=locationValue(labeled[1]);
        if(previous&&place) {
          previous.location=place;
          previous.source+=' · '+line.trim();
        }
        previous=null;
        continue;
      }
      previous=null;
      const heading=parseMoment(line,reference);
      if(heading.date && !heading.time && !/[\p{L}\p{N}]/u.test(line.replace(heading.dateText,''))) {
        headingDate=heading.date;
        continue;
      }
      let activeDate=headingDate;
      const chunks=line.split(/[，,]/);
      const parts=[];
      for(const chunk of chunks) {
        const moment=parseMoment(chunk,reference);
        if(parts.length && !moment.dateText && !(moment.clockText && /\p{Script=Han}/u.test(chunk.replace(moment.clockText,'')))) parts[parts.length-1]+='，'+chunk;
        else parts.push(chunk);
      }
      for(const raw of parts) {
        const source=raw.trim();
        const moment=parseMoment(source,reference,activeDate);
        if(!moment.dateText&&!moment.clockText) continue;
        if(moment.dateText) activeDate=moment.date;
        let stripped=source;
        for(const value of [moment.dateText,moment.clockText]) if(value) stripped=stripped.replace(value,' ');
        const place=locationClause(stripped);
        const withoutPlace=place.clause?stripped.replace(place.clause,' ').replace(/[（(]\s*[)）]/g,' '):stripped;
        const title=taskTitle(withoutPlace)||taskTitle(stripped);
        if(!/[\p{L}\p{N}]/u.test(title) || /^(?:前|以前|之前|截止|开始)$/.test(title)) continue;
        previous=candidate(title,moment,source,groups,{location:place.value});
        results.push(previous);
      }
    }
    return results.slice(0,100);
  }
  function readDelimited(text) {
    const input=String(text).replace(/^\uFEFF/,'');
    const separator=input.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
    const rows=[];
    let row=[], cell='', quoted=false;
    for(let i=0;i<input.length;i++){
      const c=input[i];
      if(c==='"' && quoted && input[i+1]==='"') {cell+='"';i++;}
      else if(c==='"' && (quoted||cell==='')) quoted=!quoted;
      else if(!quoted&&(c===separator||c==='\n'||c==='\r')) {
        row.push(cell);cell='';
        if(c!==separator) {if(c==='\r'&&input[i+1]==='\n')i++;rows.push(row);row=[];}
      } else cell+=c;
    }
    if(row.length||cell) {row.push(cell);rows.push(row);}
    return rows;
  }
  function sheetCandidates(rows,reference,groups,sheet='') {
    const headIndex=rows.findIndex(row=>row.some(cell=>/^(事项(?:名称)?|任务(?:名称)?|标题|事件(?:名称)?|主题|title|task)$/i.test(clean(cell))));
    if(headIndex<0) return null;
    const header=rows[headIndex].map(clean);
    const column=rx=>header.findIndex(name=>rx.test(name));
    const name=column(/^(事项(?:名称)?|任务(?:名称)?|标题|事件(?:名称)?|主题|title|task)$/i);
    const date=column(/^(日期|date)$/i);
    const startDate=column(/^(开始日期|start date)$/i);
    const dueDate=column(/^(截止日期|结束日期|due date|deadline date)$/i);
    const start=column(/^(开始时间|开始日期时间|开始|start)$/i);
    const due=column(/^(截止时间|截止日期时间|截止|交付时间|结束时间|ddl|deadline|due)$/i);
    const when=column(/^(时间|日期时间|time|datetime)$/i);
    const grouping=column(/^(分组|类别|分类|group|category)$/i);
    const priority=column(/^(重要性|优先级|priority)$/i);
    const location=column(/^(?:(?:活动|会议|集合|上课|工作)?地点|地址|位置|场地|会场|location|venue|room|place|address)$/i);
    return rows.slice(headIndex+1).flatMap((row, index)=>{
      const title=clean(row[name]);
      if(!title) return [];
      const source=(sheet?sheet+' · ':'')+'第 '+(index+headIndex+2)+' 行 · '+row.map(clean).filter(Boolean).join(' | ');
      const datePart=clean(row[date]);
      const startDay=clean(row[startDate]), dueDay=clean(row[dueDate]);
      const startClock=clean(row[start]), dueClock=clean(row[due]), genericClock=clean(row[when]);
      const useGeneric=startClock||dueClock||Boolean(startDay)===Boolean(dueDay);
      const moments=[
        [startClock||(!useGeneric&&startDay?genericClock:''),startDay,'开始'],
        [dueClock||(!useGeneric&&dueDay?genericClock:''),dueDay,'截止'],
        [useGeneric?genericClock:'','',undefined]
      ].filter(([clock,day])=>clock||day);
      if(!moments.length) moments.push(['','',undefined]);
      return moments.map(([clock,day,type])=>{
        const explicit=parseMoment(clock,reference);
        const moment=explicit.dateText ? explicit : parseMoment([day||datePart,clock].filter(Boolean).join(' '),reference);
        return candidate(title,moment,source,groups,{group:row[grouping],priority:row[priority],location:row[location],type});
      });
    }).slice(0,100);
  }
  return {parseMoment,textCandidates,readDelimited,sheetCandidates,locationInText:value=>locationClause(clean(value)).value};
})();
