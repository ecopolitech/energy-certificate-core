import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/mcp/worker.ts';
import { appendixBMcpInput } from './fixtures/mcp-appendix-b.ts';

const token = 'a'.repeat(64);
const env = { MCP_BEARER_TOKEN: token };
const url = 'https://example.workers.dev/mcp';

function call(
  method: string,
  params: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
) {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
      'MCP-Protocol-Version': '2025-11-25',
      ...extraHeaders,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
}

await test('Worker fails closed without a secret and rejects unauthenticated and cross-origin calls', async () => {
  assert.equal((await worker.fetch(call('tools/list', {}), {})).status, 503);
  assert.equal(
    (await worker.fetch(call('tools/list', {}, { Authorization: '' }), env)).status,
    401,
  );
  assert.equal(
    (await worker.fetch(call('tools/list', {}, { Authorization: `Bearer ${'b'.repeat(64)}` }), env))
      .status,
    401,
  );
  assert.equal(
    (await worker.fetch(call('tools/list', {}, { Origin: 'https://elsewhere.example' }), env))
      .status,
    403,
  );
  assert.equal((await worker.fetch(new Request('https://example.workers.dev/'), env)).status, 404);
});

await test('Worker rejects oversized bodies even without a content-length header', async () => {
  const body = 'x'.repeat(64 * 1024 + 1);
  const request = new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body,
  });
  assert.equal(request.headers.get('Content-Length'), null);
  assert.equal((await worker.fetch(request, env)).status, 413);
});

await test('Worker exposes both MCP tools over authenticated stateless HTTP', async () => {
  const init = await worker.fetch(
    call('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'pilot-test', version: '1' },
    }),
    env,
  );
  assert.equal(init.status, 200);
  await init.text();
  const list = await worker.fetch(call('tools/list', {}), env);
  assert.equal(list.status, 200);
  assert.equal(list.headers.get('cache-control'), 'no-store');
  const definitions = await list.text();
  assert.match(definitions, /"name":"validate_inputs"/);
  assert.match(definitions, /"name":"calculate"/);
  const validation = await worker.fetch(
    call('tools/call', { name: 'validate_inputs', arguments: { input: {} } }),
    env,
  );
  assert.equal(validation.status, 200);
  assert.match(await validation.text(), /"valid":false/);
  const calculation = await worker.fetch(
    call('tools/call', { name: 'calculate', arguments: { input: appendixBMcpInput() } }),
    env,
  );
  assert.equal(calculation.status, 200);
  assert.match(await calculation.text(), /"scope":"single-zone-assessment-draft"/);
});
