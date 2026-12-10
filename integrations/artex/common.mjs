import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, lstat, realpath, link, unlink, rename, chmod } from 'node:fs/promises';
import path from 'node:path';

export class InstallError extends Error {
  constructor(code) { super(code); this.name = 'InstallError'; this.code = code; }
}
export function check(value, code) { if (!value) throw new InstallError(code); }
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
export function hash(value) { return createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : canonical(value)).digest('hex'); }
export function same(a, b) { return canonical(a) === canonical(b); }
export function sorted(values) { return [...new Set(values)].sort(); }
export const clone = value => JSON.parse(JSON.stringify(value));
export const safeCode = error => error instanceof InstallError ? error.code : 'LOCAL_IO_OR_INTERNAL_ERROR';

export async function fileHash(file) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}
export async function regular(file, code = 'INPUT_NOT_REGULAR') {
  const st = await lstat(file);
  check(st.isFile() && !st.isSymbolicLink(), code);
  return st;
}
export async function privateRead(file, { optional = false } = {}) {
  let st;
  try { st = await regular(file, 'ARTIFACT_NOT_REGULAR'); }
  catch (error) { if (optional && error.code === 'ENOENT') return null; throw error; }
  check(st.size <= 8 * 1024 * 1024, 'ARTIFACT_TOO_LARGE');
  if (process.platform !== 'win32') check((st.mode & 0o077) === 0, 'ARTIFACT_PERMISSIONS_NOT_PRIVATE');
  let data;
  try { data = JSON.parse(await readFile(file, 'utf8')); }
  catch { throw new InstallError('ARTIFACT_INVALID_JSON'); }
  return data;
}

async function safeParent(file) {
  const parent = path.dirname(path.resolve(file));
  const actual = await realpath(parent);
  // Do not write through a symlink/junction in an artifact destination.
  const norm = p => process.platform === 'win32' ? p.toLowerCase() : p;
  check(norm(actual) === norm(parent), 'ARTIFACT_PARENT_SYMLINK');
  check((await lstat(parent)).isDirectory(), 'ARTIFACT_PARENT_NOT_DIRECTORY');
}

export async function atomicJSON(file, value, { exclusive = false } = {}) {
  await safeParent(file);
  if (!exclusive) {
    try { await regular(file, 'ARTIFACT_NOT_REGULAR'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const temp = file + '.tmp-' + randomUUID();
  let handle;
  try {
    handle = await open(temp, 'wx', 0o600);
    await handle.chmod(0o600);
    await handle.writeFile(JSON.stringify(value, null, 2) + '\n');
    await handle.sync();
    await handle.close(); handle = null;
    if (exclusive) { await link(temp, file); await unlink(temp); }
    else {
      // Windows scanners can temporarily deny an otherwise atomic replace. This
      // bounded retry is LOCAL ONLY: the same prepared bytes are published, and
      // no management request or mutation is ever replayed.
      for (let attempt = 0; ; attempt++) {
        try { await rename(temp, file); break; }
        catch (error) {
          if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 4) throw error;
          await new Promise(resolve => setTimeout(resolve, 10 * (2 ** attempt)));
        }
      }
    }
    await chmod(file, 0o600);
  } finally {
    await handle?.close();
    await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

export async function withStateLock(file, fn) {
  await safeParent(file);
  const lock = file + '.lock';
  let handle;
  try { handle = await open(lock, 'wx', 0o600); }
  catch (error) { if (error.code === 'EEXIST') throw new InstallError('STATE_LOCKED_MANUAL_REVIEW'); throw error; }
  try {
    await handle.chmod(0o600);
    await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }) + '\n');
    await handle.sync();
    return await fn();
  } finally { await handle.close(); await unlink(lock); }
}
