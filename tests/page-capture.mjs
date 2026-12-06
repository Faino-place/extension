// The page capture files (src/page/, injected in the extension with executeScript({files})) as functions for
// Playwright's page.evaluate: each call runs the files in the page, as the extension injects them, then reads the page.
import { readFileSync } from 'node:fs';
import { PAGE_CAPTURE_FILES } from '../src/lib/capture.js';

const source = PAGE_CAPTURE_FILES.map(file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')).join('\n');
export const capturePageContext = new Function('options', `${source}\nreturn globalThis.FainoCapture.capture(options);`);
export const locateQuote = new Function('anchor', `${source}\nreturn globalThis.FainoCapture.locateQuote(anchor);`);
