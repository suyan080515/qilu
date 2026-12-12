const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

for(const campus of [false,true]) {
  const provider=campus?'hunnu':'deepseek';
  test(provider+' desktop uses only its own environment key and request fields',async t=>{
    const {createAssistantServer}=await import('../../outputs/事项收件箱-助手服务.mjs');
    const env={QILU_AI_PROVIDER:provider,HUNNU_API_KEY:'campus-fixture',DEEPSEEK_API_KEY:'official-fixture'};
    for(const [name,value] of Object.entries(env)){
      const old=process.env[name];
      t.after(()=>{if(old===undefined) delete process.env[name]; else process.env[name]=old;});
      process.env[name]=value;
    }
    let request;
    const server=createAssistantServer({fetchImpl:async(url,options)=>{
      request={url,options,body:JSON.parse(options.body)};
      return Response.json({choices:[{message:{content:'{"items":[]}'}}]});
    }});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>server.close());
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/extract',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({mode:'text',reference:'2026-12-12',text:'明天交作业',groups:[]})});
    assert.equal(response.status,200);
    assert.equal(request.url,campus?'https://models.hunnu.edu.cn/standard/v1/chat/completions':'https://api.deepseek.com/chat/completions');
    assert.equal(request.options.headers.Authorization,'Bearer '+(campus?env.HUNNU_API_KEY:env.DEEPSEEK_API_KEY));
    assert.equal(request.body.model,campus?'deepseek-v4.1-flash':'deepseek-flash');
    assert.equal(request.body.response_format.type,'json_object');
    assert.deepEqual(request.body.thinking,campus?undefined:{type:'disabled'});
  });

  test(provider+' Android Word import follows status capability',async()=>{
    const html=fs.readFileSync(path.join(__dirname,'../../outputs/事项收件箱-交互原型.html'),'utf8');
    const recognize=html.match(/async function recognize\(mode,file,text\)[\s\S]*?return rows;\s*}/)[0];
    const refresh=html.match(/function refreshAssistantStatus\(\)[\s\S]*?\n  }/)[0];
    const calls=[];
    const context=vm.createContext({
      android:{},apiHere:true,cloud:true,cloudEnabled:true,cloudWordUpload:campus,
      nativeRequest:async()=>({enabled:true,provider,wordUpload:!campus}),
      reference:'2026-12-12',state:{groups:[]},displayProgress(){},
      IntakeFiles:{wordContent:async file=>{calls.push(file.name);return {text:'正文'};}},
      callAssistant:async(route,data)=>{calls.push([route,data.mode,data.text]);return {items:[]};},
      wordCompletion:async file=>calls.push('upload '+file.name),
      InboxAssistant:{extract:async()=>({items:[]})}
    });
    vm.runInContext(refresh+'\n'+recognize+'\nrefreshAssistantStatus()',context);
    await new Promise(setImmediate);
    await context.recognize('word',{name:'sample.docx'},'');
    assert.deepEqual(calls,campus?['sample.docx',['extract','text','正文']]:['upload sample.docx']);
  });
}
