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
  const inferCycle=value=>/工作日/.test(value)?'weekdays':/每周/.test(value)?'weekly':/每天|每日/.test(value)?'daily':'';
  const taskKey=value=>value.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
  const ocrNoise=/^[«»‹›¢©®™¬¦§¨¯´¸\s]+|\s*[«»‹›¢©®™¬¦§¨¯´¸]+\s*$/g;
  const cleanOcrLine=value=>value.replace(ocrNoise,'')
    .replace(/(?:^|(?<=\s))U\s*(?:[l|](?=\s*(?:[（(:：]|Text\b))|I(?=\s*[（(]\s*(?:Text|Part|Section|Para)\b|\s*[:：]\s*Paras?\b))/g,'U1')
    .trim();
  function parseStudyText(rawText) {
    const lines=String(rawText??'').slice(0,64000).replace(/[\u200B-\u200D\u2060\uFEFF]/g,'')
      .split(/[\r\n↵⏎¶]+/).map(cleanOcrLine).filter(Boolean);
    const heading=(lines[0]||'').replace(/^(?:(?:\d+|[一二三四五六七八九十百]+)[.．、)]|[（(]\d+[）)])\s*/,'')
      .replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu,'').trim();
    const titled=/^.+\s*[：:]$/.test(heading)||lines.length>1&&/^.{0,28}(?:学习计划|背诵段落|任务清单|复习清单|学习任务|学习清单|打卡计划|复习计划)$/.test(heading);
    const planTitle=titled?clean(heading.replace(/\s*[：:]\s*$/,'')):'';
    if(titled)lines.shift();
    const tasks=[],seen=new Set(), common=inferCycle(planTitle);
    const separator=/(?<=\S)(?:[ \u3000]{2,}|\s*\t\s*|\s+(?=U\s*\d+\s*[（(:：]|Unit\s*\d+\b|Chapter\s*\d+\b|第[一二三四五六七八九十百\d]+(?:章|课|节|单元|篇)|\d+[.)、．]\s*\S|[①-⑳]))/i;
    for(const line of lines){
      for(const column of line.split(separator)){
        const title=clean(column.replace(/^\s*[-•·*▪]+\s*/,'').replace(ocrNoise,''));
        const key=taskKey(title);
        if(!title||seen.has(key))continue;
        seen.add(key);
        tasks.push({title,cycle:inferCycle(title)||common||'once'});
        if(tasks.length===60)break;
      }
      if(tasks.length===60)break;
    }
    return {planTitle,cycle:common||tasks.find(row=>row.cycle!=='once')?.cycle||'once',tasks};
  }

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
  function mount({panel,getPlans,save,newId,clockDay,clockTime,notify,alarmAllowed,cloudAvailable,extractStudy,readImage}) {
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
          }).join('')+'</ul><div class="study-actions"><button class="outline" data-study="add-task">＋ 添加子任务</button><button class="plain" data-study="scan-plan">识图添加</button></div></article>';
      }).join('');
      panel.innerHTML='<header class="study-heading"><h1>学习进度</h1><div class="study-actions"><button class="outline" data-study="scan-import">识图导入</button><button class="primary" data-study="add-plan">新建分类</button></div></header>'
        +(cards||'<p class="panel study-empty">新建一个学习分类，添加想持续完成的小任务。</p>');
    }
    function commit(plans) {
      if(!save(normalize(plans))){notify('学习进度未保存，请检查本机存储。');return false;}
      render();
      return true;
    }
    const periods=['once','daily','weekdays','weekly'];
    function importStudy(plan) {
      const online=Boolean(cloudAvailable?.());
      dialog.className='campus-dialog life-dialog study-import';
      dialog.setAttribute('aria-labelledby','study-import-title');
      dialog.innerHTML='<form data-study-import><header class="ledger-dialog-head"><h2 id="study-import-title">识图导入</h2>'
        +'<button type="button" class="plain" data-dismiss>关闭</button></header>'
        +'<label class="upload-slot"><strong>拍照 / 选择学习任务截图</strong><span data-file-name>支持双栏背诵任务、章节和清单</span>'
        +'<input type="file" name="image" accept="image/*"></label>'
        +'<label class="field">粘贴或补充任务文字<textarea class="input" name="text" rows="4" maxlength="64000" placeholder="每行一项，也可粘贴多栏文字"></textarea></label>'
        +(online?'<label class="study-cloud"><input name="cloud" type="checkbox" checked><span>已启用夙烟联网识图</span></label>'
          +'<p class="life-sub" data-cloud-hint>点击识别将发送这张图片，请先遮挡隐私。取消勾选可仅在本机识别。</p>'
          :'<p class="life-sub">本机离线识别，图片和文字留在本机。</p>')
        +'<p class="scan-progress" role="status"></p><p class="field-error" role="alert"></p>'
        +'<footer class="actions"><button class="primary" type="submit">识别并核对</button></footer></form>';
      const form=dialog.querySelector('form'), fields=form.elements;
      const active=()=>form.isConnected&&dialog.open;
      const progress=message=>{if(active())form.querySelector('[role=status]').textContent=message;};
      form.querySelector('[data-dismiss]').onclick=()=>dialog.close();
      fields.image.onchange=()=>{form.querySelector('[data-file-name]').textContent=fields.image.files[0]?.name||'请选择图片';};
      if(online)fields.cloud.onchange=()=>{
        fields.cloud.nextElementSibling.textContent=fields.cloud.checked?'已启用夙烟联网识图':'仅本机离线识别';
        form.querySelector('[data-cloud-hint]').hidden=!fields.cloud.checked;
      };
      form.onsubmit=async event=>{
        event.preventDefault();
        const submit=form.querySelector('[type=submit]'), error=form.querySelector('[role=alert]');
        if(submit.disabled)return;
        const file=fields.image.files[0], pasted=parseStudyText(fields.text.value);
        error.textContent='';
        submit.disabled=true;
        try {
          let result, fallback=false;
          if(file){
            if(file.size>25*1024*1024)throw Error('请选择 25 MB 以内的图片。');
            if(fields.cloud?.checked&&cloudAvailable?.()){
              progress('夙烟正在识别图片…');
              try {result=await extractStudy(file);}catch {fallback=true;}
              if(!active())return;
              if(!result?.tasks?.length)fallback=true;
            }
            if(!result?.tasks?.length){
              progress(fallback?'联网识别失败，正在本机识别…':'正在本机识别…');
              result=parseStudyText(await readImage(file,progress));
              if(!active())return;
            }
          }
          const tasks=[], seen=new Set();
          for(const item of [...(result?.tasks||[]),...pasted.tasks]){
            const key=taskKey(item.title);
            if(key&&!seen.has(key)){tasks.push(item);seen.add(key);}
            if(tasks.length===60)break;
          }
          if(!tasks.length)throw Error('未识别到学习任务，请换一张图片或粘贴文字。');
          const title=result?.planTitle||pasted.planTitle||'学习清单';
          reviewImport(plan,title,tasks,result?.cycle||tasks[0].cycle,fallback);
        } catch(failure){
          progress('');
          error.textContent=failure.message||'识别失败，请换一张清晰图片或粘贴文字。';
        } finally {submit.disabled=false;}
      };
      if(!dialog.open)dialog.showModal();
      dialog.scrollTop=0;
    }

    function reviewImport(plan,title,tasks,cycle,fallback) {
      const plans=getPlans();
      const same=plans.find(item=>taskKey(item.title)===taskKey(title));
      const initial=plan||same;
      const segment=(key,label,group,pressed)=>'<button type="button" data-'+group+'="'+key+'" aria-pressed="'+pressed+'">'+label+'</button>';
      const row=task=>'<li><input type="checkbox" checked aria-label="导入此项">'
        +'<input class="input" maxlength="80" aria-label="任务名称" value="'+esc(task.title)+'">'
        +'<select class="input" aria-label="单项周期">'+periods.map(key=>'<option value="'+key+'" '+(task.cycle===key?'selected':'')+'>'+cycles[key]+'</option>').join('')+'</select>'
        +'<button type="button" class="plain" aria-label="删除任务" data-remove>×</button></li>';
      dialog.innerHTML='<form data-study-review><header class="ledger-dialog-head"><h2 id="study-import-title">核对学习任务</h2>'
        +'<button type="button" class="plain" data-dismiss>关闭</button></header>'
        +(fallback?'<p class="life-sub">联网识别未成功，已改用本机识别。</p>':'')
        +'<h3>归入分类</h3><div class="ledger-segments">'+segment('new','新建分类','destination',!initial)
        +(plans.length?segment('existing','已有分类','destination',!!initial):'')+'</div>'
        +'<input name="planName" aria-label="新分类名称" class="input" value="'+esc(title)+'" maxlength="80" placeholder="输入分类名">'
        +'<select name="planId" class="input" aria-label="已有分类">'+plans.map(item=>'<option value="'+esc(item.id)+'" '+(item===initial?'selected':'')+'>'+esc(item.title)+'</option>').join('')+'</select>'
        +'<h3>统一周期</h3><div class="ledger-segments study-periods">'+periods.map(key=>segment(key,cycles[key],'period',cycle===key)).join('')+'</div>'
        +'<ul class="study-review-rows">'+tasks.map(row).join('')+'</ul><button class="plain" data-add-row type="button">＋ 新增一行</button>'
        +'<p class="field-error" role="alert"></p><footer class="actions"><button type="button" class="outline" data-again>重新选图</button>'
        +'<button class="primary" type="submit"></button></footer></form>';
      const form=dialog.querySelector('form'), list=form.querySelector('ul'), fields=form.elements;
      const error=form.querySelector('[role=alert]'),submit=form.querySelector('[type=submit]');
      function destination(existing) {
        fields.planName.hidden=existing;
        fields.planId.hidden=!existing;
        form.querySelectorAll('[data-destination]').forEach(button=>button.setAttribute('aria-pressed',(button.dataset.destination==='existing')===existing));
      }
      function selected() {
        const target=fields.planId.hidden?null:getPlans().find(item=>item.id===fields.planId.value);
        const seen=new Set((target?.tasks||[]).map(item=>taskKey(item.title))),items=[];
        for(const line of list.children){
          if(!line.querySelector('[type=checkbox]').checked)continue;
          const title=clean(line.querySelector('input.input').value),key=taskKey(title);
          if(!key||seen.has(key))continue;
          seen.add(key);
          items.push({title,cycle:line.querySelector('select').value});
        }
        return {target,items};
      }
      function update(){
        const {items,target}=selected();
        const count=items.length;
        submit.textContent='确认导入 '+count+' 项';
        submit.disabled=!count;
        error.textContent=count?'':target&&list.querySelector('input:checked')?'此分类没有可新增的任务，空白和重复项已跳过。':'请勾选至少一项并填写任务名称。';
        form.querySelector('[data-add-row]').disabled=list.children.length>=60;
        const values=new Set([...list.querySelectorAll('select')].map(select=>select.value));
        if(values.size===1)cycle=values.values().next().value;
        const mixed=values.size>1;
        form.querySelectorAll('[data-period]').forEach(button=>button.setAttribute('aria-pressed',!mixed&&button.dataset.period===cycle));
      }
      destination(!!initial);
      form.oninput=update;
      form.onclick=event=>{
        const button=event.target.closest('button[type=button]');
        if(!button)return;
        const data=button.dataset;
        if('dismiss' in data)return dialog.close();
        if('again' in data)return importStudy(plan);
        if(data.destination)destination(data.destination==='existing');
        if(data.period){
          cycle=data.period;
          list.querySelectorAll('select').forEach(select=>{select.value=cycle;});
        }
        if('remove' in data)button.closest('li').remove();
        if('addRow' in data&&list.children.length<60){
          list.insertAdjacentHTML('beforeend',row({title:'',cycle}));
          list.lastElementChild.querySelector('input.input').focus();
        }
        update();
      };
      form.onsubmit=event=>{
        event.preventDefault();
        const {target,items}=selected(),title=clean(fields.planName.value);
        if(!items.length)return update();
        if(!target&&(!fields.planId.hidden||!title)){error.textContent='请选择已有分类或填写新分类名。';return;}
        if(!target&&getPlans().some(item=>taskKey(item.title)===taskKey(title))){
          error.textContent='已存在同名分类，请选择已有分类后合并。';return;
        }
        const next=target||{id:newId(),title,tasks:[]};
        const added=items.map(item=>({...item,id:newId(),createdOn:clockDay()}));
        if(commit(replacePlan(getPlans(),{...next,tasks:[...next.tasks,...added]}))){
          dialog.close();
          notify('已导入 '+added.length+' 项学习任务');
        }else error.textContent='保存失败，请检查本机可用空间。';
      };
      update();
      dialog.scrollTop=0;
    }

    function edit(plan,task,mode) {
      dialog.className='campus-dialog';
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
      if(action==='scan-import'||action==='scan-plan')return importStudy(plan);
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
  const api={parseStudyText,normalize,done,toggle,streak,replacePlan,alarmRows,mount};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else globalThis.InboxStudy=api;
})();
