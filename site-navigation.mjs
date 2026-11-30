import fs from 'node:fs';
import path from 'node:path';
export const pages=['projects.html','blog.html','research.html','project1.html','project2.html','blog1.html','blog2.html','posts/newton-schulz/index.html'];
const escape=value=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function navigationUpdates(root,data){
 return pages.map(file=>{
  const prefix=file.includes('/')?'../../':'',active=file.startsWith('project')?'projectsLabel':file==='research.html'?'explorationLabel':'blogLabel';
  const cv=/^https:\/\//i.test(data.cv)?data.cv:prefix+data.cv;
  const items=[['homeLabel',prefix+'index.html'],['projectsLabel',prefix+'projects.html'],['blogLabel',prefix+'blog.html'],['explorationLabel',prefix+'research.html'],['resumeLabel',cv]];
  const header=`<header class="site-header"><a class="brand" href="${prefix}index.html">${escape(data.brand)}</a><nav class="site-nav" aria-label="Main navigation">${items.map(([key,href])=>`<a href="${escape(href)}"${key===active?' aria-current="page"':''}>${escape(data[key])}</a>`).join('')}</nav></header>`;
  const text=fs.readFileSync(path.join(root,file),'utf8').replace(/<header class="site-header">[\s\S]*?<\/header>/,header);
  return [file,text];
 });
}
