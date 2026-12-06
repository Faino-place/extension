// PDF.js worker entry: the polyfills must run before the worker code itself. The re-export serves PDF.js when it
// falls back to running the worker code on the calling thread.
import './pdf-polyfills.js';
export {WorkerMessageHandler} from '../../vendor/pdfjs/pdf.worker.mjs';
