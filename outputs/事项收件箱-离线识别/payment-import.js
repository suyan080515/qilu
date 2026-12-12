(function () {
  'use strict';

  const ledger=()=>typeof module==='object'&&module.exports?require('./ledger.js'):globalThis.InboxLedger;
  const labels={wechat:'微信支付',alipay:'支付宝'};
  const clean=value=>String(value??'').normalize('NFKC').trim();
  const compact=value=>clean(value).replace(/[\s\uFEFF]/g,'');
  const dateLabel=/^(交易时间|交易日期|交易创建时间|付款时间|支付时间|发生时间|日期)$/;
  const amountLabel=/^(金额(?:\(元\))?|交易金额(?:\(元\))?|收支金额(?:\(元\))?)$/;
  const flowLabel=/^(收\/支|收支|收支类型|收入\/支出|资金方向|资金流向)$/;

  function dateTime(value) {
    const mark=clean(value).match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[T\s]+(\d{1,2}):([0-5]\d)(?::([0-5]\d))?)?$/);
    if(!mark||Number(mark[4]||0)>23) return '';
    const pad=value=>String(value).padStart(2,'0');
    const date=[mark[1],pad(mark[2]),pad(mark[3])].join('-');
    const timestamp=Date.parse(date+'T00:00:00Z');
    if(!Number.isFinite(timestamp)||!new Date(timestamp).toISOString().startsWith(date+'T')) return '';
    return date+(mark[4]?' '+[pad(mark[4]),mark[5],mark[6]||'00'].join(':'):'');
  }

  function sourceOf(rows,header) {
    const text=rows.slice(0,12).map(row=>row.join(' ')).join(' ');
    if(/微信支付.*账单|微信支付交易明细/.test(text)||header.includes('商户单号')) return 'wechat';
    if(/支付宝.*(?:账单|流水|交易记录)/.test(text)||header.some(name=>['交易订单号','交易分类','商家订单号'].includes(name))) return 'alipay';
    return '';
  }

  function readStatements(tables,preferred='') {
    const entries=[];
    const seen=new Set();
    const occurrences=new Map();
    let skipped=0,duplicates=0,recognized=false;
    for(const rows of tables) {
      const index=rows.findIndex(row=>{
        const header=row.map(compact);
        return header.some(value=>dateLabel.test(value))&&header.some(value=>amountLabel.test(value))&&header.some(value=>flowLabel.test(value));
      });
      if(index<0) continue;
      recognized=true;
      const header=rows[index].map(compact);
      const origin=sourceOf(rows,header)||preferred;
      if(!labels[origin]) throw new Error('请选择微信支付或支付宝账单来源。');
      const column=pattern=>header.findIndex(name=>pattern.test(name));
      const dateIndex=column(dateLabel),amountIndex=column(amountLabel),flowIndex=column(flowLabel);
      const statusIndex=column(/^(当前状态|交易状态|订单状态|状态)$/);
      const merchantIndex=column(/^(交易对方|对方名称|商户名称|商户|对方)$/);
      const titleIndex=column(/^(商品|商品名称|商品说明|交易说明|交易摘要|摘要)$/);
      const categoryIndex=column(/^(交易分类|消费分类|分类|交易类型|类型)$/);
      const idIndex=column(/^(交易订单号|交易单号|交易号|支付宝交易号|微信支付单号)$/);
      const {categoryFor,parseAmount}=ledger();

      for(const row of rows.slice(index+1)) {
        const time=dateTime(row[dateIndex]);
        if(!time) continue;
        const flow=compact(row[flowIndex]);
        const type=flow==='收入'||flow==='收款'?'income':flow==='支出'||flow==='付款'?'expense':'';
        const status=compact(row[statusIndex]);
        const amount=parseAmount(compact(row[amountIndex]).replace(/^[¥￥+-]+|元$/g,'').replace(/,/g,''));
        if(!type||!amount||/关闭|失败|取消|撤销|待支付|待付款|未支付|未付款|处理中|等待/.test(status)) {skipped++;continue;}
        const merchant=clean(row[merchantIndex]);
        const title=clean(row[titleIndex]);
        const note=(title&&!/^[/—-]+$/.test(title)?title:merchant||labels[origin]).slice(0,100);
        const category=categoryFor([merchant,title,clean(row[categoryIndex]),status].join(' '),type);
        const order=compact(row[idIndex]);
        const id=order&&!/^[/—*-]+$/.test(order)?order.slice(0,96):'';
        let key;
        if(id) {
          key=JSON.stringify([origin,id,type,...(type==='income'&&category==='退款'?[time,amount]:[])]);
        } else {
          const fingerprint=JSON.stringify([origin,time,type,amount,merchant,note]);
          const count=(occurrences.get(fingerprint)||0)+1;
          occurrences.set(fingerprint,count);
          key=JSON.stringify([fingerprint,count]);
        }
        if(seen.has(key)) {duplicates++;continue;}
        seen.add(key);
        entries.push({type,category,note,amount,date:time.slice(0,10),origin,sourceKey:key});
      }
    }
    if(!recognized) throw new Error('未找到交易时间、金额和收支表头，请选择「用于个人对账」导出的账单表格。');
    return {entries,skipped,duplicates};
  }

  function newStatements(entries,saved) {
    const imported=new Set(saved.map(row=>row.sourceKey).filter(Boolean));
    return entries.filter(row=>!imported.has(row.sourceKey));
  }

  const api={readStatements,newStatements,labels};
  if(typeof module==='object'&&module.exports) module.exports=api;
  else globalThis.InboxPayment=api;
})();
