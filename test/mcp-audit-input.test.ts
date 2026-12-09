import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateAudit } from '../src/mcp/audit-calculation.ts';
import { appendixBMcpInput } from './fixtures/mcp-appendix-b.ts';

await test('input validation retains issue paths and rejects unknown fields or numeric strings', () => {
  const full = appendixBMcpInput();
  const result = evaluateAudit({
    ...full,
    documents: [],
    envelope: {
      ...full.envelope,
      conditionedFloorAreaM2: { ...full.envelope.conditionedFloorAreaM2, value: '1372.5' },
    },
    assessment: { ...full.assessment, referenceLimit: undefined },
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.ok(
    result.issues.some((issue) => issue.code === 'unknown' && issue.path.join('.') === 'documents'),
  );
  assert.ok(
    result.issues.some(
      (issue) =>
        issue.code === 'invalid' &&
        issue.path.join('.') === 'envelope.conditionedFloorAreaM2.value',
    ),
  );
  assert.ok(
    result.issues.some(
      (issue) => issue.code === 'missing' && issue.path.join('.') === 'assessment.referenceLimit',
    ),
  );
});

await test('explicitly absent systems are not inferred from missing information', () => {
  const full = appendixBMcpInput();
  const absent = evaluateAudit({ ...full, systems: { ...full.systems, heating: null } });
  assert.equal(absent.ok, true);
  if (!absent.ok) return;
  assert.equal(absent.report.systems.heating, null);
  assert.ok(absent.report.demand.annualHeatingDemandKwh > 0);
  assert.equal(absent.report.delivered.find((row) => row.service === 'heating')?.energyKwh, 0);
  assert.equal(
    evaluateAudit({ ...full, systems: { ...full.systems, heating: undefined } }).ok,
    false,
  );
});
