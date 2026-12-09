import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import * as z from 'zod/v4';
import { appendixBMcpInput } from './fixtures/mcp-appendix-b.ts';

const validation = z.object({
  valid: z.boolean(),
  issues: z.array(
    z.object({
      path: z.array(z.union([z.string(), z.number()])),
      code: z.string(),
      message: z.string(),
    }),
  ),
});

const calculation = z.object({
  ok: z.literal(true),
  report: z.object({
    scope: z.literal('single-zone-assessment-draft'),
    envelope: z.object({ totals: z.object({ wallAndWindowTransmissionWPerK: z.number() }) }),
    demand: z.object({
      months: z.array(z.object({ heating: z.object({ demandKwh: z.number() }) })).length(12),
      annualHeatingDemandKwh: z.number(),
      annualCoolingDemandKwh: z.number(),
    }),
    annual: z.object({
      annual: z.object({ deliveredKwh: z.number(), primaryKwh: z.number(), co2Kg: z.number() }),
      classification: z.object({ result: z.null() }),
    }),
  }),
});

function near(actual: number | undefined, expected: number, tolerance = 1e-7): void {
  assert.ok(
    Math.abs((actual ?? NaN) - expected) < tolerance,
    `Expected ${expected}, got ${actual}`,
  );
}

await test(
  'MCP client discovers both tools, fills missing inputs, and calculates Appendix B through stdio',
  { timeout: 15000 },
  async () => {
    const client = new Client({ name: 'audit-regression', version: '1.0.0' });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../src/mcp/stdio.ts', import.meta.url))],
    });
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(({ name }) => name).sort(), ['calculate', 'validate_inputs']);
      assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint));

      const complete = appendixBMcpInput();
      const partial = {
        ...complete,
        envelope: { ...complete.envelope, conditionedVolumeM3: undefined },
        demand: {
          ...complete.demand,
          heating: { ventilationWPerK: complete.demand.heating.ventilationWPerK },
        },
      };
      const invalid = await client.callTool({
        name: 'validate_inputs',
        arguments: { input: partial },
      });
      const problems = validation.parse(invalid.structuredContent);
      assert.equal(problems.valid, false);
      assert.deepEqual(
        problems.issues.map(({ code, path }) => [code, path]),
        [
          ['missing', ['envelope', 'conditionedVolumeM3']],
          ['missing', ['demand', 'heating', 'setpointC']],
        ],
      );
      const ready = await client.callTool({
        name: 'validate_inputs',
        arguments: { input: complete },
      });
      assert.deepEqual(validation.parse(ready.structuredContent), { valid: true, issues: [] });

      const result = await client.callTool({ name: 'calculate', arguments: { input: complete } });
      assert.notEqual(result.isError, true);
      const { report } = calculation.parse(result.structuredContent);
      near(report.envelope.totals.wallAndWindowTransmissionWPerK, 454.0425);
      near(report.demand.months[0]?.heating.demandKwh, 21848.8, 0.15);
      near(report.demand.annualHeatingDemandKwh, 103379.5, 0.5);
      near(report.demand.annualCoolingDemandKwh, 4624.7, 0.08);
      near(report.annual.annual.deliveredKwh, 172425.81305433385);
      near(report.annual.annual.primaryKwh, 302507.6696790847);
      near(report.annual.annual.co2Kg, 55277.926421920216);

      // Schema-valid input can still contradict the core's model.
      const wall = complete.envelope.exteriorWalls[0];
      assert.ok(wall);
      const contradiction = {
        ...complete,
        envelope: { ...complete.envelope, exteriorWalls: [wall, wall] },
      };
      const conflict = await client.callTool({
        name: 'validate_inputs',
        arguments: { input: contradiction },
      });
      const issues = validation.parse(conflict.structuredContent).issues;
      assert.equal(issues[0]?.code, 'constraint');
      assert.deepEqual(issues[0]?.path, ['envelope']);
      assert.match(issues[0]?.message ?? '', /duplicate/i);
      const failed = await client.callTool({
        name: 'calculate',
        arguments: { input: contradiction },
      });
      assert.equal(failed.isError, true);
      assert.ok(!Object.hasOwn(failed.structuredContent ?? {}, 'report'));
    } finally {
      await client.close();
    }
  },
);
