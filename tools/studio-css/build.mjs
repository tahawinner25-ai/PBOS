// Builds public/studio/opencut.css (the OpenCut editor's Tailwind 4 styles). Run by `npm run build:studio-css`,
// which `dev` and `build` call first, so Vercel produces it on every deploy.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

if (!existsSync(path.join(here, 'node_modules', '@tailwindcss', 'cli'))) run('npm', ['install', '--no-audit', '--no-fund', '--no-package-lock'], here);
mkdirSync(path.join(root, 'public', 'studio'), { recursive: true });
run(process.execPath, [path.join(here, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs'), '-i', path.join(here, 'studio.css'), '-o', path.join(root, 'public', 'studio', 'opencut.css'), '--minify'], root);
