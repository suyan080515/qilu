(function () {
  'use strict';
  const moduleFor=(file,global)=>typeof module==='object'&&module.exports?require('./'+file+'.js'):globalThis[global];
  const list=value=>Array.isArray(value)?value:[];
  const clean=(value,max=80)=>typeof value==='string'?value.trim().slice(0,max):'';
  const clock=value=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))
    &&new Date(value).toISOString().slice(0,10)===value;
  const dayOffset=(day,by)=>new Date(Date.parse(day)+by*86400000).toISOString().slice(0,10);
  const minutesValue=value=>Number.isInteger(value)&&value>=1&&value<=1440;
  const cycles={daily:'每天',weekdays:'工作日',weekly:'每周',once:'仅一次'};
  const platforms={taobao:'淘宝 / 菜鸟',jd:'京东',pdd:'拼多多'};
  const pages={query_tasks:'workspace',query_study:'study-progress',query_parcels:'parcels',query_electricity:'electricity',
    query_laundry:'ujing',query_rooms:'rooms',query_grades:'academic',query_exams:'exams',query_venues:'venues',query_ledger:'ledger'};
  const writes={course_clear:'清空课表',study_add_plan:'新建学习分类',study_add_task:'添加学习进度',study_toggle_task:'更新学习打卡',
    study_delete_task:'删除学习子任务',study_delete_plan:'删除学习分类',parcel_add:'新增取件码',parcel_pick:'更新快递状态',
    parcel_delete:'删除快递',wash_timer:'设置洗衣闹铃',venue_add:'登记场馆预约',electricity_record:'记录宿舍电费',
    ledger_add:'新增记账',ledger_update:'修改记账',ledger_delete:'删除记账'};
  const redaction=/\b(?:cookie|set-cookie|authorization)\s*[:：][^\n]+|\b(?:bearer\s+|(?:cookie\d*|[\w-]*token|password|passwd|jwt|pt_key|pt_pin|pin|unb|_m_h5_tk(?:_enc)?|api[ _-]?key)\s*[:：=]\s*)[^\s;，。]+|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|(?:\+?86[ -]?)?1[3-9]\d(?:[ -]?\d){8}|(?:手机号|密码)\s*[:：=]\s*[^\s，。]+|\bsk-[a-z0-9_-]{12,}/gi;
  const redact=(value,max=120)=>clean(value,Math.max(max,4000)).replace(redaction,'[已隐去]').slice(0,max);
  const publicId=value=>/^[\w-]{1,80}$/.test(value||'')&&redact(value,80)===value?value:'';
  const metric=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
  const small=(rows,max,project)=>list(rows).filter(row=>row!==null&&row!==undefined).slice(0,max).map(project);
  const reply=(text,page)=>({action:'reply',reply:text,page});
  const proposal=(action,args)=>({action,args});
  const matches=(rows,query)=>rows.filter(row=>row.title===query);

  function snapshot(state,today,live={}) {
    const study=moduleFor('study-progress','InboxStudy');
    const life=moduleFor('campus-life','InboxLife');
    const ledger=moduleFor('ledger','InboxLedger');
    const power=state.electricity||{};
    const usage=power.dailyUsage?life.usageStats(power.dailyUsage,today,14):null;
    const month=today.slice(0,7);
    const summary=ledger.summarize(list(state.ledger),month+'-01',month+'-31');
    const taskView=row=>({id:publicId(row.id),title:redact(row.title),time:redact(row.time,24),location:redact(row.location),
      group:redact(row.group),type:redact(row.type,8),completed:row.completed===true});
    return {
      studyPlans:small(state.studyPlans,30,row=>({id:publicId(row.id),title:redact(row.title),
        tasks:small(row.tasks,30,task=>({id:publicId(task.id),title:redact(task.title),cycle:cycles[task.cycle]||cycles.once,
          completed:study.done(task,today)}))})),
      parcels:small(list(state.parcels).filter(row=>!row.picked),50,row=>({id:publicId(row.id),station:redact(row.station),
        code:redact(row.code,25),platform:redact(row.platform,20)})),
      electricity:{balance:metric(power.balanceYuan),threshold:metric(power.threshold),
        total:metric(usage?.total),average:metric(usage?.average),
        remainingDays:life.remainingDays(metric(power.balanceYuan),usage?.average),updatedAt:redact(power.balanceUpdatedAt,24)},
      laundry:{floors:small(state.ujingFavorites,24,row=>({name:redact(row.name),free:metric(row.free)})),
        machines:small(state.ujingMachines,25,row=>redact(row.deviceName||row.deviceNo)),remainingMinutes:metric(live.remainingMinutes)},
      rooms:{favorites:small(state.rooms?.favorites,20,row=>redact(row)),campuses:small(live.campuses,20,row=>redact(row.name))},
      grades:{gpa:redact(state.grades?.gpa,12),count:list(state.grades?.entries).length,
        recent:small(state.grades?.entries,10,row=>({name:redact(row.name),score:redact(row.score,20),term:redact(row.term,40)}))},
      exams:small(list(state.tasks).filter(row=>row.sourceKind==='exam'&&row.time>=today),20,taskView),
      venues:small(list(state.tasks).filter(row=>row.sourceKind==='venue-reservation'&&row.time>=today),20,taskView),
      ledgerSummary:{income:metric(summary.income),expense:metric(summary.expense),balance:metric(summary.balance),
        categories:ledger.normalizeCategories(state.ledgerCategories),
        records:small(state.ledger,20,row=>({id:publicId(row.id),type:redact(row.type,10),date:redact(row.date,10),
          category:redact(row.category),amount:metric(row.amount)}))}
    };
  }

  function modelContext(input,today) {
    const studyPlans=small(input.studyPlans,30,row=>({id:publicId(row.id),title:redact(row.title),
      tasks:small(row.tasks,30,task=>({id:publicId(task.id),title:redact(task.title),cycle:redact(task.cycle,10),completed:task.completed===true}))}));
    const parcels=small(input.parcels,50,row=>({id:publicId(row.id),station:redact(row.station),platform:redact(row.platform,20),code:redact(row.code,25)}));
    const task=row=>({title:redact(row.title),time:redact(row.time,24),location:redact(row.location)});
    const numbers=(row,fields)=>Object.fromEntries(fields.map(key=>[key,metric(row?.[key])]));
    return {studyPlans,parcels,electricity:{...numbers(input.electricity,['balance','threshold','total','average','remainingDays']),
      updatedAt:redact(input.electricity?.updatedAt,24)},laundry:{floors:small(input.laundry?.floors,24,row=>({name:redact(row.name),free:metric(row.free)})),
      machines:small(input.laundry?.machines,25,row=>redact(row)),remainingMinutes:metric(input.laundry?.remainingMinutes)},
      rooms:{favorites:small(input.rooms?.favorites,20,row=>redact(row)),campuses:small(input.rooms?.campuses,20,row=>redact(row))},
      grades:{gpa:redact(input.grades?.gpa,12),count:metric(input.grades?.count),recent:small(input.grades?.recent,10,row=>({
        name:redact(row.name),score:redact(row.score,20),term:redact(row.term,40)}))},
      exams:small(input.exams,20,task),venues:small(input.venues,20,task),
      ledgerSummary:{...numbers(input.ledgerSummary,['income','expense','balance']),
        categories:Object.fromEntries(['income','expense'].map(type=>[type,small(input.ledgerSummary?.categories?.[type],30,row=>redact(row))])),
        records:small(input.ledgerSummary?.records,20,row=>({id:publicId(row.id),type:redact(row.type,10),
          date:date(row.date)?row.date:today,amount:metric(row.amount),category:redact(row.category)}))}};
  }

  function validate(action,input={},data={},today='') {
    if(!input||typeof input!=='object'||Array.isArray(input))return null;
    const field=(key,max)=>clean(input[key],max);
    const title=field('title'),plan=field('plan'),planId=publicId(input.planId),id=publicId(input.id);
    const storedPlan=list(data.studyPlans).find(row=>row.id===planId);
    const task=list(storedPlan?.tasks).find(row=>row.id===id);
    const parcel=list(data.parcels).find(row=>row.id===id);
    const record=list(data.ledger||data.ledgerSummary?.records).find(row=>row.id===id);
    const amount=metric(input.amount),usage=metric(input.usage);
    switch(action){
      case 'course_clear': {
        const count=list(data.schedule?.courses).length;
        return count?proposal(action,{count}):null;
      }
      case 'study_add_plan': return title?proposal(action,{title}):null;
      case 'study_add_task': {
        const cycle=input.cycle||'once',at=field('time',5);
        if(!title||!plan&&!storedPlan||planId&&!storedPlan||!Object.hasOwn(cycles,cycle)||at&&!clock(at))return null;
        return proposal(action,{title,plan:storedPlan?.title||plan,planId,cycle,time:at,alarm:Boolean(at)&&input.alarm===true});
      }
      case 'study_toggle_task': return task&&typeof input.done==='boolean'?proposal(action,{planId,id,title:task.title,done:input.done}):null;
      case 'study_delete_task': return task?proposal(action,{planId,id,title:task.title}):null;
      case 'study_delete_plan': return storedPlan?proposal(action,{planId,title:storedPlan.title,count:list(storedPlan.tasks).length}):null;
      case 'parcel_add': {
        const code=field('code',25).toUpperCase(),station=field('station'),platform=field('platform',20);
        if(!/^(?:[A-Z0-9]{1,5}(?:-[A-Z0-9]{1,8}){1,3}|(?=[A-Z0-9]*\d)[A-Z0-9]{6,8})$/.test(code))return null;
        return proposal(action,{code,station,platform:['淘宝','菜鸟','京东','拼多多','抖音'].includes(platform)?platform:'其他'});
      }
      case 'parcel_pick': return parcel&&typeof input.picked==='boolean'?proposal(action,{id,code:parcel.code,picked:input.picked}):null;
      case 'parcel_delete': return parcel?proposal(action,{id,code:parcel.code}):null;
      case 'wash_timer': return minutesValue(input.minutes)?proposal(action,{minutes:input.minutes}):null;
      case 'venue_add': {
        const name=field('name',60),dateValue=field('date',10),start=field('start',5),end=field('end',5);
        return name&&date(dateValue)&&dateValue>=today&&clock(start)&&clock(end)&&start<end
          ?proposal(action,{name,date:dateValue,start,end,alarm:true}):null;
      }
      case 'electricity_record': {
        const day=field('date',10)||today;
        const balance=amount!==null&&Math.abs(amount)<=1000000?amount:null;
        const units=usage!==null&&usage>=0&&usage<=1000000?usage:null;
        return date(day)&&day<=today&&(balance!==null||units!==null)?proposal(action,{date:day,amount:balance,usage:units}):null;
      }
      case 'ledger_delete': return record?proposal(action,{id,entry:record}):null;
      case 'ledger_update':
      case 'ledger_add': {
        if(action==='ledger_update'&&!record)return null;
        const ledger=moduleFor('ledger','InboxLedger');
        const entry={...record,...Object.fromEntries(['type','category','date','note'].filter(key=>typeof input[key]==='string').map(key=>[key,field(key,100)])),
          ...(amount!==null?{amount}:{} )};
        const custom=data.ledgerCategories||data.ledgerSummary?.categories;
        try {return proposal(action,{id,...ledger.validateEntry(entry,custom,record)});}catch{return null;}
      }
      case 'sync_parcels': return proposal(action,{});
      case 'open_identity': return Object.hasOwn(platforms,input.platform)?proposal(action,{platform:input.platform}):null;
      case 'open_portal': return ['courses','grades','exams','electricity','venues','portal','borrow-room'].includes(input.mode)
        ?proposal(action,{mode:input.mode,days:[7,14,30].includes(input.days)?input.days:30}):null;
      default:
        if(!Object.hasOwn(pages,action))return null;
        return proposal(action,{query:field('query',160)});
    }
  }

  function interpret(value,state,today) {
    const msg=clean(value,500).normalize('NFKC');
    const intro=msg.replace(/[\s\p{P}]+/gu,'');
    const question=intro.replace(/^(?:(?:夙烟|小助手|请问|请|可以|能不能|帮我))+/,'')
      .replace(/(?:呀|啊|嘛|呢|吗|吧|哈)+$/,'');
    const greeting=/^(?:你(?:好)+|您好|哈喽+|哈啰|嗨+|hello|hi|在吗|在嘛|在不在)$/i;
    const identity=/^(?:你是谁|你是(?:做什么|干什么)的|(?:你)?叫(?:做)?什么(?:名(?:字)?)?|自我介绍(?:一下)?|介绍(?:一下)?(?:你自己|自己|你))$/;
    const help=/^(?:(?:你)?(?:能|会|可以)(?:帮我|帮忙)?(?:做|干)?(?:点)?(?:什么|啥)|(?:你)?有(?:哪[些种]|什么|啥)功能|(?:这|你|夙烟)?怎么(?:用|使用)|使用帮助|帮助)$/;
    if(greeting.test(intro)||greeting.test(question)||identity.test(question)||help.test(question)){
      return reply('你好，我是栖麓的小助手夙烟。你可以问我「今天有什么课」「还有哪些待办」「学习进度怎么样」「有几个快递」「电费还剩多少」「现在有空教室吗」「附近的 U净机器怎么样」「我的成绩是多少」或「这个月花了多少」。新增、修改和删除记录前，我会请你确认。');
    }
    const make=(action,args)=>validate(action,args,state,today)||reply('还缺少有效的操作信息，请补充后再试。');
    if(/^(?:(?:请|帮我|请帮我|换学期[，, ]*)*)(?:清空(?:当前)?(?:课表|课程表|全部课程|所有课程)|把(?:课表|课程表)清(?:空|了)|删除(?:全部|所有)课程)[。！! ]*$/.test(msg))
      return validate('course_clear',{},state,today)||reply('当前课表已经是空的。');
    let m=msg.match(/(?:新建|添加|创建)(?:一个)?(?:学习分类|学习计划)[ ：「“]*(.+?)?[」”]?[。！]?$/);
    if(m)return make('study_add_plan',{title:m[1]});
    m=msg.match(/在[「“]?(.+?)[」”]?(?:里|中|分类)(?:加|添加|新建)(?:一个|一项)?\s*(每天|工作日|每周|仅一次)?\s*(\d{1,2}:\d{2})?\s*(.+?)[。！]?$/);
    if(m)return make('study_add_task',{plan:m[1],cycle:Object.keys(cycles).find(key=>cycles[key]===m[2]),time:m[3]?.padStart(5,'0'),title:m[4],alarm:Boolean(m[3])&&!/不提醒|不开闹铃/.test(msg)});
    m=msg.match(/(?:删除|移除)(?:学习分类|学习计划)\s*[「“]?(.+?)[」”]?[。！]?$/);
    if(m){const rows=matches(list(state.studyPlans),m[1]);return rows.length===1?make('study_delete_plan',{planId:rows[0].id}):reply('请提供唯一的学习分类名称。');}
    m=msg.match(/(?:把|给)\s*[「“]?(.+?)[」”]?(取消打卡|打卡|设为完成|删除)\s*[。！]?$/)
      ||msg.match(/^(取消打卡|打卡|删除学习任务)\s*[「“]?(.+?)[」”]?[。！]?$/)?.map((part,i,a)=>i===1?a[2]:i===2?a[1]:part);
    if(m){
      const found=list(state.studyPlans).flatMap(plan=>matches(list(plan.tasks),m[1]).map(task=>({plan,task})));
      if(found.length===1)return make(m[2].includes('删除')?'study_delete_task':'study_toggle_task',
        {planId:found[0].plan.id,id:found[0].task.id,done:m[2]!=='取消打卡'});
      if(found.length||/打卡/.test(m[2]))return reply('请提供唯一的学习子任务名称。');
    }
    if(/身份码|亮码|亮.{0,8}(?:淘宝|京东|拼多多|菜鸟)|打开.{0,8}取件码/.test(msg)){
      const platform=/京东/.test(msg)?'jd':/拼多多/.test(msg)?'pdd':/淘宝|菜鸟/.test(msg)?'taobao':'';
      return make('open_identity',{platform});
    }
    if(/同步|刷新|更新/.test(msg)&&/快递|包裹|取件/.test(msg))return proposal('sync_parcels',{});
    const code=msg.match(/(?<![A-Z0-9-])(?:\d{1,4}-\d{1,4}-\d{1,8}|[A-Z0-9]{6,8})(?![A-Z0-9-])/i)?.[0]?.toUpperCase();
    if(code&&/已取|待取|删除|移除/.test(msg)){
      const rows=list(state.parcels).filter(row=>row.code===code);
      if(rows.length!==1)return reply('请确认这件快递的取件码与驿站。');
      return make(/删除|移除/.test(msg)?'parcel_delete':'parcel_pick',{id:rows[0].id,picked:!(/待取/.test(msg))});
    }
    if(code&&/记|新增|添加/.test(msg)&&/快递|取件码/.test(msg))return make('parcel_add',
      {code,station:msg.match(/驿站\s*[:：]\s*([^，。]+)/)?.[1],platform:msg.match(/淘宝|菜鸟|京东|拼多多|抖音/)?.[0]});
    if(/快递|包裹|取件码/.test(msg))return proposal('query_parcels',{query:msg});
    m=msg.match(/(\d{1,4})\s*分钟后.*(?:洗衣|衣服)/);
    if(m)return make('wash_timer',{minutes:Number(m[1])});
    m=msg.match(/(?:登记|添加)(?:场馆预约[:：]?\s*)?\s*(.+?)\s*(今天|明天|\d{4}-\d{2}-\d{2})\s*(\d{1,2}:\d{2})\s*(?:到|至|[-–])\s*(\d{1,2}:\d{2})/);
    if(m)return make('venue_add',{name:m[1],date:m[2]==='今天'?today:m[2]==='明天'?dayOffset(today,1):m[2],start:m[3].padStart(5,'0'),end:m[4].padStart(5,'0')});
    if(/电费|用电|用量/.test(msg)){
      const days=Number(msg.match(/(?:近|最近)\s*(7|14|30)\s*天/)?.[1]||14);
      if(/同步|更新|刷新|打开/.test(msg))return make('open_portal',{mode:'electricity',days});
      if(/记录|记一下|记下/.test(msg)){
        const usage=msg.match(/(?:消费|用量|花费|用了|用了电|花了|用电)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*元/)
          ||msg.match(/(\d+(?:\.\d+)?)\s*(?:度|kwh)/i);
        const amount=msg.match(/(?:余额|剩余|还剩)\s*[:：]?\s*(-?\d+(?:\.\d+)?)\s*元/)
          ||(!usage&&msg.match(/(-?\d+(?:\.\d+)?)\s*元/));
        return make('electricity_record',{amount:amount?Number(amount[1]):null,usage:usage?Number(usage[1]):null,date:msg.match(/\d{4}-\d{2}-\d{2}/)?.[0]||(/昨天/.test(msg)?dayOffset(today,-1):today)});
      }
      return proposal('query_electricity',{query:String(days)});
    }
    if(/空教室|空闲教室|教室.*空|哪间教室/.test(msg))return proposal('query_rooms',{query:msg});
    if(/同步|更新|打开/.test(msg)&&/课表|教务|成绩|考试|场馆/.test(msg)){
      const mode=/课表/.test(msg)?'courses':/成绩/.test(msg)?'grades':/考试/.test(msg)?'exams':/场馆/.test(msg)?'venues':'portal';
      return make('open_portal',{mode});
    }
    if(/洗衣|U净/i.test(msg))return proposal('query_laundry',{query:msg});
    if(/学习进度|学习计划|学习分类|子任务|连续.*天/.test(msg))return proposal('query_study',{query:msg});
    if(/成绩|绩点|GPA/i.test(msg))return proposal('query_grades',{query:msg});
    if(/考试|考场/.test(msg)&&!/改|删|添加|新增/.test(msg))return proposal('query_exams',{query:msg});
    if(/场馆|预约/.test(msg)&&!/登记|添加|新增/.test(msg))return proposal('query_venues',{query:msg});
    if(/待办|事项|逾期/.test(msg)&&!/新增|加一|删|修改|改成|改为|改到/.test(msg))return proposal('query_tasks',{query:msg});
    if(/记账|收支|结余|花了多少/.test(msg)&&!/新增|删|修改|改成/.test(msg))return proposal('query_ledger',{query:msg});
    return null;
  }

  function lookup(action,args,state,today,currentTime) {
    const {query=''}=args;
    switch(action){
      case 'query_study': {
        const study=moduleFor('study-progress','InboxStudy');
        return list(state.studyPlans).map(plan=>{
          const done=plan.tasks.filter(task=>study.done(task,today)).length;
          const tasks=plan.tasks.filter(task=>!study.done(task,today)&&!(task.cycle==='weekdays'&&[0,6].includes(new Date(today).getUTCDay())));
          const streaks=plan.tasks.map(task=>[task,study.streak(task,today)]).filter(([,n])=>n);
          return plan.title+' · '+done+'/'+plan.tasks.length+'（'+Math.round(100*done/Math.max(1,plan.tasks.length))+'%）'
            +(tasks.length?'；待完成 '+tasks.map(task=>task.title).join('、'):'')
            +(streaks.length?'；'+streaks.map(([task,n])=>task.title+'连续 '+n+(task.cycle==='weekly'?' 周':' 天')).join('、'):'');
        }).join('\n')||'还没有学习分类。可以说「新建学习分类 期末复习」。';
      }
      case 'query_parcels': {
        const life=moduleFor('campus-life','InboxLife');
        return life.groupParcels(list(state.parcels)).map(group=>group.station+' · '+group.rows.map(row=>row.code+'（'+row.platform+'）').join('、')).join('\n')||'目前没有待取快递。';
      }
      case 'query_electricity': {
        const life=moduleFor('campus-life','InboxLife'),power=state.electricity||{};
        const days=Number(query.match(/7|14|30/)?.[0]||14),usage=life.usageStats(list(power.dailyUsage),today,days);
        const remaining=life.remainingDays(metric(power.balanceYuan),usage.average);
        return (metric(power.balanceYuan)!==null?'余额 '+power.balanceYuan.toFixed(2)+' 元'+(power.balanceYuan<power.threshold?'，低于 '+power.threshold+' 元提醒阈值':''):'暂无余额记录')
          +'。'+(usage.series.length?'近 '+days+' 天累计 '+usage.total.toFixed(2)+' 元，按 '+usage.series.length+' 天记录，日均电费 '+usage.average.toFixed(2)+' 元/天。':'暂无近期用量。')
          +(remaining===null?'':'估算可用 '+remaining+' 天。')+' 可以说「更新电费」。';
      }
      case 'query_grades':
        return (state.grades?.gpa?'GPA '+state.grades.gpa+' · ':'')+(state.grades?.entries?.length?
          state.grades.entries.length+' 门课程\n'+state.grades.entries.slice(-8).map(row=>row.name+' '+row.score).join('\n'):'暂无成绩记录。');
      case 'query_exams':
      case 'query_venues':
        return list(state.tasks).filter(task=>task.sourceKind===(action==='query_exams'?'exam':'venue-reservation')&&task.time>=today)
          .sort((a,b)=>a.time.localeCompare(b.time)).slice(0,12).map(task=>task.title+' · '+task.time.replace('T',' ')+(task.location?' · '+task.location:'')).join('\n')
          ||(action==='query_exams'?'近期没有已记录的考试。':'近期没有已登记的场馆预约。');
      case 'query_tasks': {
        const monday=dayOffset(today,-((new Date(today).getUTCDay()+6)%7)),sunday=dayOffset(monday,6);
        const group=list(state.groups).find(row=>query.includes(row.name));
        return list(state.tasks).filter(row=>!row.done&&(!group||row.groupId===group.id)
          &&(/逾期/.test(query)?row.time&&row.time<today+'T'+currentTime:/今天|今日/.test(query)?row.time?.startsWith(today):
            /本周|这周/.test(query)?row.time>=monday&&row.time.slice(0,10)<=sunday:true))
          .slice(0,20).map(row=>row.title+' · '+(row.time?.replace('T',' ')||'未定时间')+(row.location?' · '+row.location:'')).join('\n')||'没有符合条件的待办。';
      }
      case 'query_ledger': {
        const ledger=moduleFor('ledger','InboxLedger'),from=/今天|今日/.test(query)?today:today.slice(0,7)+'-01';
        const category=ledger.findCategory(query,'expense',state.ledgerCategories);
        const result=ledger.summarize(list(state.ledger).filter(row=>!category||row.category===category),from,today);
        return (category?category+' · ':'')+'收入 '+(result.income/100).toFixed(2)+' 元，支出 '+(result.expense/100).toFixed(2)+' 元，结余 '+(result.balance/100).toFixed(2)+' 元。';
      }
      default:return '';
    }
  }

  function change(action,args,state,today,newId) {
    const checked=validate(action,args,state,today);
    if(!checked||!Object.hasOwn(writes,action))throw Error('原记录已变化，或操作资料不完整。请重新提出请求。');
    args=checked.args;
    if(action==='course_clear')return {schedule:{...state.schedule,courses:[]}};
    if(action.startsWith('study_')){
      const study=moduleFor('study-progress','InboxStudy');
      const plans=study.normalize(state.studyPlans);
      let plan=plans.find(row=>row.id===args.planId)||plans.find(row=>row.title===args.plan);
      if(action==='study_add_plan'){
        if(plans.some(row=>row.title===args.title))throw Error('该分类已存在。');
        return {studyPlans:[...plans,{id:newId(),title:args.title,tasks:[]}]};
      }
      if(action==='study_delete_plan')return {studyPlans:study.replacePlan(plans,null,args.planId)};
      if(action==='study_add_task'){
        plan||={id:newId(),title:args.plan,tasks:[]};
        if(plan.tasks.some(row=>row.title===args.title))throw Error('该分类已有同名任务。');
        const task={id:newId(),title:args.title,cycle:args.cycle,createdOn:today,reminderTime:args.time,alarmEnabled:args.alarm};
        return {studyPlans:study.normalize(study.replacePlan(plans,{...plan,tasks:[...plan.tasks,task]}))};
      }
      const tasks=action==='study_delete_task'?plan.tasks.filter(row=>row.id!==args.id):plan.tasks.map(row=>
        row.id===args.id&&study.done(row,today)!==args.done?study.toggle(row,today):row);
      return {studyPlans:study.replacePlan(plans,{...plan,tasks})};
    }
    if(action.startsWith('parcel_')){
      const rows=list(state.parcels);
      if(action==='parcel_delete')return {parcels:rows.filter(row=>row.id!==args.id)};
      if(action==='parcel_pick')return {parcels:rows.map(row=>row.id===args.id?{...row,picked:args.picked,pickedAt:args.picked?(row.pickedAt||new Date().toISOString()):undefined}:row)};
      const life=moduleFor('campus-life','InboxLife');
      const parcels=life.mergeParcels(rows,[args],newId);
      if(parcels.length===rows.length)throw Error('该取件码已记录。');
      return {parcels};
    }
    if(action.startsWith('ledger_')){
      const ledger=list(state.ledger);
      if(action==='ledger_delete')return {ledger:ledger.filter(row=>row.id!==args.id)};
      const entry={...args,id:args.id||newId()};
      return {ledger:action==='ledger_add'?[...ledger,entry]:ledger.map(row=>row.id===args.id?entry:row)};
    }
    return null;
  }

  const supported=Object.keys({...writes,...pages,sync_parcels:true,open_identity:true,open_portal:true});
  const api={snapshot,modelContext,redact,publicId,validate,interpret,lookup,change,writes,pages,cycles,supported};
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.InboxAssistantSkills=api;
})();
