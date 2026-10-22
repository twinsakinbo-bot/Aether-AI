/**
 * Applies the migrations using the session-mode database URL.
 *
 * Prisma's migration engine uses prepared statements, and PgBouncer in
 * transaction mode does not support them. The runtime uses the transaction
 * pooler on 6543, but a migration has to point at port 5432 or it fails with
 * "prepared statement s1 already exists".
 *
 * Run with: node scripts/migrate.mjs
 */
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';

const env = readFileSync('.env', 'utf8');
const match = env.match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)/m);
if (!match) {
  console.error('DATABASE_URL is not in .env');
  process.exit(1);
}

const url = new URL(match[1].trim());
url.port = '5432';
url.searchParams.delete('pgbouncer');
url.searchParams.delete('connection_limit');

console.log('Applying migrations with the session-mode URL...');

execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url.toString() },
  shell: true,
});
