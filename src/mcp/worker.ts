import { createMcpHandler } from '@modelcontextprotocol/server';
import { config } from 'zod/v4';
import { createEnergyMcpServer } from './server.ts';

interface Env {
  readonly MCP_BEARER_TOKEN?: string;
}

const MAX_REQUEST_BYTES = 64 * 1024;
const SECRET_PATTERN = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();

config({ jitless: true });
const handler = createMcpHandler(createEnergyMcpServer, { responseMode: 'json' });

function reject(status: number, message: string, headers?: Record<string, string>): Response {
  return new Response(message, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

async function matchesSecret(provided: string, expected: string): Promise<boolean> {
  const [left, right] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let mismatch = 0;
  for (let index = 0; index < a.length; index++) mismatch |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return mismatch === 0;
}

async function boundedRequest(request: Request): Promise<Request | null> {
  const length = request.headers.get('Content-Length');
  if (length !== null && Number(length) > MAX_REQUEST_BYTES) return null;
  if (request.body === null) return request;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_REQUEST_BYTES);
  let offset = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      const bytesRead: unknown = part.value;
      if (!(bytesRead instanceof Uint8Array)) throw new TypeError('Expected a byte stream');
      if (offset + bytesRead.byteLength > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return null;
      }
      bytes.set(bytesRead, offset);
      offset += bytesRead.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: bytes.subarray(0, offset),
    signal: request.signal,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/mcp') return reject(404, 'Not found');
    const token = env.MCP_BEARER_TOKEN;
    if (token === undefined || !SECRET_PATTERN.test(token))
      return reject(503, 'Service unavailable');
    const origin = request.headers.get('Origin');
    if (origin !== null && origin !== url.origin) return reject(403, 'Origin not allowed');
    const supplied = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
    if (supplied === undefined || !(await matchesSecret(supplied, token)))
      return reject(401, 'Unauthorized', { 'WWW-Authenticate': 'Bearer' });
    if (request.method !== 'POST') return reject(405, 'Method not allowed', { Allow: 'POST' });
    if (
      request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !==
      'application/json'
    )
      return reject(415, 'Content-Type must be application/json');

    const bounded = await boundedRequest(request);
    if (bounded === null) return reject(413, 'MCP request exceeds 64 KiB');
    const result = await handler.fetch(bounded);
    const headers = new Headers(result.headers);
    headers.set('Cache-Control', 'no-store');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(result.body, { status: result.status, headers });
  },
};
