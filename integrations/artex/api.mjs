import http from 'node:http';
import https from 'node:https';
import { lookup as dnsLookup } from 'node:dns';
import { isIP } from 'node:net';
import { check, InstallError } from './common.mjs';

export function isLoopback(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  return (isIP(h) === 4 && h.startsWith('127.')) || h === '::1';
}
export function apiURL(input, allowInsecureHttp = false) {
  let url;
  try { url = new URL(input); } catch { throw new InstallError('API_URL_INVALID'); }
  check(['https:', 'http:'].includes(url.protocol), 'API_PROTOCOL_FORBIDDEN');
  check(!url.username && !url.password && !url.search && !url.hash, 'API_URL_CREDENTIALS_QUERY_OR_FRAGMENT_FORBIDDEN');
  check(!/%|\\/.test(url.pathname) && !url.pathname.split('/').includes('..'), 'API_BASE_PATH_INVALID');
  check(url.protocol !== 'http:' || allowInsecureHttp || isLoopback(url.hostname) || url.hostname === 'localhost', 'HTTP_NON_LOOPBACK_REQUIRES_ALLOW_INSECURE_HTTP');
  return url.href.replace(/\/+$/, '');
}
export function validateToken(token) {
  check(typeof token === 'string' && token.length > 0 && token.length <= 16384 && /^[A-Za-z0-9\-._~+/]+=*$/.test(token), 'TOKEN_INVALID_OR_MISSING');
  return token;
}
export async function readToken(env, stdin, useStdin) {
  check(!(useStdin && env.ARTEX_MGMT_TOKEN), 'TOKEN_SOURCES_AMBIGUOUS');
  if (!useStdin) return validateToken(env.ARTEX_MGMT_TOKEN);
  check(!stdin.isTTY, 'TOKEN_STDIN_MUST_BE_PIPE');
  let text = '';
  for await (const chunk of stdin) {
    text += chunk.toString('utf8');
    check(Buffer.byteLength(text) <= 16386, 'TOKEN_STDIN_TOO_LARGE');
  }
  return validateToken(text.trim());
}

// Deliberately use built-in request instead of fetch: there is no redirect
// implementation, cookie jar, proxy env hook, global dispatcher, or TLS bypass.
export class ManagementAPI {
  constructor({ api, token, allowInsecureHttp = false, timeoutMs = 60000 }) {
    this.base = apiURL(api, allowInsecureHttp);
    this.token = validateToken(token);
    this.timeoutMs = timeoutMs;
  }
  async request(method, route, payload) {
    check(['GET', 'POST', 'PUT', 'DELETE'].includes(method) && /^\/api\/[a-zA-Z0-9_./%-]+$/.test(route) && !route.includes('..'), 'INTERNAL_ROUTE_INVALID');
    const url = new URL(this.base + route);
    const body = payload === undefined ? null : JSON.stringify(payload);
    const opts = { method, rejectUnauthorized: true, agent: false, headers: {
      authorization: 'Bearer ' + this.token,
      accept: 'application/json',
      ...(body === null ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }),
    } };
    // localhost must stay loopback even if the local hosts/DNS configuration is
    // surprising. The resolved address is selected and pinned for this request.
    if (url.protocol === 'http:' && url.hostname === 'localhost') opts.lookup = (hostname, options, callback) => {
      dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
        if (error || !addresses.length || !addresses.every(item => isLoopback(item.address))) return callback(new InstallError('LOCALHOST_NOT_LOOPBACK'));
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      });
    };
    return new Promise((resolve, reject) => {
      const transport = url.protocol === 'https:' ? https : http;
      let settled = false;
      const finish = (error, result) => {
        if (settled) return; settled = true; clearTimeout(timer);
        error ? reject(error) : resolve(result);
      };
      const req = transport.request(url, opts, res => {
        if (res.statusCode >= 300 && res.statusCode < 400) { res.destroy(); return finish(new InstallError('HTTP_REDIRECT_REJECTED')); }
        if (res.statusCode < 200 || res.statusCode >= 300) { res.destroy(); return finish(new InstallError('HTTP_STATUS_' + res.statusCode)); }
        if (!/^application\/json(?:\s*;|$)/i.test(res.headers['content-type'] || '')) { res.destroy(); return finish(new InstallError('HTTP_RESPONSE_NOT_JSON')); }
        const chunks = []; let size = 0;
        res.on('data', chunk => { size += chunk.length; if (size > 8 * 1024 * 1024) { res.destroy(); finish(new InstallError('HTTP_RESPONSE_TOO_LARGE')); } else chunks.push(chunk); });
        res.on('end', () => {
          try { finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
          catch { finish(new InstallError('HTTP_RESPONSE_INVALID_JSON')); }
        });
        res.on('error', () => finish(new InstallError('HTTP_RESPONSE_INTERRUPTED')));
      });
      const timer = setTimeout(() => { req.destroy(); finish(new InstallError('HTTP_TIMEOUT_OUTCOME_UNKNOWN')); }, this.timeoutMs);
      req.on('error', () => finish(new InstallError('HTTP_NETWORK_OUTCOME_UNKNOWN')));
      if (body !== null) req.write(body);
      req.end();
    });
  }
  get(route) { return this.request('GET', route); }
}
