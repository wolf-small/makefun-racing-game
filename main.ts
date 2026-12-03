// main.ts — hands the game in. Copies game/ and screenshots/ from this
// repository to the output directory (/output in the grader, or
// MAKEFUN_OUTPUT_DIR outside it) and writes dossier.json with the kit's
// buildDossier, exactly as the gate rebuilds it. Deterministic: two runs
// over the same repository write the same bytes.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, chmodSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// The caps this bounty's gate is held to (RULES.txt, "The gate" / dossier).
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(from: string, to: string): void {
  if (existsSync(to)) rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, force: true });
}

// The grader reads /output as another user: folders 0755, files 0644.
function normalizeModes(dir: string): void {
  chmodSync(dir, 0o755);
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) normalizeModes(path);
    else chmodSync(path, 0o644);
  }
}

function requireDir(path: string, label: string): void {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new Error(`main.ts: ${label} is missing at ${path} — the entry cannot be handed in without it`);
  }
}

requireDir(join(repoRoot, 'game'), 'game/');
requireDir(join(repoRoot, 'screenshots'), 'screenshots/');
if (!existsSync(join(repoRoot, 'game', 'index.html'))) {
  throw new Error('main.ts: game/index.html is missing — the gate requires it');
}

mkdirSync(outDir, { recursive: true });
copyTree(join(repoRoot, 'game'), join(outDir, 'game'));
copyTree(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));

const dossier = buildDossier(outDir, CAPS);
writeFileSync(join(outDir, 'dossier.json'), dossier);

normalizeModes(outDir);
console.log(`handed in: game/ + screenshots/ copied to ${outDir}, dossier.json ${dossier.length} bytes`);
