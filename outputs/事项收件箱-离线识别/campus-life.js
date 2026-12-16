(function () {
  'use strict';
  const clean=value=>String(value??'').normalize('NFKC').trim();
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const labels={schedule:'课程表',rooms:'空闲教室',parcels:'快递取件',ujing:'U净洗衣',electricity:'宿舍电费',academic:'成绩查询',exams:'考试安排',venues:'场馆预约'};
  const platforms=['淘宝','菜鸟','拼多多','抖音','京东','得物'];
  const expressNames={taobao:'淘宝 / 菜鸟',pdd:'拼多多',jd:'京东'};
  const expressLinks={taobao:'taobao_code',pdd:'pdd_code',jd:'jd_code'};
  function identitySvg(code,generator=globalThis.qrcode) {
    const qr=generator(0,'M');
    qr.addData(code);
    qr.make();
    const n=qr.getModuleCount(),segments=[];
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))segments.push('M'+(x+4)+' '+(y+4)+'h1v1h-1z');
    return '<svg class="parcel-identity-svg" role="img" aria-label="快递身份码" viewBox="0 0 '+(n+8)+' '+(n+8)+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#17231d" d="'+segments.join('')+'"/></svg>';
  }
  const unknownStation='未标记驿站';
  const demo={id:'demo',name:'德智园 4 栋 · 4F 洗衣房',free:2,total:4,wait:12};
  const dateValue=value=>{
    const date=typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:'';
    const time=stamp(date);
    return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===date?date:'';
  };
  const number=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
  const stamp=value=>Date.parse(value+'T00:00:00Z');
  const parcelCode=value=>/^(?:[A-Z0-9]{1,5}(?:-[A-Z0-9]{1,8}){1,3}|(?=[A-Z0-9]*\d)[A-Z0-9]{6,8})$/.test(value);
  const stationKey=value=>clean(value||unknownStation).replace(/\s+/g,'').toLowerCase();
  const parcelKey=row=>row.code+'|'+stationKey(row.station);

  function parseParcels(value) {
    const text=clean(value).replace(/[‐‑–—−]/g,'-');
    const messages=[];
    const implicit=/(?:^|[^A-Z0-9-])((?!20\d\d-\d\d-\d\d\b)\d{1,4}-\d{1,4}-\d{1,8}|[A-Z]-\d{4,8})(?![A-Z0-9-])/i;
    const stationTitle=/京东驿站|菜鸟驿站|多多驿站|多多买菜|自提点|快递驿站|服务站/;
    const marker=/(?:取件码|取货码|提货码|出库码|领取码|后[四五45]位|凭(?:单号)?尾号)\s*(?:为|是|:)?\s*[A-Z0-9]/i;
    for(const line of text.split(/\r?\n/)){
      const last=messages.at(-1);
      if(!last||/^\s*(?:【|\[|待收货|查看物流)/.test(line)||
          (/^\s*待取件/.test(line)&&!stationTitle.test(last))||
          (stationTitle.test(line)&&(marker.test(last)||implicit.test(last)||/尾号\s*:?\s*\d{4,5}/.test(last)))||
          (marker.test(last)&&marker.test(line)&&!stationTitle.test(last)))messages.push(line);
      else messages[messages.length-1]+='\n'+line;
    }
    const singlePage=!/^\s*【/m.test(text)&&!/淘宝|菜鸟|得物|抖音/.test(text);
    const pddPage=singlePage&&/多多驿站|拼多多|多多买菜/.test(text)&&!/京东/.test(text);
    const jdPage=singlePage&&/京东/.test(text)&&!/多多驿站|拼多多|多多买菜/.test(text);
    return messages.flatMap(message=>{
      const found=[...message.matchAll(/(?:取件码|取货码|提货码|出库码|领取码|凭码|凭)\s*(?:为|是|[:：])?\s*([a-z0-9]+(?:\s*-\s*[a-z0-9]+){0,3})(?![a-z0-9-])/gi)];
      if(/快递|包裹|驿站|多多买菜|自提点|服务站|取件|提取|驿小哥/.test(message)){
        for(const match of message.matchAll(new RegExp(implicit.source,'gi'))){
          if(!found.some(m=>m[1]===match[1]))found.push(match);
        }
        found.sort((a,b)=>a.index-b.index);
      }
      const heading=message.match(/^\s*(?:京东驿站|菜鸟驿站|快递驿站|拼?多多驿站|多多买菜|自提点|服务站)(?!\s*[:：])[^\n,，。;；]*/m)?.[0]
        ?.split(/取件码|提货码|出库码|凭|地址|\s+(?=\d{1,4}-|[A-Z]-)/)[0].trim();
      const pdd=/多多驿站|拼多多|多多买菜/.test(message)||pddPage;
      const branch=message.match(/^[ \t]*([^,。\n:【】()]{1,40}(?:多多驿站|多多买菜|自提点)(?:\([^)\n]+\))?)/m)?.[1]
        ?.replace(/^.*(?:暂存至|已到达?|请到|送至|前往)/,'').trim();
      const place=branch||heading||message.match(/(?:驿站(?:名称)?|自提点|多多买菜|取件地址|地址)\s*[:：]\s*([^，。；\n,;]+)/)?.[1]
        ||message.match(/([\p{Script=Han}A-Za-z0-9·]{2,26}(?:菜鸟驿站|快递驿站|服务站|驿站|自提点|快递柜))/u)?.[1]
          ?.replace(/^.*(?:已到达|请前往|已到|送至|请到|请在|到达|前往|到)/,'')
        ||unknownStation;
      const platform=pdd?'拼多多':jdPage||message.includes('京东')?'京东':['得物','淘宝','拼多多','抖音','京东','菜鸟'].find(item=>message.includes(item))||'其他';
      const courier=message.match(/中通|圆通|申通|韵达|极兔|顺丰|邮政|德邦|京东物流|京东快递|百世/)?.[0]||'';
      const shipping=message.replace(/(?:手机(?:号(?:码)?)?|本人(?:(?!运单|快递|包裹)[^,，。;\n]){0,20}?)\s*(?:尾号|后[四五45]位)\s*:?\s*\d{4,5}/g,'');
      const credentials=[...shipping.matchAll(/(?:后(?:五|5)位\s*:?\s*(\d{5})|后(?:四|4)位\s*:?\s*(\d{4})|凭(?:(?:手机号或)?运单号?|单号)?尾号\s*:?\s*(\d{4,5}))(?!\d)/g)];
      const suffixes=credentials.map(m=>m.slice(1).find(Boolean));
      const tail=suffixes[0]||shipping.match(/(?:尾号|快递)\s*:?\s*(\d{4,5})(?!\d)/)?.[1]||'';
      const brand=message.match(/【(驿小哥|菜鸟驿站|拼?多多驿站|多多买菜|兔喜生活|兔喜|妈妈驿站|丰巢|近邻宝|中通|顺丰)】/)?.[1];
      const shop=message.match(/([\u4e00-\u9fff]{2,16}店)(?=[,。;】)\s]|$)/)?.[1]?.replace(/^.*(?:请到|前往|已到)/,'');
      const address=message.match(/(?:地址\s*:?|暂存至|已到达?|代收点\s*:|到店)\s*([^,。;\n]+?)(?=提取|取件码|请|[,。;\n]|$)/)?.[1]?.trim()
        ||message.match(/[\u4e00-\u9fff]{2,30}(?:上行|下行)\d+米/)?.[0]||'';
      const station=branch||heading||(brand&&shop?brand+' · '+shop:address.includes('驿站')?address:place!==unknownStation?place:shop||brand||address||place);
      const codes=found.map(m=>m[1].replace(/\s+/g,'').toUpperCase()).filter(c=>!/^20\d\d-\d\d-\d\d$/.test(c)&&(parcelCode(c)||/^\d{4,5}$/.test(c)));
      const separate=pdd&&/凭(?:手机号或)?运单/.test(shipping);
      const rows=codes.map(code=>({code,codeType:'pickup',station,address,platform,courier,tail:separate?'':tail}));
      if(!codes.length||separate){
        for(const code of new Set(suffixes)){
          if(!codes.includes(code))rows.push({code,codeType:'waybill5',station,address,platform,courier,tail:code});
        }
      }
      return rows;
    });
  }

  function mergeParcels(existing,rows,newId=()=>globalThis.crypto.randomUUID()) {
    const map=new Map(existing.map(row=>[parcelKey(row),row]));
    for(const row of rows) {
      const code=clean(row.code).toUpperCase();
      if(!parcelCode(code)&&!/^\d{4,5}$/.test(code)) continue;
      const parcel={code,codeType:row.codeType==="waybill5"?"waybill5":"pickup",address:clean(row.address).slice(0,160),pickedAt:row.picked?row.pickedAt:undefined,station:clean(row.station).slice(0,80)||unknownStation,platform:platforms.includes(row.platform)?row.platform:'其他',
        courier:clean(row.courier).slice(0,24),tail:/^\d{4,5}$/.test(row.tail)?row.tail:'',...(/^[A-Za-z0-9_-]{1,60}$/.test(row.waybill||'')?{waybill:row.waybill}:{}),picked:row.picked===true,id:clean(row.id)||newId()};
      const key=parcelKey(parcel);
      const duplicate=map.get(key)||(parcel.waybill&&[...map.values()].find(p=>p.waybill===parcel.waybill));
      if(!duplicate){map.set(key,parcel);continue;}
      const updated={...duplicate};
      for(const field of ['address','waybill','courier','tail'])if(!updated[field]&&parcel[field])updated[field]=parcel[field];
      if(duplicate.codeType==='waybill5'&&parcel.codeType==='pickup'){
        updated.code=parcel.code;updated.codeType='pickup';map.delete(parcelKey(duplicate));
      }
      map.set(parcelKey(updated),updated);
    }
    return prunePickedParcels([...map.values()]);
  }
  function prunePickedParcels(rows,now=Date.now()){
    const stamp=+new Date(now);
    return rows.map(r=>r.picked&&!Number.isFinite(Date.parse(r.pickedAt))?{...r,pickedAt:new Date(stamp).toISOString()}:r)
      .filter(r=>!r.picked||stamp-Date.parse(r.pickedAt)<=604800000);
  }
  function deletePicked(rows,id){
    return rows.filter(r=>!r.picked||(id&&r.id!==id));
  }

  function groupParcels(rows,picked=false) {
    const groups=new Map();
    for(const parcel of rows.filter(row=>row.picked===picked)) {
      const key=stationKey(parcel.station===unknownStation&&parcel.address?parcel.address:parcel.station);
      if(!groups.has(key)) groups.set(key,{station:parcel.station===unknownStation&&parcel.address?parcel.address:parcel.station,rows:[]});
      groups.get(key).rows.push(parcel);
    }
    return [...groups.values()];
  }

  function electricityStats(history,today) {
    const rows=[...history].sort((a,b)=>a.date.localeCompare(b.date)).filter(row=>row.date<=today);
    const latest=rows.at(-1);
    const unitRows=rows.filter(row=>Number.isFinite(row.units));
    const unitLatest=unitRows.at(-1);
    const windowStart=stamp(today)-7*86400000;
    const series=unitRows.filter(row=>stamp(row.date)>=windowStart);
    let consumed=0,days=0;
    for(let i=1;i<unitRows.length;i++) {
      const from=unitRows[i-1], to=unitRows[i];
      const span=(stamp(to.date)-stamp(from.date))/86400000;
      const overlap=(stamp(to.date)-Math.max(stamp(from.date),windowStart))/86400000;
      if(overlap<=0||span<=0||to.units>from.units) continue;
      consumed+=(from.units-to.units)*overlap/span;
      days+=overlap;
    }
    const average=days?consumed/days:null;
    return {latest,unitLatest,series,average,remaining:average>0&&unitLatest?Math.floor(unitLatest.units/average):null};
  }

  const balanceValue=value=>{
    if(value===null||value===undefined||!String(value).trim())return null;
    const parsed=Number(value);
    return Number.isFinite(parsed)&&Math.abs(parsed)<=9999999?parsed:null;
  };
  const yuan=value=>value===null||value===undefined?'— 元':(value<0?'−':'')+'¥'+Math.abs(value).toFixed(2);
  function usageDate(value) {
    return dateValue(String(value||'').replace(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})$/,'$1-$2-$3'));
  }
  function mergeUsage(...lists) {
    const rows=new Map();
    for(const list of lists)for(const row of Array.isArray(list)?list:[]) {
      const date=usageDate(row?.date),amount=number(row?.amount);
      if(date&&amount!==null&&amount<=9999999)rows.set(date,{date,amount});
    }
    return [...rows.values()].sort((a,b)=>a.date.localeCompare(b.date));
  }
  function parsePower(value) {
    const raw=clean(value);
    const balance=raw.match(/(?:剩余金额|当前余额|金额余额|账户余额|电费余额|可用余额|余额)\s*(?:\(\s*元\s*\))?\s*[:：]?\s*([−-]?)\s*[¥￥]?\s*([−-]?\d{1,7}(?:\.\d{1,2})?)\s*元/);
    const before=raw.match(/(?:剩余金额|当前余额|金额余额|账户余额|电费余额|余额)\s*\(\s*元\s*\)\s*[:：]?\s*([−-]?\d{1,7}(?:\.\d{1,2})?)(?![\d.])/);
    const total=raw.match(/总(?:用量|用电量)\s*[:：]?\s*(\d{1,7}(?:\.\d{1,4})?)(?![\d.])/);
    const rows=[...raw.matchAll(/日期\s*[:：]?\s*(\d{4}[-/]?\d{2}[-/]?\d{2})\s*[|｜]?\s*(?:每日用量|用电量|用量)\s*[:：]?\s*(\d{1,7}(?:\.\d{1,4})?)(?![\d.])/g)];
    return {balanceYuan:balanceValue((balance?balance[1]+balance[2]:before?.[1])?.replace('−','-')),
      totalUsage:number(total?.[1]),dailyUsage:mergeUsage(rows.map(row=>({date:row[1],amount:row[2]})))};
  }
  function usageStats(rows,today,days=30) {
    const count=Math.max(1,Math.min(30,Math.floor(Number(days)||30)));
    const from=new Date(stamp(today)-(count-1)*86400000).toISOString().slice(0,10);
    const series=mergeUsage(rows).filter(row=>row.date>=from&&row.date<=today);
    const total=Math.round(series.reduce((sum,row)=>sum+row.amount,0)*10000)/10000;
    return {series,from,to:today,total,average:series.length?total/series.length:null};
  }

  function remainingDays(balance,average) {
    return balance!==null&&average>0?Math.max(0,Math.floor(balance/average)):balance!==null&&balance<=0?0:null;
  }

  function safeWasherText(value,max) {
    return clean(value).replace(/(?:authorization|cookie|[\w-]*token|password|api[ _-]?key|手机号|密码)\s*[:=：][^，。\n]+|\bBearer\s+[^\s]+|\beyJ[\w-]+\.[\w-]+\.[\w-]+\b|\b1[3-9]\d{9}\b/gi,'[已隐去]').slice(0,max);
  }

  function checkedMachine(detail) {
    return {lastStatus:clean(detail.deviceStatus),lastCreateOrderEnabled:detail.createOrderEnabled??null,
      lastReason:clean(detail.reason),lastCheckedAt:new Date().toISOString()};
  }

  const washPrograms=[['单脱水',10],['小件洗',25],['普通洗',35],['超强洗',45]];
  function washerQr(value) {
    const raw=clean(value);
    if(!raw||raw.length>600)return '';
    try {
      const url=new URL(raw);
      const secret=/^(?:.*(?:token|cookie)|authorization|password|passwd|jwt|apikey|sessionid|mobile|phone)$/i;
      const fragment=url.hash.slice(1).split('?').at(-1);
      const fields=[...url.searchParams.keys(),...new URLSearchParams(fragment).keys()];
      if(fields.some(key=>secret.test(key.replace(/[_-]/g,''))))return '';
      return /^https?:$/.test(url.protocol)&&!url.username&&!url.password&&!url.port
        &&(url.hostname==='q.ujing.com.cn'||url.hostname==='ujing.online'||url.hostname.endsWith('.ujing.online'))?url.href:'';
    }catch{return '';}
  }
  async function decodeWasherPhoto(file,cancelled=()=>false) {
    if(!(file?.size>0)||file.size>25*1024*1024)throw Error('请选择 25 MB 以内的二维码图片。');
    const header=new DataView(await file.slice(0,262144).arrayBuffer());
    let width=0,height=0;
    if(header.byteLength>=30){
      const signature=header.getUint32(0);
      if(signature===0x89504e47){width=header.getUint32(16);height=header.getUint32(20);}
      else if(signature===0x47494638){width=header.getUint16(6,true);height=header.getUint16(8,true);}
      else if(signature===0x52494646&&header.getUint32(8)===0x57454250){
        const format=header.getUint32(12);
        const uint24=at=>header.getUint16(at,true)+(header.getUint8(at+2)<<16);
        if(format===0x56503858){width=1+uint24(24);height=1+uint24(27);}
        else if(format===0x56503820){width=header.getUint16(26,true)&16383;height=header.getUint16(28,true)&16383;}
        else if(format===0x5650384c){const bits=header.getUint32(21,true);width=1+(bits&16383);height=1+((bits>>>14)&16383);}
      }else if(header.getUint16(0)===0xffd8){
        for(let i=2;i+8<header.byteLength;){
          if(header.getUint8(i++)!==255)break;
          let marker=header.getUint8(i++);
          while(marker===255&&i<header.byteLength)marker=header.getUint8(i++);
          if(i+7>=header.byteLength||marker===0xda||marker===0xd9)break;
          const length=header.getUint16(i);
          if(length<2)break;
          if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)){
            height=header.getUint16(i+3);width=header.getUint16(i+5);break;
          }
          i+=length;
        }
      }
    }
    const tooLarge=()=>Error('图片超过 1 亿像素，请先裁剪机身二维码。');
    if(width*height>100_000_000)throw tooLarge();
    let image;
    try {image=await createImageBitmap(file);}
    catch {throw Error('照片无法读取，请改用相册截图，或输入贴纸上的设备码。');}
    try {
      const {width:w,height:h}=image;
      if(w*h>100_000_000)throw tooLarge();
      if(typeof globalThis.BarcodeDetector==='function')try {
        const codes=await new globalThis.BarcodeDetector({formats:['qr_code']}).detect(image);
        const address=codes.map(row=>washerQr(row.rawValue)).find(Boolean);
        if(address)return address;
      } catch { /* Unsupported formats and WebViews use the bundled decoder. */ }
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const edge=Math.min(w,h);
      const crops=[[0,0,w,h],[(w-edge)/2,(h-edge)/2,edge,edge],
        [.3*w,.3*h,.7*w,.7*h],[0,.3*h,w,.7*h],[0,.3*h,.7*w,.7*h]];
      const tried=new Set();
      for(const limit of [960,1500,2300])for(const [x,y,width,height] of crops){
        const scale=Math.min(1,limit/Math.max(width,height));
        const key=[x,y,width,height,scale].join('/');
        if(tried.has(key))continue;
        tried.add(key);
        canvas.width=Math.max(1,Math.round(width*scale));
        canvas.height=Math.max(1,Math.round(height*scale));
        for(const filter of ['none','grayscale(1) contrast(1.4)','grayscale(1) contrast(1.9)']){
          if(cancelled())return '';
          ctx.filter=filter;
          ctx.drawImage(image,x,y,width,height,0,0,canvas.width,canvas.height);
          const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
          const result=globalThis.jsQR(pixels.data,canvas.width,canvas.height);
          const address=washerQr(result?.data);
          if(address)return address;
          await new Promise(resolve=>setTimeout(resolve,0));
          if(!('filter' in CanvasRenderingContext2D.prototype))break;
        }
      }
      throw Error('未识别到 U净机身二维码，请靠近贴纸重拍，或手动输入设备码。');
    } finally {image.close();}
  }
  function washerCode(value) {
    const raw=clean(value);
    return washerQr(raw)||(/^[A-Za-z0-9_-]{1,80}$/.test(raw)?'https://q.ujing.com.cn/ucqrc/index.html?cd='+encodeURIComponent(raw):'');
  }
  function scannedMachine(qrOrCode,label,detail={},previous) {
    const qrUrl=washerCode(qrOrCode);
    if(!qrUrl)throw Error('请输入 U净二维码链接或有效设备码。');
    if(previous?.deviceId&&detail.deviceId&&detail.deviceId!==previous.deviceId)
      throw Error('识别到的是另一台机器。请扫描当前机器的机身二维码。');
    const code=new URL(qrUrl).searchParams.get('cd')||'';
    const name=clean(label)||detail.deviceName||previous?.name||(code?'洗衣机 '+code.slice(-4):'常用洗衣机');
    const checked=detail.deviceStatus||detail.reason||typeof detail.createOrderEnabled==='boolean';
    return {...previous,...detail,id:previous?.id,deviceId:detail.deviceId||previous?.deviceId||'',
      name,qrUrl,label:clean(label)||previous?.label||'',...(checked?checkedMachine(detail):{})};
  }
  function mergeMachines(existing,incoming) {
    const rows=[];
    for(const raw of [...existing,...incoming]) {
      if(!raw||typeof raw!=='object')continue;
      const deviceId=clean(raw.deviceId),qrUrl=washerQr(raw.qrUrl),deviceNo=clean(raw.deviceNo).slice(0,40);
      const storeId=clean(raw.storeId).slice(0,80),storeName=clean(raw.storeName).slice(0,100),label=clean(raw.label).slice(0,80);
      const name=clean(raw.name||raw.deviceName||deviceNo||label||deviceId).slice(0,100);
      const storedId=clean(raw.id);
      const key=(storedId.startsWith('qr:')?(qrUrl?'qr:'+qrUrl:''):storedId)||(deviceId?'device:'+deviceId:qrUrl?'qr:'+qrUrl:deviceNo&&storeName?'number:'+storeName+'/'+deviceNo:'');
      if(!name||!key||key.length>620)continue;
      const index=rows.findIndex(row=>row.id===key||deviceId&&row.deviceId===deviceId||qrUrl&&row.qrUrl===qrUrl
        ||deviceNo&&storeName&&row.deviceNo===deviceNo&&row.storeName===storeName);
      const old=rows[index];
      const next={id:old?.id||key,deviceId:deviceId||old?.deviceId||'',qrUrl:qrUrl||old?.qrUrl||'',deviceNo:deviceNo||old?.deviceNo||'',
        name:clean(raw.name||raw.deviceName)?name:old?.name||name,storeId:storeId||old?.storeId||'',storeName:storeName||old?.storeName||'',label:label||old?.label||''};
      const cached=raw.lastCheckedAt?raw:old;
      if(cached?.lastCheckedAt&&/^\d{4}-\d{2}-\d{2}T/.test(cached.lastCheckedAt)&&Number.isFinite(Date.parse(cached.lastCheckedAt))){
        next.lastCheckedAt=new Date(cached.lastCheckedAt).toISOString();
        next.lastStatus=safeWasherText(cached.lastStatus,80);
        next.lastCreateOrderEnabled=typeof cached.lastCreateOrderEnabled==='boolean'?cached.lastCreateOrderEnabled:null;
        next.lastReason=safeWasherText(cached.lastReason,200);
      }
      if(index<0)rows.push(next);
      else rows[index]=next;
    }
    return rows.slice(0,24);
  }

  function normalizeStore(raw) {
    const id=clean(raw.id), name=clean(raw.name).slice(0,100);
    if(!id||!name) return null;
    const parts=Array.isArray(raw.storeInfo)?raw.storeInfo.filter(row=>Number(row.category)===1):[];
    const total=Math.min(500,Math.floor(number(raw.total)??parts.reduce((sum,row)=>sum+(number(row.num)??0),0)));
    const free=Math.min(total,Math.floor(number(raw.free)??parts.reduce((sum,row)=>sum+(number(row.access)??0),0)));
    return {id,name,free,total,wait:Math.floor(number(raw.wait)??0),...(washerQr(raw.qrUrl)?{qrUrl:washerQr(raw.qrUrl)}:{})};
  }

  function normalizeState(input={}) {
    const power=input.electricity||{};
    const history=new Map();
    for(const row of [...(Array.isArray(power.readings)?power.readings:[]),...(Array.isArray(power.history)?power.history:[])]) {
      if(!row||!dateValue(row.date)||!Number.isFinite(stamp(row.date))) continue;
      const units=number(row.units),amount=balanceValue(row.amount);
      if(units!==null||amount!==null) history.set(row.date,{date:row.date,units,amount});
    }
    const readings=[...history.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-365);
    const legacyBalance=readings.filter(row=>row.amount!==null).at(-1);
    const rawParcels=Array.isArray(input.parcels)?input.parcels.filter(row=>row&&typeof row==='object'):[];
    return {
      parcels:mergeParcels([],rawParcels,()=>globalThis.crypto?.randomUUID?.()||String(Math.random())),
      electricity:{campus:clean(power.campus).slice(0,32),building:clean(power.building).slice(0,32),room:clean(power.room).slice(0,20),
        threshold:number(power.threshold)??20,history:readings,readings,balanceYuan:balanceValue(power.balanceYuan)??legacyBalance?.amount??null,
        balanceUpdatedAt:clean(power.balanceUpdatedAt).slice(0,35)||legacyBalance?.date||'',
        dailyUsage:mergeUsage(power.dailyUsage),usageDays:Math.max(1,Math.min(30,Math.floor(number(power.usageDays)||30))),
        pricePerUnit:number(power.pricePerUnit)||null},
      ujingMachines:mergeMachines([],Array.isArray(input.ujingMachines)?input.ujingMachines:[]),
      ujingFavorites:(Array.isArray(input.ujingFavorites)?input.ujingFavorites:[]).filter(Boolean).map(normalizeStore)
        .filter((row,index,all)=>row&&all.findIndex(item=>item?.id===row.id)===index).slice(0,24)
    };
  }


  const laundryCampuses={
    '二里半':[28.1875,112.9445],'南院':[28.1815,112.9425],'天马':[28.1745,112.9435],
    '德智园':[28.1705,112.9415],'咸嘉湖':[28.2095,112.9275],'桃花坪':[28.1735,112.9125],'张公岭':[28.1895,113.0645]
  };
  function laundryTarget(text) {
    const input=clean(text).slice(0,600);
    if(/^(?:https?:)?\/\//i.test(input)) {
      let url;
      try {url=new URL(input.startsWith('//')?'https:'+input:input);} catch {return null;}
      if(!washerQr(url.href))return null;
      for(const key of ['storeId','deviceId','cd']) {
        const value=url.searchParams.get(key);
        if(value&&/^[A-Za-z0-9_-]{1,80}$/.test(value))return {kind:key,value};
      }
      return null;
    }
    if(/^\d{5,80}$|^(?=[A-Za-z0-9_-]{5,80}$)(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9_-]+$/.test(input)) return {kind:'cd',value:input};
    return input&&input.length<=40?{kind:'keyword',value:input}:null;
  }
  function venueTask(data,id,groupId,now) {
    const name=clean(data.name), day=dateValue(data.date), start=clean(data.start), end=clean(data.end);
    const validTime=value=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
    const time=day+'T'+start;
    if(!name||name.length>60||!day||!validTime(start)||!validTime(end)||start>=end||time<=now) throw Error('请填写场馆名称和未来有效时段。');
    return {id,groupId,title:'场馆预约 · '+name,location:name,time,venueEnd:end,
      sourceKind:'venue-reservation',type:'开始',priority:'normal',alarmEnabled:data.alarm===true,alarmLeadMinutes:30};
  }

  const iconPaths={
    location:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>',
    venues:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M12 5v14M3 10h4v4H3m18-4h-4v4h4"/><circle cx="12" cy="12" r="2"/>',
    schedule:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
    rooms:'<path d="M5 19v2m14-2v2M5 15V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8M3 15h18v4H3z"/>',
    parcels:'<path d="m12 3 9 5v9l-9 5-9-5V8l9-5Zm0 19V13m9-5-9 5-9-5m4-2 9 5"/>',
    ujing:'<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="14" r="4"/><path d="M4 8h16m-5-2h2"/>',
    electricity:'<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',
    academic:'<path d="M5 20v-5m5 5V9m5 11V6m5 14V3"/>',
    exams:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4m-8 5h8m-8 4h4"/>',
    code:'<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM21 15v6h-6"/>'
  };
  const icon=name=>'<svg class="life-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+iconPaths[name]+'</svg>';


  function mount({openConfirm,school,mine,updatePanel,getState,save,show,current,clockDay,notify,native,request,portal,readImage,cloudAvailable,extractParcels,newId,nextClasses,reminder,markUrl,saveVenue}) {
    const dialog=document.createElement('dialog');
    dialog.className='ledger-dialog life-dialog';
    dialog.setAttribute('aria-labelledby','life-dialog-title');
    document.body.append(dialog);
    const panel=id=>school.querySelector('#'+id);
    const model=()=>getState();
    const byUnits=value=>value===null||value===undefined?'—':Number(value).toLocaleString('zh-CN',{maximumFractionDigits:1});
    const buttons=(action,label,kind='outline',extra='')=>'<button type="button" class="'+kind+'" data-life="'+action+'" '+extra+'>'+label+'</button>';
    const fields=(name,label,value='',type='text',more='')=>'<label class="field">'+label+'<input class="input" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+more+'></label>';
    const section=(heading,body)=>'<section class="panel life-panel"><h2>'+heading+'</h2>'+body+'</section>';
    const working=new Set();
    let laundryTab='machines',campusKey='',gps=null,locatingLaundry=false,locationFailed=false,searchSerial=0;
    let stores=[], demoOn=false, demoFull=false, status={}, watch=null, watchTimer=0, lastScan=0, searchKey='';
    let running=null, machineRefresh=null, accountRevision=0;
    let expressStatus={}, expressWorking=false, expressReport='', smsForExpress=null, identityClock=0, identitySerial=0;
    let undoParcel=null, expressTab='pending', lastStoreRead=new Map();
    const patch=data=>{if(!save(data)) throw new Error('保存失败，请检查设备存储。');};
    const rerender=()=>render(current());
    const statePower=()=>model().electricity;
    const activeParcels=()=>model().parcels.filter(item=>!item.picked);
    const joinedRoom=()=>[statePower().campus,statePower().building,statePower().room].filter(Boolean).join(' ');
    const codeTarget=platform=>({淘宝:'taobao',菜鸟:'taobao',拼多多:'pdd',京东:'jd'})[platform];
    const pageFor=()=>current();
    const setting=(status,label)=>'<small class="life-status"><i class="'+(status?'connected':'')+'"></i>'+label+'</small>';
    const isOn=()=>Boolean(model().parcelSmsAuto&&native?.smsPermissionStatus());
    const pickup=(target,label,kind='outline')=>buttons('pickup',label,kind,'data-target="'+target+'"');
    const uid=row=>'data-id="'+esc(row.id)+'"';
    const dataActions=(...items)=>'<div class="life-actions">'+items.join('')+'</div>';

    function home() {
      const classes=nextClasses(), next=classes[0];
      const power=statePower().balanceYuan, packs=activeParcels().length;
      const favor=model().ujingFavorites[0];
      const favoriteBuildings=(model().rooms?.favorites||[]).map(item=>item.split('|')[0]);
      const buildings=[...new Set(favoriteBuildings.length?favoriteBuildings:model().rooms?.cache?.map(row=>row.building)||[])].slice(0,2);
      const info={schedule:classes.length?'今日还有 '+classes.length+' 节':'今日暂无后续课程',rooms:buildings.join(' / ')||'按楼栋实时查询',
        parcels:packs?packs+' 件待取 · 身份码':'暂无待取 · 身份码',ujing:favor?favor.name:'查看楼层空位',electricity:power!==null?'剩余 '+yuan(power):'记录宿舍电费',
        academic:model().grades?.entries?.length?model().grades.entries.length+' 条成绩':'查看学期成绩',
        exams:'近期 '+model().tasks.filter(row=>row.sourceKind==='exam'&&row.time?.slice(0,10)>=clockDay()).length+' 场',venues:'官方预约 · 到场提醒'};
      const quick=[['schedule','下节课',next?[next.start,next.location||next.name].filter(Boolean).join(' '):'今日暂无'],['parcels','待取快递',packs+' 件'],
        ['electricity','宿舍电费',power!==null?yuan(power):'暂无记录']];
      return section('今日校园速览','<div class="life-overview">'+quick.map(([page,title,detail])=>
        '<button class="life-metric" data-life="go" data-target="'+page+'">'+icon(page)+'<strong>'+title+'</strong><small>'+esc(detail)+'</small></button>').join('')+'</div>')
        +'<div class="life-grid">'+Object.entries(labels).map(([key,title])=>
          '<button class="panel life-tile" data-life="go" data-target="'+key+'">'+icon(key)+'<span><strong>'+title+'</strong><small>'+esc(info[key])+'</small></span></button>').join('')+'</div>';
    }

    function parcels() {
      const identify=(platform,title)=>'<button class="panel life-identity '+expressLinks[platform]+'" data-life="express-identity" data-platform="'+platform+'">'+icon('code')+'<strong>'+title+'</strong><span aria-hidden="true">›</span></button>';
      const groups=picked=>groupParcels(model().parcels,picked).map(group=>'<h2 class="life-group-title parcel-station"><span>'+esc(group.station)+'</span><small>'+group.rows.length+' 件</small></h2>'+group.rows.map(row=>{
        const target=codeTarget(row.platform);
        return '<article class="panel life-parcel"><div><span class="life-badge '+(row.codeType==='waybill5'?'amber':'')+'">'+(row.codeType==='waybill5'?'运单号后'+row.code.length+'位':'取件码')+'</span><strong class="parcel-code">'+esc(row.code)+'</strong><div class="life-actions"><span class="life-badge amber">'+esc(row.platform)+'</span>'
          +buttons('copy-code','复制','text-button',uid(row))+'</div>'
          +(row.courier||row.tail?'<small>'+esc([row.courier,row.tail?'尾号 '+row.tail:''].filter(Boolean).join(' · '))+'</small>':'')
           +(row.address?'<p class="parcel-address">'+icon('location')+''+esc(row.address)+'</p>':'')
          +(picked?buttons('delete-picked','删除','text-button parcel-danger',uid(row)):'')
          +'</div><div class="life-actions parcel-actions">'+(!picked&&target?buttons('express-identity',target==='pdd'?'亮拼多多码':target==='jd'?'亮京东码':'亮淘宝码','life-pill','data-platform="'+target+'"'):'')
          +buttons('pick',picked?'恢复待取':'<span aria-hidden="true">✓</span>',picked?'outline':'life-check',uid(row)+(picked?'':' aria-label="标记已取"'))+'</div></article>';
      }).join('')).join('');
      const tabs='<nav class="task-nav school-nav parcel-tabs" aria-label="快递取件">'
        +[['pending','待取快递'],['tools','查件亮码'],['history','已取历史']].map(([tab,title])=>
          buttons('parcel-tab',title,'plain','data-tab="'+tab+'" aria-pressed="'+(tab===expressTab)+'"')).join('')+'</nav>';
      if(expressTab==='tools'){
        const accounts=Object.entries(expressNames).map(([key,label])=>setting(expressStatus[key]?.connected,
          label+' '+(expressStatus[key]?.connected?'已连接':'待连接'))).join('');
        return tabs
          +'<div class="express-identities">'+identify('taobao','淘宝 / 菜鸟身份码')+identify('pdd','拼多多身份码')+identify('jd','京东身份码')+'</div>'
          +section('在 App 查件','<div class="pickup-grid">'+[['taobao','淘宝'],['cainiao','菜鸟'],['pdd','拼多多'],['jd','京东'],['douyin','抖音'],['dewu','得物']].map(([key,label])=>pickup(key+'_pending',label)).join('')+'</div>')
          +'<p class="life-sub">抖音商城和得物请在原 App 查件，也可用一键查询查看菜鸟和短信中的取件信息。</p>'
          +section('账号与短信','<div class="express-platform-status">'+accounts
            +setting(smsAllowed(),'本机短信 '+(smsAllowed()?'已授权':'待授权'))+'</div>'
            +buttons('go','账号与服务','plain','data-target="mine"'));
      }
      const count=activeParcels().length;
      if(expressTab==='history'){
        const picked=model().parcels.length-count;
        return tabs+'<header class="panel life-panel parcel-history"><div><h2>已取历史 · 共 '+picked+' 件</h2>'
          +'<small class="life-sub">超过 7 天自动清理</small></div>'
          +(picked?buttons('clear-picked','清空已取','text-button parcel-danger'):'')+'</header>'
          +(groups(true)||'<p class="panel life-panel life-empty">暂无已取记录，标记已取的快递会在这里保留 7 天。</p>');
      }
      return tabs+section('待取快递 <small class="life-sub">'+(count?'共 '+count+' 件':'暂无待取')+'</small>',
        '<div class="life-actions parcel-primary-actions">'
          +buttons('express-sync',expressWorking?'正在查询…':'一键查询全部快递','primary',expressWorking?'disabled':'')
          +buttons('orders','查待收货','outline')+pickup('pdd_pending','多多驿站','outline')+'</div>'
        +'<div class="life-actions parcel-secondary-actions">'
          +buttons('parcel-import','粘贴短信 / 截图','text-button')+buttons('parcel-add','手动添加','text-button')
          +(undoParcel?buttons('undo-pick','撤销已取','text-button'):'')+'</div>'
        +(expressReport?'<p class="life-sub" role="status">'+esc(expressReport)+'</p>':''))
        +(groups(false)||'<p class="panel life-panel life-empty">暂无待取快递。试试上方一键查询、粘贴短信 / 截图，或切换到「查件亮码」。</p>');
    }

    function usageChart({series,from,to}) {
      if(!series.length)return '<p class="life-sub">这个区间暂无用量记录。</p>';
      const peak=Math.max(1,Math.ceil(Math.max(...series.map(row=>row.amount))));
      const span=(stamp(to)-stamp(from))/86400000;
      const left=54, right=310;
      const points=series.map(row=>({x:span?left+(right-left)*(stamp(row.date)-stamp(from))/86400000/span:(left+right)/2,
        y:132-104*row.amount/peak,date:row.date,amount:row.amount}));
      const segments=[];
      for(const point of points) {
        const segment=segments.at(-1),previous=segment?.at(-1);
        if(previous&&stamp(point.date)-stamp(previous.date)===86400000)segment.push(point);
        else segments.push([point]);
      }
      const paths=segments.filter(segment=>segment.length>1).map(segment=>{
        const line='M'+segment.map(point=>point.x+','+point.y).join(' L');
        return '<path d="'+line+' L'+segment.at(-1).x+',132 L'+segment[0].x+',132 Z" fill="url(#power-fill)"/>'
          +'<path d="'+line+'" fill="none" stroke="#A96818" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>';
      }).join('');
      return '<svg class="power-chart" viewBox="0 0 328 167" role="img" aria-label="每日用电消费，单位元">'
        +'<defs><linearGradient id="power-fill" x2="0" y2="100%"><stop stop-color="#D9A353" stop-opacity=".36"/><stop offset="1" stop-color="#D9A353" stop-opacity=".03"/></linearGradient></defs>'
        +'<path d="M'+left+' 28H'+right+' M'+left+' 80H'+right+' M'+left+' 132H'+right+'" stroke="#E9E1D2" stroke-dasharray="3 3"/>'
        +'<g class="power-axis"><text x="32" y="12" text-anchor="end">元</text><text x="32" y="32" text-anchor="end">'+peak+'</text>'
        +'<text x="32" y="136" text-anchor="end">0</text><text x="'+left+'" y="156">'+from.slice(5)+'</text>'
        +(from===to?'':'<text x="'+right+'" y="156" text-anchor="end">'+to.slice(5)+'</text>')+'</g>'+paths
        +points.map((point,index)=>'<circle cx="'+point.x+'" cy="'+point.y+'" r="3" fill="#A96818"><title>'+point.date+' · '+point.amount.toFixed(2)+' 元</title></circle>'
          +(points.length<=7||index%Math.ceil(points.length/7)===0?'<text class="power-label" x="'+point.x+'" y="'+(point.y-7)+'" text-anchor="middle">'+point.amount.toFixed(2)+'</text>':'')).join('')+'</svg>';
    }

    function electricity() {
      const power=statePower(), balance=power.balanceYuan, low=balance!==null&&balance<power.threshold;
      const span=power.usageDays, stats=usageStats(power.dailyUsage,clockDay(),span);
      const remaining=remainingDays(balance,stats.average);
      const digits=value=>value===null?'—':Number(value).toLocaleString('zh-CN',{maximumFractionDigits:2});
      const heading=section('宿舍电费','<p class="life-sub">'+esc(joinedRoom()||'尚未绑定宿舍')+'</p><div class="power-hero"><div><p class="life-sub">剩余金额</p><strong class="life-value">'+yuan(balance)+'</strong></div></div>'
        +(power.balanceUpdatedAt?'<p class="life-sub">'+esc(power.balanceUpdatedAt.slice(0,10))+' 更新</p>':'')
        +(low?'<div class="power-low"><p>余额低于 '+digits(power.threshold)+' 元</p>'+buttons('electric-remind','给宿舍充点电')+'</div>':'')
        +dataActions(buttons('electric-portal','从师大门户查询','primary'),
          buttons('electric-add','手动 / 截图记录'),buttons('electric-config','宿舍 / 低余额阈值','text-button')));

      const chips=[7,14,30].map(days=>buttons('power-window','近 '+days+' 天','outline','data-days="'+days+'" aria-pressed="'+(span===days)+'"')).join('');
      return heading+section('每日用量','<div class="power-windows" aria-label="用量时间跨度">'+chips+'</div>'
        +'<form class="power-range" data-life-form="power-window"><label>自定义天数 <input class="input" type="number" name="days" min="1" max="30" value="'+span+'" required></label><button class="outline" type="submit">应用</button></form>'
        +usageChart(stats)+'<dl class="power-metrics"><div><dt>区间总计</dt><dd>'+(stats.series.length?stats.total.toFixed(2)+' 元':'—')+'</dd></div>'
        +'<div><dt>日均电费</dt><dd>'+(stats.average===null?'—':stats.average.toFixed(2)+' 元/天')+'</dd></div><div><dt>估算可用</dt><dd>'+(remaining===null?'—':remaining+' 天')+'</dd></div></dl>'
        +(stats.series.length?'<p class="life-sub">已记录 '+stats.series.length+' / '+span+' 天</p>':''));
    }

    function storeCard(store,{preview=false,favorite=false}={}) {
      const shown=Math.min(store.total,8);
      const machines=Array.from({length:shown},(_,i)=>{
        const idle=i<store.free;
        return '<span class="life-machine '+(idle?'idle':'')+'">'+icon('ujing')+'<small>'+(idle?'空闲':'运行中')+'</small>'
          +(!idle&&store.wait?'<small>剩 '+store.wait+' 分钟</small>':'')+'</span>';
      }).join('');
      return '<article class="panel life-panel"><div class="life-heading"><h2>'+esc(store.name)+'</h2>'
        +(preview?'<span class="life-badge">演示</span>':favorite?'<span class="life-badge filled">已收藏</span>':'')+'</div>'
        +'<p>空闲 <strong class="life-value">'+store.free+'</strong> / 共 '+store.total+' 台</p>'
        +(shown?'<div class="life-machines">'+machines+'</div>':'<p class="life-empty">洗衣机状态暂不可用。</p>')
        +(store.total>shown?'<p class="life-sub">前 '+shown+' 台</p>':'')
        +(favorite||preview?'<div class="life-laundry-actions">'
          +buttons('pay',store.qrUrl?'去支付宝付款绑定机':'去支付宝扫码洗衣','primary','data-qr="'+esc(store.qrUrl||'')+'"')+'<div class="life-laundry-secondary">'
          +buttons('pay-ujing','打开 U净 App')
          +buttons('watch',watch?.id===store.id?'停止盯店提醒':'满员时盯店提醒','outline',uid(store)+(store.free&&watch?.id!==store.id?' disabled':''))
          +buttons('wash-reminder','设置洗完倒计时')+'</div></div>':'')
        +(!preview?dataActions(buttons('favorite',favorite?'取消收藏':'收藏此楼层','text-button',uid(store)),
          status.connected?buttons('store-detail','查看实况','text-button',uid(store)):'')
          :dataActions(buttons('demo-full',demoFull?'恢复空闲示例':'模拟满员','text-button')))+'</article>';
    }

    function machineFloor(row) {
      return [...stores,...model().ujingFavorites].find(store=>row.storeId&&store.id===row.storeId
        ||row.storeName&&store.name.replace(/\s/g,'')===row.storeName.replace(/\s/g,''));
    }
    function runningOn(row) {
      return running?.running&&(row.deviceId&&row.deviceId===running.deviceId
        ||row.deviceNo&&row.deviceNo===running.deviceNo&&(row.storeId&&row.storeId===running.storeId
          ||row.storeName&&row.storeName===running.storeName));
    }

    function personalMachines() {
      const rows=model().ujingMachines||[];
      const runningText=running?.running?'<div class="washer-running"><strong>'+esc(running.deviceName||running.deviceNo||'洗衣进行中')+'</strong><span>'
        +esc((running.storeName?running.storeName+' · ':'')+(running.minutes?'剩 '+running.minutes+' 分钟':running.status||'以 U净订单状态为准'))+'</span></div>':'';
      const cards=rows.map(row=>{
        const updated=row.lastCheckedAt?new Intl.DateTimeFormat('zh-CN',{
          hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Shanghai'
        }).format(new Date(row.lastCheckedAt))+' 更新':'';
        const live={deviceStatus:row.lastStatus, reason:row.lastReason,createOrderEnabled:row.lastCreateOrderEnabled};
        const runningHere=runningOn(row);
        const statusText=(live?.deviceStatus||'')+' '+(live?.reason||'');
        const active=/运行中|使用中|占用|洗涤中/.test(statusText);
        const unavailable=/不可用|故障|维修|离线|停用|不能下单/.test(statusText);
        const badge=runningHere?(running.minutes?'运行中 · 剩 '+running.minutes+' 分钟':'运行中'):active?'运行中'
          :unavailable||live?.createOrderEnabled===false?'暂不可用':live?.createOrderEnabled===true||row.qrUrl&&/^(?:空闲|可用)$/.test(live?.deviceStatus||'')?'空闲'
          :row.qrUrl?'待查询':'待扫码绑定';
        const floor=machineFloor(row);
        const floorHint=!row.qrUrl?(floor?.total?'所在楼层当前空闲 '+floor.free+'/'+floor.total+' 台 · ':'')
          +'扫码查看机器状态':'';
        return '<article class="washer-row"><div class="life-heading"><strong>'+esc(row.label||row.name)+'</strong><span class="life-badge '+(badge==='空闲'?'filled':'')+'">'+badge+'</span></div>'
          +'<p class="life-sub">'+esc([row.storeName,updated,live.reason,floorHint].filter(Boolean).join(' · '))+'</p>'

           +dataActions(row.qrUrl?buttons('machine-pay','去支付宝付款此机','primary',uid(row))
            :buttons('machine-scan','拍照 / 选图扫机身二维码','primary',uid(row)),
            row.qrUrl?buttons('machine-refresh-one','刷新状态','outline',uid(row)+(machineRefresh?' disabled':'')):'',
            buttons('machine-edit','编辑','plain',uid(row)))+'</article>';
      }).join('');
      return section('我的本层常用机器',runningText
        +dataActions(buttons('machine-history','从洗衣记录导入'),buttons('machine-scan','识别二维码 / 设备码'),buttons('machine-edit','手动添加'))
        +dataActions(buttons('pay-ujing','打开 U净 App','plain'),buttons('pay','支付宝扫一扫','plain'))
        +(cards||'<p class="life-sub">暂无收藏机器。</p>')
        +'<h3 class="washer-timer-title">洗完倒计时</h3><div class="washer-programs">'+washPrograms.map(([name,minutes])=>buttons('wash-preset',name+' · '+minutes+'分钟','outline','data-minutes="'+minutes+'"')).join('')
        +buttons('wash-reminder','自定义分钟数','plain')+'</div>');
    }

    function saveMachines(rows) {
      patch({ujingMachines:mergeMachines(model().ujingMachines||[],rows)});
      rerender();
    }
    function scanBusy(form,message='') {
      const busy=Boolean(message);
      form.querySelector('[data-scan-status]').textContent=message;
      form.querySelector('.washer-photo-label').setAttribute('aria-busy',String(busy));
      form.elements.photo.disabled=busy;
      form.elements.qrUrl.readOnly=busy;
      form.elements.label.readOnly=busy;
      form.querySelector('[type=submit]').disabled=busy;
      if(busy)form.querySelector('[data-life-error]').textContent='';
    }
    function requireWasherLogin() {
      if(!native||!status.connected)throw Error('请先在 Android 的「我的」连接 U净账号。');
    }
    async function refreshMachines(queue=false,silent=false,onlyId='') {
      if(machineRefresh){
        await machineRefresh.catch(()=>{});
        if(!queue&&!onlyId){
          if(!silent)notify('收藏设备刷新已结束。');
          return;
        }
        return refreshMachines(false,silent,onlyId);
      }
      const session=accountRevision;
      machineRefresh=(async ()=>{
        if(!status.connected)await refreshLogin();
        if(session!==accountRevision)return;
        requireWasherLogin();
        const rows=(model().ujingMachines||[]).filter(row=>onlyId?row.id===onlyId:!silent||row.qrUrl);
        let failures=0;
        if(!onlyId){
          try {
            const order=await request('ujing_running');
            if(session!==accountRevision)return;
            running=order;
          }catch{failures++;}
        }
        for(const row of rows){
          if(session!==accountRevision)return;
          try {
            if(!row.qrUrl){
              const storeId=row.storeId||machineFloor(row)?.id;
              if(storeId)await fetchStore(storeId,row,session);
              if(!row.deviceId||runningOn(row))continue;
            }
            if(session!==accountRevision)return;
            const detail=await request('ujing_device_check',{deviceId:row.deviceId,qrUrl:row.qrUrl});
            if(session!==accountRevision)return;
            const currentRow=model().ujingMachines.find(item=>item.id===row.id);
            if(!currentRow||currentRow.qrUrl!==row.qrUrl||currentRow.deviceId!==row.deviceId)continue;
            if(row.deviceId&&detail.deviceId&&row.deviceId!==detail.deviceId)throw Error('设备编号已变化。');
            if(!detail.deviceStatus&&!detail.reason&&typeof detail.createOrderEnabled!=='boolean'){
              failures++;
              continue;
            }
            saveMachines([{...currentRow,deviceId:detail.deviceId||row.deviceId,
              storeId:detail.storeId||row.storeId,storeName:detail.storeName||row.storeName,
              deviceNo:detail.deviceNo||row.deviceNo,...checkedMachine(detail)}]);
          }catch{failures++;}
        }
        if(!silent&&session===accountRevision)notify(failures?'部分 U净状态未能更新，请稍后重试。':onlyId?'已更新机器状态。':'已更新运行订单和收藏设备。');
      })();
      rerender();
      try{await machineRefresh;}
      catch(error){if(!silent)notify(error.message);}
      finally{machineRefresh=null;rerender();}
    }
    async function importMachines() {
      requireWasherLogin();
      const session=accountRevision;
      const result=await request('ujing_history');
      if(session!==accountRevision||current()!=='ujing')return;
      const choices=mergeMachines([],result.machines||[]);
      if(!choices.length){notify('U净未返回洗衣记录，可扫描机器二维码添加。');return;}
      form('machine-history','从我的洗衣记录导入',choices.map((row,index)=>'<label class="toggle washer-history-choice"><input type="checkbox" name="machine" value="'+index+'">'
        +'<span><strong>'+esc(row.name)+'</strong>'+(row.storeName?'<small>'+esc(row.storeName)+'</small>':'')+'</span></label>').join(''),'收藏选中机器');
      dialog.querySelector('form').addEventListener('submit',event=>{
        const selected=new FormData(event.currentTarget).getAll('machine').map(index=>choices[Number(index)]).filter(Boolean);
        if(session!==accountRevision||!selected.length){event.preventDefault();notify('请勾选要收藏的机器。');return;}
        try{saveMachines(selected);dialog.close();notify('已收藏 '+selected.length+' 台机器。');void refreshMachines(true);}
        catch(error){errorFor(event.currentTarget,error);}
      });
    }

    function laundry() {
      const tabs='<nav class="task-nav school-nav laundry-tabs" aria-label="U净洗衣">'
        +[['machines','常用机器'],['nearby','附近楼层']].map(([tab,label])=>buttons('laundry-tab',label,'plain',
          'data-tab="'+tab+'" aria-pressed="'+(tab===laundryTab)+'"')).join('')+'</nav>';
      if(laundryTab==='machines')return tabs+personalMachines();
      const favorites=model().ujingFavorites;
      const fallback=!status.connected
        ?section('U净账号',dataActions(buttons('go','去「我的」登录','primary','data-target="mine"'),buttons('demo','体验演示楼层'))):'';
      const manual=locationFailed||!native?'<details class="laundry-manual"'+(campusKey&&campusKey!=='当前位置'?' open':'')+'>'
        +'<summary>手动选校区</summary><label class="field">校区<select name="campus" class="input">'
        +'<option value="">请选择</option>'+Object.keys(laundryCampuses).map(name=>'<option '+(name===campusKey?'selected':'')+'>'+name+'</option>').join('')
        +'</select></label></details>':'';
      const search='<form class="panel life-panel life-campus-search" data-life-form="search">'
        +fields('keyword','筛选附近楼栋',searchKey,'search','maxlength="40" placeholder="如 1栋 / 15栋"')
        +'<div class="life-actions">'+buttons('locate-laundry',locatingLaundry?'正在定位…':'定位附近','primary',locatingLaundry?'disabled':'')
        +'<button class="outline" type="submit">搜索</button>'+buttons('device-bind','绑定楼层','text-button')+'</div>'+manual+'</form>';
      return tabs+search+fallback
        +favorites.map(row=>storeCard(stores.find(store=>store.id===row.id)||row,{favorite:true})).join('')
        +(demoOn?storeCard({...demo,free:demoFull?0:demo.free},{preview:true}):'')
        +stores.filter(row=>!favorites.some(f=>f.id===row.id)).map(row=>storeCard(row)).join('');
    }
    function locateNearby(keyword=searchKey) {
      searchKey=clean(keyword);
      if(!native){locationFailed=true;rerender();return;}
      if(!status.connected||locatingLaundry)return;
      locatingLaundry=true;rerender();native.requestLaundryLocation();
    }

    function venues() {
      const upcoming=model().tasks.filter(row=>row.sourceKind==='venue-reservation'&&row.time>=clockDay()+'T00:00')
        .sort((a,b)=>a.time.localeCompare(b.time)).slice(0,8);
      const list=upcoming.length?'<ul class="room-list">'+upcoming.map(row=>'<li><strong>'+esc(row.location)+'</strong><p>'
        +esc(row.time.replace('T',' ')+' – '+(row.venueEnd||'')+' · '+(row.alarmEnabled?'提前 30 分钟提醒':'未开启提醒'))+'</p></li>').join('')+'</ul>'
        :'<p class="life-sub">暂无场馆预约登记。</p>';
      return section('近期场馆预约',list)+section('湖南师大场馆预约',
        '<p class="life-sub">在校方系统确认场次，返回后登记到场提醒。</p>'
        +dataActions(buttons('venue-portal','一键打开湖师大场馆预约','primary'),buttons('venue-add','登记我的场馆预约')));
    }
    let update={currentName:'1.0.2'}, updateTimer,updateSession=0,updateHint='',updateError='';
    let checking=false,installing=false,autoInstall=false;
    const activeDownload=()=>['downloading','verifying'].includes(update.phase);
    const megabytes=bytes=>bytes>=0?(bytes/1048576).toFixed(1)+' MB':'未知大小';
    function leaveUpdate(){
      updateSession++;
      clearTimeout(updateTimer);
      autoInstall=checking=installing=false;
      updateHint=updateError='';
    }
    function drawUpdate(){
      if(current()!=='update')return;
      const {latest,available,phase,mirror}=update;
      const busy=activeDownload(),ready=phase==='ready', waiting=checking||update.checking;
      const version=latest?'v'+esc(latest.versionName):'尚未检查';
      const error=waiting?'':updateError||update.error;
      const percent=Math.min(100,Math.max(0,Math.round(update.percent||0)));
      const value=(key,text)=>'<div><dt>'+key+'</dt><dd>'+text+'</dd></div>';
      const title=waiting?'正在检查…':phase==='error'&&error?'更新未完成':busy?(phase==='verifying'?'正在校验安装包':'正在下载更新'):ready?'安装包已就绪'
        :available?'发现新版本 '+version:error?'检查失败':latest?'已是最新':native?'检查更新':'请在 Android 客户端检查更新';
      const copy=available?(latest.apkSize?megabytes(latest.apkSize)+' · ':'')+esc(latest.source)
        :latest&&!error?'暂无更高版本 · '+esc(latest.source):'';
      const notes=available&&latest.notes?.length?'<ul>'+latest.notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul>':'';
      const progress=busy?'<div class="update-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+percent+'">'
        +'<span style="width:'+percent+'%"></span></div><div class="update-line"><b>'+percent+'%</b><span>'
        +megabytes(update.downloadedBytes||0)+' / '+megabytes(update.totalBytes||-1)+'</span></div><p>'+esc(mirror||'正在连接下载线路')+'</p>':'';
      const retryCheck=!available&&!latest;
      const disabled=!native||(!available&&!retryCheck)||busy||waiting||installing;
      const label=waiting?'正在检查…':busy?phase==='verifying'?'校验中…':'下载中 '+percent+'%':installing?'正在准备安装…'
        :ready?'安装':available?'下载并安装':latest?'已是最新':'检查更新';
      const link=(key,label)=>buttons('update-link',label,'plain','data-target="'+key+'"');
      updatePanel.innerHTML='<header class="update-heading">'+buttons('go','<span aria-hidden="true">‹</span> 检查更新','plain','data-target="mine" aria-label="返回我的"')+'</header>'
        +'<dl class="panel update-meta-card">'+value('当前版本','v'+esc(update.currentName))+value('最新版本',waiting?'正在检查…':version)
        +value('上次检查',esc(update.lastCheckedAt||'—'))+'</dl>'
        +'<section class="panel update-status-card"><h2 role="status">'+title+'</h2>'+(copy?'<p>'+copy+'</p>':'')+progress+notes
        +(available?'<p class="update-integrity">'+(latest.sha256?(ready?'已通过 SHA-256 完整性校验':'安装前校验 SHA-256'):'安装前核对应用签名')+' · 覆盖安装保留全部本机数据</p>':'')
        +(updateHint?'<p class="update-hint">'+esc(updateHint)+'</p>':'')+(error?'<p class="field-error" role="alert">'+esc(error)+'</p>':'')+'</section>'
        +'<div class="update-actions">'+buttons('update-main',label,'primary',disabled?'disabled':'')
        +buttons('update-check','重新检查','plain',!native||busy||waiting||installing?'disabled':'')
        +(available?'<div class="update-links">'+(latest.giteeApkUrl?link('gitee','Gitee 发行页')+' · ':'')
          +link('fast','国内加速下载')+' · '+link('github','GitHub 发行页')+'</div>':'')+'</div>';
    }

    async function installUpdate(session){
      if(installing||session!==updateSession||current()!=='update')return;
      autoInstall=false;
      installing=true;
      updateError=updateHint='';
      drawUpdate();
      try {
        const result=await request('update_install');
        if(session!==updateSession)return;
        if(result.phase==='error')update=result;
        else updateHint=result.needsPermission?result.message:'已打开系统安装器，请按提示完成安装。';
      } catch(error) {if(session===updateSession)updateError=error.message;}
      finally {if(session===updateSession){installing=false;drawUpdate();}}
    }

    async function refreshUpdate(route='update_status',first=false){
      if(!native)return;
      const session=updateSession;
      clearTimeout(updateTimer);
      checking=route==='update_check';
      updateError=updateHint='';
      if(route==='update_download'){
        autoInstall=true;
        update={...update,phase:'downloading',percent:0,downloadedBytes:0,totalBytes:update.latest?.apkSize||0,error:''};
      }
      drawUpdate();
      try {
        const result=await request(route);
        if(session!==updateSession)return;
        if(!result?.currentName)throw Error('请在支持应用更新的 Android 客户端中重试。');
        update=result;
        checking=false;
        if(current()==='mine'){mine.innerHTML=profile();return;}
        const age=Date.now()-Number(update.checkedAtMs||0);
        if(first&&!update.checking&&!activeDownload()&&update.phase!=='ready'
          &&(!update.latest||age<0||age>=60000))return refreshUpdate('update_check');
        if(activeDownload()||update.checking)updateTimer=setTimeout(()=>refreshUpdate(),400);
        else if(update.phase==='ready'&&autoInstall)return installUpdate(session);
        else autoInstall=false;
      } catch(error) {
        if(session!==updateSession)return;
        autoInstall=checking=false;
        updateError=error.message;
        if(activeDownload()||update.checking)update={...update,phase:'error',checking:false};
      }
      drawUpdate();
    }

    function profile() {
      const portalOn=Boolean(native?.academicSignedIn());
      const widget=native?.todayWidgetInstalled(), alarm=native?.alarmPermission();
      const row=(title,sub,controls)=>'<div class="life-service"><div><strong>'+title+'</strong>'+sub+'</div>'+dataActions(...controls)+'</div>';
      const services=row('湖南师大教务 / 信息门户',setting(portalOn,portalOn?'已登录 · 课表/成绩/电费':'待登录 · 课表/成绩/电费'),
        [portalOn?buttons('clear-portal','退出登录'):buttons('portal','去登录')])
        +row('U净洗衣账号',setting(status.connected,status.connected?esc(status.mobile)+' · 已连接':'待连接'),
          [status.connected?buttons('logout-ujing','退出登录'):buttons('login-ujing','去登录')])
        +Object.entries(expressNames).map(([platform,label])=>{
          const connected=expressStatus[platform]?.connected,extra='data-platform="'+platform+'"';
          return row(label,setting(connected,connected?(expressStatus[platform].label&&expressStatus[platform].label!=='已连接'?esc(expressStatus[platform].label)+' · ':'')+'已连接':
            '待连接'),
            [connected?buttons('express-logout','退出登录','outline',extra)
              :buttons('express-connect','去登录','outline',extra)]);
        }).join('')
        +row('快递短信自动提取',setting(isOn(),isOn()?'已开启 · 仅本机解析':'已关闭 · 仅本机解析'),
          [buttons('sms-toggle','<span></span>','life-switch','role="switch" aria-checked="'+isOn()+'" aria-label="快递短信自动提取"')]);
      const menu=(action,title,note='')=>'<button class="life-menu" '+action+'>'+title+(note?'<small>'+note+'</small>':'')+'<span aria-hidden="true">›</span></button>';
      return '<header class="panel life-profile school-landscape"><img src="'+esc(markUrl)+'" alt=""><div><h1>我的</h1><span class="life-badge">数据仅存本机</span></div><svg aria-hidden="true" viewBox="0 0 250 65"><path d="M0 65Q55 25 95 45Q145 0 180 28Q216 10 250 35V65Z" fill="currentColor" opacity=".10"/><path d="M45 65Q110 30 150 48Q200 15 250 45V65Z" fill="currentColor" opacity=".08"/></svg></header>'
        +section('账号与服务同步',services)+section('通用与数据',
          menu('data-life="manage-categories"','记账自定义分类管理')+menu('data-action="widget-entry"','桌面小组件',native?(widget?'已添加':'未添加'):'Android')
          +menu('data-life="settings"','提醒与悬浮权限',native?(alarm?'精确闹钟已授权':'精确闹钟待授权'):'Android')
          +menu('data-action="local-backup"','本地备份与恢复')
          +menu('data-life="go" data-target="update"','检查更新',update.available
            ?'<b class="life-badge">有新版本 v'+esc(update.latest.versionName)+'</b>':'v'+esc(update.currentName)));
    }

    function render(page,entering=false) {
      if(entering&&page==='parcels')expressTab='pending';
      if(page==='campus-home') panel(page).innerHTML=home();
      if(page==='parcels'){
        const rows=prunePickedParcels(model().parcels);
        if(rows.length!==model().parcels.length||rows.some((r,i)=>r!==model().parcels[i]))patch({parcels:rows});
        panel(page).innerHTML=parcels();
      }
      if(page==='ujing') panel(page).innerHTML=laundry();
      if(page==='electricity') panel(page).innerHTML=electricity();
      if(page==='venues') panel(page).innerHTML=venues();
      if(page==='mine'){mine.innerHTML=profile();if(entering)void refreshUpdate();}
      if(page==='update'){drawUpdate();if(entering)void refreshUpdate('update_status',true);}
    }

    function form(name,title,body,label='保存') {
      dialog.innerHTML='<form data-life-form="'+name+'"><header class="ledger-dialog-head"><h2 id="life-dialog-title">'+title+'</h2>'+buttons('close','关闭','plain')+'</header>'
        +body+'<p class="field-error" role="alert" data-life-error></p><footer class="actions"><button class="primary" type="submit">'+label+'</button></footer></form>';
      if(!dialog.open) dialog.showModal();
    }

    const options=(items)=>items.map(item=>'<option>'+esc(item)+'</option>').join('');
    const select=(name,label,items)=>'<label class="field">'+label+'<select class="input" name="'+name+'">'+options(items)+'</select></label>';
    const imageField='<label class="field">导入截图（可选）<input class="input" name="image" type="file" accept="image/*"></label>';
    let categoryTab='expense';
    function categories(message='') {
      const items=InboxLedger.normalizeCategories(model().ledgerCategories)[categoryTab];
      const expense=categoryTab==='expense',kind=expense?'支出':'收入';
      const tab=(key,name)=>buttons('category-tab',name,'','data-type="'+key+'" aria-pressed="'+(categoryTab===key)+'"');
      const tags=items.map(name=>'<li><span>'+esc(name)+'</span>'
        +buttons('delete-category','×','plain','data-type="'+categoryTab+'" data-name="'+esc(name)+'" aria-label="删除分类 '+esc(name)+'"')+'</li>').join('');
      const defaults=InboxLedger.defaultCategories(categoryTab).map(name=>'<span>'+esc(name)+'</span>').join('');
      form('category','记账自定义分类管理',
        '<div class="ledger-segments" aria-label="收支类型">'+tab('expense','支出')+tab('income','收入')+'</div>'
        +'<h3>自定义'+kind+'分类 <span class="life-badge">'+items.length+' 项</span></h3>'
        +(tags?'<ul class="category-chip-list">'+tags+'</ul>':'<p class="category-empty">暂无自定义'+kind+'分类，可在下方添加「'+(expense?'宵夜」「社团':'奖学金」「兼职')+'」等常用分类。</p>')
        +'<h3>系统默认</h3><div class="category-defaults">'+defaults+'</div>'
        +'<p class="category-notice" role="status">'+esc(message)+'</p>','添加');
      const footer=dialog.querySelector('footer');
      footer.className='category-add';
      footer.insertAdjacentHTML('afterbegin','<input class="input" name="value" maxlength="12" required aria-label="新增'+kind+'分类" placeholder="新增'+kind+'分类（1–12 字）">');
      const field=footer.querySelector('input');
      const limit=(event,text)=>{
        if(!text||field.value.length+text.length-(field.selectionEnd-field.selectionStart)<=field.maxLength)return;
        event.preventDefault();
        dialog.querySelector('.category-notice').textContent='';
        dialog.querySelector('[data-life-error]').textContent='分类名最多 12 字，请缩短后再添加。';
      };
      field.addEventListener('paste',event=>limit(event,event.clipboardData?.getData('text')));
      field.addEventListener('beforeinput',event=>{if(!event.isComposing)limit(event,event.data);});
      field.addEventListener('input',()=>{
        dialog.querySelector('.category-notice').textContent='';
        dialog.querySelector('[data-life-error]').textContent='';
      });
      dialog.scrollTop=0;
    }

    function importOrders(input) {
      const pages=[...new Set((Array.isArray(input)?input:[input]).filter(t=>typeof t==='string'&&t.trim()).map(t=>t.slice(0,32000).trim()))].slice(0,20);
      addParcels(pages.flatMap(parseParcels),false,pages.length);
    }

    function addParcels(rows,silent=false,pageCount=0) {
      const previous=model().parcels;
      const merged=mergeParcels(previous,rows,newId);
      if(JSON.stringify(previous)!==JSON.stringify(merged))patch({parcels:merged});
      if(pageCount){
        const oldIds=new Set(previous.map(row=>row.id));
        const added=merged.filter(row=>!oldIds.has(row.id)).length;
        notify('已读取 '+pageCount+' 页，'+(rows.length?'新增 '+added+' 件快递':'未识别到取件码。'));
      }else if(!silent||merged.length>previous.length) notify(merged.length>previous.length?'已添加 '+(merged.length-previous.length)+' 件快递':rows.length?'这些快递已记录。':'未识别到取件码。');
      rerender();
    }

    function recordPower(value) {
      const parsed=parsePower(value.text);
      const date=usageDate(value.date||clockDay());
      const amount=balanceValue(value.balanceYuan??value.amount)??parsed.balanceYuan;
      const usage=mergeUsage(parsed.dailyUsage,value.dailyUsage,[{date,amount:value.usage}]).filter(row=>row.date<=clockDay());
      if((amount===null&&!usage.length)||!date||date>clockDay())throw Error('请输入有效余额或带日期的每日用量。');
      const power=statePower();
      const updateAmount=amount!==null&&date>=power.balanceUpdatedAt.slice(0,10);
      const history=amount===null?power.history:[...power.history.filter(row=>row.date!==date),
        {date,amount,units:power.history.find(row=>row.date===date)?.units??null}];
      const {electricity}=normalizeState({electricity:{...power,history,readings:history,dailyUsage:mergeUsage(power.dailyUsage,usage),
        ...(updateAmount?{balanceYuan:amount,balanceUpdatedAt:date}:{})}});
      patch({electricity});
      notify(updateAmount&&amount<electricity.threshold?'已保存，余额低于提醒阈值。':'已保存宿舍电费记录。');
      rerender();
    }
    function setPowerWindow(days) {
      patch({electricity:{...statePower(),usageDays:Math.max(1,Math.min(30,Math.floor(days)||30))}});
      rerender();
    }

    async function refreshLogin(readRunning=false) {
      if(!native) return;
      const session=accountRevision;
      let result;
      try {result=await request('ujing_status');} catch {result={};}
      if(session!==accountRevision)return;
      status=result;
      if(['mine','ujing'].includes(current())&&!dialog.open)rerender();
      if(readRunning&&status.connected&&current()==='ujing'){
        if(laundryTab==='nearby')locateNearby();
        else void refreshMachines(false,true);
      }
    }

    async function assistantLaundry() {
      await refreshLogin();
      if(status.connected){
        const session=accountRevision;
        const [order]=await Promise.all([
          request('ujing_running').catch(()=>null),
          Promise.allSettled(model().ujingFavorites.slice(0,8).map(row=>fetchStore(row.id,null,session)))
        ]);
        if(session===accountRevision&&order)running=order;
      }
      const floors=model().ujingFavorites.map(row=>row.name+' · '+(Number.isFinite(row.free)?row.free+' 台空闲':'暂无空位数据'));
      const machines=model().ujingMachines.map(row=>row.deviceName||row.deviceNo).filter(Boolean);
      return [status.connected?'U净已连接。':'可在「我的」连接 U净刷新实况。',...floors,
        ...(machines.length?['常用机器 · '+machines.join('、')]:[]),
        ...(running?.running?['进行中 · '+(running.deviceName||'洗衣')+(running.minutes?' · 剩 '+running.minutes+' 分钟':'')]:[])
      ].join('\n');
    }

    async function fetchStore(storeId,machine=null,session=accountRevision,force=false) {
      const previous=lastStoreRead.get(storeId);
      if(!force&&previous&&Date.now()-previous.at<60000) return previous.promise;
      const promise=request('ujing_store',{storeId}).then(data=>{
        const favorite=model().ujingFavorites.find(row=>row.id===storeId);
        const source=stores.find(row=>row.id===storeId)||favorite||(machine?{name:machine.storeName||'所在楼层'}:null);
        if(!source) throw Error('未找到收藏楼层。');
        const result=normalizeStore({...source,...data,id:storeId,qrUrl:favorite?.qrUrl||source.qrUrl});
        if(session!==accountRevision)return result;
        stores=[...stores.filter(row=>row.id!==storeId),result];
        if(model().ujingFavorites.some(row=>row.id===storeId)) patch({ujingFavorites:model().ujingFavorites.map(row=>row.id===storeId?result:row)});
        return result;
      });
      lastStoreRead.set(storeId,{at:Date.now(),promise});
      return promise;
    }

    function stopWatch() {watch=null;clearTimeout(watchTimer);}
    function scheduleWatch() {
      watchTimer=setTimeout(async ()=>{
        const active=watch;
        if(!active) return;
        try {
          if(document.visibilityState==='visible') {
            if(active.id===demo.id) demoFull=false;
            const latest=active.id===demo.id?demo:await fetchStore(active.id);
            if(watch!==active) return;
            if(latest.total>0&&latest.free>0) {
              stopWatch();
              if(active.id!==demo.id) native?.notifyLaundry(latest.name);
              notify(latest.name+' 有空闲洗衣机。');
              rerender();
            }
          }
        } catch {if(watch===active) notify('暂未刷新洗衣状态，会在下一次继续检查。');}
        if(watch===active) scheduleWatch();
      },60000);
    }

    const smsAllowed=()=>native?.smsPermissionStatus?.()===true;
    async function refreshExpress() {
      if(!native)return;
      try {expressStatus=await request('express_status');}catch{return;}
      if(['mine','parcels'].includes(current())&&!dialog.open)rerender();
    }

    async function syncExpress() {
      if(!native){const message='请在 Android 打开栖麓同步。';notify(message);return message;}
      if(expressWorking)return;
      expressWorking=true;expressReport='';rerender();
      try {
        const smsRows=new Promise(resolve=>{
          const timer=setTimeout(()=>finish([], '短信扫描超时'),9000);
          function finish(rows,message=''){
            clearTimeout(timer);
            smsForExpress=null;
            resolve({rows,message});
          }
          smsForExpress=finish;
          try{native.requestSmsScan();}catch{finish([],'短信扫描失败');}
        });
        await refreshExpress();
        const connected=expressStatus.taobao?.connected;
        const cloud=connected?request('express_sync_all').catch(()=>({results:{taobao:{error:true}},items:[]})):Promise.resolve({});
        const [remote,{rows:local,message}]=await Promise.all([cloud,smsRows]);
        addParcels([...(remote.items||[]),...local],true);
        const counts=remote.results||{};
        const localCount=mergeParcels([],local,newId).length;
        expressReport=[connected?(counts.taobao?.error?typeof counts.taobao.error==='string'?counts.taobao.error:'淘宝 / 菜鸟查询失败':'淘宝 / 菜鸟 '+(counts.taobao?.count||0)+' 件'):'',
          message||'短信 '+localCount+' 件'].filter(Boolean).join(' · ');
        return expressReport;
      }finally{expressWorking=false;rerender();}
    }

    async function showIdentity(platform) {
      if(!native){notify('请在 Android 打开栖麓或从原 App 亮码。');return;}
      if(platform==='pdd'){native.openPickupTarget('pdd_code');return;}
      if(!expressStatus[platform]?.connected){
        native.openPickupTarget(expressLinks[platform]);return;
      }
      const serial=++identitySerial;
      clearInterval(identityClock);
      const extra='data-platform="'+platform+'"';
      dialog.innerHTML='<div class="parcel-identity-dialog"><header class="ledger-dialog-head"><h2 id="life-dialog-title">'
        +expressNames[platform]+'身份码</h2>'+buttons('close','关闭','plain')+'</header>'
        +'<div data-identity-image></div><p class="life-sub" data-identity-progress role="status">正在获取身份码…</p>'
        +'<div data-identity-actions>'+dataActions(buttons('express-identity','刷新','outline',extra),pickup(expressLinks[platform],'打开原 App 亮码','plain'))+'</div></div>';
      if(!dialog.open)dialog.showModal();
      const image=dialog.querySelector('[data-identity-image]'), progress=dialog.querySelector('[data-identity-progress]');
      try{
        const token=await request('express_identity',{platform});
        if(!dialog.open||serial!==identitySerial)return;
        if(typeof token.code!=='string'||!token.code||!Number.isFinite(token.expiresAt))throw Error('未收到有效身份码。');
        image.innerHTML=identitySvg(token.code);
        const tick=()=>{
          const seconds=Math.max(0,Math.ceil((token.expiresAt-Date.now())/1000));
          progress.textContent=seconds?'有效 '+token.seconds+' 秒 · 剩余 '+seconds+' 秒':'身份码已过期，请刷新。';
          if(!seconds){image.replaceChildren();clearInterval(identityClock);}
        };
        identityClock=setInterval(tick,1000);
        tick();
      }catch(error){
        if(!dialog.open||serial!==identitySerial)return;
        progress.textContent=error.message;
        dialog.querySelector('[data-identity-actions]').innerHTML=dataActions(
          pickup(expressLinks[platform],'打开原 App 亮码','primary'),buttons('express-identity','重试','outline',extra),
          buttons('express-relogin','重新登录','plain',extra));
      }
    }
    dialog.addEventListener('close',()=>{
      identitySerial++;
      clearInterval(identityClock);
      dialog.querySelector('[data-identity-image]')?.replaceChildren();
    });

    function autoScan() {
      if(!isOn()||Date.now()-lastScan<60000) return;
      lastScan=Date.now();
      native.requestSmsScan();
    }

    const actions={
      go:button=>show(button.dataset.target), close:()=>dialog.close(),
      'parcel-tab':button=>{
        const tab=button.dataset.tab;
        if(!['pending','tools','history'].includes(tab))return;
        expressTab=tab;
        rerender();
      },
      'orders':()=>native?native.openExpressLogin('orders'):notify('请在 Android 打开栖麓查看待收货快递'),
      'delete-picked':button=>{patch({parcels:deletePicked(model().parcels,button.dataset.id)});if(undoParcel===button.dataset.id)undoParcel=null;rerender();},
      'clear-picked':async()=>{if(await openConfirm({title:'清空已取记录？',body:'全部已取记录将永久删除，且无法撤销。',confirmText:'确认清空',danger:true})){patch({parcels:deletePicked(model().parcels)});undoParcel=null;rerender();}},
      'express-sync':syncExpress,
      'express-identity':button=>showIdentity(button.dataset.platform),
      'express-connect':button=>native?native.openExpressLogin(button.dataset.platform):notify('请在 Android 连接账号。'),
      'express-relogin':async button=>{
        const {platform}=button.dataset;
        expressStatus=await request('express_logout',{platform});
        dialog.close();rerender();native.openExpressLogin(platform);
      },
      'express-logout':async button=>{expressStatus=await request('express_logout',{platform:button.dataset.platform});rerender();},
      pickup:button=>native?native.openPickupTarget(button.dataset.target):notify('请在 Android 打开栖麓查件。'),
      'parcel-import':()=>form('parcel-import','导入取件信息','<label class="field">粘贴短信<textarea class="input" name="text" rows="5" maxlength="16000"></textarea></label>'+imageField,'识别取件码'),
      'parcel-add':()=>form('parcel-add','手动添加快递',fields('code','取件码','','text','required maxlength="32"')+fields('station','驿站','','text','maxlength="80"')+select('platform','平台',['其他',...platforms])),
      'copy-code':async button=>{const row=model().parcels.find(item=>item.id===button.dataset.id);if(row){await navigator.clipboard.writeText(row.code);notify('已复制 '+row.code);}},
      pick:button=>{
        const row=model().parcels.find(item=>item.id===button.dataset.id);
        if(!row) return;
        patch({parcels:model().parcels.map(item=>item.id===row.id?{...item,picked:!item.picked,pickedAt:item.picked?undefined:new Date().toISOString()}:item)});
        if(!row.picked)undoParcel=row.id;
        else if(undoParcel===row.id)undoParcel=null;
        notify(row.picked?'已恢复待取。':'已标记为已取，可撤销。');rerender();
      },
      'undo-pick':()=>{if(undoParcel) actions.pick({dataset:{id:undoParcel}});},
      'venue-portal':()=>portal('venues'),
      'venue-add':()=>form('venue','登记我的场馆预约',fields('name','场馆 / 场地','','text','required maxlength="60"')
        +fields('date','日期',clockDay(),'date','required')+fields('start','开始时间','','time','required')
        +fields('end','结束时间','','time','required')+'<label class="toggle"><input type="checkbox" name="alarm" checked>提前 30 分钟提醒</label>'),
      'laundry-tab':button=>{
        laundryTab=button.dataset.tab;
        rerender();
        panel('ujing').querySelector('[data-tab="'+laundryTab+'"]').focus();
        if(laundryTab==='nearby'&&!gps)locateNearby();
      },
      'locate-laundry':button=>locateNearby(button.form.elements.keyword.value),
      'device-bind':()=>form('device-bind','通过设备码绑定楼层',fields('target','扫码链接、设备编号或楼栋名','','text','required maxlength="600"'),'查找并绑定'),
      'electric-portal':()=>portal('electricity',statePower().usageDays,statePower().room),
      'electric-add':()=>form('electric-add','记录宿舍电费余量',fields('date','记录日期',clockDay(),'date','required')+fields('amount','剩余金额（元）','','number','step="0.01"')
        +fields('usage','当日消费（元）','','number','min="0" step="0.0001"')
        +'<label class="field">粘贴用量查询结果<textarea class="input" name="text" rows="3" placeholder="日期 20261210 | 用量 3.16"></textarea></label>'+imageField),
      'electric-config':()=>form('electric-config','宿舍 / 低余额阈值',fields('campus','校区',statePower().campus,'text','required maxlength="32"')
        +fields('building','楼栋',statePower().building,'text','required maxlength="32"')+fields('room','房号',statePower().room,'text','required maxlength="20"')
        +fields('threshold','低余额阈值（元）',statePower().threshold,'number','required min="0" step="0.01"')),
      'power-window':button=>setPowerWindow(Number(button.dataset.days)),
      'electric-remind':()=>reminder('给宿舍充点电',1440,false),
      demo:()=>{demoOn=true;rerender();},
      'demo-full':()=>{if(watch?.id===demo.id)stopWatch();demoFull=!demoFull;rerender();},
      pay:button=>native?native.openUJingPay('alipay',button.dataset.qr||''):notify('请在安卓手机上打开支付宝或 U净。'),
      'pay-ujing':()=>native?native.openUJingPay('ujing',''):notify('请在安卓手机上打开 U净。'),
      'wash-reminder':()=>form('wash','洗完倒计时',fields('minutes','多久后响铃（分钟）','35','number','required min="1" max="720" step="1"'),'添加事项并响铃'),
      'wash-preset':button=>{
        const program=washPrograms.find(row=>row[1]===Number(button.dataset.minutes));
        if(program)reminder(program[0]+'完成，记得取衣',program[1],true);
      },
      'machine-history':importMachines,
      'machine-refresh-one':button=>refreshMachines(false,false,button.dataset.id),
      'machine-pay':button=>native?native.openUJingPay('alipay',model().ujingMachines.find(row=>row.id===button.dataset.id)?.qrUrl||'')
        :notify('请在安卓手机上打开支付宝。'),
      'machine-scan':button=>{
        const row=model().ujingMachines.find(item=>item.id===button.dataset.id);
        form('machine-scan','识别洗衣机','<label class="outline washer-photo-label">拍照 / 选图扫机身二维码'
          +'<input class="washer-photo" type="file" name="photo" accept="image/*"></label>'
          +'<p class="life-sub">选图后自动识别并收藏，仅在本机读图。也可手动填写设备码。</p>'
          +'<p role="status" data-scan-status></p>'
          +fields('qrUrl','二维码链接或设备码','','text','required maxlength="600"')
          +fields('label','楼层 / 机器备注',row?.label||'','text','maxlength="80"'),'识别并收藏');
        const scanForm=dialog.querySelector('form');
        scanForm.dataset.machineId=row?.id||'';
        scanForm.elements.photo.addEventListener('change',async()=>{
          const photo=scanForm.elements.photo.files[0];
          if(!photo)return;
          scanBusy(scanForm,'正在识别机身二维码…');
          try {
            await new Promise(resolve=>setTimeout(resolve,0));
            const address=await decodeWasherPhoto(photo,()=>!dialog.open||!scanForm.isConnected);
            if(!dialog.open||!scanForm.isConnected)return;
            scanForm.elements.qrUrl.value=address;
            scanBusy(scanForm,'已识别二维码，正在保存 / 查询设备…');
            await new Promise(resolve=>setTimeout(resolve,90));
            if(dialog.open&&scanForm.isConnected)scanForm.requestSubmit();
          } catch(error) {if(scanForm.isConnected){scanBusy(scanForm);errorFor(scanForm,error);}}
          finally {scanForm.elements.photo.value='';}
        });
      },
      'machine-edit':button=>{
        const row=model().ujingMachines.find(item=>item.id===button.dataset.id);
        form('machine-edit',row?'编辑常用机器':'手动添加机器',fields('label','楼层 / 机器备注',row?.label||row?.name,'text','required maxlength="80"')
          +fields('qrUrl','U净二维码链接',row?.qrUrl,'url',row?'maxlength="600"':'required maxlength="600"')
          +(row?buttons('machine-remove','取消收藏','plain',uid(row)):''));
        dialog.querySelector('form').dataset.machineId=row?.id||'';
      },
      'machine-remove':button=>{
        patch({ujingMachines:model().ujingMachines.filter(row=>row.id!==button.dataset.id)});
        dialog.close();rerender();
      },
      favorite:button=>{
        const id=button.dataset.id, existing=model().ujingFavorites;
        const removing=existing.some(row=>row.id===id), selected=stores.find(row=>row.id===id);
        if(!removing&&!selected) return;
        patch({ujingFavorites:removing?existing.filter(row=>row.id!==id):[selected,...existing].slice(0,24)});
        if(removing&&watch?.id===id) stopWatch();
        rerender();
      },
      watch:button=>{
        const id=button.dataset.id;
        if(watch?.id===id) {stopWatch();rerender();return;}
        if(id!==demo.id) {
          const store=stores.find(row=>row.id===id)||model().ujingFavorites.find(row=>row.id===id);
          if(!native||!status.connected||!store||store.total===0||store.free>0) throw Error('请连接 U净账号并确认收藏楼层满员。');
          native.prepareLaundryNotifications();
        } else if(!demoFull) return;
        stopWatch();watch={id};scheduleWatch();notify('已开启盯店，每分钟检查一次。');rerender();
      },
      'store-detail':async button=>{await fetchStore(button.dataset.id,null,accountRevision,true);rerender();},
      refresh:async ()=>{
        if(!status.connected)await refreshLogin();
        requireWasherLogin();
        const favorites=model().ujingFavorites;
        const [,floors]=await Promise.allSettled([
          refreshMachines(true),
          favorites.length?Promise.all(favorites.map(row=>fetchStore(row.id,null,accountRevision,true))):search(searchKey)
        ]);
        rerender();
        if(floors.status==='rejected')notify('部分楼层实况未能更新，请稍后重试。');
      },
      portal:()=>portal('portal'),
      'clear-portal':()=>native?.clearAcademicLogin(),
      'login-ujing':()=>native?form('login-ujing','连接 U净洗衣账号',fields('mobile','手机号','','tel','required pattern="1[0-9]{10}" maxlength="11"')
        +dataActions(buttons('captcha','获取验证码'))+fields('captcha','短信验证码','','text','required inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8"'),'登录'):notify('请在安卓手机上连接 U净。'),
      captcha:async button=>{
        const mobile=button.form.elements.mobile;
        if(!mobile.reportValidity()) return;
        await request('ujing_captcha',{mobile:mobile.value});notify('验证码已发送。');
      },
      'logout-ujing':async ()=>{await request('ujing_logout');
        accountRevision++;running=null;searchSerial++;stopWatch();stores=[];lastStoreRead.clear();
        gps=null;campusKey='';locatingLaundry=false;locationFailed=false;
        patch({ujingMachines:model().ujingMachines.map(row=>({...row,lastCheckedAt:'',lastStatus:'',lastReason:'',lastCreateOrderEnabled:null})),
          ujingFavorites:model().ujingFavorites.map(row=>({...row,free:null,total:null,wait:null}))});
        await refreshLogin();rerender();},
      'sms-toggle':()=>{
        if(!native){notify('只有安卓手机可以扫描本机短信。');return;}
        const enabled=!isOn();
        pendingScan=enabled;
        if(enabled) native.requestSmsScan();
        else {patch({parcelSmsAuto:false});rerender();}
      },
      settings:()=>native?native.openSettings():notify('请在安卓手机上查看系统权限。'),
      'update-main':()=>!update.available?refreshUpdate('update_check'):update.phase==='ready'?installUpdate(updateSession):refreshUpdate('update_download'),
      'update-check':()=>refreshUpdate('update_check'),
      'update-link':button=>request('update_open_url',{target:button.dataset.target}),
      'manage-categories':()=>{categoryTab='expense';categories();},
      'category-tab':button=>{categoryTab=button.dataset.type;categories();},
      'delete-category':button=>{patch({ledgerCategories:InboxLedger.changeCategory(model().ledgerCategories,button.dataset.type,button.dataset.name,true)});categories();}
    };

    async function search(keyword,campus=campusKey) {
      if(!native||!status.connected) throw Error('请先在 Android 的「我的」连接 U净账号。');
      searchKey=clean(keyword);
      campusKey=campus;
      const point=campusKey==='当前位置'?gps:laundryCampuses[campusKey];
      if(!point){locateNearby(searchKey);return;}
      const [lat,lng]=point;
      const serial=++searchSerial;
      const data=await request('ujing_search',{keyword:searchKey,lat,lng});
      if(serial!==searchSerial)return;
      stores=(data.stores||[]).filter(Boolean).map(normalizeStore).filter(Boolean);
      rerender();
      if(!stores.length) notify('未找到洗衣房，可试试楼栋或园区名称。');
    }

    function receiveLocation(coords) {
      if(!locatingLaundry)return;
      locatingLaundry=false;
      if(!Array.isArray(coords)||coords.length!==2||!coords.every(Number.isFinite)){
        locationFailed=true;
        if(current()==='ujing')rerender();
        notify('未取得定位，请选择校区后查询。');return;
      }
      gps=coords;
      locationFailed=false;
      search(searchKey,'当前位置').catch(error=>{if(current()==='ujing')rerender();notify(error.message);});
    }

    let pendingScan=false;
    function receiveSms(messages,granted=true) {
      if(smsForExpress){
        smsForExpress(granted?messages.flatMap(parseParcels):[],granted?'':'短信未授权');
        if(!pendingScan)return;
      }
      if(pendingScan&&granted) patch({parcelSmsAuto:true});
      const silent=!pendingScan&&isOn();
      pendingScan=false;
      if(granted) addParcels(messages.flatMap(parseParcels),silent);
      else notify('短信权限未开启，可以粘贴短信或导入截图。');
      rerender();
    }

    function errorFor(form,error) {
      const element=form?.querySelector('[data-life-error]');
      if(element) element.textContent=error.message;
      else notify(error.message||'操作暂时失败。');
    }

    document.addEventListener('click',async event=>{
      const button=event.target.closest('button[data-life]');
      const action=button?.dataset.life;
      if(!action||!actions[action]||working.has(action)) return;
      working.add(action);
      try {await actions[action](button);}
      catch(error) {errorFor(button.form,error);}
      finally {working.delete(action);}
    });
    document.addEventListener('submit',async event=>{
      const form=event.target, mode=form.dataset.lifeForm;
      if(!mode) return;
      event.preventDefault();
      if(mode==='machine-history')return;
      if(working.has(mode)) return;
      const data=Object.fromEntries(new FormData(form));
      const submit=form.querySelector('[type=submit]');
      working.add(mode);submit.disabled=true;
      try {
        if(mode==='power-window'){setPowerWindow(Number(data.days));return;}
        if(mode==='search') {await search(data.keyword,data.campus||(gps?'当前位置':campusKey));return;}
        if(mode==='machine-scan') {
          const qrUrl=washerCode(data.qrUrl);
          if(!qrUrl)throw Error('请输入 U净二维码链接或有效设备码。');
          scanBusy(form,'已识别二维码，正在保存 / 查询设备…');
          const session=accountRevision,connected=Boolean(native&&status.connected);
          let detail={};
          if(connected)try {detail=await request('ujing_device_check',{qrUrl})||{};}
          catch { /* A valid sticker remains usable offline. */ }
          if(!form.isConnected||!dialog.open)return;
          if(session!==accountRevision)detail={};
          const rows=model().ujingMachines;
          const saved=rows.find(row=>row.qrUrl===qrUrl);
          const previous=rows.find(row=>row.id===form.dataset.machineId)||saved;
          if(saved&&previous!==saved)throw Error('此二维码已绑定另一台收藏机器。');
          const row=scannedMachine(qrUrl,data.label,detail,previous);
          if(rows.some(other=>other!==previous&&row.deviceId&&other.deviceId===row.deviceId&&other.qrUrl&&other.qrUrl!==qrUrl))
            throw Error('这台机器已绑定其他二维码，请从原收藏中编辑。');
          const merged=mergeMachines(rows,[row]);
          if(!merged.some(item=>item.qrUrl===qrUrl))throw Error('常用机器已满，请先移除一台。');
          patch({ujingMachines:merged});
          notify(!connected?'已保存洗衣机二维码，可直接去支付宝扫码；连接 U净账号后可查实时状态'
            :detail.deviceId||row.lastCheckedAt?'已收藏洗衣机，可前往支付宝。':'已保存二维码，可前往支付宝。暂未查到设备详情，请稍后刷新。');
        }
        if(mode==='machine-edit') {
          const old=model().ujingMachines.find(row=>row.id===form.dataset.machineId);
          const qrUrl=washerQr(data.qrUrl),label=clean(data.label);
          if(!label||data.qrUrl&&!qrUrl||!old&&!qrUrl)throw Error('请输入机器备注和有效的 U净二维码链接。');
          if(old){
            const changed=old.qrUrl!==qrUrl;
            patch({ujingMachines:model().ujingMachines.map(row=>row===old?{...row,label,qrUrl,
              ...(changed?{deviceId:'',lastStatus:undefined,lastReason:undefined,lastCreateOrderEnabled:undefined,lastCheckedAt:undefined}:{})
            }:row)});
          }else saveMachines([{id:newId(),name:label,label,qrUrl}]);
        }
        if(mode==='venue') {
          saveVenue({...data,alarm:data.alarm==='on'});
          notify('已登记场馆预约。');
        }
        if(mode==='device-bind') {
          const target=laundryTarget(data.target);
          if(!target) throw Error('请粘贴包含设备码的二维码链接，或输入设备编号、楼栋名。');
          if(!native||!status.connected) throw Error('请先在 Android 的「我的」连接 U净账号。');
          if(target.kind==='keyword'){await search(target.value);dialog.close();return;}
          const original=washerQr(data.target);
          const detail=await request('ujing_device',original?{...target,qrUrl:original}:target);
          const previous=model().ujingFavorites.find(row=>row.id===String(detail.id));
          const qrUrl=original||(target.kind==='cd'?washerCode(data.target):previous?.qrUrl);
          const store=normalizeStore({...detail,qrUrl});
          if(!store) throw Error('没有找到设备所在楼层。');
          patch({ujingFavorites:[store,...model().ujingFavorites.filter(row=>row.id!==store.id)].slice(0,24)});
          notify('已收藏 '+store.name);
        }
        if(mode==='category') {
          const next=InboxLedger.changeCategory(model().ledgerCategories,categoryTab,data.value);
          patch({ledgerCategories:next});
          categories('已添加分类“'+next[categoryTab].at(-1)+'”');
          dialog.querySelector('[name=value]').focus();
          return;
        }
        if(mode==='parcel-import') {
          let text=data.text;
          let rows=parseParcels(text);
          if(data.image?.size){
            let remote=[];
            if(cloudAvailable?.()&&confirm('将把截图发送给夙烟联网识别。请确认已遮住姓名、电话和账号等隐私。取消可仅在本机识别。'))try{remote=(await extractParcels(data.image)).items.filter(r=>parcelCode(r.code)||/^\d{4,5}$/.test(r.code));}catch{}
            rows.push(...(remote.length?remote:parseParcels(await readImage(data.image))));
          }
          if(!rows.length) throw Error('未识别到取件码，请检查短信或换一张清晰截图。');
          addParcels(rows);
        }
        if(mode==='parcel-add') {
          if(!parcelCode(clean(data.code).toUpperCase())) throw Error('请输入有效的取件码。');
          addParcels([data]);
        }
        if(mode==='electric-add') {
          if(data.image?.size)data.text+='\n'+await readImage(data.image);
          recordPower(data);
        }
        if(mode==='electric-config') {
          patch({electricity:{...statePower(),campus:clean(data.campus),building:clean(data.building),room:clean(data.room),threshold:Number(data.threshold)}});rerender();
        }
        if(mode==='wash') reminder('洗衣完成，记得取衣',Number(data.minutes),true);
        if(mode==='login-ujing') {status=await request('ujing_login',{mobile:data.mobile,captcha:data.captcha});notify('U净账号已连接。');}
        dialog.close();rerender();
      } catch(error) {errorFor(form,error);}
      finally {working.delete(mode);submit.disabled=false;if(mode==='machine-scan')scanBusy(form);}
    });
    return {render,leaveUpdate,autoScan,receiveSms,receiveLocation,addParcels,importOrders,recordPower,refreshLogin,refreshExpress,syncExpress,showIdentity,assistantLaundry,
      assistantSnapshot:()=>({remainingMinutes:running?.running?Number(running.minutes)||null:null}),
      close:()=>{if(!dialog.open)return false;dialog.close();return true;}};
  }

  const api={deletePicked,prunePickedParcels,mount,venueTask,laundryTarget,laundryCampuses,parseParcels,mergeParcels,groupParcels,electricityStats,parsePower,mergeUsage,usageStats,remainingDays,normalizeState,normalizeStore,mergeMachines,washerQr,washerCode,scannedMachine,decodeWasherPhoto,identitySvg,washPrograms,labels};
  if(typeof module==='object'&&module.exports) module.exports=api;
  else globalThis.InboxLife=api;
})();
