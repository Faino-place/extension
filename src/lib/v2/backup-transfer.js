// Backup file format and its transfer between the panel and the background worker.
// Format 3 stores each image as base64 text. Format 2 (v0.9.0) stored bytes as JSON number arrays; it still restores.
// Chrome caps one runtime message at 64 MiB, so the library and every image travel in separate messages.
export const BACKUP_FORMAT = 'wend-backup';
export const BACKUP_VERSION = 3;

const CHUNK = 0x8000;
function failure(code, message) { return Object.assign(new Error(message), { code }); }

export async function encodeBlob(id, blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += CHUNK) binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  return { id, mediaType: blob.type, encoding: 'base64', data: btoa(binary) };
}

/** True when the entry carries its own bytes (format 2 or 3), false when the bytes were staged separately. */
export function hasBlobData(entry) { return Array.isArray(entry?.bytes) || entry?.encoding === 'base64' && typeof entry.data === 'string'; }

export function decodeBlob(entry) {
  const type = typeof entry?.mediaType === 'string' ? entry.mediaType : '';
  if (Array.isArray(entry?.bytes)) {
    if (!entry.bytes.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) throw failure('INVALID_BACKUP', 'A backup image has invalid bytes.');
    return new Blob([new Uint8Array(entry.bytes)], { type });
  }
  if (entry?.encoding === 'base64' && typeof entry.data === 'string') {
    let binary;
    try { binary = atob(entry.data); } catch { throw failure('INVALID_BACKUP', 'A backup image has invalid bytes.'); }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type });
  }
  throw failure('INVALID_BACKUP', 'A backup image has no bytes.');
}

/** Panel side. `call(type, extra)` sends one message to the worker and returns its data. */
export async function exportBackupFile(call) {
  const header = await call('backup-v2');
  const parts = [JSON.stringify({ format: header.format, version: header.version, library: header.library }).slice(0, -1), ',"blobs":['];
  for (const [index, { id }] of header.blobs.entries()) {
    if (index) parts.push(',');
    parts.push(JSON.stringify(await call('backup-blob', { id })));
  }
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}

/** Panel side. Sends each image on its own, then asks the worker to restore the library with them. */
export async function restoreBackupFile(call, parsed) {
  const blobs = parsed?.format === BACKUP_FORMAT && Array.isArray(parsed.blobs) ? parsed.blobs : [];
  if (!blobs.length) return call('import', { data: parsed });
  const stagingId = crypto.randomUUID();
  for (const entry of blobs) {
    // A format 2 image as a number array can exceed one message on its own; send it as base64.
    await call('restore-blob', { stagingId, blob: Array.isArray(entry?.bytes) ? await encodeBlob(entry.id, decodeBlob(entry)) : entry });
  }
  return call('import', { data: { ...parsed, blobs: blobs.map(entry => ({ id: entry?.id, mediaType: entry?.mediaType })) }, stagingId });
}
