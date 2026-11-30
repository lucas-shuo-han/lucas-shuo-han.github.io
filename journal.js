const reader=document.querySelector('#journal-reader');
const stage=document.querySelector('#journal-stage'),spread=document.querySelector('#journal-spread'),status=document.querySelector('#journal-status');
const previous=document.querySelector('#journal-prev'),next=document.querySelector('#journal-next'),zoomOut=document.querySelector('#journal-out'),zoomIn=document.querySelector('#journal-in');
const counter=document.querySelector('#journal-page'),zoomLabel=document.querySelector('#journal-zoom'),full=document.querySelector('#journal-fullscreen'),transcript=document.querySelector('#journal-text');
let pdf=null,page=1,zoom=1,loading=false,version=0,tasks=[];
const wide=()=>stage.clientWidth>=760;
const lastVisible=()=>Math.min(pdf?.numPages||29,page+(wide()&&page>1?1:0));
function controls(){previous.disabled=!pdf||page===1;next.disabled=!pdf||lastVisible()===pdf.numPages;zoomOut.disabled=!pdf||zoom<=.75;zoomIn.disabled=!pdf||zoom>=2;counter.textContent='Page '+page+' of '+(pdf?.numPages||29);zoomLabel.textContent=Math.round(zoom*100)+'%';}
async function render(){
 if(!pdf)return;
 const ticket=++version;tasks.forEach(t=>t.cancel());tasks=[];
 stage.setAttribute('aria-busy','true');controls();status.textContent='Loading page '+page+'…';
 const visible=[page];if(wide()&&page>1&&page<pdf.numPages)visible.push(page+1);
 const fragment=document.createDocumentFragment(),texts=[];
 try{
  const sheets=await Promise.all(visible.map(n=>pdf.getPage(n)));if(ticket!==version)return;
  const available=(stage.clientWidth-20-(visible.length-1)*14)/visible.length;
  for(let i=0;i<sheets.length;i++){
   const sheet=sheets[i],base=sheet.getViewport({scale:1});
   const cssWidth=Math.min(available,visible.length===1?520:540)*zoom;
   const viewport=sheet.getViewport({scale:cssWidth/base.width});
   const density=Math.min(window.devicePixelRatio||1,2);
   const fig=document.createElement('figure');fig.className='journal-sheet';
   const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width*density);canvas.height=Math.ceil(viewport.height*density);canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Journal page '+visible[i]+'. Select Page text below for readable text, or Open PDF.');
   fig.append(canvas);fragment.append(fig);
   const task=sheet.render({canvasContext:canvas.getContext('2d'),viewport,transform:[density,0,0,density,0,0]});tasks.push(task);await task.promise;
   const text=await sheet.getTextContent();texts.push({page:visible[i],text:text.items.map(item=>item.str+(item.hasEOL?'\n':' ')).join('')});
  }
  if(ticket!==version)return;
  spread.replaceChildren(fragment);stage.scrollLeft=0;
  transcript.replaceChildren(...texts.map(item=>{const block=document.createElement('section'),heading=document.createElement('h3'),p=document.createElement('p');heading.textContent='Page '+item.page;p.textContent=item.text;block.append(heading,p);return block;}));
  status.textContent=visible.length>1?'Showing pages '+visible.join('–')+'. Use the arrow keys to turn pages.':'Use the arrow keys to turn pages when the reader is focused.';
 }catch(error){if(ticket===version&&error.name!=='RenderingCancelledException'){status.textContent='This page could not be displayed. Use Open PDF below.';console.warn('Journal rendering:',error.message);}}
 finally{if(ticket===version){stage.setAttribute('aria-busy','false');controls();}}
}
async function load(){if(pdf||loading)return;loading=true;status.textContent='Loading journal…';try{const pdfjs=await import('./vendor/pdfjs/pdf.js');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.js',import.meta.url).href;pdf=await pdfjs.getDocument({url:new URL('./assets/journal/growth-journal-en.pdf',import.meta.url).href,isEvalSupported:false}).promise;await render();}catch(error){status.textContent='The reader could not load. Use Open PDF below.';console.warn('Journal loading:',error.message);}finally{loading=false;}}
function turn(direction){if(!pdf)return;if(direction>0){if(lastVisible()===pdf.numPages)return;page=lastVisible()+1;}else{if(page===1)return;page=wide()&&page>2?page-2:page-1;}render();}
previous.addEventListener('click',()=>turn(-1));next.addEventListener('click',()=>turn(1));
zoomOut.addEventListener('click',()=>{zoom=Math.max(.75,zoom-.25);render();});zoomIn.addEventListener('click',()=>{zoom=Math.min(2,zoom+.25);render();});
full.addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(reader.requestFullscreen)await reader.requestFullscreen();else reader.classList.toggle('is-fullscreen');}catch{reader.classList.toggle('is-fullscreen');}full.textContent=document.fullscreenElement||reader.classList.contains('is-fullscreen')?'Exit fullscreen':'Fullscreen';render();});
document.addEventListener('fullscreenchange',()=>{full.textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen';render();});
reader.addEventListener('keydown',event=>{if(event.key==='Escape'&&reader.classList.contains('is-fullscreen')){reader.classList.remove('is-fullscreen');full.textContent='Fullscreen';render();}if(event.target.closest('.journal-transcript'))return;if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();turn(event.key==='ArrowRight'?1:-1);}if(event.key==='Home'){event.preventDefault();page=1;render();}if(event.key==='End'&&pdf){event.preventDefault();page=wide()&&pdf.numPages>1&&pdf.numPages%2===1?pdf.numPages-1:pdf.numPages;render();}});
let resizeTimer;new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(wide()&&page>1&&page%2===1)page--;render();},120);}).observe(stage);
const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();load();}},{rootMargin:'200px'});observer.observe(reader);
