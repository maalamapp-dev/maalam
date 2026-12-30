import { buildApp } from './app.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';
import { runSweep } from './lifecycle.ts';

const db = await openDb();
const app = await buildApp(db, { logger: true });

// Tâche de fond toutes les dix minutes : validations automatiques et expirations.
const sweep = () => runSweep(db).catch((e) => app.log.error(e));
const timer = setInterval(sweep, 10 * 60_000);
timer.unref();
void sweep();

await app.listen({ port: config.port, host: config.host });
console.log(`maalam : API sur http://localhost:${config.port}/api  |  administration sur http://localhost:${config.port}/admin/`);
if (config.devOtp) {
  console.log('Mode développement : les codes de connexion s\'affichent ici au lieu de partir par SMS.');
  console.log(`Administrateur de test : ${config.adminPhones.join(', ')}`);
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    clearInterval(timer);
    await app.close();
    await db.close();
    process.exit(0);
  });
}
