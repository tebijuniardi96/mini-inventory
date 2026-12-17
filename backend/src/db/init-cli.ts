/**
 * npm run db:init [-- --force] [-- --no-seed]
 * Membuat file database dari backend/src/db/init sesuai DATABASE_PATH (.env di root).
 */
import { loadEnvFile, parseConfig } from '../config.js';
import { DatabaseExistsError, initDatabase } from './init.js';

const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const seed = !args.has('--no-seed');

loadEnvFile();
const { databasePath } = parseConfig(process.env);

try {
  const db = initDatabase(databasePath, { force, seed });
  const counts = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM items) AS barang,
              (SELECT COUNT(*) FROM stock_transactions) AS transaksi,
              (SELECT COUNT(*) FROM v_item_stock WHERE is_low_stock) AS menipis`,
    )
    .get() as { barang: number; transaksi: number; menipis: number };
  db.close();
  console.log(`Database dibuat: ${databasePath}`);
  console.log(`  ${counts.barang} barang, ${counts.transaksi} transaksi, ${counts.menipis} barang stok menipis${seed ? '' : ' (tanpa seed)'}`);
} catch (err) {
  console.error(err instanceof DatabaseExistsError ? err.message : `Gagal membuat database: ${(err as Error).message}`);
  process.exit(1);
}
