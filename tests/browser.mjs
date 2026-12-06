// Chromium for the browser-backed unit tests (capture, graph, metadata-capture, post-titles).
// Order: $CHROME_PATH, then Chrome for Testing in $FAINO_DATA/scratch/browser-runtime (developer Mac),
// then the Chromium that `npx playwright install chromium` puts in Playwright's cache (CI).
import { existsSync } from 'node:fs';
import path from 'node:path';
export { chromium } from 'playwright';

const chromeForTesting = process.env.FAINO_DATA && path.join(process.env.FAINO_DATA, 'scratch/browser-runtime/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
export const executablePath = process.env.CHROME_PATH || (chromeForTesting && existsSync(chromeForTesting) ? chromeForTesting : undefined);
