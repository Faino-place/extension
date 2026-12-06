// Page capture 4/6, region detection.
// What is on screen: how much readable text, how much picture (canvas, image, chart, video), and where the main
// picture is. With little text and a large picture, the panel reads the screen with local OCR.
(() => {
  const ns = globalThis.FainoCapture ||= {};
  ns.visual = options => {
    try {
      const width = innerWidth, height = innerHeight, clip = box => ({ x: Math.max(0, box.left), y: Math.max(0, box.top), width: Math.max(0, Math.min(width, box.right) - Math.max(0, box.left)), height: Math.max(0, Math.min(height, box.bottom) - Math.max(0, box.top)) });
      let textChars = 0;
      const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
      for (let count = 0; walker.nextNode() && count < 20000; count++) {
        const node = walker.currentNode, value = node.data.trim();
        if (!value || !node.parentElement || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(node.parentElement.tagName)) continue;
        const box = node.parentElement.getBoundingClientRect();
        if (box.bottom > 0 && box.top < height && box.right > 0 && box.left < width && box.width && box.height) textChars += value.length;
      }
      const pictures = [...document.querySelectorAll('canvas, img, svg, video, picture, object, embed')].map(node => ({ node, box: clip(node.getBoundingClientRect()) })).filter(item => item.box.width * item.box.height > 10000 && !item.node.closest('#research-trail-launcher'));
      pictures.sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
      const share = Math.min(1, pictures.slice(0, 8).reduce((sum, item) => sum + item.box.width * item.box.height, 0) / (width * height));
      const chosen = typeof options.srcUrl === 'string' ? [...document.querySelectorAll('img')].find(node => node.currentSrc === options.srcUrl || node.src === options.srcUrl) : null;
      const region = chosen ? clip(chosen.getBoundingClientRect()) : pictures[0]?.box || null;
      return { textChars, share: Math.round(share * 100) / 100, region, image: Boolean(chosen), viewport: { width, height }, devicePixelRatio, needsOcr: Boolean(chosen) || /^image\//.test(document.contentType) || (textChars < 300 && share > 0.25 && Boolean(region)) };
    } catch { return null; }
  };
})();
