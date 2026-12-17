import { createApp } from './app.js';
import { loadEnvFile, parseConfig } from './config.js';
import { openDatabase } from './db/index.js';
import { SqliteSessionStore } from './lib/session-store.js';

loadEnvFile();
const config = parseConfig(process.env);
process.env.TZ = config.timeZone;

const db = openDatabase(config.databasePath);
const sessionStore = new SqliteSessionStore(db);
const app = createApp({ db, sessionSecret: config.sessionSecret, sessionStore });

// Express 5 meneruskan error listen (mis. EADDRINUSE) ke callback, bukan melemparnya.
const server = app.listen(config.port, (err?: Error) => {
  if (err) {
    const inUse = (err as NodeJS.ErrnoException).code === 'EADDRINUSE';
    console.error(
      inUse
        ? `Port ${config.port} sudah dipakai proses lain. Hentikan proses itu atau ganti PORT di .env.`
        : `Backend gagal dijalankan: ${err.message}`,
    );
    db.close();
    process.exit(1);
  }
  console.log(`Backend berjalan di http://localhost:${config.port}/api (database: ${config.databasePath})`);
});

function shutdown() {
  server.close(() => {
    sessionStore.close();
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
