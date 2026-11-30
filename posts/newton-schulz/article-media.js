const player=document.querySelector('#series-player');
const external=document.querySelector('#watch-external');
document.querySelectorAll('[data-video]').forEach(button=>button.addEventListener('click',()=>{
 if(button.getAttribute('aria-pressed')==='true')return;
 document.querySelectorAll('[data-video]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
 player.src='https://www.youtube-nocookie.com/embed/'+button.dataset.video+'?rel=0';
 player.title='Newton–Schulz: '+button.textContent.trim();
 external.href='https://www.youtube.com/watch?v='+button.dataset.video;
}));
document.querySelectorAll('.widget').forEach(widget=>{
 const title=widget.querySelector('.widget-title')?.textContent.trim();
 widget.querySelectorAll('canvas').forEach(canvas=>{if(!canvas.hasAttribute('role'))canvas.setAttribute('role','img');if(!canvas.hasAttribute('aria-label'))canvas.setAttribute('aria-label',title||'Interactive mathematical diagram');});
 widget.querySelectorAll('input[type=range]').forEach(input=>{if(!input.id)input.setAttribute('aria-label','Starting value for '+title);});
 widget.querySelectorAll('.cw-cap,.readout').forEach(caption=>caption.setAttribute('aria-live','polite'));
});
