// main.ts — hands the game in. Copies game/ and screenshots/ from this
// repository to the output directory (/output in the grader, or
// MAKEFUN_OUTPUT_DIR outside it) and writes dossier.json with the kit's
// buildDossier, exactly as the gate rebuilds it. Deterministic: two runs
// over the same repository write the same bytes.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, chmodSync, writeFileSync } from 'node:fs';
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

function removeTree(path: string): void {
  if (!existsSync(path)) return;
  // A previous run may have left read-only copies behind; make the dirs
  // writable first (best effort — everything under the output dir is ours)
  // so the removal cannot fail on permissions.
  const makeWritable = (p: string): void => {
    try {
      if (statSync(p).isDirectory()) {
        chmodSync(p, 0o755);
        for (const name of readdirSync(p)) makeWritable(join(p, name));
      }
    } catch { /* ignore */ }
  };
  makeWritable(path);
  rmSync(path, { recursive: true, force: true });
}

// Copy by writing fresh files, never by copying modes: the repository the
// grader mounts is read-only, and a mode-preserving copy would land in the
// output dir as 0444/0555 — unwritable on a second run and unreadable
// expectations aside, the gate wants 0644/0755 anyway.
function copyTree(from: string, to: string): void {
  removeTree(to);
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    const dst = join(to, name);
    if (statSync(src).isDirectory()) copyTree(src, dst);
    else writeFileSync(dst, readFileSync(src));
  }
}

// The grader reads /output as another user: folders 0755, files 0644.
// Only the entries inside the output dir are touched — the dir itself
// belongs to the grader and must never be chmodded, renamed or removed.
function normalizeModes(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      chmodSync(path, 0o755);
      normalizeModes(path);
    } else {
      chmodSync(path, 0o644);
    }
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
