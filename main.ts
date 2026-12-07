// CLOCKWORK ATTIC — main.ts
// The program that hands the game in. Node 22, standard library only.
// It copies game/ and screenshots/ from this repository to the output
// directory and writes /output/dossier.json with buildDossier from
// vendor/makefun-game.ts (the kit's copy, unchanged).
// It runs twice and both runs must write the same bytes: the copy is
// deterministic (sorted entries, no timestamps) and buildDossier is a pure
// function of the copied tree.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps, from the kit's RULES.txt: game/ at most 993 entries and
// 48 MiB, screenshots 3-4 images at most 256 KiB each, dossier text capped
// at 163,840 bytes.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyTree(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  const entries = readdirSync(src, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const from = join(src, entry.name);
    const to = join(dest, entry.name);
    if (entry.isDirectory()) {
      copyTree(from, to);
    } else if (entry.isFile()) {
      cpSync(from, to);
    }
  }
}

function countFiles(dir: string): number {
  let n = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    n += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1;
  }
  return n;
}

const gameSrc = join(REPO_ROOT, 'game');
const shotsSrc = join(REPO_ROOT, 'screenshots');
if (!existsSync(gameSrc) || !statSync(gameSrc).isDirectory()) {
  throw new Error('main.ts: game/ is missing from the repository');
}
if (!existsSync(shotsSrc) || !statSync(shotsSrc).isDirectory()) {
  throw new Error('main.ts: screenshots/ is missing from the repository');
}

// Start from a clean output directory so a second run writes the same bytes.
// Remove only our known outputs inside OUT_DIR: OUT_DIR itself may be a
// mount point on the grader, and removing it throws EBUSY.
rmSync(join(OUT_DIR, 'game'), { recursive: true, force: true });
rmSync(join(OUT_DIR, 'screenshots'), { recursive: true, force: true });
rmSync(join(OUT_DIR, 'dossier.json'), { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });
copyTree(gameSrc, join(OUT_DIR, 'game'));
copyTree(shotsSrc, join(OUT_DIR, 'screenshots'));

const gameFiles = countFiles(join(OUT_DIR, 'game'));
const shotDir = join(OUT_DIR, 'screenshots');
const shotFiles = readdirSync(shotDir).filter((f) =>
  statSync(join(shotDir, f)).isFile(),
).sort();
if (shotFiles.length < 3 || shotFiles.length > 4) {
  throw new Error(`main.ts: screenshots/ must hold 3 or 4 images, found ${shotFiles.length}`);
}
// Fail early and loudly on an oversized screenshot: the gate caps each at
// 256 KiB, and a silent pass-through would only die at the sealed scorer.
for (const f of shotFiles) {
  const size = statSync(join(shotDir, f)).size;
  if (size > 262144) {
    throw new Error(`main.ts: screenshot ${f} is ${size} bytes, over the 256 KiB cap`);
  }
}

const dossier = buildDossier(OUT_DIR, CAPS);
writeFileSync(join(OUT_DIR, 'dossier.json'), dossier);

console.log(
  `CLOCKWORK ATTIC: wrote ${OUT_DIR} (game: ${gameFiles} files, screenshots: ${shotFiles.length} [${shotFiles.join(', ')}], dossier: ${dossier.length} bytes)`,
);
