// Accès à la base. Le même SQL PostgreSQL tourne sur deux moteurs :
// - PGlite (PostgreSQL embarqué, aucun logiciel à installer) en développement ;
// - un vrai serveur PostgreSQL quand DATABASE_URL est renseignée.

import { mkdirSync } from 'node:fs';
import { config } from './config.ts';
import { migrateSql } from './migrations.ts';
import { schemaSql, seedSql } from './schema.ts';

export interface Queryable {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Db extends Queryable {
  /** Exécute fn dans une transaction : tout réussit ou rien n'est écrit. */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

async function openPglite(dataDir: string | undefined): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  return {
    async query(sql, params = []) {
      return (await pg.query(sql, params as any[])).rows as any[];
    },
    tx(fn) {
      return pg.transaction(async (t) =>
        fn({ query: async (sql, params = []) => (await t.query(sql, params as any[])).rows as any[] }),
      ) as Promise<any>;
    },
    async close() {
      await pg.close();
    },
  };
}

async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url });
  return {
    async query(sql, params = []) {
      return (await pool.query(sql, params as any[])).rows;
    },
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const out = await fn({ query: async (sql, params = []) => (await c.query(sql, params as any[])).rows });
        await c.query('COMMIT');
        return out;
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      } finally {
        c.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

/** Ouvre la base, crée les tables manquantes et les données de référence. */
export async function openDb(opts: { memory?: boolean } = {}): Promise<Db> {
  const db = opts.memory
    ? await openPglite(undefined)
    : config.databaseUrl
      ? await openPostgres(config.databaseUrl)
      : await openPglite(config.dataDir);

  for (const stmt of schemaSql) await db.query(stmt);
  const [{ n }] = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM categories');
  if (n === 0) for (const stmt of seedSql) await db.query(stmt);
  for (const stmt of migrateSql) await db.query(stmt);
  return db;
}
