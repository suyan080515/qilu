window.IntakeFiles = (() => {
  const folder=new URL('.',document.currentScript.src);
  const loaded=new Map();
  let recognizer;
  let logger=()=>{};
  function script(name) {
    if(!loaded.has(name)) loaded.set(name,new Promise((done,fail)=>{
      const element=document.createElement('script');
      element.src=new URL(name,folder).href;
      element.onload=done;
      element.onerror=()=>{loaded.delete(name);element.remove();fail(new Error('缺少本地识别文件，请把「事项收件箱-离线识别」文件夹放在网页旁边。'));};
      document.head.append(element);
    }));
    return loaded.get(name);
  }
  async function imageText(file,onProgress) {
    logger=onProgress;
    await Promise.all([script('tesseract.min.js'),script('ocr-data.js')]);
    if(!recognizer) {
      const payload=window.IntakeOcrData;
      const bytes=value=>Uint8Array.from(atob(value),character=>character.charCodeAt(0));
      const offlineModels=JSON.stringify({'chi_sim.traineddata.gz':payload.chinese,'eng.traineddata.gz':payload.english});
      const intercept=[
        'const offlineModels='+offlineModels+';',
        'const systemFetch=self.fetch.bind(self);',
        'self.fetch=function(resource,options){',
        'const url=typeof resource==="string"?resource:resource.url;',
        'const base="https://offline.invalid/models/";',
        'if(url.startsWith(base)){const model=offlineModels[url.slice(base.length)];return model?Promise.resolve(new Response(Uint8Array.from(atob(model),c=>c.charCodeAt(0)))):Promise.resolve(new Response(null,{status:404}));}',
        'if(url.startsWith("data:")||url.startsWith("blob:"))return systemFetch(resource,options);',
        'return Promise.reject(new Error("OCR runs offline"));',
        '};\n'
      ].join('\n');
      const workerUrl=URL.createObjectURL(new Blob([intercept,bytes(payload.core),'\n;\n',bytes(payload.worker)],{type:'application/javascript'}));
      let timeout;
      recognizer=new Promise((resolve,reject)=>{
        timeout=setTimeout(()=>reject(new Error('OCR initialization timed out')),24000);
        const options={workerPath:workerUrl,workerBlobURL:false,langPath:'https://offline.invalid/models',cacheMethod:'none',
          logger:entry=>logger(entry.status==='recognizing text'?'正在读取截图 '+Math.round(entry.progress*100)+'%':'正在准备离线识别…'),
          errorHandler:error=>reject(new Error(error))};
        window.Tesseract.createWorker('chi_sim+eng',1,options).then(async worker=>{
          await worker.setParameters({tessedit_pageseg_mode:'6'});
          resolve(worker);
        }).catch(reject);
      }).catch(error=>{recognizer=null;throw error;}).finally(()=>{
        clearTimeout(timeout);
        URL.revokeObjectURL(workerUrl);
      });
    }
    const worker=await recognizer;
    const {data}=await worker.recognize(file);
    return data.text.trim();
  }
  async function tableRows(file,limit=102) {
    const extension=file.name.toLowerCase().split('.').pop();
    if(extension==='csv'||extension==='tsv'){
      const buffer=await file.arrayBuffer();
      let text;
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}
      catch{text=new TextDecoder('gb18030').decode(buffer);}
      return [{name:file.name,rows:IntakeParser.readDelimited(text).slice(0,limit)}];
    }
    if(extension!=='xlsx'&&extension!=='xls') throw new Error('请选择 .xlsx、.xls、.csv 或 .tsv 表格。');
    await script('xlsx.full.min.js');
    const workbook=window.XLSX.read(await file.arrayBuffer(),{type:'array',sheetRows:limit});
    return workbook.SheetNames.map(name=>{
      const sheet=workbook.Sheets[name];
      const rows=window.XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:'',dateNF:'yyyy-mm-dd',blankrows:true});
      return {name,rows,merges:sheet['!merges']||[]};
    });
  }
  async function tableCandidates(file,reference,groups) {
    const recognized=(await tableRows(file)).map(({name,rows})=>IntakeParser.sheetCandidates(rows,reference,groups,name)).filter(rows=>rows!==null);
    return recognized.length?recognized.flat().slice(0,100):null;
  }
  async function wordContent(file) {
    if(!/\.docx$/i.test(file.name)) throw new Error('本机暂时无法读取旧版 .doc，请另存为 .docx 后再导入。');
    const data=new Uint8Array(await file.arrayBuffer());
    const zip=new DataView(data.buffer);
    const invalid=()=>new Error('无法读取这个 .docx。请确认文件能在 Word 中打开，且没有设置打开密码。');
    const u16=i=>zip.getUint16(i,true), u32=i=>zip.getUint32(i,true);
    let end=data.length-22;
    const first=Math.max(0,end-65535);
    while(end>=first&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==data.length)) end--;
    if(end<first) throw invalid();
    const start=u32(end+16), stop=start+u32(end+12);
    if(stop>end) throw invalid();
    const decode=new TextDecoder('utf-8',{fatal:true});
    for(let i=start;i<stop;){
      if(i+46>stop||u32(i)!==0x02014b50) throw invalid();
      const length=u16(i+28), next=i+46+length+u16(i+30)+u16(i+32);
      if(next>stop) throw invalid();
      const filename=new TextDecoder().decode(data.subarray(i+46,i+46+length));
      if(filename!=='word/document.xml') {i=next;continue;}
      const method=u16(i+10), compressed=u32(i+20), original=u32(i+24), at=u32(i+42);
      if((u16(i+8)&1)||at+30>start||u32(at)!==0x04034b50) throw invalid();
      const from=at+30+u16(at+26)+u16(at+28);
      if(from+compressed>start) throw invalid();
      if(original>2_000_000) throw new Error('Word 正文较大，请拆分文档或开启联网识别。');
      const packed=data.subarray(from,from+compressed);
      if(method===0&&compressed===original) return wordBlocks(decode.decode(packed));
      if(method!==8) throw invalid();
      let decompressor;
      try {decompressor=new DecompressionStream('deflate-raw');}
      catch {throw new Error('当前网页组件无法离线解压 Word，请更新 Android System WebView 或开启联网识别。');}
      const reader=new Blob([packed]).stream().pipeThrough(decompressor).getReader();
      const xml=new Uint8Array(original);
      let used=0;
      try {
        for(;;){
          const {value,done}=await reader.read();
          if(done) break;
          if(used+value.length>xml.length) {await reader.cancel();throw invalid();}
          xml.set(value,used);used+=value.length;
        }
      } finally {reader.releaseLock();}
      if(used!==original) throw invalid();
      return wordBlocks(decode.decode(xml));
    }
    throw invalid();
  }
  function wordBlocks(xml) {
    const invalid=()=>new Error('无法读取 Word 正文，请尝试另存为 .docx。');
    if(/<!DOCTYPE|<!ENTITY/i.test(xml)) throw invalid();
    const document=new DOMParser().parseFromString(xml,'application/xml');
    const namespace=document.documentElement.namespaceURI;
    const wordNamespaces=['http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main'];
    if(document.documentElement.localName!=='document'||!wordNamespaces.includes(namespace)) throw invalid();
    if(document.getElementsByTagName('parsererror').length) throw invalid();
    const body=document.getElementsByTagNameNS(namespace,'body')[0];
    if(!body) throw invalid();
    function paragraph(node) {
      if(node.namespaceURI===namespace){
        if(node.localName==='t') return node.textContent;
        if(node.localName==='tab') return ' ';
        if(node.localName==='br'||node.localName==='cr') return '\n';
        if(node.localName==='del') return '';
      }
      return Array.from(node.children,paragraph).join('');
    }
    const blocks=[];
    function collect(node) {
      for(const child of node.children){
        if(child.namespaceURI!==namespace) continue;
        if(child.localName==='p') blocks.push({text:paragraph(child).trim()});
        else if(child.localName==='tbl') {
          const rows=Array.from(child.children).filter(row=>row.localName==='tr').map(row=>Array.from(row.children)
            .filter(cell=>cell.localName==='tc').map(cell=>Array.from(cell.children)
              .filter(p=>p.localName==='p').map(paragraph).join('\n').trim()));
          blocks.push({rows});
        } else if(child.localName==='sdt'||child.localName==='sdtContent'||child.localName==='customXml'||child.localName==='ins') collect(child);
      }
    }
    collect(body);
    const text=blocks.map(block=>block.rows?block.rows.map(row=>row.join(' | ')).join('\n'):block.text).join('\n').trim();
    if(!text) throw new Error('这个 Word 文件没有可读取的正文。含图片的文档可开启联网识别。');
    return {blocks,text};
  }
  function wordCandidates(blocks,reference,groups) {
    const items=[];
    let lines=[];
    for(const block of blocks){
      if(!block.rows){lines.push(block.text);continue;}
      items.push(...IntakeParser.textCandidates(lines.join('\n'),reference,groups));
      lines=[];
      const rows=IntakeParser.sheetCandidates(block.rows,reference,groups,'Word 表格');
      items.push(...(rows??IntakeParser.textCandidates(block.rows.map(row=>row.join(' ')).join('\n'),reference,groups)));
    }
    items.push(...IntakeParser.textCandidates(lines.join('\n'),reference,groups));
    return items.slice(0,100);
  }
  return {imageText,tableRows,tableCandidates,wordContent,wordCandidates};
})();
