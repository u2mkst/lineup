// Shared Playwright setup for the browser scenarios in this folder.
//
//  - Playwright is taken from the repo's node_modules when it is installed there (`npm i -D playwright`),
//    otherwise from PLAYWRIGHT_ENTRY (default: the cloud sandbox's preinstalled copy).
//  - CHROMIUM_PATH points at a Chromium binary (default: the sandbox's preinstalled one). Unset it to let Playwright use its own.
import { mkdirSync } from 'node:fs';

async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* not installed in the repo */ }
  return import(process.env.PLAYWRIGHT_ENTRY ?? '/opt/node-tools/node_modules/playwright/index.mjs');
}

const { chromium } = await loadPlaywright();

export async function launch() {
  const executablePath = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
  return chromium.launch({ executablePath, args: ['--no-sandbox'] });
}

/** Folder for screenshots: first CLI argument, else E2E_OUT, else e2e/out (git-ignored). */
export function outDir() {
  const dir = process.argv[2] ?? process.env.E2E_OUT ?? new URL('./out', import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  return dir;
}
