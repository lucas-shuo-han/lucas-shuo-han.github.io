const form = document.querySelector('form'), frame = document.querySelector('iframe');
const status = document.querySelector('#status'), error = document.querySelector('#error'), save = document.querySelector('#save'), reset = document.querySelector('#reset');
const draftKey = 'lucas-home-quote-draft-v2';
let saved, revision, token, dirty = false, busy = false;
const read = () => Object.fromEntries(new FormData(form));
function preview(){ frame.contentWindow.postMessage({type:'homepage-preview',content:read()}, location.origin); }
function setForm(data){ for(const [key,value] of Object.entries(data)) if(form.elements.namedItem(key)) form.elements.namedItem(key).value=value; }
function draftStore(value){ try { value ? localStorage.setItem(draftKey, JSON.stringify(value)) : localStorage.removeItem(draftKey); } catch { /* Disk save still works without browser storage. */ } }
function update(){ if(!saved) return; dirty=JSON.stringify(read())!==JSON.stringify(saved); save.disabled=!dirty||busy; reset.disabled=!dirty||busy; status.textContent=dirty?'有未保存的修改':'已与网站同步'; draftStore(dirty?{content:read(),revision}:null); preview(); }
function fail(message){error.hidden=false;error.textContent=message;}
form.addEventListener('input', update);
window.addEventListener('message', event=>{if(event.source===frame.contentWindow&&event.origin===location.origin&&event.data?.type==='homepage-ready')preview();});
frame.addEventListener('load',preview);
reset.addEventListener('click',()=>{setForm(saved);error.hidden=true;update();});
let previewMode='desktop';
function fitPreview(){const stage=document.querySelector('.preview-stage'),canvas=document.querySelector('.preview-canvas');const width=previewMode==='mobile'?390:1440,height=previewMode==='mobile'?844:960,scale=Math.min(1,(stage.clientWidth-44)/width);frame.style.width=width+'px';frame.style.height=height+'px';frame.style.transform=`scale(${scale})`;canvas.style.width=width*scale+'px';canvas.style.height=height*scale+'px';}
new ResizeObserver(fitPreview).observe(document.querySelector('.preview-stage'));
for(const mode of ['desktop','mobile']) document.querySelector('#'+mode).addEventListener('click',()=>{previewMode=mode;for(const item of ['desktop','mobile'])document.querySelector('#'+item).setAttribute('aria-pressed',String(mode===item));fitPreview();});
form.addEventListener('submit',async event=>{
  event.preventDefault(); if(!dirty||busy) return;
  const content=read(); busy=true;save.disabled=true;reset.disabled=true;error.hidden=true;status.textContent='正在保存…';
  try{
    const response=await fetch('/api/content',{method:'PUT',headers:{'Content-Type':'application/json','X-Editor-Token':token},body:JSON.stringify({content,revision})});
    const result=await response.json();if(!response.ok)throw Error(result.error||'保存失败。');
    saved=content;revision=result.revision;busy=false;update();status.textContent=dirty?'已保存；还有新的修改未保存':'已保存到网站 · 旧版已备份';
  }catch(e){busy=false;update();fail(e.message);}
});
window.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();form.requestSubmit();}});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
(async()=>{try{
  const response=await fetch('/api/content');if(!response.ok)throw Error('工作台未连接，请双击「启动文案工作台.cmd」打开。');
  const data=await response.json();saved=data.content;revision=data.revision;token=data.token;setForm(saved);
  let draft;try{draft=JSON.parse(localStorage.getItem(draftKey));}catch{}
  if(draft?.revision===revision&&draft.content)setForm(draft.content);
  update();if(dirty)status.textContent='已恢复上次未保存的草稿';
}catch(e){status.textContent='未连接';fail(e.message);}})();
