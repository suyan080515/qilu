(function () {
  'use strict';
  const clean=value=>String(value??'').trim();
  const normalize=value=>clean(value).normalize('NFKC').replace(/\s+/g,'');
  const nameKey=value=>normalize(value).replace(/[·：:、，,（）()]/g,'').toLowerCase();
  const theDay=86400000;
  const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const datePattern=/^\d{4}-\d{2}-\d{2}$/;
  const priorities=new Set(['high','normal','low']);
  const iso=ms=>new Date(ms).toISOString().slice(0,10);
  const validDate=date=>datePattern.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&iso(Date.parse(date+'T00:00:00Z'))===date;
  const validMoment=value=>typeof value==='string'&&validDate(value.slice(0,10))&&value[10]==='T'&&clock.test(value.slice(11));
  const courseIdentity=row=>JSON.stringify([nameKey(row.name),row.weekday,row.start,row.end,row.fromWeek,row.toWeek,clean(row.location)]);
  const taskIdentity=row=>JSON.stringify([nameKey(row.title.replace(/^考试\s*[·：:]\s*/,'')),row.type,row.time,row.sourceKind==='exam']);
  const keyOfSlot=row=>JSON.stringify([nameKey(row.name),row.date,row.start]);
  const format='suyan-inbox-backup';
  const backupFields=['groups','tasks','schedule','ledger','grades','sort','emphasize','rooms','parcels','electricity','ujingFavorites','ujingMachines','studyPlans','ledgerCategories'];
  const credentials=/^(?:cookies?\d*|.*(?:cookiejar|logincookie|sessioncookie|sessiontoken|accesstoken|refreshtoken|authtoken|jwttoken)|jwt|token|password|passwd|authorization|apikey|sessionid|ptkey|ptpin|unb|phone|phonenumber|mobile|mobilenumber|手机号)$/i;
  const withoutCredentials=(key,value)=>credentials.test(key.replace(/[_.-]/g,''))?undefined:value;
  function clearOcrLabels(value,labels) {
    const pattern=new RegExp('(?:'+labels.map(label=>[...label].join('[ \\t]*')).join('|')+')(?=[ \\t]*:)','g');
    return clean(value).normalize('NFKC').replace(pattern,label=>label.replace(/[ \t]+/g,''));
  }

  function createBackup(state) {
    const data=Object.fromEntries(backupFields.map(key=>[key,state[key]]));
    const file=JSON.stringify({format,version:1,createdAt:new Date().toISOString(),data},withoutCredentials);
    readBackup(file);
    return file;
  }
  function readBackup(source) {
    if(typeof source!=='string'||source.length>2400000) throw new Error('备份文件过大。');
    let copy;
    try {copy=JSON.parse(source,withoutCredentials);} catch {throw new Error('无法读取备份文件。');}
    if(copy?.format!==format||copy.version!==1||!copy.data) throw new Error('请选择栖麓或旧版事项收件箱导出的备份。');
    const data=copy.data;
    const {groups,tasks,schedule,ledger,grades}=data;
    const identified=(items,check)=>Array.isArray(items)&&items.every(row=>row&&typeof row.id==='string'&&row.id.length>0&&row.id.length<=100&&check(row))&&new Set(items.map(row=>row.id)).size===items.length;
    if(!identified(groups,row=>typeof row.name==='string'&&typeof row.color==='string'&&priorities.has(row.priority))||!groups.length) throw new Error('备份里的分组无效。');
    const groupIds=new Set(groups.map(row=>row.id));
    if(!identified(tasks,row=>typeof row.title==='string'&&validMoment(row.time)&&['开始','截止'].includes(row.type)&&priorities.has(row.priority))) throw new Error('备份里的事项无效。');
    if(tasks.some(row=>!groupIds.has(row.groupId))) throw new Error('备份中的事项缺少所属分组。');
    if(!schedule||typeof schedule.weekStart!=='string'||schedule.weekStart&&!validDate(schedule.weekStart)||
      !identified(schedule.courses,row=>typeof row.name==='string'&&Number.isInteger(row.weekday)&&row.weekday>=1&&row.weekday<=7
        &&clock.test(row.start)&&clock.test(row.end)&&row.start<row.end&&Number.isInteger(row.fromWeek)&&Number.isInteger(row.toWeek)
        &&row.fromWeek>=1&&row.fromWeek<=row.toWeek&&row.toWeek<=5200)) throw new Error('备份里的课表无效。');
    if(!identified(ledger,row=>['expense','income'].includes(row.type)&&typeof row.category==='string'&&validDate(row.date)&&Number.isSafeInteger(row.amount)&&row.amount>0)) throw new Error('备份里的账单无效。');
    if(!grades||!Array.isArray(grades.entries)||grades.entries.some(row=>!row||typeof row.name!=='string'||typeof row.score!=='string')) throw new Error('备份里的成绩无效。');
    const campus=typeof module==='object'&&module.exports?require('./campus-study.js'):globalThis.InboxCampus;
    const life=typeof module==='object'&&module.exports?require('./campus-life.js'):globalThis.InboxLife;
    const ledgerApi=typeof module==='object'&&module.exports?require('./ledger.js'):globalThis.InboxLedger;
    return {...Object.fromEntries(backupFields.map(key=>[key,data[key]])),...campus.normalizeState(data),
      ...life.normalizeState(data),ledgerCategories:ledgerApi.normalizeCategories(data.ledgerCategories)};
  }

  function reconcileCourses(oldRows,newRows,complete=false) {
    const previous=new Map(oldRows.map(row=>[courseIdentity(row),row]));
    const incoming=[...new Map(newRows.map(row=>[courseIdentity(row),row])).values()];
    const reused=new Set(incoming.map(courseIdentity).map(key=>previous.get(key)?.id).filter(Boolean));
    const result=complete?[]:[...oldRows];
    for(const row of incoming) {
      const exact=previous.get(courseIdentity(row));
      if(exact) {if(complete)result.push(exact);continue;}
      const candidates=oldRows.filter(item=>!reused.has(item.id)&&nameKey(item.name)===nameKey(row.name));
      const matches=candidates.filter(item=>
        item.fromWeek===row.fromWeek&&item.toWeek===row.toWeek);
      const overlapping=complete?candidates.filter(item=>item.weekday===row.weekday&&item.start===row.start&&item.end===row.end
        &&clean(item.location)===clean(row.location)&&item.fromWeek<=row.toWeek&&row.fromWeek<=item.toWeek):[];
      const sameDay=matches.filter(item=>item.weekday===row.weekday);
      const available=sameDay.length?sameDay:matches;
      const siblings=incoming.filter(item=>nameKey(item.name)===nameKey(row.name)&&item.fromWeek===row.fromWeek&&item.toWeek===row.toWeek&&!previous.has(courseIdentity(item)));
      const match=available.length===1&&(sameDay.length===1||siblings.length===1)?available[0]
        :overlapping.length===1?overlapping[0]:null;
      if(match) {
        reused.add(match.id);
        const patched={...match,...row,id:match.id};
        if(complete) result.push(patched);
        else result[result.findIndex(item=>item.id===match.id)]=patched;
      } else result.push(row);
    }
    return result;
  }

  function resemblesRevision(oldRows,newRows) {
    const occurrences=rows=>new Set(rows.flatMap(row=>Array.from({length:Math.max(0,Math.min(row.toWeek,64)-row.fromWeek+1)},(_,offset)=>
      JSON.stringify([nameKey(row.name),row.weekday,row.start,row.end,clean(row.location),row.fromWeek+offset]))));
    const oldKeys=occurrences(oldRows),newKeys=occurrences(newRows);
    const same=[...newKeys].filter(key=>oldKeys.has(key)).length;
    return same>0&&same/Math.max(oldKeys.size,newKeys.size)>=0.65;
  }

  function compareSchedules(before,after,now,complete=true) {
    if(!validDate(before.weekStart)||before.weekStart!==after.weekStart) throw new Error('需为同一学期设置相同的第一周起始日期。');
    const start=Date.parse(before.weekStart+'T00:00:00Z');
    const first=Math.max(1,Math.floor((Date.parse(now.slice(0,10)+'T00:00:00Z')-start)/(7*theDay))+1);
    const groups=new Map();
    const dayAt=(week,weekday)=>{
      const base=start+(week-1)*7*theDay;
      return iso(base+(weekday-(new Date(base).getUTCDay()||7)+7)%7*theDay);
    };
    const record=(a,b)=>{
      const sample=b||a;
      const at=sample.date+'T'+sample.start;
      if(at<=now) return;
      const moved=a&&b&&(a.date!==b.date||a.start!==b.start||a.end!==b.end);
      const changedRoom=a&&b&&clean(a.location)!==clean(b.location);
      const kind=!b?'停课':!a?'新增':moved?'调课':changedRoom?'换教室':'';
      if(!kind) return;
      const describe=row=>row?[row.weekday,row.start,row.end,clean(row.location)]:null;
      const key=JSON.stringify([kind,sample.name,describe(a),describe(b)]);
      const compare=groups.get(key);
      if(compare) compare.count++;
      else groups.set(key,{kind,name:sample.name,at,count:1,before:a,after:b,slot:keyOfSlot(sample),changedRoom:Boolean(changedRoom)});
    };
    for(let week=first;week<Math.min(first+52,5201);week++) {
      const dated=source=>{
        const distinct=new Map();
        for(const row of source.courses) {
          if(row.fromWeek>week||row.toWeek<week) continue;
          const date=dayAt(week,row.weekday);
          const key=JSON.stringify([nameKey(row.name),date,row.start,row.end,clean(row.location)]);
          distinct.set(key,{...row,date});
        }
        return [...distinct.values()];
      };
      const left=dated(before),right=dated(after);
      const names=new Set([...left,...right].map(row=>nameKey(row.name)));
      for(const name of names) {
        const a=left.filter(row=>nameKey(row.name)===name),b=right.filter(row=>nameKey(row.name)===name);
        for(let index=a.length-1;index>=0;index--) {
          const current=a[index];
          const matched=b.findIndex(row=>row.date===current.date&&row.start===current.start&&row.end===current.end&&clean(row.location)===clean(current.location));
          if(matched>=0) {a.splice(index,1);b.splice(matched,1);}
        }
        for(let index=a.length-1;index>=0;index--) {
          const current=a[index];
          const same=row=>row.date===current.date&&row.start===current.start;
          if(a.filter(same).length!==1||b.filter(same).length!==1) continue;
          record(a.splice(index,1)[0],b.splice(b.findIndex(same),1)[0]);
        }
        if(a.length===1&&b.length===1) record(a[0],b[0]);
        else if(!b.length&&complete) a.forEach(row=>record(row,null));
        else if(!a.length) b.forEach(row=>record(null,row));
      }
    }
    return [...groups.values()].sort((a,b)=>a.at.localeCompare(b.at));
  }

  function dateFrom(value,reference) {
    const string=clean(value).normalize('NFKC');
    const explicit=string.match(/(?<!\d)(\d{4})[年/.-](\d{1,2})[月/.-](\d{1,2})(?:[日号]|\b)/);
    const short=string.match(/(?<!\d)(\d{1,2})月(\d{1,2})(?:[日号]|\b)/);
    const match=explicit||(short?[short[0],undefined,short[1],short[2]]:null);
    if(match) {
      const date=[match[1]||reference.slice(0,4),match[2].padStart(2,'0'),match[3].padStart(2,'0')].join('-');
      return validDate(date)?date:'';
    }
    const relative=string.match(/今天|明天|后天|昨天/);
    if(relative&&validDate(reference)) return iso(Date.parse(reference+'T00:00:00Z')+({今天:0,明天:1,后天:2,昨天:-1}[relative[0]])*theDay);
    return '';
  }
  function clockList(value) {
    const text=clean(value).normalize('NFKC');
    const digit=value=>'零一二三四五六七八九'.indexOf(value==='两'?'二':value);
    const hoursOf=value=>{
      if(/^\d+$/.test(value))return Number(value);
      if(!value.includes('十'))return digit(value);
      const [left,right]=value.split('十');
      return 10*(left?digit(left):1)+(right?digit(right):0);
    };
    const clocks=[...text.matchAll(/(?:(上午|中午|下午|晚上)\s*)?(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*[:点时]\s*([0-5]\d|半)?/g)]
      .map(row=>{
        let hours=hoursOf(row[2]);
        if(/下午|晚上/.test(row[1]||'')&&hours<12)hours+=12;
        const result=String(hours).padStart(2,'0')+':'+(row[3]==='半'?'30':row[3]||'00');
        return clock.test(result)?result:'';
      }).filter(Boolean);
    return clocks;
  }

  function readExams(tables,text,reference) {
    const result=[];
    for(const rows of tables) {
      const nameLabel=/^(课程名称|课程名|课程|考试科目|科目|考试名称)$/;
      const timeLabel=/^(考试时间|考试日期时间|开始时间|开考时间|起止时间|时间|考试日期|日期)$/;
      const head=rows.findIndex(row=>row.map(normalize).some(value=>nameLabel.test(value))&&row.map(normalize).some(value=>timeLabel.test(value)));
      if(head<0)continue;
      const labels=rows[head].map(normalize);
      const column=pattern=>labels.findIndex(value=>pattern.test(value));
      const name=column(nameLabel),day=column(/^(考试日期|日期)$/),time=column(/^(考试时间|考试日期时间|开始时间|开考时间|起止时间|时间)$/);
      const place=column(/^(考场|考试地点|地点|教室)$/),seat=column(/^(座位|座位号)$/);
      for(const row of rows.slice(head+1)) {
        const title=clean(row[name]);
        if(!title) continue;
        const timeData=[row[day],row[time]].filter(Boolean).join(' ');
        const [start='',end='']=clockList(timeData);
        result.push({name:title,date:dateFrom(timeData,reference),time:start,end,location:[clean(row[place]),clean(row[seat])?'座位 '+clean(row[seat]):''].filter(Boolean).join(' · ')});
      }
    }
    if(result.length) return result.slice(0,100);
    const labeled=clearOcrLabels(text,['考试地点','考场','地点','教室']);
    for(const line of labeled.split(/\r?\n|[；;]/)) {
      const date=dateFrom(line,reference),[time='',end='']=clockList(line);
      if(!date&&!time) continue;
      const location=clean(line.match(/(?:考试地点|考场|地点|教室)\s*[:：]\s*([^，,。；;]+)/)?.[1]);
      const name=clean(line.replace(/(?:\d{4}[-/.年])?\d{1,2}[-/.月]\d{1,2}[日号]?|今天|明天|后天|昨天/g,' ')
        .replace(/(?:(?:上午|中午|下午|晚上)\s*)?\d{1,2}\s*[:：点时]\s*(?:[0-5]\d|半)?/g,' ')
        .replace(/(?:考试地点|考场|地点|教室)\s*[:：]\s*[^，,。；;]+/g,' ')
        .replace(/^[\s,，:：—–~-]+|[\s,，:：—–~。-]+$/g,'').replace(/\s*[-–—~至]\s*/g,' ').replace(/\s+/g,' '));
      result.push({name,date,time,end,location});
    }
    return result.slice(0,100);
  }

  function examEdit(message,tasks,today) {
    if(!/考试|考场/.test(message)||!/调[整期到至]|改到|改成|改为|推迟|提前|更改|换到/.test(message)) return null;
    const split=message.match(/^(.*?)\s*从\s*(.+?)\s*(?:调整到|调整至|改到|调到|改成|改为|换到|推迟到|提前到|到|至)\s*(.+)$/);
    const direct=split||message.match(/^(.*?)\s*(?:调整到|调整至|改到|调到|改成|改为|换到|推迟到|提前到)\s*(.+)$/);
    if(!direct) return {reply:'可以告诉我考试名称、原安排和新安排，例如「数学考试从明天 9:00 调到后天 14:30」。'};
    const title=nameKey(direct[1].replace(/请|帮我|我的|把|这场|那场|考试|调整(?:了)?|改期(?:了)?/g,'').replace(/了[，,:\s]*$/,''));
    const original=split?split[2]:'',target=split?split[3]:direct[2];
    const beforeDay=dateFrom(original,today),beforeTime=clockList(original)[0];
    const matches=tasks.filter(row=>row.sourceKind==='exam'&&(!title||nameKey(row.title).includes(title))
      &&(!beforeDay||row.time.slice(0,10)===beforeDay)&&(!beforeTime||row.time.slice(11)===beforeTime));
    if(!matches.length) return {reply:'没有找到符合原安排的考试，请核对考试名称和原来的日期、时间。'};
    if(matches.length>1) return {reply:'找到不止一场考试，请说明完整课名或原来的日期和时间。'};
    const task=matches[0];
    const toDate=dateFrom(target,today),toTime=clockList(target)[0];
    const room=clean(target.match(/(?:考场|地点|教室)\s*[:：]\s*([^，,。]+)/)?.[1]);
    if(!toDate&&!toTime&&!room) return {reply:'请补充新的考试日期、开始时间或考场。'};
    return {reply:'找到这场考试。请核对修改，保存后会按新时间安排闹铃。',id:task.id,
      patch:{...(toDate?{date:toDate}:{}),...(toTime?{time:toTime}:{}),...(room?{location:room}:{})}};
  }

  function readReceipt(text) {
    const source=clearOcrLabels(text,['实付金额','支付金额','付款金额','收款金额','交易金额','金额','商品说明','交易对方','商户名称','收款方','付款方']);
    const amount=source.match(/(?:实付(?:金额)?|实付款|支付金额|付款金额|收款金额|交易金额|合计|金额)\s*[:：]?\s*[-+￥¥\s]*(\d{1,8}(?:\.\d{1,2})?)(?![\d.])/)
      ||source.match(/[-+]?[¥￥]\s*(\d{1,8}(?:\.\d{1,2})?)(?![\d.])/);
    const note=source.match(/(?:商品(?:说明)?|交易对方|商户(?:名称)?|收款方|付款方)\s*[:：]\s*([^\r\n，,；;]+)/)?.[1];
    const value=amount?.[1].split('.')||[];
    const cents=Number(value[0]||0)*100+Number((value[1]||'').padEnd(2,'0'));
    return {type:/收款金额|已收款|收款成功/.test(source)?'income':'expense',
      amount:cents,date:dateFrom(source,'0000-01-01').replace(/^0000.*$/,''),
      note:clean(note).slice(0,100),origin:/微信支付/.test(source)?'wechat':/支付宝/.test(source)?'alipay':''};
  }

  function readGradeText(text) {
    const source=clearOcrLabels(text,['课程名称','课程名','课程','总评成绩','成绩','学分','绩点','学期']);
    const rows=[];
    const header=['课程名称','成绩','学分','绩点','学期'];
    const lines=source.split(/\r?\n/).map(clean).filter(Boolean);
    const separated=lines.map(line=>line.split(/\t+| {2,}|[|｜]/).map(clean));
    if(separated.some(row=>row.some(value=>/^(课程名称|课程|科目)$/.test(value))&&row.some(value=>/^(成绩|总评成绩)$/.test(value)))) return separated;
    const headerIndex=lines.findIndex(line=>/^(?:课程名称|课程|科目)\s+(?:总评)?成绩(?:\s+(?:学分|绩点|学期))*$/.test(line));
    if(headerIndex>=0) {
      const columns=lines[headerIndex].split(/\s+/);
      const parsed=lines.slice(headerIndex+1).map(line=>{
        const cells=line.split(/\s+/),leading=cells.splice(0,Math.max(1,cells.length-columns.length+1)).join('');
        return [leading,...cells];
      }).filter(row=>row.length===columns.length);
      if(parsed.length)return [columns,...parsed];
    }
    for(const block of source.split(/(?=课程(?:名称|名)?\s*[:：])/)) {
      const name=clean(block.match(/课程(?:名称|名)?\s*[:：]\s*([^\r\n,，；;]+)/)?.[1]);
      const score=clean(block.match(/(?:总评成绩|成绩)\s*[:：]\s*([0-9.]+|优秀|良好|中等|及格|不及格|通过|不通过|合格|不合格)/)?.[1]);
      if(!name||!score) continue;
      rows.push([name,score,clean(block.match(/学分\s*[:：]\s*(\d+(?:\.\d+)?)/)?.[1]),
        clean(block.match(/绩点\s*[:：]\s*(\d+(?:\.\d+)?)/)?.[1]),clean(block.match(/学期\s*[:：]\s*([^\r\n,，；;]+)/)?.[1])]);
    }
    return rows.length?[header,...rows]:[];
  }

  function reconcileTasks(previous,incoming) {
    const rows=[...previous];
    let added=0,updated=0,skipped=0;
    const same=incoming.filter(item=>previous.some(row=>taskIdentity(row)===taskIdentity(item))).length;
    const resembles=incoming.length>1&&same>0&&same/incoming.length>=0.65;
    const repeated=(a,b)=>a.type===b.type&&nameKey(a.title)===nameKey(b.title);
    for(const next of incoming) {
      const {source,...fields}=next;
      const exact=rows.findIndex(row=>taskIdentity(row)===taskIdentity(fields));
      let index=exact;
      if(index<0&&(resembles||/调整|改期|变更|改到|推迟|提前|移到|改为|换到/.test(source||''))) {
        const matches=rows.map((row,pos)=>repeated(row,fields)?pos:-1).filter(pos=>pos>=0);
        const subjects=incoming.filter(row=>repeated(row,fields));
        if(matches.length===1&&subjects.length===1)index=matches[0];
      }
      if(index<0) {rows.push(fields);added++;continue;}
      const old=rows[index];
      const location=fields.location||old.location||'';
      if(old.time===fields.time&&clean(old.location)===location){skipped++;continue;}
      rows[index]={...old,time:fields.time,location};
      updated++;
    }
    return {rows,added,updated,skipped};
  }

  async function material(file,progress=()=>{},limit=1200) {
    if(!file||file.size>12*1024*1024) throw new Error('请选择 12 MB 以内的文件。');
    if(/\.(?:xlsx|xls|csv|tsv)$/i.test(file.name)) {
      const sheets=await globalThis.IntakeFiles.tableRows(file,limit);
      return {sheets,tables:sheets.map(sheet=>sheet.rows),text:''};
    }
    if(/\.docx$/i.test(file.name)) {
      const doc=await globalThis.IntakeFiles.wordContent(file);
      return {sheets:[],tables:doc.blocks.filter(block=>block.rows).map(block=>block.rows),text:doc.text};
    }
    if(file.type.startsWith('image/')||/\.(png|jpe?g|webp|bmp)$/i.test(file.name)) {
      const text=await globalThis.IntakeFiles.imageText(file,progress);
      return {sheets:[],tables:[],text};
    }
    if(/\.txt$/i.test(file.name)) return {sheets:[],tables:[],text:await file.text()};
    throw new Error('支持截图、Excel、CSV、Word（.docx）和 TXT。');
  }

  const esc=value=>clean(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const pickerTypes='image/*,.xlsx,.xls,.csv,.tsv,.docx,.txt';
  function localDialog(id) {
    const view=document.createElement('dialog');
    view.className='school-tool-dialog';
    view.setAttribute('aria-labelledby',id);
    document.body.append(view);
    return view;
  }
  function editor(view,id,title,kind,fields,actions) {
    view.innerHTML='<form class="editor" data-school-form="'+kind+'"><header class="editor-header">'
      +'<h2 id="'+id+'">'+title+'</h2><button type="button" class="plain" data-school-close>取消</button></header>'
      +fields+'<p class="field-error" data-school-error role="alert" hidden></p><footer class="actions">'+actions+'</footer></form>';
    if(!view.open)view.showModal();
  }
  function showError(form,message) {
    const feedback=form.querySelector('[data-school-error]');
    feedback.textContent=message;
    feedback.hidden=false;
  }
  function closeDialog(view) {
    if(!view.open)return false;
    view.close();
    view.replaceChildren();
    return true;
  }

  function mountExams({panel,getRows,saveRows,editTask,clockDay,notify,openPortal}) {
    const titleId='school-exam-title';
    const view=localDialog(titleId);
    const close=()=>closeDialog(view);
    function render() {
      const rows=[...getRows()].sort((a,b)=>a.time.localeCompare(b.time));
      const list=rows.length?'<ul class="academic-grades exam-list">'+rows.map(row=>{
        const title=esc(row.title.replace(/^考试\s*[·：:]\s*/,''));
        return '<li><div><strong>'+title+'</strong><small>'+esc(row.time.replace('T',' '))
          +(row.location?' · '+esc(row.location):'')+'</small><small>'+(row.alarmEnabled===false?'闹铃已关闭':'提前 30 分钟响铃')+'</small></div>'
          +'<button type="button" class="plain" data-exam-action="edit" data-id="'+esc(row.id)+'">编辑</button></li>';
      }).join('')+'</ul>':'<p class="ledger-empty">导入考试安排，核对时间和考场后即可加入待办。</p>';
      panel.innerHTML='<section class="panel ledger-section"><div class="ledger-detail-heading"><h2>考试安排</h2>'
        +'<div class="campus-actions"><button type="button" class="primary" data-exam-action="portal">从教务读取</button><button type="button" class="outline" data-exam-action="import">导入考试</button></div></div>'
        +'<button type="button" class="plain" data-exam-action="add">手动添加</button>'+list+'</section>';
    }
    function review(rows) {
      const fields=rows.map((row,index)=>'<fieldset class="schedule-import-row" data-exam-row>'
        +'<legend><label><input type="checkbox" data-exam-include checked> 考试 '+(index+1)+'</label></legend>'
        +'<label class="field">课程名称<input class="input" name="name" maxlength="80" value="'+esc(row.name)+'"></label>'
        +'<div class="fields-pair"><label class="field">考试日期<input class="input" type="date" name="date" value="'+esc(row.date)+'"></label>'
        +'<label class="field">开考时间<input class="input" type="time" name="time" value="'+esc(row.time)+'"></label></div>'
        +'<label class="field">考场和座位（选填）<input class="input" name="location" maxlength="100" value="'+esc(row.location)+'"></label>'
        +'<label class="toggle"><input type="checkbox" name="alarm" checked>提前 30 分钟响铃</label></fieldset>').join('');
      editor(view,titleId,'核对考试','review',fields,'<button type="submit" class="primary">加入待办</button>');
    }
    function importer() {
      editor(view,titleId,'导入考试','exam-file','<label class="field">考试安排文件<input type="file" class="academic-file" name="file" accept="'+pickerTypes+'"></label>'
        +'<label class="field">或粘贴考试通知<textarea class="textarea" name="text" rows="4"></textarea></label>',
        '<button type="submit" class="primary">识别考试</button>');
    }
    async function loadExam(form,file,text='') {
      const document=file?await material(file,status=>showError(form,status)):{tables:[],text:''};
      if(!form.isConnected||!view.open)return;
      const records=readExams(document.tables,[text,document.text].filter(Boolean).join('\n'),clockDay());
      if(!records.length) throw new Error('没有识别出考试时间。可以换清晰文件或手动添加。');
      review(records);
    }
    async function receiveFile(file) {
      importer();
      const form=view.querySelector('form');
      try {await loadExam(form,file);}catch(error){if(form.isConnected)showError(form,error.message);}
    }
    panel.addEventListener('click',event=>{
      const button=event.target.closest('[data-exam-action]');
      if(!button)return;
      if(button.dataset.examAction==='portal') openPortal('exams');
      if(button.dataset.examAction==='import') importer();
      if(button.dataset.examAction==='add') review([{name:'',date:'',time:'',location:''}]);
      if(button.dataset.examAction==='edit') editTask(button.dataset.id);
    });
    view.addEventListener('click',event=>{if(event.target.closest('[data-school-close]'))close();});
    view.addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.target,button=form.querySelector('button[type=submit]');
      button.disabled=true;
      try {
        if(form.dataset.schoolForm==='exam-file') await loadExam(form,form.elements.file.files[0],form.elements.text.value);
        else {
          const exams=[...form.querySelectorAll('[data-exam-row]')].filter(row=>row.querySelector('[data-exam-include]').checked)
            .map(row=>{
              const field=name=>row.querySelector('[name='+name+']');
              const name=clean(field('name').value),time=field('date').value+'T'+field('time').value;
              if(!name||!validMoment(time))throw new Error('请为选中的考试补齐名称、日期和开考时间。');
              return {name,time,location:clean(field('location').value),alarmEnabled:field('alarm').checked};
            });
          if(!exams.length)throw new Error('请至少选择一场考试。');
          const quantity=saveRows(exams);
          if(!quantity)throw new Error('这些考试已在待办里，已有提醒已保留。');
          close();
          render();
          notify('已把 '+quantity+' 场考试加入待办');
        }
      } catch(error) {if(form.isConnected)showError(form,error.message);}
      finally {button.disabled=false;}
    });
    return {render,receiveFile,review,close};
  }

  function mountBackup({getState,restoreState,saveFile,notify}) {
    const titleId='local-backup-title';
    const view=localDialog(titleId);
    const close=()=>closeDialog(view);
    let pending=null;
    function open() {
      pending=null;
      editor(view,titleId,'本地备份与恢复','backup','<p class="ledger-confirm">备份包含分组、事项、课表、成绩、账本、自定义分类、校园自习、学习进度、快递、电费和洗衣收藏。请把备份保存在你自己可访问的位置。</p>'
        +'<div class="academic-actions"><button class="primary" type="button" data-backup-export>导出本机备份</button></div>'
        +'<label class="field">恢复以前的备份<input class="academic-file" type="file" name="backup" accept=".json,application/json"></label>','');
    }
    async function receiveFile(file) {
      const form=view.querySelector('form');
      try {
        if(file.size>8*1024*1024)throw new Error('备份文件过大。');
        const data=readBackup(await file.text());
        if(!view.open||form&&!form.isConnected)return;
        pending=data;
        const summary='分组 '+data.groups.length+' · 事项 '+data.tasks.length+' · 课程 '+data.schedule.courses.length+' · 成绩 '+data.grades.entries.length+' · 账单 '+data.ledger.length;
        editor(view,titleId,'确认恢复备份','restore','<p class="ledger-confirm">'+summary+'</p>'
          +'<p class="ledger-confirm">恢复会用备份替换手机里当前数据，并重新同步桌面挂件和闹铃。</p>'
          +'<button class="outline" type="button" data-backup-export>先导出本机备份</button>',
          '<button class="primary danger" type="submit">确认替换并恢复</button>');
      } catch(error) {if(form?.isConnected)showError(form,error.message);}
    }
    view.addEventListener('click',event=>{
      if(event.target.closest('[data-school-close]'))close();
      if(event.target.closest('[data-backup-export]')) {
        try {saveFile(createBackup(getState()));}
        catch(error) {showError(view.querySelector('form'),error.message);}
      }
    });
    view.addEventListener('change',event=>{
      if(event.target.name==='backup'&&event.target.files.length)receiveFile(event.target.files[0]);
    });
    view.addEventListener('submit',event=>{
      event.preventDefault();
      if(event.target.dataset.schoolForm!=='restore'||!pending)return;
      if(!restoreState(pending)) {showError(event.target,'恢复失败，手机里的原数据已保留。');return;}
      pending=null;
      close();
      notify('备份已恢复');
    });
    view.addEventListener('close',()=>{pending=null;});
    return {open,receiveFile,close};
  }

  function dueTasks(tasks,today){
    const end=new Date(Date.parse(today+'T00:00:00Z')+172800000).toISOString().slice(0,10)+'T23:59';
    const rank={high:0,normal:1,low:2};
    return tasks.filter(t=>!t.done&&t.time&&t.time<=end).sort((a,b)=>a.time.localeCompare(b.time)
      ||Number(b.type==='截止')-Number(a.type==='截止')||(rank[a.priority]??1)-(rank[b.priority]??1));
  }

  function reconcileCoursesByWeeks(oldRows,incoming,weeks,newId=()=>crypto.randomUUID()){
    const covered=new Set(weeks.filter(w=>Number.isInteger(w)&&w>=1&&w<=5200));
    function split(row,include){
      const parts=[];
      for(let w=row.fromWeek;w<=row.toWeek;w++){
        if(covered.has(w)!==include)continue;
        if(parts.at(-1)?.toWeek===w-1)parts.at(-1).toWeek=w;
        else parts.push({...row,id:parts.length?newId():row.id,fromWeek:w,toWeek:w});
      }
      return parts;
    }
    const retained=oldRows.flatMap(r=>split(r,false));
    const added=incoming.flatMap(r=>split(r,true));
    return [...retained,...new Map(added.map(r=>[courseIdentity(r),r])).values()];
  }
  const api={dueTasks,reconcileCoursesByWeeks,createBackup,readBackup,withoutCredentials,reconcileCourses,reconcileTasks,resemblesRevision,compareSchedules,taskIdentity,keyOfSlot,readExams,examEdit,readReceipt,readGradeText,material,validMoment,mountExams,mountBackup};
  if(typeof module==='object'&&module.exports) module.exports=api;
  else globalThis.InboxSchool=api;
})();
