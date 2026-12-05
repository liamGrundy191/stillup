import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BlockedAddressError } from '../ssrf/ssrf.js';
import { checkMonitor, decide, describeError } from './checks.service.js';

describe('describeError', () => {
  const failed = (cause: unknown) => new TypeError('fetch failed', { cause });
  const withCode = (code: string) => Object.assign(new Error('boom'), { code });

  it.each([
    ['a timeout', new DOMException('aborted', 'TimeoutError'), 'Timeout'],
    ['a DNS failure', failed(withCode('ENOTFOUND')), 'ENOTFOUND'],
    ['a refused connection', failed(withCode('ECONNREFUSED')), 'ECONNREFUSED'],
    ['a blocked address', failed(new BlockedAddressError()), 'Blocked address'],
    ['a cause without a code', failed(new Error('bad port')), 'bad port'],
    ['an error without a cause', new Error('something broke'), 'something broke'],
    ['something that is not an error', 'nope', 'Unknown error'],
  ])('describes %s', (_, error, expected) => {
    expect(describeError(error)).toBe(expected);
  });
});

describe('decide', () => {
  it.each([
    [0, { failures: 0, status: 'UP', incident: 'resolve' }],
    [1, { failures: 0, status: 'UP', incident: 'resolve' }],
    [7, { failures: 0, status: 'UP', incident: 'resolve' }],
  ])('a success after %i failures resets to UP and resolves', (before, expected) => {
    expect(decide(before, true)).toEqual(expected);
  });

  it.each([
    [0, { failures: 1, status: undefined, incident: 'none' }],
    [1, { failures: 2, status: undefined, incident: 'none' }],
    [2, { failures: 3, status: 'DOWN', incident: 'open' }],
    [3, { failures: 4, status: undefined, incident: 'none' }],
    [4, { failures: 5, status: undefined, incident: 'none' }],
  ])('a failure after %i failures', (before, expected) => {
    expect(decide(before, false)).toEqual(expected);
  });

  const run = (results: boolean[], status = 'PENDING') => {
    let failures = 0;
    const incidents: string[] = [];
    for (const success of results) {
      const decision = decide(failures, success);
      failures = decision.failures;
      status = decision.status ?? status;
      if (decision.incident === 'open') incidents.push('open');
    }
    return { failures, status, opened: incidents.length };
  };

  it('a streak broken by a success never opens an incident', () => {
    expect(run([false, false, true, false, false])).toEqual({
      failures: 2,
      status: 'UP',
      opened: 0,
    });
  });

  it('a brand-new monitor whose first check fails stays PENDING', () => {
    expect(run([false])).toMatchObject({ status: 'PENDING', opened: 0 });
  });

  it('a long outage opens exactly one incident', () => {
    expect(run([false, false, false, false, false])).toEqual({
      failures: 5,
      status: 'DOWN',
      opened: 1,
    });
  });

  it('an UP monitor stays UP through two failures', () => {
    expect(run([true, false, false])).toMatchObject({ status: 'UP', opened: 0 });
  });
});

describe('checkMonitor', () => {
  let server: Server;
  let base: string;
  const seen: IncomingMessage[] = [];

  beforeAll(async () => {
    process.env.SSRF_ALLOW_HOSTS = 'localhost';
    server = createServer((req, res) => {
      seen.push(req);
      const path = req.url ?? '/';
      const hops = /^\/chain\/(\d+)$/.exec(path);
      if (path === '/ok') return res.end('fine');
      if (path === '/down') return res.writeHead(503).end();
      if (path === '/loop') return res.writeHead(302, { location: '/loop' }).end();
      if (path === '/relative') return res.writeHead(301, { location: 'ok' }).end();
      if (path === '/no-location') return res.writeHead(302).end();
      if (path === '/to-private') {
        const { port } = server.address() as AddressInfo;
        return res.writeHead(302, { location: `http://127.0.0.1:${port}/ok` }).end();
      }
      if (path === '/slow') return setTimeout(() => res.end('late'), 3000);
      if (hops) {
        const left = Number(hops[1]);
        return res.writeHead(302, { location: left ? `/chain/${left - 1}` : '/ok' }).end();
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    delete process.env.SSRF_ALLOW_HOSTS;
    server.closeAllConnections();
    server.close();
  });

  const check = (path: string, timeoutSeconds = 5) =>
    checkMonitor({ id: 'm1', url: `${base}${path}`, timeoutSeconds, failures: 0 });

  it('reports a 200 as up with a response time', async () => {
    const result = await check('/ok');
    expect(result).toMatchObject({ success: true, statusCode: 200, error: null });
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
    expect(result.ranAt).toBeInstanceOf(Date);
  });

  it('reports a 503 as down with a readable error', async () => {
    expect(await check('/down')).toMatchObject({
      success: false,
      statusCode: 503,
      error: 'HTTP 503',
    });
  });

  it('follows a chain of 5 redirects', async () => {
    expect(await check('/chain/4')).toMatchObject({ success: true, statusCode: 200 });
  });

  it('gives up after more than 5 redirects', async () => {
    expect(await check('/chain/5')).toMatchObject({
      success: false,
      statusCode: null,
      error: 'Too many redirects',
    });
  });

  it('stops a redirect loop', async () => {
    expect(await check('/loop')).toMatchObject({ success: false, error: 'Too many redirects' });
  });

  it('resolves a relative location against the current url', async () => {
    expect(await check('/relative')).toMatchObject({ success: true, statusCode: 200 });
  });

  it('treats a 3xx without a location as the final answer', async () => {
    expect(await check('/no-location')).toMatchObject({ success: true, statusCode: 302 });
  });

  it('blocks a redirect to a private address', async () => {
    expect(await check('/to-private')).toMatchObject({
      success: false,
      statusCode: null,
      error: 'Blocked address',
    });
  });

  it('times out a slow response and records Timeout', async () => {
    const started = Date.now();
    expect(await check('/slow', 1)).toMatchObject({
      success: false,
      statusCode: null,
      responseTimeMs: null,
      error: 'Timeout',
    });
    expect(Date.now() - started).toBeLessThan(2500);
  });

  it('identifies itself with a StillUp user agent', async () => {
    await check('/ok');
    expect(seen.at(-1)?.headers['user-agent']).toBe('StillUp/1.0 (uptime monitor)');
  });
});
