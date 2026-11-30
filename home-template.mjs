export const fields = ['brand','name','quote','attribution','githubLabel','github','emailLabel','email','cvLabel','cv','homeLabel','projectsLabel','blogLabel','explorationLabel','resumeLabel'];
const escape = value => value.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('文案格式不正确。');
  for (const key of fields) {
    if (typeof data[key] !== 'string' || data[key].length > (key === 'quote' ? 5000 : 1000)) throw Error('字段缺失或内容过长：' + key);
    if (!data[key].trim()) throw Error('请填写所有必填项。');
  }
  if (!/^https:\/\//i.test(data.github)) throw Error('GitHub 地址需要以 https:// 开头。');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) throw Error('请输入有效邮箱。');
  if (!/^(https:\/\/|[\w.-]+(?:\/[\w.-]+)*$)/i.test(data.cv) || /[\s<>"']/.test(data.cv)) throw Error('简历请填写相对文件路径或 https:// 地址。');
  return Object.fromEntries(fields.map(key => [key, data[key]]));
}
export function render(raw) {
  const data = validate(raw), c = key => escape(data[key]);
  const nav = (key, href, active=false) => `<a href="${href}" data-copy="${key}"${active?' aria-current="page"':''}>${c(key)}</a>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${c('brand')} | Home</title><meta name="description" content="Personal website of Lucas Shuo Han."><link rel="icon" href="data:,"><link rel="stylesheet" href="home-v2.css"></head>
<body><a class="skip-link" href="#main">Skip to content</a>
<header class="site-header"><a class="brand" href="index.html" data-copy="brand">${c('brand')}</a><nav class="site-nav" aria-label="Main navigation">${nav('homeLabel','index.html',true)}${nav('projectsLabel','projects.html')}${nav('blogLabel','blog.html')}${nav('explorationLabel','research.html')}<a href="${c('cv')}" data-link="cv" data-copy="resumeLabel">${c('resumeLabel')}</a></nav></header>
<main class="hero" id="main"><img class="landscape" src="assets/mountain-journey.png" alt="" fetchpriority="high"><div class="intro"><h1 data-copy="name">${c('name')}</h1><img class="calligraphy" src="assets/qu-yuan-calligraphy.png" alt="路漫漫其修远兮，吾将上下而求索" width="1200" height="600"><blockquote class="home-quotation"><p data-copy="quote">${c('quote')}</p><cite data-copy="attribution">${c('attribution')}</cite></blockquote><div class="contact-links" aria-label="Contact"><a href="${c('github')}" target="_blank" rel="noopener noreferrer" data-link="github" data-copy="githubLabel">${c('githubLabel')}</a><a href="mailto:${c('email')}" data-link="email" data-copy="emailLabel">${c('emailLabel')}</a><a href="${c('cv')}" data-link="cv" data-copy="cvLabel">${c('cvLabel')}</a></div></div></main><script src="home-preview.js"></script></body></html>\n`;
}
