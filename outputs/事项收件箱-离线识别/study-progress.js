(function () {
  'use strict';
  const cycles={daily:'每天',weekdays:'工作日',weekly:'每周',once:'仅一次'};
  const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)
    &&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  const time=value=>typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  const shift=(day,by)=>new Date(Date.parse(day)+by*86400000).toISOString().slice(0,10);
  const weekday=day=>new Date(day).getUTCDay();
  const workday=day=>weekday(day)>0&&weekday(day)<6;
  const monday=day=>shift(day,-((weekday(day)+6)%7));
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  const clean=(value,max=80)=>typeof value==='string'?value.trim().slice(0,max):'';
  const idValue=value=>typeof value==='string'&&/^[\w-]{1,70}$/.test(value);
  const history=task=>[...new Set([...(Array.isArray(task.historyDates)?task.historyDates:[]),task.completedOn].filter(date))].sort().slice(-400);
  function normalize(plans) {
    if(!Array.isArray(plans))return [];
    const ids=new Set();
    function unique(row) {
      if(!idValue(row?.id)||!clean(row.title)||ids.has(row.id))return false;
      ids.add(row.id);
      return true;
    }
    return plans.filter(unique).map(row=>({id:row.id,title:clean(row.title),tasks:
      (Array.isArray(row.tasks)?row.tasks:[]).filter(unique).map(task=>{
        const dates=history(task);
        return {id:task.id,title:clean(task.title),cycle:Object.hasOwn(cycles,task.cycle)?task.cycle:'once',
          createdOn:date(task.createdOn)?task.createdOn:'',reminderOn:date(task.reminderOn)?task.reminderOn:'',completedOn:dates.at(-1)||'',historyDates:dates,
          reminderTime:time(task.reminderTime)?task.reminderTime:'',alarmEnabled:task.alarmEnabled===true};
      })}));
  }
  function inPeriod(task,value,day) {
    if(value>day)return false;
    if(task.cycle==='once')return true;
    if(task.cycle==='weekly')return value>=monday(day);
    return value===day;
  }
  const done=(task,day)=>history(task).some(value=>inPeriod(task,value,day));
  function toggle(task,day) {
    const dates=history(task);
    const next=done(task,day)?dates.filter(value=>!inPeriod(task,value,day)):[...dates,day].sort();
    return {...task,historyDates:next,completedOn:next.at(-1)||''};
  }
  function streak(task,day) {
    if(task.cycle==='once')return 0;
    const dates=new Set(history(task).filter(value=>value<=day).map(value=>task.cycle==='weekly'?monday(value):value));
    const previous=value=>{
      let target=shift(value,task.cycle==='weekly'?-7:-1);
      while(task.cycle==='weekdays'&&!workday(target))target=shift(target,-1);
      return target;
    };
    let cursor=task.cycle==='weekly'?monday(day):day,total=0;
    if(task.cycle==='weekdays'&&!workday(cursor))cursor=previous(cursor);
    else if(!dates.has(cursor))cursor=previous(cursor);
    while(dates.has(cursor)){total++;cursor=previous(cursor);}
    return total;
  }
  function replacePlan(plans,plan,id=plan?.id) {
    if(!plan)return plans.filter(row=>row.id!==id);
    return plans.some(row=>row.id===id)?plans.map(row=>row.id===id?plan:row):[...plans,plan];
  }
  function alarmRows(plans,day) {
    return plans.flatMap(plan=>plan.tasks.flatMap(task=>{
      if(!task.alarmEnabled||!time(task.reminderTime)||task.cycle==='once'&&done(task,day))return [];
      const created=task.createdOn||day;
      let first=task.cycle==='once'?(task.reminderOn||created):created;
      if(task.cycle==='weekly') {
        const week=monday(day);
        first=shift(week,(weekday(created)+6)%7);
        if(first<created)first=created;
        if(done(task,day)&&first<=shift(week,6))first=shift(first,7);
      } else if(task.cycle!=='once') {
        first=day<created?created:day;
        if(done(task,day)&&first===day)first=shift(first,1);
        while(task.cycle==='weekdays'&&!workday(first))first=shift(first,1);
      }
      return [{id:'study-'+task.id,title:task.title,time:first+'T'+task.reminderTime,alarmLeadMinutes:0,
        alarmEnabled:true,studyCycle:task.cycle,sourceKind:'study-reminder'}];
    }));
  }
  function mount({panel,getPlans,save,newId,clockDay,clockTime,notify,alarmAllowed}) {
    const dialog=document.createElement('dialog');
    dialog.className='campus-dialog';
    document.body.append(dialog);
    let initialDay='';
    function render() {
      const day=clockDay();
      initialDay=day;
      const cards=getPlans().map(plan=>{
        const completed=plan.tasks.filter(task=>done(task,day)).length;
        const percent=plan.tasks.length?Math.round(completed/plan.tasks.length*100):0;
        return '<article class="panel study-card" data-plan="'+esc(plan.id)+'"><div class="campus-heading"><div><h2>'+esc(plan.title)+'</h2><p class="campus-hint">'+completed+' / '+plan.tasks.length+' · '+percent+'%</p></div>'
          +'<button class="plain" data-study="edit-plan">编辑分类</button></div><div class="study-bar" role="progressbar" aria-label="'+esc(plan.title)+'" aria-valuenow="'+percent+'"><span style="width:'+percent+'%"></span></div>'
          +'<ul class="study-tasks">'+plan.tasks.map(task=>{
            const checked=done(task,day), count=streak(task,day);
            const rest=task.cycle==='weekdays'&&!workday(day);
            return '<li data-study-task="'+esc(task.id)+'" class="'+(checked?'checked':'')+'"><button type="button" class="study-check" data-study="toggle" aria-pressed="'+checked+'" aria-label="'+esc(task.title)+'" '+(rest?'disabled':'')+'>'+(checked?'✓':'')+'</button><div><strong>'+esc(task.title)+'</strong><p>'
              +cycles[task.cycle]+(rest?' · 休息日':'')+(task.alarmEnabled&&task.reminderTime?' · '+esc(task.reminderTime):'')+(count?' · 已连续 '+count+(task.cycle==='weekly'?' 周':' 天'):'')
              +'</p></div><button class="plain" data-study="edit-task">编辑</button></li>';
          }).join('')+'</ul><button class="outline" data-study="add-task">＋ 添加子任务</button></article>';
      }).join('');
      panel.innerHTML='<header class="study-heading"><h1>学习进度</h1><button class="primary" data-study="add-plan">新建分类</button></header>'
        +(cards||'<p class="panel study-empty">新建一个学习分类，添加想持续完成的小任务。</p>');
    }
    function commit(plans) {
      if(!save(normalize(plans))){notify('学习进度未保存，请检查本机存储。');return false;}
      render();
      return true;
    }
    function edit(plan,task,mode) {
      const taskMode=mode==='add-task'||mode==='edit-task';
      const original=taskMode?task:plan;
      const title=taskMode?'学习子任务':'学习分类';
      dialog.setAttribute('aria-labelledby','study-edit-title');
      dialog.innerHTML='<form class="editor"><header class="editor-header"><h2 id="study-edit-title">'+title+'</h2><button class="plain" type="button" data-edit="cancel">取消</button></header>'
        +'<label class="field">名称<input class="input" name="title" value="'+esc(original?.title)+'" maxlength="80" required></label>'
        +(taskMode?'<label class="field">周期<select class="input" name="cycle">'+Object.entries(cycles).map(([key,label])=>'<option value="'+key+'" '+((task?.cycle||'daily')===key?'selected':'')+'>'+label+'</option>').join('')
          +'</select></label><label class="field">提醒时间（北京时间）<input class="input" name="reminderTime" type="time" value="'+esc(task?.reminderTime)+'"></label>'
          +'<label class="toggle"><input name="alarmEnabled" type="checkbox" '+(task?.alarmEnabled?'checked':'')+'>开启精确闹铃</label>':'')
        +'<footer class="actions">'+(original?'<button class="plain" type="button" data-edit="delete">删除</button>':'')+'<button class="primary" type="submit">保存</button></footer></form>';
      const form=dialog.querySelector('form');
      form.elements.alarmEnabled?.addEventListener('change',()=>{form.elements.reminderTime.required=form.elements.alarmEnabled.checked;});
      if(task?.alarmEnabled)form.elements.reminderTime.required=true;
      form.onsubmit=event=>{
        event.preventDefault();
        const fields=Object.fromEntries(new FormData(form));
        const name=clean(fields.title);
        if(!name){notify('请输入名称。');return;}
        const item={...original,id:original?.id||newId(),title:name};
        const day=clockDay();
        const enabled=fields.alarmEnabled==='on';
        const keepOnce=task?.cycle==='once'&&task?.alarmEnabled&&task?.reminderTime===fields.reminderTime;
        const reminderOn=fields.cycle==='once'&&enabled
          ?(keepOnce&&task.reminderOn?task.reminderOn:fields.reminderTime>clockTime()?day:shift(day,1)):'';
        const next=taskMode?{...plan,tasks:replacePlan(plan.tasks,{...item,createdOn:task?.createdOn||day,cycle:fields.cycle,
          reminderOn,reminderTime:fields.reminderTime,alarmEnabled:enabled})}:{...item,tasks:plan?.tasks||[]};
        if(commit(replacePlan(getPlans(),next))) {
          dialog.close();
          if(enabled&&alarmAllowed&&!alarmAllowed())notify('请在「我的」开启精确闹铃。');
        }
      };
      form.onclick=event=>{
        const action=event.target.dataset.edit;
        if(action==='cancel')dialog.close();
        if(action==='delete'&&window.confirm(taskMode?'删除这个学习子任务？':'删除这个分类及其所有子任务？')){
          const next=taskMode?replacePlan(getPlans(),{...plan,tasks:replacePlan(plan.tasks,null,task.id)}):replacePlan(getPlans(),null,plan.id);
          if(commit(next))dialog.close();
        }
      };
      dialog.showModal();
    }
    panel.addEventListener('click',event=>{
      const control=event.target.closest('[data-study]');
      if(!control)return;
      const plan=getPlans().find(row=>row.id===control.closest('[data-plan]')?.dataset.plan);
      const task=plan?.tasks.find(row=>row.id===control.closest('[data-study-task]')?.dataset.studyTask);
      const action=control.dataset.study;
      if(action==='toggle'&&task) {
        const before=control.closest('[data-plan]').querySelector('.study-bar span').style.width;
        if(commit(replacePlan(getPlans(),{...plan,tasks:replacePlan(plan.tasks,toggle(task,clockDay()))}))){
          const card=[...panel.querySelectorAll('[data-plan]')].find(row=>row.dataset.plan===plan.id);
          const fill=card.querySelector('.study-bar span');
          fill.animate([{width:before},{width:fill.style.width}],{duration:280,easing:'ease-out'});
          [...card.querySelectorAll('[data-study-task]')].find(row=>row.dataset.studyTask===task.id)?.querySelector('button').focus({preventScroll:true});
        }
      } else edit(plan,task,action);
    });
    const checkDate=()=>{if(!panel.hidden&&initialDay!==clockDay())render();};
    document.addEventListener('visibilitychange',checkDate);
    window.setInterval(checkDate,30000);
    return {render,close:()=>{if(!dialog.open)return false;dialog.close();return true;}};
  }
  const api={normalize,done,toggle,streak,replacePlan,alarmRows,mount};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else globalThis.InboxStudy=api;
})();
