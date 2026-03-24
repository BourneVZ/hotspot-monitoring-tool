import 'dotenv/config';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { AiService } from './services/aiService.js';
import { MonitorService } from './services/monitorService.js';
import { NotificationService } from './services/notificationService.js';
import { Scheduler } from './services/scheduler.js';
import { QueryExpansionService } from './services/queryExpansionService.js';
import { createSourceCollectors } from './services/sourceCollectors.js';
import { SseHub } from './services/sseHub.js';
import { PrismaStore } from './store/prismaStore.js';

const config = loadConfig();
const store = new PrismaStore();
await store.init();

const sseHub = new SseHub();
const aiService = new AiService(config);
const queryExpansionService = new QueryExpansionService({ config });
const collectors = createSourceCollectors({ config });
const notificationService = new NotificationService({ config, sseHub });
const monitorService = new MonitorService({
  config,
  store,
  collectors,
  aiService,
  notificationService,
  queryExpansionService,
});
const scheduler = new Scheduler({ config, store, monitorService });
const app = createApp({ store, monitorService, sseHub, collectors, aiService, queryExpansionService });
const server = createServer(app);

server.listen(config.port, () => {
  console.log(`Hotspot monitoring tool listening on http://localhost:${config.port}`);
});

scheduler.start();

const shutdown = () => {
  scheduler.stop();
  server.close(async () => {
    await store.disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
