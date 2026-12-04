import dns, { type LookupAddress } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { Agent, buildConnector, fetch, type RequestInit } from 'undici';

const blockedRanges: [string, number, 'ipv4' | 'ipv6'][] = [
  ['0.0.0.0', 8, 'ipv4'],
  ['10.0.0.0', 8, 'ipv4'],
  ['100.64.0.0', 10, 'ipv4'],
  ['127.0.0.0', 8, 'ipv4'],
  ['169.254.0.0', 16, 'ipv4'],
  ['172.16.0.0', 12, 'ipv4'],
  ['192.168.0.0', 16, 'ipv4'],
  ['224.0.0.0', 3, 'ipv4'],
  ['::', 128, 'ipv6'],
  ['::1', 128, 'ipv6'],
  ['fc00::', 7, 'ipv6'],
  ['fe80::', 10, 'ipv6'],
];

const CONNECT_TIMEOUT_MS = 31_000;

const blockList = new BlockList();
for (const [network, prefix, type] of blockedRanges) blockList.addSubnet(network, prefix, type);

export class BlockedAddressError extends Error {
  constructor() {
    super('Blocked address');
  }
}

export function isBlockedAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 0) return true;
  return blockList.check(ip, version === 4 ? 'ipv4' : 'ipv6');
}

const bare = (hostname: string) => hostname.replace(/^\[|\]$/g, '').toLowerCase();

function isAllowlisted(hostname: string): boolean {
  const allowed = (process.env.SSRF_ALLOW_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase());
  return allowed.includes(bare(hostname));
}

const safeLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, '', 0);
    if (!isAllowlisted(hostname) && addresses.some((a) => isBlockedAddress(a.address))) {
      return callback(new BlockedAddressError(), '', 0);
    }
    if (options.all) return (callback as (e: null, a: LookupAddress[]) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

const connect = buildConnector({ lookup: safeLookup, timeout: CONNECT_TIMEOUT_MS });

export const ssrfSafeAgent = new Agent({
  connect: (options, callback) => {
    const host = bare(options.hostname);
    if (isIP(host) && !isAllowlisted(host) && isBlockedAddress(host)) {
      return callback(new BlockedAddressError(), null);
    }
    connect(options, callback);
  },
});

export function safeFetch(url: string, init: RequestInit = {}) {
  return fetch(url, { ...init, dispatcher: ssrfSafeAgent });
}

export async function isMonitorable(url: string): Promise<boolean> {
  const host = bare(new URL(url).hostname);
  if (isAllowlisted(host)) return true;
  if (isIP(host)) return !isBlockedAddress(host);
  const addresses = await dns.promises.lookup(host, { all: true }).catch(() => []);
  return !addresses.some((a) => isBlockedAddress(a.address));
}
