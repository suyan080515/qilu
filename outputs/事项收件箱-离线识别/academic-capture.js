(function captureAcademic(mode,action,options) {
  'use strict';

  function md5(input) {
    const source=new TextEncoder().encode(input);
    const bytes=new Uint8Array(Math.ceil((source.length+9)/64)*64);
    bytes.set(source);
    bytes[source.length]=0x80;
    const view=new DataView(bytes.buffer);
    view.setUint32(bytes.length-8,source.length*8,true);
    view.setUint32(bytes.length-4,Math.floor(source.length/0x20000000),true);
    let a0=0x67452301,b0=0xefcdab89,c0=0x98badcfe,d0=0x10325476;
    const shifts=[[7,12,17,22],[5,9,14,20],[4,11,16,23],[6,10,15,21]];
    for(let offset=0;offset<bytes.length;offset+=64){
      let a=a0,b=b0,c=c0,d=d0;
      for(let index=0;index<64;index++){
        const round=index>>4;
        const f=[(b&c)|(~b&d),(d&b)|(~d&c),b^c^d,c^(b|~d)][round];
        const word=[index,5*index+1,3*index+5,7*index][round]&15;
        const rotation=shifts[round][index&3];
        const sum=(a+f+Math.floor(Math.abs(Math.sin(index+1))*0x100000000)+view.getUint32(offset+word*4,true))|0;
        [a,b,c,d]=[d,(b+((sum<<rotation)|(sum>>>(32-rotation))))|0,b,c];
      }
      a0=(a0+a)|0;b0=(b0+b)|0;c0=(c0+c)|0;d0=(d0+d)|0;
    }
    return [a0,b0,c0,d0].flatMap(word=>[0,8,16,24].map(shift=>((word>>>shift)&255).toString(16).padStart(2,'0'))).join('');
  }

  function signQuery(params,secret,timestamp=Date.now(),random=Math.floor(Math.random()*100000)) {
    const sign=md5([secret,...Object.keys(params).sort().map(key=>params[key]),timestamp,random].join('|')).toUpperCase();
    const signed={...params,sign,timestamp,random};
    return new URLSearchParams(Object.keys(signed).sort().map(key=>[key,signed[key]])).toString();
  }

  const starts=['08:00','08:55','10:00','10:55','12:45','13:30','14:30','15:25','16:30','17:25','19:00','19:55','20:50'];
  const ends=['08:45','09:40','10:45','11:40','13:30','14:15','15:15','16:10','17:15','18:10','19:45','20:40','21:35'];
  const clockMinutes=time=>Number(time.slice(0,2))*60+Number(time.slice(3));
  if(!mode&&typeof module==='object')return {md5,signQuery,parseEamsTaskActivities,starts,ends};

  options=options||{};
  const empty={tables:[],gpa:'',state:'unknown'};
  const visible=node=>Boolean(node?.getClientRects().length&&!node.closest('[hidden],[aria-hidden=true],.ion-page-hidden')
    &&getComputedStyle(node).visibility!=='hidden');
  const text=node=>visible(node)?(node.innerText||'').trim().normalize('NFKC').slice(0,800):'';
  const password=[...document.querySelectorAll('input[type=password]')].some(visible);
  if(action!=='stop'&&(password||/\/(?:login|cas|oauth2\/login|oauth2-login|sso-index|sso-login|wechat-login)(?:\/|\?|\.|$)/i.test(location.pathname+location.hash.slice(1))))return JSON.stringify({...empty,state:'login'});
  if(mode==='electricity') {
    if(location.hostname!=='jfsd.hunnu.edu.cn')return JSON.stringify(empty);
    const state=window.__qiluElectricity ||= {rows:new Map(),apiRows:new Map(),observer:false,roomSelected:false};
    const days=Math.max(1,Math.min(30,Math.floor(Number(options.days))||30));
    const end=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
    const first=new Date(end+'T00:00:00Z');
    first.setUTCDate(first.getUTCDate()-days+1);
    const start=first.toISOString().slice(0,10);
    const dateValue=value=>{
      const match=String(value??'').match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})$/);
      if(!match)return '';
      const date=match.slice(1).join('-');
      return date>=start&&date<=end?date:'';
    };
    const detail=/(\d{4}[-/]?\d{2}[-/]?\d{2})(?:\s*[|｜,，]\s*|\s+)(?:(?:每日用量|用电量|用量|电量)\s*[:：]?\s*)?(\d{1,7}(?:\.\d+)?)/g;
    const add=(raw,amount,rows=state.rows)=>{
      const date=dateValue(raw);
      if(date&&/^\d{1,7}(?:\.\d+)?$/.test(String(amount??'').trim()))rows.set(date,Number(amount));
    };
    const harvest=(value,rows=state.rows)=>{
      if(typeof value==='string') {
        for(const match of value.normalize('NFKC').matchAll(detail))add(match[1],match[2],rows);
      } else if(Array.isArray(value)) {
        for(const item of value.slice(0,1000))harvest(item,rows);
      } else if(value&&typeof value==='object') {
        add(value.date??value.useDate??value.day??value.recordDate??value.yyDate,
          value.usage??value.dailyUsage??value.useAmount??value.usageAmount??value.usePower??value.electricity??value.power??value.amount,rows);
        for(const child of Object.values(value))if(child&&typeof child==='object')harvest(child,rows);
      }
    };
    const unsafe=/充值|缴费|下单|确认支付|立即支付|支付|付款|购电|提交订单|充值金额|登录|密码|captcha|payment|recharge|checkout|\/pay(?:[/?#]|$)/i;
    if(!state.observer&&action==='auto'){
      state.observer=true;
      const own=url=>{try{return new URL(url,location.href).origin===location.origin;}catch{return false;}};
      const observe=(value,query)=>{
        if(!query||query!==state.queryAt)return;
        const count=state.apiRows.size;
        if(typeof value==='string'){
          if(value.length>250000)return;
          try{value=JSON.parse(value);}catch{}
        }
        harvest(value,state.apiRows);
        if(state.apiRows.size>count)state.apiGrowthAt=Date.now();
      };
      const fetch=window.fetch;
      if(fetch)window.fetch=function(...args){
        const response=fetch.apply(this,args);
        const query=state.queryAt;
        response.then(r=>{
          if(query&&query===state.queryAt&&r.ok&&own(r.url)&&!unsafe.test(r.url)&&/json|text\/plain/i.test(r.headers.get('content-type')||''))
            return r.clone().text().then(value=>observe(value,query));
        }).catch(()=>{});
        return response;
      };
      const send=XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send=function(...args){
        const query=state.queryAt;
        this.addEventListener('load',()=>{
          try {
            if(!query||query!==state.queryAt||this.status<200||this.status>=300||!own(this.responseURL)||unsafe.test(this.responseURL))return;
            if(this.responseType==='json')observe(this.response,query);
            else if(!this.responseType||this.responseType==='text')observe(this.responseText,query);
          }catch{}
        },{once:true});
        return send.apply(this,args);
      };
    }
    const body=document.body?.innerText||'';
    const collect=()=>{
      const visibleRows=new Map();
      harvest((document.body?.innerText||'').slice(0,250000),visibleRows);
      for(const row of document.querySelectorAll('tr,[role=row]')){
        if(!visible(row))continue;
        const cells=[...row.querySelectorAll('td,[role=cell]')].map(text);
        if(cells.length===2)add(cells[0],cells[1].replace(/\s*(元|度|kWh)\s*$/i,''),visibleRows);
      }
      for(const [date,value] of visibleRows)state.rows.set(date,value);
      return [...visibleRows.keys()].sort().join('|');
    };
    const result=(phase,extra={})=>JSON.stringify({...empty,phase,text:body.slice(0,16000),
      dailyUsage:[...state.rows].sort(([a],[b])=>a.localeCompare(b)).map(([date,amount])=>({date,amount})),...extra});
    const restore=()=>{
      if(!state.scanning)return;
      const {node,original,timer}=state.scanning;
      clearTimeout(timer);
      state.scanning=null;
      node.scrollTop=original;
    };
    if(action==='stop'){
      state.queryAt=0;state.complete=false;state.apiRows.clear();restore();
      return result('stopped');
    }
    collect();
    if(action!=='auto')return result('manual');
    const label=node=>[text(node),node.value,node.getAttribute('aria-label'),node.title].filter(Boolean).join(' ');
    const clickAllowed=node=>{
      if(!visible(node)||node.disabled||node.getAttribute('aria-disabled')==='true')return false;
      const form=node.closest('form');
      return !unsafe.test([label(node),node.getAttribute('href'),node.getAttribute('formaction'),
        node.getAttribute('onclick'),node.id,node.name,form?.getAttribute('action')].join(' '))
        && !form?.querySelector('input[type=password]');
    };
    const controls=()=>[...document.querySelectorAll('a,button,[role=button],ion-button,input[type=button],input[type=submit]')].filter(clickAllowed);
    const button=(pattern,menu=false)=>{
      const matches=node=>pattern.test((text(node)||node.value||node.getAttribute('aria-label')||'').replace(/\s/g,''));
      const control=controls().find(matches);
      if(control||!menu)return control;
      const interactive='a,button,[role=button],ion-button,input';
      return [...document.querySelectorAll('div,li,span,p,td')].find(node=>!node.childElementCount&&matches(node)
        &&clickAllowed(node)&&(!node.closest(interactive)||clickAllowed(node.closest(interactive))));
    };
    const set=(input,value)=>{
      const prototype=input.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,value);
      for(const type of ['input','change','blur'])input.dispatchEvent(new Event(type,{bubbles:true}));
    };
    const balance=/(?:余额|剩余金额)[^0-9\n]{0,15}[-−]?\d/i.test(body);
    const startLabel=/开始|起始|起止|起日|start|begin|from/i,endLabel=/结束|截止|止日|end|until|toDate/i;
    const fieldLabel=input=>[input.name,input.id,input.placeholder,input.getAttribute('aria-label'),
      ...[...(input.labels||[])].map(text)].join(' ');
    const dateInputs=[...document.querySelectorAll('input:not([type]),input[type=date],input[type=text],input[type=number]')]
      .filter(node=>visible(node)&&!node.disabled&&!unsafe.test(fieldLabel(node))
        &&(node.type==='date'||/日期|时间|date|yyyy|[12]\d{3}[-/]?\d{2}[-/]?\d{2}/i.test(fieldLabel(node)+' '+node.value)));
    const startInput=dateInputs.find(input=>startLabel.test(fieldLabel(input)))||(dateInputs.length===2?dateInputs[0]:null);
    const endInput=dateInputs.find(input=>endLabel.test(fieldLabel(input)))||(dateInputs.length===2?dateInputs[1]:null);
    const dateRow=pattern=>[...document.querySelectorAll('label,div,span,li,p,td')].find(node=>
      !node.childElementCount&&visible(node)&&pattern.test(text(node).replace(/\s/g,'')));
    const startRow=dateRow(/^(?:开始|起始)日期[:：]?$/),endRow=dateRow(/^(?:结束|截止)日期[:：]?$/);
    const field=(input,row)=>{
      let parent=row?.parentElement;
      for(let n=0;parent&&n<3;n++,parent=parent.parentElement){
        const value=parent.querySelector('input:not([type=button]):not([type=submit])');
        const dateText=[...parent.querySelectorAll('button,a,div,span,[role=button],time')].find(node=>
          /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(text(node))&&clickAllowed(node));
        if(value&&!value.disabled&&!unsafe.test(fieldLabel(value))){
          if(input&&value!==input&&value.type!=='hidden')break;
          return {input:input||value,trigger:visible(input||value)?input||value:dateText||parent};
        }
        if(dateText)return {input,trigger:dateText};
        if(row&&/\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(text(parent)))return {input,trigger:parent};
      }
      return {input,trigger:input||row?.parentElement};
    };
    const fromField=field(startInput,startRow),toField=field(endInput,endRow);
    const shortcut=button(new RegExp('^(?:近|最近)'+days+'天$'));
    const usagePage=Boolean(fromField.trigger&&toField.trigger&&fromField.trigger!==toField.trigger||shortcut)
      && Boolean(state.usageOpened||/查询用量|用量查询|用电量查询|电量查询|每日用量|用电明细/.test(body));
    const queryKey=options.flowId?'qilu-electricity-query-'+options.flowId:'';
    if(!usagePage&&!state.queryAt&&queryKey&&(/用量结果|用量明细|查询结果|每日消费/.test(body)||state.rows.size))try{
      const submitted=Number(sessionStorage.getItem(queryKey));
      if(submitted&&Date.now()-submitted<60000)state.queryAt=submitted;
    }catch{}
    if(action==='auto'&&!usagePage&&!state.queryAt&&/用量查询/.test(body)){
      const entries=[...document.querySelectorAll('a,button,div,span,li,p')].filter(node=>clickAllowed(node)&&
        /^查询[›>»〉＞\s]*$/.test(text(node))&&![...node.children].some(child=>/^查询[›>»〉＞\s]*$/.test(text(child))));
      const rooms=[];
      for(const entry of entries){
        for(let card=entry.parentElement;card&&card!==document.body;card=card.parentElement){
          const value=text(card).match(/表计余额\s*[:：]?\s*([-−]?\d+(?:\.\d+)?)\s*元/);
          if(value){
            const target=entry.closest('a,button,[role=button],[onclick]')||entry;
            if(clickAllowed(target))rooms.push({target,amount:Number(value[1].replace('−','-')),name:text(card)});
            break;
          }
        }
      }
      const room=rooms.find(room=>options.room&&room.name.includes(options.room))||rooms[0];
      if(room){
        const payload=result('usage',{balanceYuan:room.amount});
        if(state.roomReported&&!state.roomEntered){state.roomEntered=true;room.target.click();}
        state.roomReported=true;
        return payload;
      }
    }
    if(!options.hasBalance&&!balance&&!usagePage) {
      if(!state.roomSelected) {
        const select=[...document.querySelectorAll('select')].find(node=>visible(node)&&!node.disabled
          &&/房间|宿舍|寝室|room/i.test(fieldLabel(node)+' '+text(node))&&!unsafe.test(fieldLabel(node)));
        const firstRoom=select&&[...select.options].find(option=>option.value&&!option.disabled&&!/选择|请选择/.test(option.text));
        const room=controls().find(node=>/^(?:[\u4e00-\u9fff\w -]{0,32})\d{2,5}(?:室|房|号)$/.test(text(node)));
        if(firstRoom){state.roomSelected=true;set(select,firstRoom.value);return result('balance');}
        if(room){state.roomSelected=true;room.click();return result('balance');}
      }
      const query=button(/^(?:电费查询|余额查询|查询)$/);
      if(query){
        if(!state.balanceQueried){state.balanceQueried=true;query.click();}
        return result('balance');
      }
    }
    if(!usagePage&&!state.queryAt) {
      // Let the host save this document's balance before a click can navigate away.
      if(balance&&!options.hasBalance&&!state.balanceReported){
        state.balanceReported=true;
        return result('balance');
      }
      const usage=button(/^(?:用量查询|用电量查询|电量查询|日用量查询|用电明细)$/,true);
      if(usage&&!state.usageOpened){state.usageOpened=true;usage.click();}
      else if(!usage&&(options.hasBalance||balance)&&!state.usageOpened){
        const returnKey=options.flowId?'qilu-electricity-return-'+options.flowId:'';
        let returned=state.returnedForUsage;
        try{if(returnKey&&sessionStorage.getItem(returnKey))returned=true;}catch{}
        if(!returned){
          const back=button(/^[‹〈]?返回$/,true);
          const href=back?.closest('a[href]')?.getAttribute('href');
          let local=true;
          if(href)try{local=new URL(href,location.href).origin===location.origin;}catch{local=false;}
          const backEntry=window.navigation?.entries?.().find(entry=>entry.index===window.navigation.currentEntry?.index-1);
          const safeHistory=window.history?.length>1&&(options.canReturn===true||backEntry&&new URL(backEntry.url).origin===location.origin);
          if(back&&local||safeHistory){
            state.returnedForUsage=true;
            try{if(returnKey)sessionStorage.setItem(returnKey,'1');}catch{}
            if(back&&local)back.click();
            else history.back();
          }
        }
      }
      return result('usage');
    }
    if(!state.queryAt) {
      const leaves=node=>[...node.querySelectorAll('button,a,div,span,li,p,td,[role=button]')].filter(item=>
        visible(item)&&!item.childElementCount&&text(item));
      const monthNames=['一','二','三','四','五','六','七','八','九','十','十一','十二'];
      const calendar=()=>{
        for(const marker of leaves(document).filter(node=>/^20\d{2}年?$/.test(text(node)))){
          for(let box=marker.parentElement;box&&box!==document.body;box=box.parentElement){
            const items=leaves(box), days=items.filter(node=>/^(?:[1-9]|[12]\d|3[01])$/.test(text(node)));
            if(days.length<20)continue;
            const month=items.find(node=>/^(?:0?[1-9]|1[0-2])月$/.test(text(node))||monthNames.some(name=>text(node)===name+'月'))||
              items.slice(items.indexOf(marker)+1,items.indexOf(days[0])+1).find(node=>/^(?:0?[1-9]|1[0-2])$/.test(text(node)));
            if(!month)break;
            const number=text(month).replace(/月$/,'');
            return {box,items,days:days.filter(node=>node!==month),month,index:monthNames.includes(number)?monthNames.indexOf(number)+1:Number(number),
              year:Number(text(marker).slice(0,4))};
          }
        }
        return null;
      };
      const interactive='td,button,a,[role=button],[data-date],[data-day]';
      const safeTarget=(node,box)=>{
        if(!node||!clickAllowed(node))return null;
        const control=node.closest(interactive+',ion-button,[onclick]');
        if(control&&!clickAllowed(control))return null;
        return control&&box?.contains(control)?control:node;
      };
      const tap=(node,box,handled=()=>false,preferParent=true)=>{
        const allowed=safeTarget(node,box);
        if(!allowed)return false;
        const target=preferParent?allowed:node;
        const rect=target.getBoundingClientRect();
        const mouse={bubbles:true,cancelable:true,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2,view:window};
        if(typeof Touch==='function'&&typeof TouchEvent==='function'){
          const touch=new Touch({identifier:1,target,clientX:mouse.clientX,clientY:mouse.clientY});
          for(const type of ['touchstart','touchend']){
            target.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchstart'?[touch]:[],changedTouches:[touch]}));
            if(handled())return true;
          }
        }
        for(const type of ['mousedown','mouseup']){
          target.dispatchEvent(new MouseEvent(type,mouse));
          if(handled())return true;
        }
        if(typeof target.click==='function')target.click();
        else target.dispatchEvent(new MouseEvent('click',mouse));
        return true;
      };
      const validDay=(node,box)=>{
        let today=false;
        for(let item=node;item&&item!==box;item=item.parentElement){
          const classes=String(item.getAttribute('class')||'');
          if(item.disabled||item.hasAttribute('disabled')||item.getAttribute('aria-disabled')==='true'||
            /(?:^|[\s_-])(?:outside|other|prev|next|muted|disabled|off)(?:$|[\s_-]|Month)/i.test(classes))return false;
          today||=/(?:^|[\s_-])(?:today|current)(?:$|[\s_-]|Day)/i.test(classes);
        }
        const rgb=getComputedStyle(node).color.match(/\d+/g)?.map(Number);
        return Boolean(safeTarget(node,box))&&(today||!rgb||rgb[0]!==rgb[1]||rgb[1]!==rgb[2]||rgb[0]<135||rgb[0]>225);
      };
      const format=(input,value)=>{
        const hint=input.placeholder+' '+input.value;
        return input.type==='date'?value:/YYYYMMDD|\b\d{8}\b/i.test(hint)?value.replaceAll('-','')
          :/YYYY\/MM\/DD|\d{4}\/\d{2}\//i.test(hint)?value.replaceAll('-','/'):value;
      };
      const monthArrow=(popup,delta)=>{
        const arrow=delta<0?/^[‹〈◁◀❮<«←]$/:/^[›〉▷▶❯>»→]$/;
        const index=popup.items.indexOf(popup.month);
        const nearest=(delta<0?popup.items.slice(0,index).reverse():popup.items.slice(index+1))
          .find(node=>arrow.test(text(node))&&safeTarget(node,popup.box));
        if(nearest)return nearest;
        const title=popup.month.getBoundingClientRect(), middle=title.top+title.height/2;
        const choices=[];
        for(const node of popup.box.querySelectorAll('svg,i,span,div,button,a,[role=button]')){
          const target=safeTarget(node,popup.box);
          if(!target||node.contains(popup.month)||text(node))continue;
          const rect=node.getBoundingClientRect();
          const gap=delta<0?title.left-rect.right:rect.left-title.right;
          if(rect.width>0&&rect.height>0&&gap>=-2&&gap<=Math.max(48,title.width)
            &&Math.abs(rect.top+rect.height/2-middle)<=Math.max(24,title.height))
            choices.push({node,gap,offset:Math.abs(rect.top+rect.height/2-middle)});
        }
        return choices.sort((a,b)=>a.offset-b.offset||a.gap-b.gap)[0]?.node;
      };
      const pickDate=(field,target,key)=>{
        const {input,trigger}=field;
        const picking=state[key] ||= {moves:0};
        const shown=()=>input?String(input.value).replace(/[/-]/g,''):text(trigger).match(/\d{4}[-/]\d{2}[-/]\d{2}/)?.[0]?.replace(/[/-]/g,'');
        const wanted=target.replaceAll('-','');
        let popup=calendar();
        if(shown()===wanted&&(!popup||state.datePickerField&&state.datePickerField!==key))return true;
        const setDate=()=>{
          const readOnly=input.readOnly;
          try{input.readOnly=false;set(input,format(input,target));}
          finally{input.readOnly=readOnly;}
        };
        const dismiss=()=>{
          if(!popup||!calendar())return true;
          const now=Date.now();
          if(picking.dismissTriedAt)return now-picking.dismissTriedAt>=450;
          picking.dismissTriedAt=now;
          const confirm=popup.items.find(node=>/^(?:确定|完成)$/.test(text(node))&&safeTarget(node,popup.box));
          if(confirm)tap(confirm,popup.box,()=>!calendar());
          else{
            document.activeElement?.blur();
            document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));
            const outside=[...document.querySelectorAll('.picker-mask,.calendar-mask,.calendar-overlay,.van-overlay,.weui-mask,ion-backdrop,h1,h2,h3,header,ion-title,[role=heading],div,span')]
              .filter(node=>!popup.box.contains(node)&&!node.contains(popup.box)
                &&!node.closest('a,button,[role=button],ion-button,input,nav')&&clickAllowed(node));
            const overlay=outside.find(node=>node.matches('.picker-mask,.calendar-mask,.calendar-overlay,.van-overlay,.weui-mask,ion-backdrop'))
              ||outside.find(node=>!node.childElementCount&&/^(?:查询用量|用量查询|用电量查询)$/.test(text(node)));
            if(overlay&&calendar())overlay.click();
          }
          return !calendar();
        };
        if(shown()===wanted)return dismiss();
        const custom=!input||input.readOnly||input.type==='hidden';
        if(!popup&&!custom&&!picking.opened){
          setDate();
          if(shown()===wanted)return true;
        }
        const otherPicker=popup&&state.datePickerField&&state.datePickerField!==key;
        if((!popup||otherPicker)&&!picking.opened&&trigger&&clickAllowed(trigger)){
          picking.opened=Date.now();
          state.datePickerField=key;
          trigger.click();
          popup=calendar();
        }
        if(!popup){
          if(input&&picking.opened&&!picking.directTried&&Date.now()-picking.opened>=450){
            picking.directTried=true;
            setDate();
          }
          return shown()===wanted;
        }
        const [year,month,day]=target.split('-').map(Number);
        const delta=(year-popup.year)*12+month-popup.index;
        if(delta){
          const arrow=monthArrow(popup,delta);
          if(arrow&&picking.moves<12){
            picking.moves++;
            tap(arrow,popup.box,()=>calendar()?.index!==popup.index||calendar()?.year!==popup.year);
          }
          return false;
        }
        const cell=popup.days.find(node=>Number(text(node))===day&&validDay(node,popup.box));
        if(cell&&!picking.selectedAt){
          picking.selectedAt=Date.now();
          tap(cell,popup.box,()=>shown()===wanted,false);
        }else if(picking.selectedAt&&Date.now()-picking.selectedAt>=450){
          if(cell&&!picking.retried){
            picking.retried=true;
            picking.selectedAt=Date.now();
            tap(cell,popup.box,()=>shown()===wanted);
          }else if(input&&!picking.directTried){
            picking.directTried=true;
            setDate();
          }
        }
        return shown()===wanted&&dismiss();
      };
      const query=button(/^(?:查询|开始查询|用量查询|用电量查询|电量查询|日用量查询|用电明细)$/,true);
      const submit=target=>{
        state.rows.clear();state.apiRows.clear();state.complete=false;
        state.queryAt=Date.now();
        try{if(queryKey)sessionStorage.setItem(queryKey,String(state.queryAt));}catch{}
        target.click();
      };
      if(fromField.trigger&&toField.trigger&&fromField.trigger!==toField.trigger&&query){
        if(pickDate(fromField,start,'startDate')&&pickDate(toField,end,'endDate')&&clickAllowed(query))submit(query);
      }else if(shortcut){
        submit(shortcut);
        if(query&&query!==shortcut&&clickAllowed(query))query.click();
      }
      return result(state.queryAt?'querying':'usage');
    }
    if(state.complete)return result('complete');
    const complete=()=>{
      restore();
      state.complete=true;
    };
    if(Date.now()-state.queryAt<220)return result('querying');
    if(state.apiRows.size){
      restore();
      if(Date.now()-state.apiGrowthAt<220)return result('querying');
      for(const [date,amount] of state.apiRows)state.rows.set(date,amount);
      complete();
      return result('complete');
    }
    if(state.scanning)return result('scroll');
    if(!state.rows.size&&Date.now()-state.queryAt<5500)return result('querying');
    const nodes=[...document.querySelectorAll('main,section,div,tbody,[role=list],ion-content')]
      .filter(node=>visible(node)&&node.clientHeight>50&&node.scrollHeight>node.clientHeight+16
        &&/auto|scroll/.test(getComputedStyle(node).overflowY)&&/\d{4}[-/]?\d{2}[-/]?\d{2}|用量|用电量/.test(node.innerText||''));
    const node=nodes.sort((a,b)=>(b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight))[0]||document.scrollingElement;
    if(!node||node.scrollHeight<=node.clientHeight+16||state.rows.size>=days){
      complete();
      return result('complete');
    }
    const scan={node,original:node.scrollTop,steps:0,timer:null};
    state.scanning=scan;
    const step=()=>{
      if(state.scanning!==scan)return;
      const visibleDates=collect();
      if(state.apiRows.size){restore();return;}
      const height=node.scrollHeight,count=state.rows.size;
      if(count>=days||node.scrollTop+node.clientHeight>=height-3||scan.steps>=24
        ||scan.steps>0&&height<=scan.height&&count===scan.count&&visibleDates===scan.visibleDates){complete();return;}
      scan.height=height;scan.count=count;scan.visibleDates=visibleDates;scan.steps++;
      node.scrollTop+=Math.max(1,Math.floor(node.clientHeight*.9));
      scan.timer=setTimeout(step,110);
    };
    if(scan.original){node.scrollTop=0;scan.timer=setTimeout(step,110);}
    else step();
    return result('scroll');
  }
  // Read literals only. Never evaluate scripts returned by the timetable server.
  function parseEamsTaskActivities(scriptText) {
    const slots=new Map();
    const parts=String(scriptText).split(/\bnew\s+TaskActivity\s*\(/);
    for(const block of parts.slice(1)){
      const args=[];
      const literal=/\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([\w.-]+))\s*([,)])/y;
      while(args.length<7){
        const m=literal.exec(block);
        if(!m)break;
        args.push((m[1]??m[2]??m[3]).replace(/\\u([0-9a-f]{4})|\\(.)/gi,(_,hex,c)=>hex?String.fromCharCode(parseInt(hex,16)):c));
        if(m[4]===')')break;
      }
      const name=args[3]?.replace(/\s*[（(][\w.-]+[)）]\s*$/,'').trim();
      if(!name||!/^([01]{1,64})$/.test(args[6]))continue;
      const bits=args[6],offset=bits.startsWith('0')?0:1;
      const weeks=[...bits].flatMap((bit,i)=>bit==='1'&&i+offset<=52?[i+offset]:[]);
      if(!weeks.length)continue;
      const location=args[5].trim();
      for(const m of block.matchAll(/\bindex\s*=\s*(\d+)\s*\*\s*(?:[\w.]+|\d+)\s*\+\s*(\d+)\b/g)){
        const weekday=Number(m[1])+1,unit=Number(m[2]);
        if(weekday>7||unit>=starts.length)continue;
        const key=JSON.stringify([name,location,weekday,weeks]);
        if(!slots.has(key))slots.set(key,{name,location,weekday,weeks,units:new Set()});
        slots.get(key).units.add(unit);
      }
    }
    const rawCourses=[];
    for(const {units,...row} of slots.values()){
      let last;
      for(const unit of [...units].sort((a,b)=>a-b)){
        const start=starts[unit],end=ends[unit];
        if(last&&clockMinutes(start)-clockMinutes(last.end)<=25)last.end=end;
        else {last={...row,start,end};rawCourses.push(last);}
      }
    }
    return rawCourses;
  }

  function eamsStart(value){
    const match=String(value).match(/(?:第\s*[一1]\s*周(?:起始日期|开始)?|学期开始日期|semesterStart(?:Date)?|weekStart|startOn|第一周周一)[^\d]{0,16}(\d{4})[.年/-](\d\d?)[.月/-](\d\d?)/i);
    if(!match)return '';
    const day=match.slice(1).map(x=>x.padStart(2,'0')).join('-');
    const date=new Date(day+'T00:00:00Z');
    return Number.isFinite(+date)&&date.toISOString().startsWith(day)?day:'';
  }

  function watchEams(win){
    if(win.__qiluEams)return win.__qiluEams;
    const state=win.__qiluEams={rows:[],weekStart:''};
    const matches=url=>{
      try{
        const u=new URL(url,win.location.href);
        return u.origin===location.origin&&u.pathname==='/eams/courseTableForStd!courseTable.action';
      }catch{return false;}
    };
    let serial=0;
    const begin=()=>{
      state.rows=[];
      state.weekStart='';
      return ++serial;
    };
    const accept=(id,body)=>{
      if(id!==serial||typeof body!=='string'||body.length>5000000)return;
      state.rows=parseEamsTaskActivities(body);
      state.weekStart=eamsStart(body);
    };
    const proto=win.XMLHttpRequest?.prototype,open=proto?.open;
    if(open)proto.open=function(method,url,...rest){
      const result=open.call(this,method,url,...rest);
      if(matches(url)){
        const id=begin();
        this.addEventListener('load',()=>{
          if(matches(this.responseURL||url)&&(!this.responseType||this.responseType==='text'))accept(id,this.responseText);
        },{once:true});
      }
      return result;
    };
    const fetch=win.fetch;
    if(fetch)win.fetch=function(input,...rest){
      const promise=fetch.call(this,input,...rest);
      if(matches(input?.url||input)){
        const id=begin();
        promise.then(response=>matches(response.url)&&response.clone().text().then(body=>accept(id,body))).catch(()=>{});
      }
      return promise;
    };
    return state;
  }

  function captureEams(){
    const docs=new Set(),tables=[],activities=new Map();
    let weekStart='';
    function visit(doc){
      if(!doc||docs.has(doc)||docs.size>=20||[...doc.querySelectorAll('input[type=password]')].some(visible))return;
      docs.add(doc);
      const win=doc.defaultView;
      const state=win?watchEams(win):{rows:[]};
      weekStart ||= state.weekStart||eamsStart(doc.body?.innerText);
      for(const option of doc.querySelectorAll('select[name*="semester" i] option:checked,[data-week-start]')){
        const explicit=option.dataset.weekStart||option.dataset.startOn;
        weekStart ||= explicit?eamsStart('weekStart '+explicit):eamsStart(option.textContent);
      }
      const scripts=[];
      for(const script of doc.querySelectorAll('script')){
        const body=script.textContent||'';
        weekStart ||= eamsStart(body);
        if(body.includes('TaskActivity'))scripts.push(...parseEamsTaskActivities(body));
      }
      for(const row of state.rows.length?state.rows:scripts)activities.set(JSON.stringify(row),row);
      for(const table of doc.querySelectorAll('table')){
        if(!visible(table)||table.querySelector('table')||!table.innerText.includes('节次'))continue;
        const rows=[];
        for(const [i,tr] of Array.from(table.rows).slice(0,80).entries()){
          const row=rows[i]||=[];
          let col=0;
          for(const cell of tr.cells){
            while(row[col]!=null)col++;
            if(col>=24)break;
            const value=cell.innerText.trim().slice(0,2000);
            for(let r=i;r<Math.min(80,i+cell.rowSpan);r++){
              const dst=rows[r]||=[];
              for(let c=col;c<Math.min(24,col+cell.colSpan);c++)dst[c]=value;
            }
            col+=cell.colSpan;
          }
        }
        if(rows.some(row=>row.filter(x=>/^(星期|周)[一二三四五六日天]$/.test(x)).length>=5)
          &&rows.some(row=>row.some(x=>/\S[\s\S]*[（(]\s*第?\d{1,2}(?:周|[,，、\s–-]|[)）])/.test(x)&&!/\d:\d\d/.test(x))))tables.push(rows);
      }
      for(const frame of doc.querySelectorAll('frame,iframe'))try{visit(frame.contentDocument);}catch{}
    }
    visit(document);
    if(!tables.length&&!activities.size&&options.auto&&!window.__qiluOpenedCourses&&!/\/(?:login|cas|oauth|sso)/i.test(location.pathname)){
      for(const doc of docs){
        const menu=doc.querySelector('a[href*="courseTableForStd.action"],[onclick*="courseTableForStd.action"]')
          ||[...doc.querySelectorAll('a,button,[role=menuitem],[role=button],[onclick]')]
            .find(node=>/^(我的课表|学生课表)$/.test(node.textContent.trim()));
        if(menu){
          window.__qiluOpenedCourses=true;
          menu.click();
          break;
        }
      }
    }
    if(activities.size)tables.push([['课程名称','星期','时间段','周次','教室'],...[...activities.values()].map(row=>
      [row.name,'周'+'一二三四五六日'[row.weekday-1],row.start+'-'+row.end,row.weeks.join(','),row.location])]);
    return tables.length?{tables,source:'hunnu-eams',fullWeeks:true,weekStart,state:'signed-in'}:empty;
  }
  if(mode==='courses'&&location.origin==='https://jwglnew.hunnu.edu.cn'&&location.pathname.startsWith('/eams/'))
    return JSON.stringify(captureEams());
  if(location.origin!=='https://jwglnew.hunnu.edu.cn'||!location.pathname.startsWith('/app-web/'))return JSON.stringify(empty);
  const weekdays='一二三四五六日';
  const roomName=value=>String(value??'').trim().normalize('NFKC').replace(/^(.{2,20}?)\1/,'$1');
  const courseSelector='app-page-common-course-table';
  const activeCoursePage=()=>{
    const pages=[...document.querySelectorAll(courseSelector)];
    return pages.find(visible)||(pages.length?null:document);
  };
  const courseScope=mode==='courses'?activeCoursePage():null;
  const weekPattern=/(?:第\s*)?(\d{1,2})\s*(?:教学)?周/;
  const readWeek=label=>{
    const week=Number(label.match(weekPattern)?.[1]||(/^\d{1,2}$/.test(label)?label:0));
    return week>=1&&week<=52?week:0;
  };
  const shownWeek=()=>readWeek([...(activeCoursePage()?.querySelectorAll('.week-text')||[])].map(text).find(Boolean)||'');
  const onCoursePage=()=>Boolean(courseScope&&courseScope!==document
    ||/(?:^|\/)new-course-table(?:[/?]|$)/.test(location.hash));
  const dayMs=86400000;
  const addDays=(value,days)=>new Date(Date.parse(value)+days*dayMs).toISOString().slice(0,10);
  const readDate=value=>{
    const raw=String(value??'').trim();
    const timestamp=typeof value==='number'||/^-?\d{11,16}$/.test(raw);
    if(timestamp||/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)){
      const instant=new Date(timestamp?Number(raw):Date.parse(raw));
      return Number.isFinite(+instant)?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(instant):'';
    }
    const date=raw.match(/^\d{4}([-\/])\d{2}\1\d{2}(?=$|T|\s)/)?.[0].replaceAll('/','-');
    const parsed=date&&new Date(date+'T00:00:00Z');
    return parsed&&Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===date?date:'';
  };
  const weekNumbers=value=>{
    const description=String(value??'').normalize('NFKC').replace(/\s/g,'');
    const parity=description.match(/\(([单双])(?:数)?周?\)$/)?.[1];
    const result=new Set();
    for(const piece of description.split(/[,、;]+/)){
      const span=piece.match(/^第?(\d{1,2})(?:[-–—~至](\d{1,2}))?周?(?:\(?([单双])(?:数)?周?\)?)?$/);
      if(!span)continue;
      const from=Number(span[1]),to=Number(span[2]||span[1]),kind=span[3]||parity;
      if(from<1||to>52)continue;
      for(let week=from;week<=to;week++)if(!kind||week%2===(kind==='单'?1:0))result.add(week);
    }
    return [...result];
  };
  const termBounds=term=>{
    if(!term.start||term.end&&term.end<term.start)return null;
    const calculated=term.end?Math.floor((Date.parse(term.end)-Date.parse(term.start))/(7*dayMs))+1:20;
    const weeks=Math.min(24,Math.max(1,Math.floor(term.weeks||calculated)));
    return {...term,weeks,end:term.end||addDays(term.start,7*weeks-1)};
  };
  const weekOf=(date,term)=>date&&term.start?Math.floor((Date.parse(date)-Date.parse(term.start))/(7*dayMs))+1:0;
  const compactRows=entries=>{
    const groups=new Map();
    for(const {row,weeks} of entries){
      if(!weeks.length)continue;
      const key=JSON.stringify([row[0],row[1],row[2],row[4],row[5]]);
      if(!groups.has(key))groups.set(key,{row,weeks:new Set()});
      for(const week of weeks)groups.get(key).weeks.add(week);
    }
    return [...groups.values()].map(({row,weeks})=>[row[0],row[1],row[2],[...weeks].sort((a,b)=>a-b).join(','),row[4],...(row[5]?[row[5]]:[])]);
  };
  if(mode==='courses'){
    const state=window.__qiluCourseCapture ||= {rows:new Map(),visibleRows:new Map(),term:{},terms:new Map(),covered:new Set(),installed:false};
    if(!state.installed){
      state.installed=true;
      let request=null,generation=0;
      const xhrRequests=new WeakMap();
      const fetch=window.fetch;
      const endpoint=address=>{
        try {
          const url=new URL(address,location.href);
          if(url.origin!==location.origin||url.username||url.password)return null;
          if(/\/get-course-tables\/?$/.test(url.pathname)&&(url.pathname.startsWith('/app-ws/')||
            /^\/course\/schedule\/get-course-tables\/?$/.test(url.pathname)))return {url:url.origin+url.pathname,course:true};
          if(/\/semester(?:\/|$)/i.test(url.pathname)||
            url.pathname.startsWith('/app-ws/')&&/\/(?:course|lesson|term|school-calendar)/i.test(url.pathname))return {course:false};
        }catch{}
        return null;
      };
      const track=(target,body,token)=>{
        if(!target?.course)return null;
        try{
          const params=typeof body==='string'?new URLSearchParams(body):body;
          const semesterId=params?.get('semester_id'),bizType=params?.get('biz_type_id');
          if(!semesterId||!bizType||semesterId.length>64||bizType.length>64)return null;
          token=params.get('token')||token||'';
          const key=[target.url,semesterId,bizType].join('|');
          if(request&&request.key!==key||request?.token&&token&&request.token!==token){
            generation++;
            state.collectedWeeks?.clear();state.rows.clear();state.visibleRows.clear();state.visibleWeeks?.clear();state.covered.clear();
            state.scan?.controller?.abort();
            state.scan=null;state.truncated=false;
          }
          if(request?.key!==key)state.covered.clear();
          request={key,generation,url:target.url,semesterId,bizType,token:token||(request?.key===key?request.token:'')};
          return {...request,start:readDate(params.get('start_date')),end:readDate(params.get('end_date')),week:shownWeek()};
        }catch{return null;}
      };
      const clock=value=>{
        const match=String(value??'').match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
        return match&&Number(match[1])<24?match[1].padStart(2,'0')+':'+match[2]:'';
      };
      const courseRow=value=>{
        const name=String(value?.course_name??value?.courseName??value?.lessonName??'').trim().slice(0,100);
        if(!name)return null;
        const date=readDate(value.date);
        const marked=String(value.weekday??value.dayOfWeek??'').trim();
        const day=date?(new Date(date+'T00:00:00Z').getUTCDay()+6)%7:
          /^[1-7]$/.test(marked)?Number(marked)-1:marked?weekdays.indexOf(marked.at(-1).replace('天','日')):-1;
        const startUnit=Number(value.start_unit??value.startUnit)||0,endUnit=Number(value.end_unit??value.endUnit)||0;
        const start=clock(value.start_time??value.startTime)||starts[startUnit-1];
        const end=clock(value.end_time??value.endTime)||ends[endUnit-1];
        if(day<0||!start||!end||start>=end)return null;
        const rooms=(Array.isArray(value.rooms)?value.rooms:[value.rooms]).slice(0,10).map(room=>{
          if(typeof room==='string')return roomName(room);
          const building=String(room?.building??'').trim();
          const name=String(room?.name??room?.room_name??room?.roomName??'').trim();
          return roomName(building&&name.includes(building)?name:building+name);
        }).filter(Boolean);
        const location=[...new Set(rooms.length?rooms:[value.room_name,value.roomName,value.classroom,value.room,value.place,value.location]
          .filter(room=>typeof room==='string').map(roomName).filter(Boolean))].join(' / ').slice(0,100);
        const lessonId=String(value.lesson_id??value.lessonId??'').slice(0,80);
        const extra=lessonId||startUnit||endUnit?{lessonId,startUnit,endUnit}:null;
        return {date,weeks:weekNumbers(value.weeks??value.week_indexes??value.weekIndexes??value.week),
          row:[name,'周'+weekdays[day],start+'-'+end,'',location,...(extra?[extra]:[])]};
      };
      const unpack=value=>{
        if(typeof value!=='string')return value;
        if(value.length>4000000)return null;
        try{return JSON.parse(value);}catch{}
        const base64=value.replace(/\s+/g,'').replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,'');
        if(!/^[A-Za-z0-9+/]+$/.test(base64))return null;
        const bytes=Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length/4)*4,'=')),letter=>letter.charCodeAt(0));
        return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      };
      const selectedTerm=()=>state.terms.get(request?.semesterId)||(request&&state.term.id&&state.term.id!==request.semesterId?{}:state.term);
      state.selectedTerm=selectedTerm;
      const receive=(target,data,metadata=null)=>{
        if(!target||metadata&&(metadata.key!==request?.key||metadata.generation!==request?.generation))return null;
        try{
          if(typeof data==='string'){
            if(data.length>4000000)return null;
            data=JSON.parse(data);
          }
          if(data?.err_code!==undefined&&!['00000','0'].includes(String(data.err_code)))return null;
          data=data?.business_data!==undefined?unpack(data.business_data):data;
          if(!data||typeof data!=='object')return null;
          const rows=[];
          let recognized=Array.isArray(data);
          const visit=(value,depth=0)=>{
            if(!value||typeof value!=='object'||depth>12)return;
            if(Array.isArray(value)){
              recognized=true;
              for(const item of value)visit(item,depth+1);
              return;
            }
            const course=courseRow(value);
            if(course){rows.push(course);recognized=true;return;}
            if(metadata?.signed){
              for(const child of Object.values(value))visit(child,depth+1);
              return;
            }
            const start=readDate(value.startDate??value.start_date??value.weekStart);
            const end=readDate(value.endDate??value.end_date);
            const currentId=value.cur_semester_id??value.curSemesterId;
            const rawId=currentId??value.semester_id??value.semesterId??value.id;
            const id=rawId==null?'':String(rawId).slice(0,64);
            const weeks=Number(value.weeks??value.weekCount);
            const weekday=Number(value.weekStartDay??value.week_start_day);
            if(currentId!=null)state.term.id=id;
            if(start){
              const observed={start,...(end?{end}:{}),...(weeks>=1&&weeks<=52?{weeks}:{}),
                ...(Number.isInteger(weekday)&&weekday>=0&&weekday<=7?{weekStartDay:weekday}:{}),...(id?{id}:{})};
              if(id)state.terms.set(id,{...state.terms.get(id),...observed});
              if(!id||id===state.term.id||!state.term.start||value.isCurrent===true||value.current===true||value.is_current===1)
                state.term={...state.term,...observed};
            }
            for(const child of Object.values(value))visit(child,depth+1);
          };
          visit(data);
          if(!recognized)return null;
          const term=metadata?.term||selectedTerm();
          const week=weekOf(metadata?.start,term)||metadata?.week||shownWeek();
          const observedWeeks=new Set();
          for(const entry of rows){
            const occurrenceWeek=weekOf(entry.date,term);
            const usable=occurrenceWeek>=1&&occurrenceWeek<=52?occurrenceWeek:0;
            if(metadata?.signed&&entry.date&&(entry.date<metadata.start||entry.date>metadata.end))continue;
            const singleWeek=metadata?.signed&&metadata.week;
            const exact=usable&&metadata?[usable]:singleWeek&&entry.weeks.length?entry.weeks.filter(number=>number===singleWeek)
              :entry.weeks.length?entry.weeks:week?[week]:[];
            for(const number of exact)observedWeeks.add(number);
            if(entry.date&&!term.start&&metadata){
              entry.useDate=true;
            }
            if(!exact.length&&entry.date&&!term.start){
              // The semester response can arrive after the weekly response.
              if(state.rows.size>=2500)state.truncated=true;
              else state.rows.set(JSON.stringify(entry),entry);
              continue;
            }
            if(!exact.length)continue;
            const normalized={...entry,weeks:exact};
            const key=JSON.stringify(normalized);
            if(state.rows.size<2500||state.rows.has(key))state.rows.set(key,normalized);
            else state.truncated=true;
          }
          if(metadata?.start&&metadata.end&&metadata.end>=metadata.start&&metadata.end<=addDays(metadata.start,6)){
            state.covered.add(metadata.start+'|'+metadata.end);
            if(week>=1&&week<=52)state.covered.add(week);
          }
          return [...observedWeeks];
        }catch{return null;}
      };
      if(fetch)window.fetch=function(input,init){
        const address=typeof input==='string'||input instanceof URL?input:input?.url;
        const target=endpoint(address);
        const method=String(init?.method||input?.method||'GET').toUpperCase();
        let metadata;
        if(target?.course&&method==='POST'){
          const headers=new Headers(init?.headers||input?.headers);
          const token=headers.get('token');
          if(init?.body!=null)metadata=track(target,init.body,token);
          else if(typeof input?.clone==='function')metadata=input.clone().text().then(body=>track(target,body,token),()=>null);
        }
        const pending=fetch.apply(this,arguments);
        pending.then(async response=>{
          const kind=endpoint(response.url);
          if(kind&&response.ok)receive(kind,await response.clone().text(),await metadata);
        }).catch(()=>{});
        return pending;
      };
      if(typeof XMLHttpRequest!=='undefined'){
        const prototype=XMLHttpRequest.prototype;
        const open=prototype.open,header=prototype.setRequestHeader,send=prototype.send;
        if(open)prototype.open=function(method,address){
          const target=endpoint(address);
          xhrRequests.set(this,{target,method:String(method).toUpperCase(),token:''});
          return open.apply(this,arguments);
        };
        if(header)prototype.setRequestHeader=function(name,value){
          const record=xhrRequests.get(this);
          if(record?.target?.course&&String(name).toLowerCase()==='token')record.token=String(value);
          return header.apply(this,arguments);
        };
        prototype.send=function(body){
          const record=xhrRequests.get(this);
          const metadata=record?.method==='POST'?track(record.target,body,record.token):null;
          xhrRequests.delete(this);
          this.addEventListener('load',()=>{
            try{
              const kind=endpoint(this.responseURL);
              if(!kind||this.status<200||this.status>=300)return;
              if(this.responseType==='json')receive(kind,this.response,metadata);
              else if(!this.responseType||this.responseType==='text')receive(kind,this.responseText,metadata);
            }catch{}
          },{once:true});
          return send.apply(this,arguments);
        };
      }
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      const credentials=()=>{
        try{
          const user=JSON.parse(localStorage.getItem('currentUser')||'null');
          if(typeof user?.dynamicSecret==='string'&&user.dynamicSecret&&(!user.token||!request?.token||user.token===request.token)){
            const token=user.token||request?.token;
            if(typeof token==='string'&&token)return {secret:user.dynamicSecret,token};
          }
        }catch{}
        return null;
      };
      const chooseWeek=async(week,active)=>{
        const title=[...(activeCoursePage()?.querySelectorAll('ion-title')||[])].find(node=>visible(node)&&readWeek(text(node)));
        if(!title)return false;
        title.click();
        let picker;
        for(let attempt=0;attempt<8&&active();attempt++){
          await wait(120);
          picker=[...document.querySelectorAll('.picker-semester-week')].find(visible);
          if(picker)break;
        }
        if(!picker||!active())return false;
        const ranges=[...picker.querySelectorAll('ion-picker-column,.picker-col,[role=listbox]')].filter(column=>
          /周/.test(text(column))||column.matches('[name=week],.week-column'));
        const column=ranges.at(-1)||[...picker.querySelectorAll('ion-picker-column,.picker-col,[role=listbox]')].at(-1)||picker;
        const option=[...column.querySelectorAll('button,[role=option],ion-picker-column-option,.picker-opt')]
          .find(node=>visible(node)&&!node.disabled&&node.getAttribute('aria-disabled')!=='true'&&readWeek(text(node))===week);
        const confirm=[...picker.querySelectorAll('button,[role=button],ion-button')].find(node=>visible(node)&&/^(?:确定|完成)$/.test(text(node)));
        if(!option||!confirm){
          [...picker.querySelectorAll('button,[role=button],ion-button')].find(node=>visible(node)&&/^取消$/.test(text(node)))?.click();
          return false;
        }
        option.click();
        await wait(180);
        if(!active())return false;
        confirm.click();
        for(let attempt=0;attempt<18&&active();attempt++){
          await wait(120);
          if(shownWeek()===week&&(state.covered.has(week)||!request&&state.visibleWeeks?.has(week)))return true;
        }
        return false;
      };
      state.autoSemesterFetch=(restart=false)=>{
        if(!onCoursePage()||state.scan?.running||state.scan&&!restart)return;
        const term=termBounds(selectedTerm()),auth=credentials();
        if(request&&auth&&!term){
          state.termWaitSince ||= Date.now();
          if(Date.now()-state.termWaitSince<2200)return;
        }
        if(!request&&!shownWeek())return;
        if(!request&&!restart){
          state.pickerReadyAt ||= Date.now();
          if(Date.now()-state.pickerReadyAt<1800)return;
        }
        const signed=Boolean(request&&auth&&term&&fetch);
        const total=Math.min(22,term?.weeks||20);
        const scan={running:true,complete:false,done:0,total,week:1,controller:null};
        state.scan=scan;
        const initial=request;
        const active=()=>scan===state.scan&&scan.running&&(!initial||initial.key===request?.key&&initial.generation===request?.generation)&&
          (Boolean(activeCoursePage()&&activeCoursePage()!==document)||/(?:^|\/)new-course-table(?:[/?]|$)/.test(location.hash));
        const query=async(start,end,week)=>{
          const controller=new AbortController();
          scan.controller=controller;
          const timer=setTimeout(()=>controller.abort(),4000);
          try{
            const current=credentials();
            if(!current||!active())return null;
            const body=signQuery({token:current.token,semester_id:initial.semesterId,biz_type_id:initial.bizType,
              start_date:start,end_date:end},current.secret);
            const response=await fetch.call(window,initial.url,{method:'POST',body,credentials:'same-origin',redirect:'error',
              headers:{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8',token:current.token},signal:controller.signal});
            if(!response.ok||!active()||endpoint(response.url)?.url!==initial.url)return null;
            const value=await response.text();
            return active()?receive({course:true},value,{key:initial.key,generation:initial.generation,start,end,week,term,signed:true}):null;
          }catch{return null;}
          finally{clearTimeout(timer);if(scan.controller===controller)scan.controller=null;}
        };
        const run=async()=>{
          if(signed){
            const whole=await query(term.start,term.end,0);
            if(!active())return;
            if(whole?.length>=2&&!state.truncated){scan.done=total;scan.complete=true;return;}
          }
          let complete=!(signed&&term.weeks>total);
          for(let week=1;week<=total&&active();week++){
            scan.week=week;
            if(signed){
              const start=addDays(term.start,(week-1)*7),end=addDays(start,6)<term.end?addDays(start,6):term.end;
              if(end<start){complete=false;break;}
              if(restart||!state.covered.has(start+'|'+end)){
                await wait(120);
                let result=await query(start,end,week);
                if(result===null&&active()){await wait(120);result=await query(start,end,week);}
                if(result===null){complete=false;break;}
              }
            }else if(!state.covered.has(week)&&!(!request&&shownWeek()===week&&state.visibleWeeks?.has(week))){
              if(!await chooseWeek(week,active)){complete=false;break;}
            }
            scan.done=week;
          }
          scan.complete=active()&&complete&&scan.done===total&&!state.truncated;
        };
        run().catch(()=>{}).finally(()=>{scan.running=false;});
      };
    }
    if(action==='cancel'){
      if(state.scan){state.scan.running=false;state.scan.controller?.abort();state.scan=null;}
      return JSON.stringify(empty);
    }
    if(action==='observe')return JSON.stringify(empty);
  }
  const scope=document.querySelector?.('app-page-student-exam-grade,app-page-common-course-table')||document;
  const rows=[];
  const from=(node,selector)=>text(node.querySelector(selector));
  const parts=(value,pattern)=>value.match(pattern)?.[1]?.trim()||'';
  const grade=/^(?:\d{1,3}(?:\.\d{1,4})?|优(?:秀)?|良(?:好)?|中(?:等)?|(?:不)?及格|(?:不)?合格|(?:未)?通过|(?:缺考|缓考|免修|旷考))$/;
  let header,gpa='';
  if(mode==='grades') {
    header=['课程名称','成绩','学分','绩点','学期'];
    gpa=from(document,'.left-gpa-content');
    for(const node of scope.querySelectorAll('.lesson-grade,ion-card,ion-item,[role=listitem]')) {
      const value=text(node);
      if(!value)continue;
      const name=from(node,'.lesson-name,[data-course-name]')||parts(value,/(?:课程名称|课程名|科目)\s*:\s*([^\n,;，；]+?)(?=\s+(?:总评成绩|成绩|学分|绩点)\s*:|[\n,;，；]|$)/);
      const score=from(node,'.score,[data-score]')||parts(value,/(?:总评成绩|课程成绩|成绩|分数)\s*:\s*([^\s,;，；]+)/);
      if(!name||!grade.test(score))continue;
      rows.push([name,score,parts(value,/学分\s*:\s*(\d+(?:\.\d+)?)/),parts(value,/绩点\s*:\s*(\d+(?:\.\d+)?)/),
        text(node.closest('.semester-lesson-grade-box')?.querySelector('.semester-box-content'))||parts(value,/学期\s*:\s*([^\n,;，；]+)/)]);
    }
  } else if(mode==='exams') {
    header=['课程名称','考试时间','考场'];
    for(const node of document.querySelectorAll('.task-item-box,ion-card,ion-item,[role=listitem]')) {
      const value=text(node);
      const name=from(node,'.task-name')||parts(value,/(?:课程名称|考试科目|考试名称)\s*:\s*([^\n,;，；]+)/);
      const timing=from(node,'.task-time')||parts(value,/(?:考试时间|开考时间)\s*:\s*([^\n,;，；]+)/);
      if(name&&/\d{4}[-/年]\d{1,2}[-/月]\d{1,2}.*\d{1,2}:\d{2}/.test(timing))
        rows.push([name,timing,from(node,'.task-place')||parts(value,/(?:考场|考试地点)\s*:\s*([^\n,;，；]+)/)]);
    }
  } else if(mode==='courses') {
    header=['课程名称','星期','时间段','周次','教室'];
    const range=/((?:[01]?\d|2[0-3]):[0-5]\d\s*[-–—~至]\s*(?:[01]?\d|2[0-3]):[0-5]\d)/;
    const week=String(shownWeek()||1);
    const center=cell=>{
      const rect=cell.getBoundingClientRect?.();
      return rect?.width>0?rect.left+rect.width/2:null;
    };
    const headings=[...(courseScope?.querySelectorAll('tr.ct-title td.ct-course')||[])].filter(visible)
      .map(cell=>({day:parts(text(cell),/((?:周|星期)[一二三四五六日天])/),x:center(cell)}));
    const positioned=headings.filter(heading=>heading.day&&heading.x!==null);
    const remaining=[];
    [...(courseScope?.querySelectorAll('tr.ct-content')||[])].filter(visible).forEach((row,index)=>{
      let column=0;
      const ordinal=Number(parts(from(row,'.ct-unit'),/^第?\s*(\d{1,2})(?:\s*节)?$/))||index+1;
      for(const cell of row.querySelectorAll('td.ct-course')) {
        if(!visible(cell))continue;
        const span=Math.max(1,cell.rowSpan||1),x=center(cell);
        let day;
        if(positioned.length&&x!==null){
          day=positioned.reduce((closest,heading)=>
            Math.abs(heading.x-x)<Math.abs(closest.x-x)?heading:closest).day;
        }else{
          while(remaining[column]>0){remaining[column]--;column++;}
          day=headings[column]?.day;
          remaining[column++]=span-1;
        }
        if(!day)continue;
        const timing=parts(from(row,'.ct-unit'),range)||(starts[ordinal-1]&&ends[ordinal+span-2]?starts[ordinal-1]+'-'+ends[ordinal+span-2]:'');
        if(!timing)continue;
        for(const course of cell.querySelectorAll('.ct-cell')) {
          if(!visible(course))continue;
          let name='', rooms=[], metadata=false, lineBreak=false;
          const append=()=>{
            if(name.trim())rows.push([name.trim().slice(0,80),day,timing,week,rooms.join(' / ')]);
            name='';rooms=[];metadata=false;lineBreak=false;
          };
          function visit(node) {
            if(node.nodeType===3) {
              const value=node.textContent.trim();
              if(value){if((metadata||lineBreak)&&name.trim())append();name+=node.textContent;}
              return;
            }
            if(node.nodeType!==1)return;
            if(node.tagName==='BR'){if(metadata)append();else lineBreak=true;return;}
            if(!visible(node))return;
            if(node.matches('.building-room,.building-group')){
              if(node.matches('.building-room')&&text(node))rooms.push(roomName(text(node)));
              metadata=true;
              return;
            }
            for(const child of node.childNodes)visit(child);
          }
          for(const child of course.childNodes)visit(child);
          append();
        }
      }
      while(remaining[column]>0){remaining[column]--;column++;}
    });
    for(const node of courseScope?.querySelectorAll('ion-card,ion-item,[role=listitem]')||[]) {
      const value=text(node);
      const name=from(node,'.course-name,[data-course-name]')||parts(value,/(?:课程名称|课程名|科目)\s*:\s*([^\n,;，；]+?)(?=\s+(?:上课时间|星期|周次|教室)\s*:|[\n,;，；]|$)/);
      const day=parts(value,/((?:星期|周)[一二三四五六日天])/);
      const timing=parts(value,range),weeks=parts(value,/(?:上课周|周次|第)\s*:?\s*(\d{1,2}(?:\s*[-–至,、，]\s*\d{1,2})*)\s*周?/)||week;
      if(name&&day&&timing&&weeks)rows.push([name,'周'+weekdays[(day.endsWith('天')?6:weekdays.indexOf(day.at(-1)))],timing,weeks,
        roomName(parts(value,/(?:上课地点|地点|教室)\s*:\s*([^\n,;，；]+)/))]);
    }
  }
  const unique=[...new Map(rows.map(row=>[JSON.stringify(row),row])).values()].slice(0,mode==='courses'?2500:350);
  if(mode==='courses'){
    const state=window.__qiluCourseCapture;
    state.visibleWeeks ||= new Set();
    if(shownWeek()&&unique.length)state.visibleWeeks.add(shownWeek());
    if(options.accumulate||options.auto)for(const row of unique){
      if(state.visibleRows.size<2500)state.visibleRows.set(JSON.stringify(row),row);
    }
    if(options.auto||action==='semester')state.autoSemesterFetch(action==='semester');
    const term=state.selectedTerm();
    const official=compactRows([...state.rows.values()].map(entry=>{
      const dated=weekOf(entry.date,term);
      return {...entry,weeks:dated>=1&&dated<=52&&(entry.useDate||!entry.weeks.length)?[dated]:entry.weeks};
    }));
    if(action==='read-week'||action==='review-weeks'){
      if(state.scan){state.scan.running=false;state.scan.controller?.abort();state.scan=null;}
      const weeks=state.collectedWeeks ||= new Map();
      const addedWeek=shownWeek();
      if(action==='read-week'||!weeks.size){
        if(!addedWeek)return JSON.stringify({...empty,state:'week-missing'});
        const matching=official.filter(row=>weekNumbers(row[3]).includes(addedWeek));
        const snapshot=matching.length?matching:unique;
        if(!snapshot.length&&!state.covered.has(addedWeek)&&!courseScope?.querySelector?.('tr.ct-content'))return JSON.stringify({...empty,state:'week-missing'});
        weeks.set(addedWeek,snapshot.map(row=>({row,weeks:[addedWeek]})));
      }
      const collectedWeeks=[...weeks.keys()].sort((a,b)=>a-b);
      const entries=[...weeks.values()].flat();
      if(action==='read-week')return JSON.stringify({state:'week-added',addedWeek,collectedWeeks,rowCount:entries.length});
      const merged=compactRows(entries);
      return JSON.stringify({state:'week-review',collectedWeeks,tables:merged.length?[[header,...merged]]:[],
        source:'accumulated',fullWeeks:false,weekStart:term.start,termEnd:term.end,termWeeks:termBounds(term)?.weeks,semesterId:term.id});
    }
    const scan=state.scan;
    const captured=official.length?official:state.visibleRows.size?compactRows([...state.visibleRows.values()].map(row=>({row,weeks:weekNumbers(row[3])}))):unique;
    const historicalFull=official.some(row=>weekNumbers(row[3]).length>1);
    const fullWeeks=scan?scan.complete:(!options.auto&&historicalFull&&!state.truncated);
    return JSON.stringify({tables:captured.length?[[header,...captured]]:[],gpa:'',state:captured.length?'signed-in':'unknown',
      source:official.length?'official':state.visibleRows.size?'accumulated':'visible',fullWeeks,
      semesterComplete:Boolean(scan?.complete),autoProgress:scan?{running:scan.running,done:scan.done,total:scan.total,week:scan.week}:undefined,
      manualWeeks:Boolean(scan&&!scan.running&&!scan.complete),weekStart:term.start,termEnd:term.end,semesterId:term.id,termWeeks:termBounds(term)?.weeks||term.weeks,termWeekStartDay:term.weekStartDay,
      canAccumulate:Boolean(shownWeek())});
  }
  return JSON.stringify({tables:unique.length?[[header,...unique]]:[],gpa:/^\d+(?:\.\d+)?$/.test(gpa)?gpa:'',
    state:unique.length?'signed-in':'unknown'});
})
