import 'dotenv/config';
import { OrderSimulator } from '@twiggy/commerce';
import { prisma } from '@twiggy/database';
import { createApp } from './app.js';

const port = Number(process.env.API_PORT || process.env.PORT || 4000);
const app = createApp(prisma);

const server = app.listen(port, () => {
  console.log(`BuildTwiggy Genie API listening on http://localhost:${port}`);
  console.log(`Official MCP Streamable HTTP endpoint: http://localhost:${port}/mcp`);
});

let simulator: OrderSimulator | null = null;
if (process.env.ENABLE_ORDER_SIMULATOR !== 'false') {
  simulator = new OrderSimulator(prisma);
  simulator.start();
  console.log('Order lifecycle simulator started.');
}

const shutdown = async () => {
  simulator?.stop();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
