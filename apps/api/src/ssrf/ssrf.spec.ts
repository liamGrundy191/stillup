import dns from 'node:dns';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BlockedAddressError, isBlockedAddress, isMonitorable, safeFetch } from './ssrf.js';

describe('isBlockedAddress', () => {
  it.each([
    ['0.0.0.0', true],
    ['10.0.0.1', true],
    ['100.64.0.1', true],
    ['100.128.0.1', false],
    ['127.0.0.1', true],
    ['169.254.169.254', true],
    ['172.16.0.1', true],
    ['172.31.255.255', true],
    ['172.32.0.1', false],
    ['192.168.1.1', true],
    ['224.0.0.1', true],
    ['255.255.255.255', true],
    ['8.8.8.8', false],
    ['93.184.216.34', false],
    ['::', true],
    ['::1', true],
    ['fc00::1', true],
    ['fd12:3456::1', true],
    ['fe80::1', true],
    ['::ffff:127.0.0.1', true],
    ['::ffff:7f00:1', true],
    ['::ffff:169.254.169.254', true],
    ['::ffff:8.8.8.8', false],
    ['2606:4700:4700::1111', false],
    ['not-an-ip', true],
  ])('%s -> blocked: %s', (ip, blocked) => {
    expect(isBlockedAddress(ip)).toBe(blocked);
  });
});

describe('isMonitorable', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.SSRF_ALLOW_HOSTS;
  });

  it.each([
    ['http://127.0.0.1', false],
    ['http://2130706433', false],
    ['http://0x7f.1', false],
    ['http://[::1]', false],
    ['http://[::ffff:127.0.0.1]', false],
    ['http://10.0.0.1', false],
    ['http://8.8.8.8', true],
  ])('%s -> %s', async (url, expected) => {
    expect(await isMonitorable(url)).toBe(expected);
  });

  it('rejects a hostname when any of its addresses is private', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ] as never);
    expect(await isMonitorable('https://rebind.example')).toBe(false);
  });

  it('allows a hostname whose addresses are all public', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never);
    expect(await isMonitorable('https://public.example')).toBe(true);
  });

  it('skips the check for allowlisted hosts', async () => {
    expect(await isMonitorable('http://localhost:3000')).toBe(false);
    process.env.SSRF_ALLOW_HOSTS = 'example.org, localhost';
    expect(await isMonitorable('http://localhost:3000')).toBe(true);
  });
});

describe('safeFetch', () => {
  let target: Server;
  let redirector: Server;
  let targetPort: number;
  let redirectorPort: number;

  const listen = (server: Server) =>
    new Promise<number>((resolve) =>
      server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
    );
  const blockedCause = (promise: Promise<unknown>) =>
    promise.then(
      () => {
        throw new Error('expected the request to be blocked');
      },
      (error: Error) => error.cause,
    );

  beforeAll(async () => {
    target = createServer((_, res) => res.end('internal secret'));
    targetPort = await listen(target);
    redirector = createServer((_, res) => {
      res.writeHead(302, { location: `http://127.0.0.1:${targetPort}/` }).end();
    });
    redirectorPort = await listen(redirector);
  });

  afterAll(() => {
    target.close();
    redirector.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.SSRF_ALLOW_HOSTS;
  });

  it('blocks a private IP in the URL', async () => {
    const cause = await blockedCause(safeFetch(`http://127.0.0.1:${targetPort}/`));
    expect(cause).toBeInstanceOf(BlockedAddressError);
  });

  it('blocks when the DNS lookup at connect time returns a private address', async () => {
    vi.spyOn(dns, 'lookup').mockImplementation(((
      _host: string,
      _options: object,
      callback: (e: null, a: { address: string; family: number }[]) => void,
    ) => callback(null, [{ address: '127.0.0.1', family: 4 }])) as never);

    const cause = await blockedCause(safeFetch(`http://looks-public.example:${targetPort}/`));
    expect(cause).toBeInstanceOf(BlockedAddressError);
  });

  it('blocks a redirect hop to a private address even when the first host is allowed', async () => {
    process.env.SSRF_ALLOW_HOSTS = 'localhost';
    const cause = await blockedCause(safeFetch(`http://localhost:${redirectorPort}/`));
    expect(cause).toBeInstanceOf(BlockedAddressError);
  });

  it('lets allowlisted hosts through', async () => {
    process.env.SSRF_ALLOW_HOSTS = 'localhost';
    const res = await safeFetch(`http://localhost:${targetPort}/`);
    expect(await res.text()).toBe('internal secret');
  });
});
