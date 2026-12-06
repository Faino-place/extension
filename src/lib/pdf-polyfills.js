// Small stand-ins for the newer built-ins that the PDF.js modern build calls without its own fallback.
// The extension supports Chrome 125, which lacks them. Each one is added only when the browser does not have it,
// so newer Chrome uses its own. Loaded before vendor/pdfjs/pdf.mjs here and in the worker (src/lib/pdf-worker.js).

function define(target, name, value) {
  if (typeof target[name] !== 'function') Object.defineProperty(target, name, {value, writable: true, configurable: true});
}

for (const MapType of [Map, WeakMap]) {
  define(MapType.prototype, 'getOrInsertComputed', function getOrInsertComputed(key, compute) {
    if (this.has(key)) return this.get(key);
    const value = compute(key);
    this.set(key, value);
    return value;
  });
}

define(Promise, 'try', function promiseTry(action, ...args) {
  return new Promise(resolve => resolve(action(...args)));
});

define(URL, 'parse', function parse(url, base) {
  try { return new URL(url, base); } catch { return null; }
});

define(Uint8Array, 'fromBase64', function fromBase64(text) {
  const binary = atob(String(text).replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
});

define(Uint8Array.prototype, 'toBase64', function toBase64() {
  let binary = '';
  for (let index = 0; index < this.length; index += 0x8000) binary += String.fromCharCode(...this.subarray(index, index + 0x8000));
  return btoa(binary);
});

define(Uint8Array.prototype, 'toHex', function toHex() {
  return Array.from(this, byte => byte.toString(16).padStart(2, '0')).join('');
});
