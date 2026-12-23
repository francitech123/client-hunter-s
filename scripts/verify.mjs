// Fails early, with a plain message, if any project file did not make it into the repository
// (for example because GitHub's web uploader accepts at most 100 files at a time).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = readFileSync(path.join(root, 'scripts/manifest.txt'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const missing = manifest.filter((f) => !existsSync(path.join(root, f)));

if (missing.length) {
  console.error(`\nERROR: ${missing.length} project file(s) are missing from this repository:\n`);
  missing.forEach((f) => console.error(`  - ${f}`));
  console.error('\nUpload them (GitHub\'s web uploader only takes 100 files per commit, so upload in batches) and push again.\n');
  process.exit(1);
}
console.log(`verify: all ${manifest.length} project files present`);
