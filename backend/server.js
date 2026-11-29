// Set Node.js process timezone to Indian Standard Time (IST) globally
process.env.TZ = 'Asia/Kolkata';

import cluster from 'node:cluster';
import os from 'node:os';
import http from 'node:http';
import { app } from './src/app.js';
import Config from './src/config/config.js';
import { ConnectDB } from './src/config/database.js';
import logger from './src/config/logger.js';
import { initializeSocket } from './src/config/socket.js';
import { seedInitialAdmin } from './src/modules/admin/admin.seed.js';

const availableCpus =
  typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
const requestedWorkers = Number(process.env.CLUSTER_WORKERS);
const workerCount =
  Number.isFinite(requestedWorkers) && requestedWorkers >= 1
    ? requestedWorkers
    : Math.min(availableCpus, 4);

if (workerCount > 1 && cluster.isPrimary) {
  await ConnectDB();
  await seedInitialAdmin();
  logger.info(`[Cluster] Primary ${process.pid} spawning ${workerCount} workers...`);

  for (let i = 0; i < workerCount; i++) {
    cluster.fork();
  }

  cluster.on('exit', (worker, code, signal) => {
    logger.warn(
      `[Cluster] Worker ${worker.process.pid} exited (code=${code}, signal=${signal}). Restarting...`,
    );
    cluster.fork();
  });
} else {
  await ConnectDB();
  if (workerCount === 1) {
    await seedInitialAdmin();
  }

  const server = http.createServer(app);
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.requestTimeout = 30000;

  initializeSocket(server);

  server.listen({ port: Config.port, backlog: 8192 }, () => {
    logger.info(
      `Server worker ${process.pid} running on port ${Config.port} in IST (${new Date().toLocaleString()})`,
    );
  });
}
