// Databases and ORMs.
import type { ProjectFiles } from '../types';
import { any, dep, file, rule } from './rule';

/** *.db can be anything (Windows has Thumbs.db), so the first bytes decide. */
const sqlite = (f: ProjectFiles) =>
  f.find(/\.sqlite3?$/i).length > 0 || f.find(/\.db3?$/i, 20).some((name) => f.text(name, 15) === 'SQLite format 3');

export const DATA = [
  rule('data', 'Prisma', file('prisma/schema.prisma')),
  rule('data', 'Drizzle', any(file('drizzle.config.*'), dep('drizzle-orm'))),
  rule('data', 'Supabase', file('supabase/config.toml')),
  rule('data', 'SQLite', sqlite, { rootOnly: true }),
];
