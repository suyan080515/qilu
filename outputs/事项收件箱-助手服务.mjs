import assistantCore from './事项收件箱-离线识别/assistant-core.js';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const { RequestError, extractStudy, extractParcels, extract, extractSchedule, consolidateSchedule, assistant } = assistantCore;
const HTML = '事项收件箱-交互原型.html';
const ASSETS = '事项收件箱-离线识别/';
const fileTypes = new Map([
  ['', [HTML, 'text/html; charset=utf-8']], [HTML, [HTML, 'text/html; charset=utf-8']],
  ...['assistant-core.js', 'assistant-skills.js', 'intake-parser.js', 'intake-files.js', 'schedule.js', 'ledger.js', 'payment-import.js', 'academic.js', 'academic-capture.js', 'school-tools.js', 'campus-study.js', 'study-progress.js', 'campus-life.js', 'jsqr.js', 'qrcode.js', 'tesseract.min.js', 'ocr-data.js', 'xlsx.full.min.js'].map(name =>
    [ASSETS + name, [ASSETS + name, 'text/javascript; charset=utf-8']]),
  [ASSETS + 'suyan-avatar.png', [ASSETS + 'suyan-avatar.png', 'image/png']],
  [ASSETS + 'schedule.css', [ASSETS + 'schedule.css', 'text/css; charset=utf-8']],
  [ASSETS + 'ledger.css', [ASSETS + 'ledger.css', 'text/css; charset=utf-8']],
  [ASSETS + 'campus-life.css', [ASSETS + 'campus-life.css', 'text/css; charset=utf-8']],
  [ASSETS + 'qilu-mark.png', [ASSETS + 'qilu-mark.png', 'image/png']],
  [ASSETS + 'suyan-spritesheet.webp', [ASSETS + 'suyan-spritesheet.webp', 'image/webp']]
]);
async function completion(fetchImpl, campus, key, system, user, maxTokens, timeout) {
  if (!key) throw new RequestError(503,'智能助手未配置。仍可使用离线识别。');
  let response;
  try {
    const endpoint=campus?'https://models.hunnu.edu.cn/standard/v1/chat/completions':'https://api.deepseek.com/chat/completions';
    const model=campus?'deepseek-v4.1-flash':'deepseek-flash';
    response = await fetchImpl(endpoint, {
      redirect:'error',
      method:'POST', headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({model,...(campus?{}:{thinking:{type:'disabled'}}),response_format:{type:'json_object'},max_tokens:maxTokens,
        messages:[{role:'system',content:system},{role:'user',content:user}]}),
      signal:AbortSignal.timeout(timeout??55000)
    });
  } catch(error) {
    if(timeout && error.name==="TimeoutError") throw new RequestError(408,"联网整理超时");
    throw new RequestError(502,'无法连接智能助手，请检查网络后重试。');
  }
  if (!response.ok) {
    if(timeout && [408,504].includes(response.status)) throw new RequestError(408,'联网整理超时');
    const reasons = {401:'智能助手的凭据无效或已撤销。',403:'当前凭据无权使用智能助手。',402:'智能助手的账户余额不足。',429:'智能助手当前请求较多，请稍后再试。'};
    throw new RequestError(502,reasons[response.status]||'智能助手暂时没能处理这次请求。');
  }
  try {
    const payload = await response.json();
    const content = payload.choices?.[0]?.message?.content;
    const object = JSON.parse(typeof content==='string' ? content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1') : '');
    if (!object || Array.isArray(object) || typeof object !== 'object') throw new Error();
    return object;
  } catch(error) {
    if(timeout && error.name==="TimeoutError") throw new RequestError(408,"联网整理超时");
    throw new RequestError(502,'智能识别结果不完整，请重试或使用离线识别。');
  }
}

async function readJson(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) throw new RequestError(415,'只接受 JSON 请求。');
  let length=0;
  const chunks=[];
  for await (const chunk of req) {
    length+=chunk.length;
    if (length>8_000_000) throw new RequestError(413,'内容过大，请拆分后重试。');
    chunks.push(chunk);
  }
  try {
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!body || Array.isArray(body) || typeof body!=='object') throw new Error();
    return body;
  } catch { throw new RequestError(400,'请求内容格式有误。'); }
}
function send(res,status,body) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(body));
}
export function createAssistantServer({key,fetchImpl=globalThis.fetch}={}) {
  const campus=process.env.QILU_AI_PROVIDER==='hunnu';
  if(key===undefined) key=campus?process.env.HUNNU_API_KEY:process.env.DEEPSEEK_API_KEY;
  const origin = req => 'http://'+req.headers.host;
  const requestModel = (system,user,limit,timeout) => completion(fetchImpl,campus,key,system,user,limit,timeout);
  return createServer(async (req,res)=>{
    try {
      if (!/^127\.0\.0\.1:\d+$/.test(req.headers.host||'')) throw new RequestError(403,'仅限本机使用。');
      const pathname=decodeURIComponent(new URL(req.url,origin(req)).pathname).slice(1);
      if (pathname==='api/status' && req.method==='GET') return send(res,200,{enabled:Boolean(key),service:'deadline-inbox'});
      if (pathname==='api/study' || pathname==='api/parcels' || pathname==='api/schedule-consolidate' || pathname==='api/extract' || pathname==='api/schedule' || pathname==='api/chat') {
        if(req.method!=='POST') throw new RequestError(405,'请使用 POST。');
        if(req.headers.origin && req.headers.origin!==origin(req) || req.headers['sec-fetch-site']==='cross-site') throw new RequestError(403,'仅接受本机原型页面的请求。');
        const input=await readJson(req);
        const handle=pathname==='api/study'?extractStudy:pathname==='api/parcels'?extractParcels:pathname==='api/schedule-consolidate'?consolidateSchedule:pathname==='api/extract'?extract:pathname==='api/schedule'?extractSchedule:assistant;
        // Leave time for the loopback response before the browser's 120 s deadline.
        const result=handle===consolidateSchedule?await handle(input,requestModel,119000):await handle(input,requestModel);
        return send(res,200,result);
      }
      if (req.method!=='GET'&&req.method!=='HEAD') throw new RequestError(405,'请求方式不支持。');
      const asset=fileTypes.get(pathname);
      if(!asset) throw new RequestError(404,'找不到这个资源。');
      const path=fileURLToPath(new URL(asset[0],import.meta.url));
      const info=await stat(path);
      res.writeHead(200,{'Content-Type':asset[1],'Content-Length':info.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
      if(req.method==='HEAD') res.end();
      else createReadStream(path).on('error',()=>res.destroy()).pipe(res);
    } catch(error) {
      if(!res.headersSent) send(res,error.status||500,{error:error instanceof RequestError?error.message:'本地助手暂时无法处理该请求。'});
      else res.destroy();
    }
  });
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const port=Number(process.env.DEADLINE_INBOX_PORT||47831);
  createAssistantServer().listen(port,'127.0.0.1',()=>console.log('事项收件箱助手已启动 http://127.0.0.1:'+port+'/'));
}
