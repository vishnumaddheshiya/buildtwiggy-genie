import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { prisma } from '@twiggy/database';
import { createMcpRouter } from './transport.js';

const app = express();
const port = Number(process.env.MCP_PORT || 4001);

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '2mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'buildtwiggy-genie-mcp', transport: 'streamable-http' });
});

app.use('/mcp', createMcpRouter(prisma));

app.listen(port, () => {
  console.log(`Twiggy Genie MCP Server listening on http://localhost:${port}/mcp`);
});
