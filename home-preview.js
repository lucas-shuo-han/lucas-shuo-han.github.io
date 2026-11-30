// The public page is static. This listener is active only inside the local editor.
if (window.parent !== window && new URLSearchParams(location.search).has('preview')) {
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== parent || event.data?.type !== 'homepage-preview') return;
    const data = event.data.content;
    document.querySelectorAll('[data-copy]').forEach(node => {
      if (typeof data[node.dataset.copy] === 'string') node.textContent = data[node.dataset.copy];
    });
    document.querySelectorAll('[data-link]').forEach(node => {
      const key = node.dataset.link;
      const value = data[key];
      if (typeof value === 'string' && !/^(javascript|data|vbscript):/i.test(value.trim())) node.href = key === 'email' ? 'mailto:' + value : value;
    });
  });
  document.addEventListener('click', event => { if (event.target.closest('a')) event.preventDefault(); });
  parent.postMessage({type:'homepage-ready'}, location.origin);
}
