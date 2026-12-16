(function () {
  'use strict';

  const types={expense:'支出',income:'收入'};
  const categories={
    expense:['餐饮','网购','交通','学习','数码','日用品','娱乐','医疗','居住','其他支出'],
    income:['生活费','工资','退款','红包','其他收入']
  };
  const categoryRules={
    expense:[
      ['网购',/网购|淘宝|天猫|京东|拼多多|闲鱼|网店/],
      ['餐饮',/餐饮|吃饭|吃了多少|午饭|晚饭|早饭|早餐|午餐|晚餐|奶茶|咖啡|外卖|食堂|水果|饮料|夜宵|零食/],
      ['交通',/交通|公交|地铁|车票|打车|滴滴|机票|停车|骑车/],
      ['学习',/学习|文具|教材|书籍|打印|培训|网课/],
      ['数码',/数码|电脑|手机|耳机|硬盘|充电器|键盘/],
      ['日用品',/日用品|洗衣液|纸巾|洗发|洗衣|牙膏/],
      ['娱乐',/娱乐|电影|游戏|演出|门票|唱歌|会员/],
      ['医疗',/医疗|买药|看病|挂号|体检|医院/],
      ['居住',/居住|房租|水费|电费|住宿|物业/]
    ],
    income:[['生活费',/生活费/],['工资',/工资|薪水|薪资|兼职|实习/],['退款',/退款|退费|返现/],['红包',/红包|压岁钱/]]
  };
  const defaultCategory=type=>categories[type][categories[type].length-1];
  const tidy=value=>String(value??'').normalize('NFKC').trim();
  const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const pad=value=>String(value).padStart(2,'0');
  const dayMs=86400000;
  const iso=ms=>new Date(ms).toISOString().slice(0,10);
  const maxAmount=9999999999;
  const money=amount=>(amount<0?'−':'')+'¥'+(Math.abs(amount)/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});

  function dayMillis(value) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const ms=Date.parse(value+'T00:00:00Z');
    return Number.isFinite(ms)&&iso(ms)===value?ms:NaN;
  }

  function parseAmount(value) {
    const match=tidy(value).match(/^(\d{1,8})(?:\.(\d{1,2}))?$/);
    if(!match) return 0;
    const cents=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
    return cents<=maxAmount?cents:0;
  }

  const validName=value=>[...value].length>=1&&[...value].length<=12&&!/[\p{C}\r\n]/u.test(value);
  function normalizeCategories(data) {
    return Object.fromEntries(Object.keys(types).map(type=>[type,[...new Set(
      (Array.isArray(data?.[type])?data[type]:[]).filter(value=>typeof value==='string')
        .map(tidy).filter(value=>validName(value)&&!categories[type].includes(value))
    )].slice(0,200)]));
  }
  const categoryNames=(type,custom)=>[...categories[type],...normalizeCategories(custom)[type]];
  function changeCategory(data,type,value,remove=false) {
    if(!Object.hasOwn(types,type)) throw new Error('请选择收支类型。');
    const result=normalizeCategories(data), name=tidy(value);
    if(!validName(name)) throw new Error('请输入 1–12 字的分类名。');
    if(remove) result[type]=result[type].filter(item=>item!==name);
    else {
      if(categoryNames(type,result).some(item=>item.toLowerCase()===name.toLowerCase())) throw new Error('已有这个分类。');
      if(result[type].length>=200) throw new Error('自定义分类已达上限。');
      result[type].push(name);
    }
    return result;
  }
  function validateEntry(input,custom,previous) {
    const {type,category,date}=input;
    if(type!=='expense'&&type!=='income') throw new Error('请选择支出或收入。');
    if(!categoryNames(type,custom).includes(category)&&!(previous?.type===type&&previous.category===category)) throw new Error('请选择分类。');
    if(!Number.isFinite(dayMillis(date))) throw new Error('请选择有效的日期。');
    const amount=typeof input.amount==='number'?input.amount:parseAmount(input.amount);
    if(!Number.isSafeInteger(amount)||amount<=0||amount>maxAmount) throw new Error('请输入大于零的金额，最多两位小数。');
    return {type,category,date,amount,note:tidy(input.note).slice(0,100)};
  }

  function monthRange(month) {
    const [year,number]=month.split('-').map(Number);
    const last=new Date(Date.UTC(year,number,0)).getUTCDate();
    return {from:month+'-01',to:month+'-'+pad(last),label:year+'年'+number+'月'};
  }

  function summarize(records,from,to) {
    let income=0,expense=0;
    const sums=new Map();
    for(const row of records) {
      if(row.date<from||row.date>to) continue;
      if(row.type==='income') income+=row.amount;
      else {
        expense+=row.amount;
        sums.set(row.category,(sums.get(row.category)||0)+row.amount);
      }
    }
    return {income,expense,balance:income-expense,categories:[...sums.entries()].sort((a,b)=>b[1]-a[1])};
  }

  const findCategory=(value,type,custom)=>normalizeCategories(custom)[type].sort((a,b)=>b.length-a.length).find(name=>value.includes(name)) || categoryRules[type].find(([,pattern])=>pattern.test(value))?.[0]
    ||categories[type].find(category=>value.includes(category));

  function period(value,today) {
    const month=value.match(/(?:(\d{4})年)?([1-9]|1[0-2])月(?!\d|[日号])/);
    const day=value.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)|(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]/);
    const now=dayMillis(today);
    if(day) {
      const date=day[1]?[day[1],day[2],day[3]].join('-'):[day[4]||today.slice(0,4),pad(day[5]),pad(day[6])].join('-');
      return {from:date,to:date,label:date,token:day[0]};
    }
    const relative=value.match(/今天|今日|昨天|前天|明天/);
    if(relative) {
      const shifts={昨天:-1,前天:-2,明天:1};
      const date=iso(now+(shifts[relative[0]]||0)*dayMs);
      return {from:date,to:date,label:relative[0],token:relative[0]};
    }
    const week=value.match(/本周|这周|上周/);
    if(week) {
      const monday=now-((new Date(now).getUTCDay()+6)%7+(week[0]==='上周'?7:0))*dayMs;
      return {from:iso(monday),to:iso(monday+6*dayMs),label:week[0],token:week[0]};
    }
    const namedMonth=value.match(/这个月|这月|本月|上个月|上月/);
    if(namedMonth) {
      const [year,number]=today.split('-').map(Number);
      const previous=/^上/.test(namedMonth[0]);
      const selected=iso(Date.UTC(year,number-(previous?2:1),1)).slice(0,7);
      return {...monthRange(selected),token:namedMonth[0]};
    }
    if(month) return {...monthRange((month[1]||today.slice(0,4))+'-'+pad(month[2])),token:month[0]};
    return null;
  }

  function amountMention(value) {
    return value.match(/(?:¥|￥)\s*(\d+(?:\.\d+)?)/)
      ||value.match(/(?<![\d.-])(\d+(?:\.\d+)?)\s*(?:元|块钱|块|RMB|CNY)/i)
      ||value.match(/(?:花了?|付了?|支出|收入|收到|改成|改为|改到)\s*(\d+(?:\.\d+)?)/)
      ||value.match(/(?<![\d.-])(\d+(?:\.\d+)?)\s*$/);
  }

  function removePeriod(value,range) {
    return range?value.replace(range.token,''):value;
  }

  function summarizeReply(records,range,type,category) {
    const selected=records.filter(row=>(!type||row.type===type)&&(!category||row.category===category)
      &&row.date>=range.from&&row.date<=range.to);
    if(!selected.length) return range.label+'没有'+(category||types[type]||'记账')+'记录。';
    const {income,expense,balance}=summarize(selected,range.from,range.to);
    const heading=type?range.label+(category?' '+category:'')+types[type]+' '+money(type==='income'?income:expense)+'（'+selected.length+' 笔）'
      :range.label+' · 收入 '+money(income)+'，支出 '+money(expense)+'，结余 '+money(balance);
    const recent=[...selected].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6);
    return [heading,...recent.map(row=>row.date.slice(5)+' '+(row.note||row.category)+' · '+(row.type==='income'?'+':'−')+money(row.amount)),
      ...(selected.length>recent.length?['完整明细可在「记账」中查看。']:[])].join('\n');
  }

  function changeRequest(message,records,today,isDelete,custom) {
    const kind=isDelete?'delete':'edit';
    const edit=message.match(/(?:(分类|金额|备注|日期)\s*)?(?:改成|改为|改到|调成|调为|设为|改到)\s*(.+)$/);
    let target=edit?message.slice(0,edit.index):message;
    const range=period(target,today);
    target=removePeriod(target,range).replace(/(?:请|帮我|把|删掉|删除|取消|修改|更改|改一下|这|那|的|一笔|笔|条|账单|记账|账目|记录|最近|刚才|收支|金额|分类|备注|日期)/g,'')
      .replace(/^[，、:：\s]+|[，、:：\s]+$/g,'');
    const matchAmount=target.match(/(\d+(?:\.\d+)?)\s*(?:元|块钱|块)/);
    if(matchAmount) target=target.replace(matchAmount[0],'').trim();
    const matching=records.filter(row=>(!range||row.date>=range.from&&row.date<=range.to)
      &&(!matchAmount||row.amount===parseAmount(matchAmount[1]))
      &&(!target||row.note.includes(target)||row.category===target));
    if(!matching.length) return {reply:'没找到对应的账。你可以再说一下日期、备注或金额。'};
    const patch={};
    if(!isDelete&&edit) {
      const [,field,value]=edit;
      const intendedDate=period(value,today);
      if(field==='备注') patch.note=tidy(value).slice(0,100);
      else if(field==='日期'||(!field&&intendedDate&&intendedDate.from===intendedDate.to)) {
        const date=intendedDate?.from;
        if(date&&Number.isFinite(dayMillis(date))) patch.date=date;
      } else if(field==='分类'||categoryNames('expense',custom).includes(value)||categoryNames('income',custom).includes(value)) {
        if([...categoryNames('expense',custom),...categoryNames('income',custom)].includes(value)) patch.category=value;
      } else {
        const amount=parseAmount(amountMention(value)?.[1]);
        if(amount) patch.amount=amount;
      }
      if(!Object.keys(patch).length) return {reply:'你想改哪一项？例如「把午饭那笔金额改成25元」或「把耳机那笔分类改为数码」。'};
    }
    const ids=matching.map(row=>row.id);
    return {reply:ids.length===1?(isDelete?'请核对要删除的这笔账。':'请核对这笔账的修改。'):'找到了多笔符合的账，请选出一笔。',change:isDelete?{kind,ids}:{kind,ids,patch}};
  }

  function interpret(value,records,today,custom) {
    const message=tidy(value).replace(/[，。！？!?]+$/g,'').trim();
    if(!message) return null;
    const ledgerWords=/记账|账单|账目|收支|一笔|那笔|这笔|入账|消费明细|开销/;
    const spending=/花了?|花费|消费|支出|付了|支付|多少钱|多少|开销/;
    const income=/收入|收到了?|到账|赚了|工资|退款|生活费|红包/;
    const expenseCategory=findCategory(message,'expense',custom);
    const incomeCategory=findCategory(message,'income',custom);
    const type=income.test(message)&&!/付了|花了|支出|消费/.test(message)?'income':'expense';
    const query=/查询|查[看查一下下]?|统计|看看|多少|几笔|总计|总共|明细|开销/.test(message)
      ||/^(?:(?:我的|今天|昨天|本周|上周|本月|上月|这个月|上个月)\s*)*(?:账单|账目|收支|消费记录)$/.test(message);
    const modifying=/删除|删掉|删了|取消|修改|更改|改一下|改成|改为|改到|调成|调为|设为/.test(message);
    if(modifying&&(ledgerWords.test(message)||/元|块钱/.test(message)&&(expenseCategory||incomeCategory))) {
      return changeRequest(message,records,today,/删|取消/.test(message),custom);
    }
    if(query&&(ledgerWords.test(message)||spending.test(message)&&(expenseCategory||/花|开销|支出/.test(message))||income.test(message))) {
      const range=period(message,today)||monthRange(today.slice(0,7));
      const category=type==='income'?incomeCategory:expenseCategory;
      const selectedType=category||spending.test(message)||income.test(message)?type:'';
      const compared=categoryNames(type,custom).filter(name=>message.includes(name));
      if(compared.length>1&&/各|分别|对比|和|及/.test(message)) {
        const byCategory=(name)=>records.filter(row=>row.type===type&&row.category===name&&row.date>=range.from&&row.date<=range.to)
          .reduce((sum,row)=>sum+row.amount,0);
        const lines=compared.map(name=>[name,byCategory(name)]).sort((a,b)=>b[1]-a[1]).map(([name,value])=>name+' · '+money(value));
        return {reply:[range.label+types[type],...lines].join('\n')};
      }
      return {reply:summarizeReply(records,range,selectedType,category)};
    }

    const explicit=/记一笔|记账|入账|记下/.test(message);
    if(!explicit&&!/(?:花了|付了|支付了|收到|到账|退款|收入|支出)/.test(message)
      &&!((expenseCategory||incomeCategory)&&/\d\s*(?:元|块钱|块)/.test(message))) {
      return ledgerWords.test(message)?{reply:'可以说「午饭花了28元」「本月网购花了多少」或「删除昨天奶茶那笔」。'}:null;
    }
    if(!explicit&&/提醒|待办|截止|DDL|要付|还需|先交|需要/i.test(message)) return null;
    const range=period(message,today);
    const detail=removePeriod(message,range);
    const found=amountMention(detail);
    const amount=parseAmount(found?.[1]);
    if(!amount) return {reply:'请告诉我金额，例如「午饭花了28.5元」。'};
    if(range&&range.from!==range.to) return {reply:'要把这笔账记在哪一天？'};
    const date=range?.from||today;
    if(!Number.isFinite(dayMillis(date))) return {reply:'请确认记账日期。'};
    const note=detail.replace(found[0],' ').replace(/^(?:\s|请|帮我|记一笔|记账|记下|记|一笔|收入|支出|收到|入账|支付了?|买了)+/,'')
      .replace(/(?:花了|花费|花|支付了|付了|收入|到账)\s*$/,'').replace(/^[\s,:，：]+|[\s,:，：]+$/g,'').trim();
    const category=findCategory(message,type,custom)||defaultCategory(type);
    const entry=validateEntry({type,category,date,amount,note:note||category},custom);
    return {reply:'我整理好了一笔'+types[type]+'，请核对后保存。',change:{kind:'add',entry}};
  }

  const entryDescription=row=>row.date+' · '+row.category+' · '+(row.type==='income'?'+':'−')+money(row.amount);

  function mount({panel,getData,saveData,clockDay,notify,newId,launchPayment,getCategories=()=>({}),saveCategories=()=>false}) {
    let selectedMonth=null;
    let selectedCategory='';
    let importPreview=null;
    const dialog=document.createElement('dialog');
    dialog.className='ledger-dialog';
    dialog.setAttribute('aria-labelledby','ledger-dialog-title');
    document.body.append(dialog);

    const month=()=>selectedMonth||clockDay().slice(0,7);
    const button=(action,label,style='plain',extra='')=>'<button type="button" class="'+style+'" data-ledger-action="'+action+'" '+extra+'>'+label+'</button>';

    function render() {
      const range=monthRange(month());
      const records=getData().filter(row=>row.date>=range.from&&row.date<=range.to);
      const totals=summarize(records,range.from,range.to);
      if(selectedCategory&&!totals.categories.some(([name])=>name===selectedCategory)) selectedCategory='';
      const visible=records.filter(row=>!selectedCategory||row.type==='expense'&&row.category===selectedCategory)
        .reverse().sort((a,b)=>b.date.localeCompare(a.date));
      const metric=(title,amount,kind='')=>'<div><dt>'+title+'</dt><dd class="'+kind+'">'+money(amount)+'</dd></div>';
      const categoriesMarkup=totals.categories.length?'<ol class="ledger-categories">'+totals.categories.map(([name,amount])=>{
        const fill=100*amount/totals.expense;
        return '<li><button type="button" data-ledger-action="filter" data-category="'+safe(name)+'" aria-pressed="'+(name===selectedCategory)+'">'
          +'<span>'+safe(name)+'</span><strong>'+money(amount)+'</strong>'
          +'<span class="ledger-track" aria-hidden="true"><span style="width:'+fill+'%"></span></span></button></li>';
      }).join('')+'</ol>':'<p class="ledger-empty">这个月还没有支出。</p>';
      const entriesMarkup=visible.length?'<ul class="ledger-entries">'+visible.map(row=>{
        const note=row.note||row.category;
        return '<li><button type="button" data-ledger-action="edit" data-entry="'+safe(row.id)+'" aria-label="'+safe('编辑 '+note)+'">'
          +'<span><strong>'+safe(note)+'</strong><small>'+safe([row.date.slice(5),row.category,globalThis.InboxPayment?.labels[row.origin]].filter(Boolean).join(' · '))+'</small></span>'
          +'<strong class="'+(row.type==='income'?'ledger-income':'')+'">'+(row.type==='income'?'+':'−')+money(row.amount)+'</strong></button></li>';
      }).join('')+'</ul>':'<p class="ledger-empty">还没有账单，可以点「记一笔」，也可以直接告诉夙烟。</p>';
      const nav='<div class="ledger-month">'+button('previous','‹','text-button','aria-label="上个月"')
        +'<input type="month" class="input" aria-label="选择月份" data-ledger-month value="'+safe(month())+'">'
        +button('next','›','text-button','aria-label="下个月"')+'</div>';
      panel.innerHTML='<header class="ledger-heading"><h1>记账</h1><div class="ledger-header-actions">'
        +button('bank-import','导入账单','outline')+button('add','记一笔','primary')+'</div></header>'
        +'<section class="panel ledger-summary" aria-label="'+safe(range.label+'收支总览')+'">'+nav
        +'<dl class="ledger-totals">'+metric('收入',totals.income,'ledger-income')+metric('支出',totals.expense)+metric('结余',totals.balance)+'</dl></section>'
        +'<section class="panel ledger-section"><h2>分类支出</h2>'+categoriesMarkup+'</section>'
        +'<section class="panel ledger-section"><div class="ledger-detail-heading"><h2>'+safe(selectedCategory||'账单明细')+'</h2>'
        +(selectedCategory?button('clear','查看全部','text-button'):'')+'</div>'+entriesMarkup+'</section>';
    }

    function closeDialog() {
      if(!dialog.open) return false;
      importPreview=null;
      dialog.close();
      dialog.replaceChildren();
      return true;
    }

    function openForm(title,kind,fields,actions,entryId='') {
      dialog.innerHTML='<form class="editor" data-ledger-form="'+kind+'" data-entry="'+safe(entryId)+'">'
        +'<header class="editor-header"><h2 id="ledger-dialog-title">'+title+'</h2>'+button('cancel','取消','text-button')+'</header>'
        +fields+'<p class="field-error" data-ledger-error role="alert" hidden></p><footer class="actions">'+actions+'</footer></form>';
      if(!dialog.open) dialog.showModal();
    }

    function categoryOptions(type,selected) {
      const names=categoryNames(type,getCategories());
      if(selected&&!names.includes(selected)) names.push(selected);
      return names.map(name=>button('pick-category',safe(name),'ledger-chip',
        'data-value="'+safe(name)+'" aria-pressed="'+(name===selected)+'"')).join('')
        +button('new-category','＋ 自定义','ledger-chip ledger-custom');
    }

    function chooseCategory(form,type,category){
      form.elements.type.value=type;
      form.elements.category.value=category;
      for(const item of form.querySelectorAll('.ledger-segments button'))
        item.setAttribute('aria-pressed',String(item.dataset.value===type));
      form.querySelector('.ledger-chips').innerHTML=categoryOptions(type,category);
      form.querySelector('.ledger-create').hidden=true;
      form.querySelector('.ledger-create input').value='';
      form.querySelector('[data-ledger-error]').hidden=true;
    }

    function editEntry(existing,patch={}) {
      const current={type:'expense',date:clockDay(),...existing,...patch};
      const type=current.type;
      const cat=current.category&&(current.category===existing?.category||categoryNames(type,getCategories()).includes(current.category))?current.category:defaultCategory(type);
      const fields='<input type="hidden" name="type" value="'+safe(type)+'"><input type="hidden" name="category" value="'+safe(cat)+'">'
        +'<div class="ledger-segments" role="group" aria-label="收支">'+Object.entries(types).map(([kind,label])=>
          button('pick-type',label,'','data-value="'+kind+'" aria-pressed="'+(kind===type)+'"')).join('')+'</div>'
        +'<label class="field">金额（元）<span class="ledger-amount">¥<input class="input" type="text" placeholder="0.00" inputmode="decimal" maxlength="11" name="amount" required value="'
        +(current.amount?(current.amount/100).toFixed(2):'')+'"></span></label>'
        +'<div class="field">分类<div class="ledger-chips">'+categoryOptions(type,cat)+'</div>'
        +'<div class="ledger-create" hidden><input class="input" aria-label="新分类" placeholder="1–12 字">'
        +button('add-category','添加','primary')+button('cancel-category','取消','text-button')+'</div></div>'
        +'<label class="field">日期<input class="input" type="date" name="date" required value="'+safe(current.date)+'"></label>'
        +'<label class="field">备注（选填）<input class="input" name="note" maxlength="100" value="'+safe(current.note)+'"></label>';
      openForm(existing?'编辑账单':'记一笔','save',fields,
        (existing?button('remove','删除账单','text-button danger','data-entry="'+safe(existing.id)+'"'):'')
          +'<button class="primary" type="submit">保存账单</button>',existing?.id);
    }

    function deleteEntry(row) {
      openForm('删除账单','delete','<p class="ledger-confirm">'+safe(row.note||row.category)+'<br>'+safe(entryDescription(row))+'</p>',
        '<button class="primary danger" type="submit">确认删除账单</button>',row.id);
    }

    function openImport() {
      const input='<p class="ledger-confirm">导出「用于个人对账」的账单，再分享给栖麓。也可以选截图、Word、CSV 或 Excel。</p>'
        +'<div class="academic-actions">'+button('open-wechat','打开微信','outline')+button('open-alipay','打开支付宝','outline')+'</div>'
        +'<label class="field">账单或付款凭证<input type="file" class="academic-file" name="file" accept="image/*,.csv,.tsv,.xlsx,.xls,.docx,.txt" required></label>'
        +'<label class="field">来源<select class="input" name="origin"><option value="">自动识别</option>'
        +'<option value="wechat">微信支付</option><option value="alipay">支付宝</option></select></label>'
        +'<p class="ledger-empty">文件只在手机上读取。</p>';
      openForm('导入账单','payment-file',input,'<button class="primary" type="submit">预览交易</button>');
    }

    function showImportReview() {
      const {entries,excluded,skipped,duplicates,visible}=importPreview;
      const overview='<p class="ledger-confirm">可导入 '+entries.length+' 笔，跳过 '+skipped+' 笔非收支或未完成交易，忽略 '+duplicates+' 笔重复记录。</p>';
      const rows='<div class="payment-preview">'+entries.slice(0,visible).map((row,index)=>
        '<label class="payment-row"><input type="checkbox" data-payment-index="'+index+'" '+(excluded.has(index)?'':'checked')+'>'
        +'<span><strong>'+safe(row.note||row.category)+'</strong><small>'+safe(row.date+' · '+row.category+' · '+InboxPayment.labels[row.origin])+'</small></span>'
        +'<strong>'+(row.type==='income'?'+':'−')+money(row.amount)+'</strong></label>').join('')+'</div>';
      const more=entries.length>visible?button('payment-more','查看更多交易','text-button'):'';
      openForm('核对导入账单','payment-save',overview+rows+more,
        '<button class="primary" type="submit">导入 '+(entries.length-excluded.size)+' 笔</button>');
    }

    async function previewPaymentFile(form,file=form.elements.file.files[0]) {
      const material=await globalThis.InboxSchool.material(file,status=>{
        const text=form.querySelector('[data-ledger-error]');
        text.textContent=status;text.hidden=false;
      },5001);
      if(!form.isConnected||!dialog.open) return;
      if(material.tables.some(rows=>rows.length>=5001)) throw new Error('请缩短导出的账单时间范围，每次导入少于 5000 行。');
      if(material.tables.length) {
        try {receiveStatements(InboxPayment.readStatements(material.tables,form.elements.origin.value));return;}
        catch(error) {if(!material.text)throw error;}
      }
      const receipt=globalThis.InboxSchool.readReceipt(material.text);
      if(!receipt.amount) throw new Error('没有找到明确金额。请换一张清晰凭证，或手动记一笔。');
      editEntry(null,{...receipt,category:findCategory(receipt.note,receipt.type,getCategories())||defaultCategory(receipt.type)});
    }

    function receiveStatements(result) {
      const entries=InboxPayment.newStatements(result.entries,getData());
      if(!entries.length) throw new Error(result.entries.length?'这些交易已经导入。':'账单里没有可导入的收入或支出。');
      importPreview={entries,skipped:result.skipped,duplicates:result.duplicates+result.entries.length-entries.length,excluded:new Set(),visible:60};
      showImportReview();
    }

    async function receiveFile(file) {
      openImport();
      const form=dialog.querySelector('form');
      try {
        await previewPaymentFile(form,file);
      } catch(error) {
        if(!form.isConnected)return;
        const text=form.querySelector('[data-ledger-error]');text.textContent=error.message;text.hidden=false;
      }
    }

    function savePaymentImport() {
      if(!importPreview) return;
      const chosen=importPreview.entries.filter((_,index)=>!importPreview.excluded.has(index));
      if(!chosen.length) throw new Error('请至少勾选一笔交易。');
      const existing=getData();
      const additions=InboxPayment.newStatements(chosen,existing).map(entry=>({...entry,id:newId()}));
      if(!additions.length) throw new Error('这些交易已经导入。');
      if(!saveData([...existing,...additions])) throw new Error('账单未保存，请检查设备存储后重试。');
      selectedMonth=additions.map(row=>row.date).sort().pop().slice(0,7);
      selectedCategory='';
      closeDialog();
      render();
      notify('已导入 '+additions.length+' 笔交易');
    }

    function review(pending) {
      if(pending.kind==='add') {
        editEntry(null,pending.entry);
        return true;
      }
      if(!pending.ids.includes(pending.selectedId)) return false;
      const row=getData().find(item=>item.id===pending.selectedId);
      if(!row) return false;
      if(pending.kind==='delete') deleteEntry(row);
      else if(pending.kind==='edit') {
        if(pending.patch.category&&!categoryNames(row.type,getCategories()).includes(pending.patch.category)) {
          notify('此分类与这笔账的收支类型不一致，可在编辑时同时修改。');
        }
        editEntry(row,pending.patch);
      } else return false;
      return true;
    }

    function proposal(pending) {
      const cancel='<button class="plain" data-action="assistant-cancel">取消</button>';
      const found=pending.kind==='add'?[pending.entry]:getData().filter(row=>pending.ids.includes(row.id));
      const selected=pending.kind==='add'?found[0]:found.find(row=>row.id===pending.selectedId);
      if(!selected) return '<div class="assistant-proposal">'+found.map(row=>
        '<button class="proposal-choice" data-action="assistant-ledger-pick" data-id="'+safe(row.id)+'">'+safe(row.note||row.category)
          +'<br>'+safe(entryDescription(row))+'</button>').join('')+cancel+'</div>';
      const label={add:'核对记账',edit:'核对修改账单',delete:'核对删除账单'}[pending.kind];
      const preview=pending.patch?{...selected,...pending.patch}:selected;
      return '<div class="assistant-proposal"><strong>'+safe(preview.note||preview.category)+'</strong><p>'+safe(entryDescription(preview))+'</p>'
        +'<div class="proposal-actions"><button class="primary" data-action="assistant-ledger-review">'+label+'</button>'+cancel+'</div></div>';
    }

    panel.addEventListener('click',event=>{
      const control=event.target.closest('[data-ledger-action]');
      if(!control) return;
      const action=control.dataset.ledgerAction;
      if(action==='edit') {
        const row=getData().find(item=>item.id===control.dataset.entry);
        if(row) editEntry(row);
      } else if(action==='add') editEntry(null);
      else if(action==='bank-import') openImport();
      else if(action==='filter'||action==='clear') {
        const category=control.dataset.category||'';
        selectedCategory=category===selectedCategory?'':category;
        render();
      } else if(action==='previous'||action==='next') {
        const [year,number]=month().split('-').map(Number);
        selectedMonth=iso(Date.UTC(year,number+(action==='previous'?-2:0),1)).slice(0,7);
        selectedCategory='';
        render();
      }
    });
    panel.addEventListener('change',event=>{
      if(!event.target.matches('[data-ledger-month]')||!event.target.value) return;
      selectedMonth=event.target.value;
      selectedCategory='';
      render();
    });
    dialog.addEventListener('click',event=>{
      const control=event.target.closest('[data-ledger-action]');
      if(!control) return;
      if(control.dataset.ledgerAction==='cancel') closeDialog();
      const action=control.dataset.ledgerAction;
      if(['pick-type','pick-category','new-category','cancel-category','add-category'].includes(action)){
        const form=control.form,type=form.elements.type.value,value=control.dataset.value;
        const create=form.querySelector('.ledger-create'),input=create.querySelector('input');
        const error=form.querySelector('[data-ledger-error]');
        error.hidden=true;
        if(action==='pick-type'&&value!==type)chooseCategory(form,value,defaultCategory(value));
        if(action==='pick-category')chooseCategory(form,type,value);
        if(action==='new-category'){create.hidden=false;input.focus();}
        if(action==='cancel-category'){create.hidden=true;input.value='';}
        if(action==='add-category')try{
          const updated=changeCategory(getCategories(),type,input.value);
          if(!saveCategories(updated))throw new Error('分类未保存。');
          chooseCategory(form,type,tidy(input.value));
        }catch(problem){
          error.textContent=problem.message;
          error.hidden=false;
          create.after(error);
          input.focus();
        }
      }
      if(control.dataset.ledgerAction==='open-wechat') launchPayment?.('wechat');
      if(control.dataset.ledgerAction==='open-alipay') launchPayment?.('alipay');
      if(control.dataset.ledgerAction==='payment-more'&&importPreview) {
        const scrollTop=dialog.scrollTop;
        importPreview.visible+=60;
        showImportReview();
        dialog.scrollTop=scrollTop;
      }
      if(control.dataset.ledgerAction==='remove') {
        const row=getData().find(item=>item.id===control.dataset.entry);
        if(row) deleteEntry(row);
      }
    });
    dialog.addEventListener('input',event=>{
      if(event.target.matches('.ledger-create input'))
        event.target.form.querySelector('[data-ledger-error]').hidden=true;
    });
    dialog.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!event.isComposing&&event.target.matches('.ledger-create input')){
        event.preventDefault();
        event.target.form.querySelector('[data-ledger-action=add-category]').click();
      }
    });
    dialog.addEventListener('change',event=>{
      if(event.target.matches('[data-payment-index]')&&importPreview) {
        const index=Number(event.target.dataset.paymentIndex);
        if(event.target.checked) importPreview.excluded.delete(index);
        else importPreview.excluded.add(index);
        event.target.form.querySelector('button[type="submit"]').textContent='导入 '+(importPreview.entries.length-importPreview.excluded.size)+' 笔';
      }
    });
    dialog.addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.target;
      const id=form.dataset.entry;
      const records=getData();
      const deleting=form.dataset.ledgerForm==='delete';
      const submit=form.querySelector('button[type="submit"]');
      try {
        if(form.dataset.ledgerForm==='payment-file') {
          submit.disabled=true;
          await previewPaymentFile(form);
          return;
        }
        if(form.dataset.ledgerForm==='payment-save') {savePaymentImport();return;}
        if(id&&!records.some(row=>row.id===id)) throw new Error('这笔账已不存在。');
        const entry=deleting?null:{...validateEntry(Object.fromEntries(new FormData(form)),getCategories(),records.find(row=>row.id===id)),id:id||newId()};
        const result=deleting?records.filter(row=>row.id!==id)
          :id?records.map(row=>row.id===id?{...row,...entry}:row):[...records,entry];
        if(!saveData(result)) throw new Error('账单未保存，请检查设备存储后重试。');
        if(entry) {selectedMonth=entry.date.slice(0,7);selectedCategory='';}
        closeDialog();
        render();
        notify(deleting?'账单已删除':'账单已保存');
      } catch(error) {
        const notice=form.querySelector('[data-ledger-error]');
        notice.textContent=error.message;
        notice.hidden=false;
      } finally {submit.disabled=false;}
    });
    dialog.addEventListener('close',()=>{importPreview=null;});
    return {render,closeDialog,review,proposal,receiveStatements,receiveFile};
  }

  const api={interpret,summarize,validateEntry,mount,parseAmount,normalizeCategories,changeCategory,findCategory,
    defaultCategories:type=>[...categories[type]],
    categoryFor:(value,type)=>findCategory(value,type)||defaultCategory(type)};
  if(typeof module==='object'&&module.exports) module.exports=api;
  else globalThis.InboxLedger=api;
})();
