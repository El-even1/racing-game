// DUSTLINE GP — the hand-in program (Node 22, standard library only).
//
// The game itself is the static site in game/ (open game/index.html in a
// desktop browser and drive). This program hands it in: it copies game/ and
// screenshots/ into the output directory and writes dossier.json there with
// the vendored make.fun library — the summary of the entry the judge reads.
// Run it twice and the output is byte for byte the same.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, as the kit's reference gate states them: only
// text_max_bytes shapes the dossier's bytes; the rest refuse an entry the
// scorer would refuse anyway, here where the refusal can still be read.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: the dossier was refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

if (process.exitCode !== 1) {
  const summary = verifyHandIn(out);
  console.log(`main.ts: handed in ${summary.gameFiles} game files and ${summary.shots} screenshots; dossier.json is ${summary.dossierBytes} bytes.`);
}

/**
 * A second, independent pass over what was just written: count the game
 * files and screenshots in the output and measure the dossier, so a local
 * run reports the shape of the entry it produced. Returns the tallies.
 */
function verifyHandIn(dir: string): { gameFiles: number; shots: number; dossierBytes: number } {
  let gameFiles = 0;
  const walk = (path: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(path, entry.name));
      else gameFiles += 1;
    }
  };
  walk(join(dir, 'game'));
  const shots = readdirSync(join(dir, 'screenshots')).filter((name) => !name.startsWith('.')).length;
  const dossierBytes = statSync(join(dir, 'dossier.json')).size;
  if (shots < 3 || shots > 4) throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots}`);
  return { gameFiles, shots, dossierBytes };
}
