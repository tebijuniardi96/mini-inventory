/**
 * npm run user:password -- [username]      (default: admin)
 *
 * Menyetel password user (membuat user jika belum ada). Password TIDAK diterima sebagai argumen
 * agar tidak tercatat di riwayat shell: di terminal diketik tersembunyi dan diminta dua kali;
 * jika stdin bukan terminal (pipe), baris pertama stdin dipakai sebagai password.
 */
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { loadEnvFile, parseConfig } from '../config.js';
import { openDatabase, type DB } from '../db/index.js';
import { AppError } from '../lib/errors.js';
import { setPassword } from '../services/auth.js';

/**
 * Inti perintah, terpisah dari I/O agar bisa dites.
 * @param entries password, lalu (opsional) konfirmasinya
 */
export async function runSetPassword(db: DB, username: string, entries: string[]): Promise<string> {
  const [password = '', confirm] = entries;
  if (confirm !== undefined && confirm !== password) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Konfirmasi password tidak sama.');
  }
  const result = await setPassword(db, username, password);
  return result === 'created'
    ? `User ${username.trim()} dibuat dengan password baru.`
    : `Password user ${username.trim()} diperbarui. Sesi yang sedang login tetap berlaku sampai kedaluwarsa.`;
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    // Sembunyikan ketikan; pertanyaannya sendiri tetap ditulis.
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => {
      if (!muted) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function readFirstLine(): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin });
  for await (const line of rl) {
    rl.close();
    return line;
  }
  return '';
}

async function main() {
  const username = process.argv[2] ?? 'admin';
  loadEnvFile();
  const { databasePath } = parseConfig(process.env);

  const entries = process.stdin.isTTY
    ? [await promptHidden(`Password baru untuk ${username}: `), await promptHidden('Ulangi password: ')]
    : [await readFirstLine()];

  const db = openDatabase(databasePath);
  try {
    console.log(await runSetPassword(db, username, entries));
  } catch (err) {
    console.error(err instanceof AppError ? err.message : `Gagal menyetel password: ${(err as Error).message}`);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) void main();
