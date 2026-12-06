/** Private, local PDF parsing. The service checks host access before calling. */
export function createReferencePDFReader(api, offscreen) {
  const pending = new Map();
  return async url => {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) throw new Error('Only online PDFs can be read.');
    parsed.hash = ''; const key = parsed.href;
    if (pending.has(key)) return pending.get(key);
    const task = (async () => {
      if (!await api.permissions.contains({origins: [`${parsed.origin}/*`]})) throw new Error('Allow access to the PDF download site before finding references.');
      return offscreen.request({target: 'pdf-offscreen', type: 'pdf-reference-pages', url: key});
    })();
    pending.set(key, task);
    try {return await task;} finally {pending.delete(key);}
  };
}
