import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { pool, isMysql } from './client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function migrate() {
  if (isMysql) {
    const schemaMysql = readFileSync(path.join(__dirname, 'schema.mysql.sql'), 'utf-8');
    const statements = schemaMysql
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      await pool.query(stmt);
    }
    console.log('✓ Migración MySQL / MariaDB completada');
  } else {
    const schemaPg = readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
    await pool.query('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    await pool.query(schemaPg);
    console.log('✓ Migración PostgreSQL completada');
  }

  await pool.end();
}

migrate().catch((err) => {
  console.error('✗ Error en migración:', err);
  process.exit(1);
});
