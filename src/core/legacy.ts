// The app used to be called "Project Organizer" and kept its data in a folder with that name.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Copies the old database into the new data folder on the first launch under the new name.
 * The old folder is never changed, so it doubles as a backup. Returns true when data was copied.
 * Throws when the copy fails: starting with an empty database would look like data loss.
 */
export function copyLegacyData(legacyDir: string, dataDir: string): boolean {
  const from = path.join(legacyDir, 'projects.db');
  const to = path.join(dataDir, 'projects.db');
  if (fs.existsSync(to) || !fs.existsSync(from)) return false;

  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = `${to}.copying`;
  fs.rmSync(tmp, { force: true });
  // VACUUM INTO takes a consistent snapshot that includes the write-ahead log; a plain file copy would miss it.
  const db = new DatabaseSync(from, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 3000');
    db.prepare('VACUUM INTO ?').run(tmp);
  } finally {
    db.close();
  }
  fs.renameSync(tmp, to);

  try {
    fs.copyFileSync(path.join(legacyDir, 'link-previews.json'), path.join(dataDir, 'link-previews.json'));
  } catch {
    /* only a cache */
  }
  return true;
}
