(function(){
  'use strict';
  const clean=v=>String(v??'').trim();
  const esc=v=>clean(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const clock=v=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
  const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
  const moment=v=>typeof v==='string'&&v.length===16&&date(v.slice(0,10))&&v[10]==='T'&&clock(v.slice(11));
  const bounded=(v,max=100)=>clean(v).slice(0,max);
  const range=v=>{const m=clean(v).match(/(\d{1,2}:\d{2})\s*[-—–~～至到]\s*(\d{1,2}:\d{2})/);if(!m)return null;const start=m[1].padStart(5,'0'),end=m[2].padStart(5,'0');return clock(start)&&clock(end)&&start<end?{start,end}:null;};
  const favoriteKey=r=>r.building+'|'+r.name;
  const roomId=r=>[r.building,r.name,r.date,r.start,r.end].join('|');
  function localDate(value) {
    const parts=clean(value).match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
    if(!parts)return '';
    const day=parts.slice(1).map((part,index)=>index?part.padStart(2,'0'):part).join('-');
    return date(day)?day:'';
  }
  function parseRooms(tables=[],text='',selectedDate='') {
    const rows=[];
    function add(building,name,capacity,day,span,status='') {
      const slot=range(span);building=bounded(building);name=bounded(name);
      if(!slot||!date(day)||!name||/占用|有课|不空闲|停用|关闭|已预约|不可用|非空闲/.test(status))return;
      const seats=Number(clean(capacity).replace(/座(?:位)?/g,''));
      const row={building:building||'未标注楼栋',name,capacity:Number.isInteger(seats)&&seats>0&&seats<=5000?seats:null,date:day,...slot};
      row.id=roomId(row);rows.push(row);
    }
    for(const table of tables.slice(0,12)) {
      const index=table.slice(0,12).findIndex(row=>row.some(v=>/教室|房间/.test(clean(v)))&&row.some(v=>/时段|空闲时间|可用时间|开始/.test(clean(v))));
      if(index<0)continue;
      const headers=table[index].map(clean),col=re=>headers.findIndex(h=>re.test(h));
      const building=col(/教学楼|楼栋|建筑/),name=col(/教室|房间/),capacity=col(/座位|容量|座数/),day=col(/日期/),slot=col(/时段|空闲时间|可用时间/),start=col(/开始/),end=col(/结束/),status=col(/状态/);
      const occupiedTable=headers.some(header=>/占用|已约/.test(header));
      for(const row of table.slice(index+1,1201)) {
        const statusText=clean(row[status]);
        const span=slot>=0?row[slot]:clean(row[start])+'-'+clean(row[end]);
        if(occupiedTable&&!/空闲|可用/.test((headers[slot]||'')+statusText))continue;
        add(row[building],row[name],row[capacity],localDate(row[day])||(clean(row[day])?'':selectedDate),span,statusText);
      }
    }
    for(const line of clean(text).normalize('NFKC').split(/[\n；;]/).slice(0,1200)) {
      const slot=range(line),place=line.match(/^\s*(\S+?(?:楼|学院|学馆|教学区))\s*([A-Za-z]?\d{2,5}[A-Za-z]?)/),seats=line.match(/(\d+)\s*座/),day=line.match(/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?/);
      if(slot&&place)add(place[1],place[2],seats?.[1],day?localDate(day[0]):selectedDate,slot.start+'-'+slot.end,line);
    }
    return [...new Map(rows.map(r=>[r.id,r])).values()].slice(0,1200);
  }
  function filterRooms(rows,{building='',date:day='',start='',end='',favorites=null}={}) {
    return rows.filter(r=>(!building||r.building===building)&&(!day||r.date===day)&&(!start||r.start<=start)&&(!end||(start===end?r.end>end:r.end>=end))&&(!favorites||favorites.includes(favoriteKey(r))));
  }
  function toggleFavorite(favorites,room){const key=favoriteKey(room);return favorites.includes(key)?favorites.filter(x=>x!==key):[...favorites,key].slice(-200);}
  function normalizeState(state={}) {
    const r=state.rooms||{};
    const cache=Array.isArray(r.cache)?r.cache.filter(row=>row&&date(row.date)&&clock(row.start)&&clock(row.end)&&row.start<row.end&&typeof row.name==='string'&&typeof row.building==='string').slice(0,1200).map(row=>{
      const item={building:bounded(row.building)||'未标注楼栋',name:bounded(row.name),date:row.date,start:row.start,end:row.end,capacity:Number.isInteger(row.capacity)&&row.capacity>0&&row.capacity<=5000?row.capacity:null};
      return {...item,id:roomId(item)};
    }):[];
    return {rooms:{cache,favorites:Array.isArray(r.favorites)?r.favorites.filter(x=>typeof x==='string').map(x=>bounded(x,201)).slice(0,200):[],updatedAt:bounded(r.updatedAt),demo:r.demo===true,campusId:bounded(r.campusId,32),liveCache:r.liveCache&&typeof r.liveCache==="object"?r.liveCache:null}};
  }

  const roomPeriods={p12:[1,2],p34:[3,4],p56:[5,6],p78:[7,8],p910:[9,10],p1113:[11,12,13],
    morning:[1,2,3,4],afternoon:[5,6,7,8,9,10],evening:[11,12,13]};
  const roomClocks=['08:00','08:55','10:00','10:55','14:00','14:55','16:00','16:55','17:50','18:45','19:00','19:55','20:50'];
  function currentRoomUnit(time) {
    if(!clock(time)) return 0;
    const minute=Number(time.slice(0,2))*60+Number(time.slice(3));
    return roomClocks.reduce((unit,start,index)=>{
      const begin=Number(start.slice(0,2))*60+Number(start.slice(3));
      return minute>=begin&&minute<begin+45?index+1:unit;
    },0);
  }
  const roomTitle=({building,name})=>name.includes(building)?name:[building,name].filter(Boolean).join(' ');
  const sportsRoom=(name='',type='')=>/体育馆|体育场|运动场|泳池/.test(type)
    ||/体育场|体育馆|篮球场|篮球馆|乒乓球馆|健美操馆|健身馆|武术馆|网球场|羽毛球|田径场|操场|游泳|泳池/.test(name);
  function normalizeLiveRooms(rows,dateValue,includeSports=false) {
    const data=(Array.isArray(rows)?rows:[]).find(day=>day?.date===dateValue&&Number(day.max_unit)===13);
    if(!Array.isArray(data?.rooms)) return [];
    return data.rooms.flatMap(row=>{
      const name=bounded(row?.room_name), building=bounded(row?.building_name), bitmap=row?.occupy_units;
      const capacity=Number(row?.room_capacity);
      if((!includeSports&&sportsRoom(name,bounded(row?.room_type)))||!name||!building||!row.room_id||!Number.isInteger(capacity)||capacity<=1||/待定|虚拟教室|校外实践|线上教学/.test(name)||!/^[01]{13}$/.test(bitmap)) return [];
      return [{id:String(row.room_id),name,building,bitmap,capacity,floor:bounded(row.floor),type:bounded(row.room_type),date:dateValue}];
    });
  }
  function freePeriods(bitmap) {
    if(!/^[01]{13}$/.test(bitmap)) return [];
    return Array.from(bitmap.matchAll(/0+/g),match=>[match.index+1,match.index+match[0].length]);
  }
  function availableRooms(rows,units) {
    return units.length?rows.filter(row=>units.every(unit=>Number.isInteger(unit)&&unit>=1&&unit<=13&&row.bitmap[unit-1]==='0')):[];
  }

  const nowMoment=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
  function mount({roomsPanel,getState,saveState,newId,notify,saveTask,clockDay,requestRooms,borrowRoom}) {
    const view=document.createElement('dialog');view.className='campus-dialog';document.body.append(view);
    let busy=false;

    const live={campuses:[],building:'',date:clockDay(),periods:new Set(['p12']),rows:[],fetchedAt:0,loading:false,error:'',serial:0,catalogLoading:false,includeSports:false,cached:false,favoritesOnly:false};
    const labels={p12:'1–2节',p34:'3–4节',p56:'5–6节',p78:'7–8节',p910:'9–10节',p1113:'11–13节',morning:'上午',afternoon:'下午',evening:'晚上',now:'此刻空闲'};
    const currentCampus=()=>live.campuses.find(row=>String(row.id)===read().rooms.campusId)||live.campuses[0];
    function chosenUnits() {
      if(live.periods.has('now')) {
        const unit=currentRoomUnit(nowMoment().slice(11));
        return unit?[unit]:[];
      }
      return [...new Set([...live.periods].flatMap(period=>roomPeriods[period]||[]))];
    }
    function liveMarkup(rooms) {
      const selected=currentCampus();
      const chip=(action,value,name,on)=>'<button type="button" data-campus="'+action+'" data-value="'+esc(value)+'" aria-pressed="'+on+'">'+esc(name)+'</button>';
      const units=chosenUnits();
      const matches=availableRooms(live.rows,units).filter(row=>!live.favoritesOnly||rooms.favorites.includes(favoriteKey(row)));
      const sample=live.fetchedAt===-1;
      const updated=Number.isFinite(live.fetchedAt)&&live.fetchedAt>0?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit'}).format(live.fetchedAt):'';
      const status=live.error||(live.loading?'正在查询该楼栋…':live.catalogLoading?'正在加载校区…':sample?'演示数据':live.cached?'上次查询缓存 · '+updated:updated?'实时数据 · '+updated+' 获取':requestRooms?'选择教学楼查询实时数据。':'可载入实时界面演示。');
      return '<section class="panel campus-panel campus-live"><div class="campus-heading"><h2>实时空闲教室</h2><div class="campus-actions"><button class="outline" data-campus="live-refresh" '+(!requestRooms||live.loading||live.catalogLoading?'disabled':'')+'>刷新</button><button class="outline" data-campus="borrow-room">借教室申请</button></div></div>'
        +'<p class="campus-hint" role="status">'+esc(status)+'</p>'
        +(live.campuses.length?'<div class="campus-chips" aria-label="校区">'+live.campuses.map(row=>chip('live-campus',row.id,row.name,row===selected)).join('')+'</div>'
          +'<div class="campus-chips" aria-label="实时教学楼">'+(selected?.buildings||[]).map(row=>chip('live-building',row.id,row.name,String(row.id)===live.building)).join('')+'</div>':'')
        +(!requestRooms&&!sample?'<button class="outline" data-campus="live-demo">载入实时界面演示</button>':'')
        +'<div class="campus-filters">'+field('查询日期','live-date',live.date,'date')+'</div><div class="campus-chips" aria-label="节次筛选">'
        +Object.entries(labels).map(([value,name])=>chip('live-period',value,name,live.periods.has(value))).join('')
        +chip('favorites','', '只看收藏',live.favoritesOnly)+'</div>'
        +'<div class="room-key"><span><i class="free"></i>空闲</span><span><i></i>有课</span><label><input type="checkbox" name="room-sports" '+(live.includeSports?'checked':'')+'>含体育场馆</label></div>'
        +(live.periods.has('now')?'<p class="campus-hint">此刻节次按本机预设上课时刻估算。选定日期后的结果以学校安排为准。</p>':'')
        +(matches.length?'<ul class="room-list">'+matches.map(row=>{
          const periods=freePeriods(row.bitmap).map(([start,end])=>start===end?'第 '+start+' 节':'第 '+start+'–'+end+' 节').join('、');
          return '<li><div class="campus-heading"><div><h3>'+esc(roomTitle(row))+'</h3><p>'
            +esc([row.floor?'楼层 '+row.floor:'',row.capacity+' 座',row.type].filter(Boolean).join(' · '))+'</p></div><span class="campus-status">空闲</span></div>'
            +'<div class="campus-occupancy" role="img" aria-label="'+esc(periods+'空闲')+'">'+Array.from(row.bitmap,(v,i)=>'<span class="'+(v==='0'?'free':'')+'" title="第 '+(i+1)+' 节">'+(i+1)+'</span>').join('')+'</div>'
            +'<p class="campus-hint">'+esc(periods)+'空闲</p><div class="campus-row-actions">'
            +'<button class="plain" data-campus="live-favorite" data-value="'+esc(row.id)+'">'+(rooms.favorites.includes(favoriteKey(row))?'已收藏 · 取消':'收藏自习室')+'</button>'
            +'<button class="outline" data-campus="live-study" data-value="'+esc(row.id)+'">加为自习待办</button></div></li>';
        }).join('')+'</ul>':live.building&&!live.loading?'<p class="campus-hint">'+(units.length?'该时段暂无匹配教室。':'现在不在预设课堂时段。')+'</p>':'')+'</section>';
    }
    async function catalog(force=false) {
      if(!requestRooms||live.catalogLoading||(live.campuses.length&&!force)) return;
      live.catalogLoading=true;
      live.error='';
      render('rooms');
      try {live.campuses=(await requestRooms('hunnu_campuses',{force})).rows.filter(row=>row?.id&&row?.name&&Array.isArray(row.buildings));
        const saved=read().rooms.liveCache;
        if(!live.building&&saved?.buildingId&&currentCampus()?.buildings.some(row=>String(row.id)===saved.buildingId)){live.building=saved.buildingId;await queryLive();}}
      catch(error){const saved=read().rooms.liveCache;if(date(saved?.date)&&(!live.building||saved.buildingId===live.building)){live.date=saved.date;live.building=saved.buildingId;live.rows=normalizeLiveRooms(saved.rows,live.date,live.includeSports);live.fetchedAt=saved.fetchedAt;live.cached=true;}else live.error=error.message;}
      finally {live.catalogLoading=false;render('rooms');}
    }
    const livePreview=[
      {room_id:'demo1',room_name:'至善楼302教室',building_name:'至善楼',floor:'3',room_type:'多媒体',room_capacity:48,occupy_units:'0000110001100'},
      {room_id:'demo2',room_name:'305',building_name:'至善楼',floor:'3',room_type:'一般',room_capacity:60,occupy_units:'0011000000111'}
    ];
    async function queryLive(force=false) {
      const serial=++live.serial;
      live.rows=[];
      live.fetchedAt=0;
      live.cached=false;
      live.error='';
      if(!live.building||!date(live.date)) {live.loading=false;render('rooms');return;}
      if(!requestRooms) {
        live.rows=normalizeLiveRooms([{date:live.date,max_unit:13,rooms:livePreview}],live.date);
        live.fetchedAt=-1;
        render('rooms');
        return;
      }
      live.loading=true;
      render('rooms');
      try {
        const result=await requestRooms('hunnu_rooms',{date:live.date,buildingId:live.building,force,includeSports:live.includeSports});
        if(serial===live.serial) {
          live.fetchedAt=result.fetchedAt;
          live.rows=normalizeLiveRooms(result.rows,live.date,live.includeSports);
          const {rooms}=read();
          if(!live.includeSports)saveState({rooms:{...rooms,liveCache:{rows:result.rows,date:live.date,buildingId:live.building,fetchedAt:result.fetchedAt}}});
        }
      } catch(error) {
        if(serial!==live.serial)return;
        const saved=read().rooms.liveCache;
        if(saved?.date===live.date&&saved.buildingId===live.building){
          live.rows=normalizeLiveRooms(saved.rows,live.date,live.includeSports);live.fetchedAt=saved.fetchedAt;live.cached=true;
        }else live.error=error.message;
      }
      finally {if(serial===live.serial){live.loading=false;render('rooms');}}
    }

    const read=()=>getState();
    const close=()=>{if(!view.open)return false;view.close();return true;};
    view.addEventListener('close',()=>{if(!view.open){view.replaceChildren();}});
    const field=(label,name,value='',type='text')=>'<label class="field">'+label+'<input class="input" name="'+name+'" type="'+type+'" value="'+esc(value)+'" required></label>';
    function editor(kind,title,fields,button) {view.setAttribute('aria-labelledby','campus-dialog-title');view.innerHTML='<form class="editor" data-campus-form="'+kind+'"><header class="editor-header"><h2 id="campus-dialog-title">'+title+'</h2><button type="button" class="plain" data-campus="close">取消</button></header>'+fields+'<p class="field-error" role="alert" data-campus-error></p><footer class="actions"><button class="primary" type="submit">'+button+'</button></footer></form>';view.showModal();}
    const update=patch=>{if(!saveState(patch))throw Error('保存失败，原有数据已保留。');};
    function render() {roomsPanel.innerHTML=liveMarkup(read().rooms);}
    function showError(error) {const node=view.querySelector('[data-campus-error]');if(node)node.textContent=error.message;else notify(error.message);}
    async function action(event) {
      const button=event.target.closest('[data-campus]');if(!button||busy)return;
      const kind=button.dataset.campus,value=button.dataset.value;
      try {
        const {rooms}=read();
        if(kind==='borrow-room'){borrowRoom?.();return;}
        if(kind==='close'){close();return;}
        if(kind==='live-demo'){
          live.campuses=[{id:'demo',name:'二里半校区',buildings:[{id:'demo',name:'至善楼'}]}];live.building='demo';await queryLive();
        }
        if(kind==='live-refresh') {if(live.building)await queryLive(true);else await catalog(true);}
        if(kind==='live-campus') {update({rooms:{...rooms,campusId:value}});live.building='';await queryLive();}
        if(kind==='live-building') {live.building=value;await queryLive();}
        if(kind==='live-period') {
          if(value==='now') {live.periods=new Set(['now']);live.date=clockDay();await queryLive();}
          else {
            live.periods.delete('now');
            if(live.periods.has(value)&&live.periods.size>1)live.periods.delete(value);else live.periods.add(value);
            render('rooms');
          }
        }
        if(kind==='live-favorite'||kind==='live-study') {
          const row=live.rows.find(item=>item.id===value);
          if(!row)return;
          if(kind==='live-favorite') {update({rooms:{...rooms,favorites:toggleFavorite(rooms.favorites,row)}});render('rooms');}
          else editor('study','确认自习待办',field('地点','place',row.building+' '+row.name)
            +field('开始（北京时间）','start',row.date+'T'+(roomClocks[chosenUnits()[0]-1]||'08:00'),'datetime-local')
            +'<p class="campus-hint">请按学校上课时间及现场开放情况确认开始时间。</p>','加入事项');
        }
        if(kind==='favorites'){live.favoritesOnly=!live.favoritesOnly;render('rooms');}
      }catch(error){showError(error);}
    }
    roomsPanel.addEventListener('click',action);view.addEventListener('click',action);
    roomsPanel.addEventListener('change',event=>{
      if(event.target.name==='room-sports'){
        live.includeSports=event.target.checked;
        void queryLive();
      }
      if(event.target.name==='live-date'){
        live.date=event.target.value;
        if(live.periods.has('now'))live.periods=new Set(['p12']);
        void queryLive();
      }
    });
    view.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    view.addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;busy=true;const form=event.target,submit=form.querySelector('[type="submit"]');submit.disabled=true;
      form.querySelector('[data-campus="close"]').disabled=true;
      try {
        const data=new FormData(form),kind=form.dataset.campusForm;
        if(kind==='study'){const time=clean(data.get('start'));if(!moment(time)||time<=nowMoment())throw Error('请选择未来的有效自习开始时间。');if(!saveTask({id:newId(),title:bounded('自习 · '+data.get('place')),location:bounded(data.get('place')),time,type:'开始',priority:'normal',alarmEnabled:true,alarmLeadMinutes:30,sourceKind:'campus-study'}))throw Error('未能保存自习待办。');}
        close();notify('已保存到本机');
      }catch(error){showError(error);}finally{busy=false;submit.disabled=false;form.querySelector('[data-campus="close"]').disabled=false;}
    });
    return {render,catalog,close,assistantCampuses:()=>live.campuses,destroy(){view.remove();}};
  }
  const api={roomTitle,sportsRoom,normalizeLiveRooms,availableRooms,freePeriods,currentRoomUnit,parseRooms,filterRooms,toggleFavorite,normalizeState,mount};
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.InboxCampus=api;
})();
