import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomBytes} from 'node:crypto';
import {render,validate} from './home-template.mjs';
import {navigationUpdates} from './site-navigation.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const contentPath=path.join(root,'content.json'), indexPath=path.join(root,'index.html');
const token=randomBytes(32).toString('hex'), port=Number(process.env.PORT||(process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:4173));
let saving=false;
const revision=text=>createHash('sha256').update(text).digest('hex');
const load=()=>{const raw=fs.readFileSync(contentPath,'utf8');return {content:JSON.parse(raw),revision:revision(raw)};};
async function atomic(file,text){
  if(fs.existsSync(file)&&fs.readFileSync(file,'utf8')===text)return;
  const temporary=file+'.'+randomBytes(6).toString('hex')+'.tmp';
  fs.writeFileSync(temporary,text,'utf8');
  try {
    for(let attempt=0;;attempt++){
      try{fs.renameSync(temporary,file);break;}
      catch(error){
        if(!['EPERM','EBUSY','EACCES'].includes(error.code)||attempt>=5)throw error;
        await new Promise(resolve=>setTimeout(resolve,50*(attempt+1)));
      }
    }
  } finally {if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
}
if(process.argv.includes('--build')){const data=load().content;await atomic(indexPath,render(data));for(const [file,text] of navigationUpdates(root,data))await atomic(path.join(root,file),text);console.log('Homepage and shared navigation generated.');process.exit(0);}
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.pdf':'application/pdf','.svg':'image/svg+xml','.woff2':'font/woff2'};
http.createServer(async(req,res)=>{
  const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  try{
    const host=req.headers.host;
    if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(host))return json(403,{error:'仅支持本机访问。'});
    const url=new URL(req.url,'http://'+host);
    if(url.pathname==='/api/content'){
      if(req.method==='GET')return json(200,{...load(),token});
      if(req.method!=='PUT')return json(405,{error:'Method not allowed'});
      if(req.headers.origin!=='http://'+host||req.headers['x-editor-token']!==token)return json(403,{error:'请从本机工作台保存。'});
      let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>32000)return json(413,{error:'内容过长。'});}
      if(saving)return json(409,{error:'另一个保存正在进行，请稍后再试。'});
      saving=true;
      try {
      const input=JSON.parse(body),current=load();
      if(input.revision!==current.revision)return json(409,{error:'文件已在其他窗口修改。请复制当前草稿，再刷新工作台以免覆盖。'});
      const content=validate(input.content),html=render(content),raw=JSON.stringify(content,null,2)+'\n';
      const backup=path.join(root,'..','work','content-backups',new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomBytes(3).toString('hex'));
      fs.mkdirSync(backup,{recursive:true});fs.copyFileSync(contentPath,path.join(backup,'content.json'));fs.copyFileSync(indexPath,path.join(backup,'index.html'));
      const updates=[['content.json',raw],['index.html',html],...navigationUpdates(root,content)];
      for(const [file] of updates){const destination=path.join(backup,file);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.copyFileSync(path.join(root,file),destination);}
      try{for(const [file,text] of updates)await atomic(path.join(root,file),text);}catch(e){for(const [file] of updates)fs.copyFileSync(path.join(backup,file),path.join(root,file));throw e;}
      return json(200,{revision:revision(raw)});
      } finally {saving=false;}
    }
    if(!['GET','HEAD'].includes(req.method))return json(405,{error:'Method not allowed'});
    const pathname=decodeURIComponent(url.pathname),relative=pathname==='/'?'index.html':pathname.slice(1);
    if(relative.split(/[\\/]/).some(part=>part.startsWith('.')))return json(404,{error:'Not found'});
    let file=path.resolve(root,relative);
    if(!file.startsWith(root+path.sep))return json(404,{error:'Not found'});
    if(fs.existsSync(file)&&fs.statSync(file).isDirectory())file=path.join(file,'index.html');
    const type=mime[path.extname(file)];if(!type||!fs.existsSync(file))return json(404,{error:'Not found'});
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    if(req.method==='HEAD')return res.end();res.end(fs.readFileSync(file));
  }catch(e){json(e.code==='ENOENT'?404:400,{error:e.message});}
}).listen(port,'127.0.0.1',()=>console.log(`Homepage: http://127.0.0.1:${port}/\nEditor: http://127.0.0.1:${port}/editor.html`)).on('error',error=>{console.error(error.message);process.exitCode=1;});
