import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/env.js';
import { createDbPool } from '../src/config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, 'migrations');

const splitSqlStatements = (sql) =>
  sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0 && !stmt.startsWith('--'));

export const runMigrations = async (config = loadConfig()) => {
  const pool = createDbPool(config.db, { useMigrateCredentials: true });

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(128) NOT NULL,
        applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [appliedRows] = await pool.query(
      'SELECT id FROM schema_migrations ORDER BY id ASC'
    );
    const appliedSet = new Set(appliedRows.map((row) => row.id));

    const entries = await fs.readdir(migrationsDir);
    const sqlFiles = entries.filter((name) => name.endsWith('.sql')).sort();

    const newlyApplied = [];

    for (const fileName of sqlFiles) {
      if (appliedSet.has(fileName)) {
        continue;
      }

      const fullPath = path.join(migrationsDir, fileName);
      const rawSql = await fs.readFile(fullPath, 'utf8');
      const statements = splitSqlStatements(rawSql);

      const connection = await pool.getConnection();
      try {
        for (const statement of statements) {
          await connection.query(statement);
        }
        await connection.query(
          'INSERT INTO schema_migrations (id) VALUES (?)',
          [fileName]
        );
        newlyApplied.push(fileName);
      } finally {
        connection.release();
      }
    }

    return {
      database: config.db.database,
      applied: newlyApplied,
      totalFiles: sqlFiles.length,
    };
  } finally {
    await pool.end();
  }
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runMigrations()
    .then((result) => {
      console.log(
        `Migrations complete on ${result.database}: ${result.applied.length} newly applied (${result.totalFiles} total).`
      );
    })
    .catch((error) => {
      console.error('Migration failed:', error.message);
      process.exit(1);
    });
}
