import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { calculateValidatedAudit, evaluateAudit } from './audit-calculation.ts';
import { auditInputSchema } from './audit-input.ts';

const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const validationInput = z.strictObject({ input: z.record(z.string(), z.unknown()) });
const calculationInput = z.strictObject({ input: auditInputSchema })['~standard'];
// Every stateless HTTP request creates an MCP server. Reuse the advertised schema
// instead of traversing the full Zod graph for each tools/list invocation.
const advertisedCalculationInput = calculationInput.jsonSchema.input({ target: 'draft-2020-12' });
const calculationToolInput = {
  '~standard': {
    ...calculationInput,
    jsonSchema: { ...calculationInput.jsonSchema, input: () => advertisedCalculationInput },
  },
};

function reply(structuredContent: Record<string, unknown>, isError = false) {
  return {
    structuredContent,
    content: [{ type: 'text' as const, text: JSON.stringify(structuredContent) }],
    ...(isError ? { isError: true } : {}),
  };
}

export function createEnergyMcpServer(): McpServer {
  const server = new McpServer({ name: 'energy-certificate-core', version: '0.1.0' });
  server.registerTool(
    'validate_inputs',
    {
      description:
        'Check a partial audit input against the input schema advertised by calculate. Returns missing, invalid, unknown, or conflicting fields with paths. Send structured input, not source documents.',
      inputSchema: validationInput,
      annotations,
    },
    ({ input }) => {
      const result = evaluateAudit(input);
      return reply({ valid: result.ok, issues: result.ok ? [] : result.issues });
    },
  );
  server.registerTool(
    'calculate',
    {
      description:
        'Calculate a single-zone draft using DSTU 9190:2022: envelope, monthly demand, systems and annual assessment. This is not an issued certificate. Use validate_inputs first if fields are missing.',
      inputSchema: calculationToolInput,
      annotations,
    },
    ({ input }) => {
      const result = calculateValidatedAudit(input);
      return result.ok ? reply(result) : reply(result, true);
    },
  );
  return server;
}
