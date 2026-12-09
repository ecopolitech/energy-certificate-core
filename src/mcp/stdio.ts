import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createEnergyMcpServer } from './server.ts';

serveStdio(createEnergyMcpServer);
