import { readFile, readdir, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, hash, fileHash, regular, sorted, same, InstallError } from './common.mjs';
import { apiURL } from './api.mjs';
import { validateRegistry } from '../../gateway/src/registry.mjs';

export const SKILL_NAMES = Object.freeze(['web3-url-workflow', 'web3-evidence-audit', 'web3-economic-review']);
export const TARGET_KEYS = Object.freeze(['worker', 'pentest']);
export const GATEWAY_NAME = 'web3_lazy';
export const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 6 * 1024 * 1024;

function scalar(text) {
  text = text.trim();
  if (text.startsWith('"')) { try { return JSON.parse(text); } catch { throw new InstallError('SKILL_SCALAR_INVALID'); } }
  if (text.startsWith("'")) { check(text.endsWith("'"), 'SKILL_SCALAR_INVALID'); return text.slice(1, -1).replace(/''/g, "'"); }
  check(!/[\r\n]/.test(text) && !/^[!&*|>]/.test(text), 'SKILL_SCALAR_UNSUPPORTED');
  return text;
}
export function parseSkill(content, name) {
  const text = content.replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(text);
  check(match, 'SKILL_FRONTMATTER_INVALID');
  const meta = {};
  for (const line of match[1].split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const entry = /^([a-z]+):\s*(.*)$/.exec(line);
    check(entry && ['name', 'description', 'mcps', 'license', 'compatibility'].includes(entry[1]) && !(entry[1] in meta), 'SKILL_FRONTMATTER_UNSUPPORTED');
    meta[entry[1]] = entry[2];
  }
  const parsedName = scalar(meta.name || '');
  const description = scalar(meta.description || '');
  check(parsedName === name && typeof description === 'string' && description.trim(), 'SKILL_METADATA_INVALID');
  let mcps = (meta.mcps || '').trim();
  if (mcps.startsWith('[')) mcps = mcps.slice(1, -1);
  const names = mcps.split(',').map(scalar).filter(Boolean);
  check(same(names, [GATEWAY_NAME]), 'SKILL_MCP_MUST_BE_WEB3_LAZY');
  return { name, description, mcps: names, license: scalar(meta.license || ''), compatibility: scalar(meta.compatibility || ''), instructions: match[2] };
}
export function scaffoldSkill(payload) {
  const scalarYAML = value => value && !/[:#{}\[\]&*!|>'"%@\x60,\n]/.test(value) && value.trim() === value ? value : "'" + value.replace(/'/g, "''") + "'";
  const lines = ['---', 'name: ' + scalarYAML(payload.name), 'description: ' + scalarYAML(payload.description)];
  if (payload.license) lines.push('license: ' + scalarYAML(payload.license));
  if (payload.compatibility) lines.push('compatibility: ' + scalarYAML(payload.compatibility));
  lines.push('mcps: ' + payload.mcps.map(scalarYAML).join(', '), '---');
  return lines.join('\n') + '\n' + payload.instructions;
}
export function validSkillPath(value) {
  check(typeof value === 'string' && value.length > 0 && value.length <= 512 && !value.startsWith('/') && !value.endsWith('/') && !value.includes('..') && !/[\\%#?*:"<>|\x00-\x1f\x7f\p{Cf}\p{Co}\p{Cs}]/u.test(value) && !value.split('/').some(p => !p || p === '.'), 'SKILL_PATH_INVALID');
  return value;
}
export function skillDigest(files) { return hash(files.map(file => ({ path: file.path, digest: file.digest })).sort((a, b) => a.path.localeCompare(b.path, 'en'))); }

async function localSkill(root, name) {
  const dir = path.join(root, 'skills', name);
  const dirStat = await lstat(dir);
  check(dirStat.isDirectory() && !dirStat.isSymbolicLink(), 'SKILL_DIRECTORY_INVALID');
  const files = []; let bytes = 0;
  async function walk(at, prefix = '') {
    const entries = await readdir(at, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      check(!entry.isSymbolicLink(), 'SKILL_SYMLINK_FORBIDDEN');
      const rel = prefix + entry.name;
      const absolute = path.join(at, entry.name);
      if (entry.isDirectory()) { validSkillPath(rel); await walk(absolute, rel + '/'); }
      else {
        validSkillPath(rel);
        const st = await regular(absolute);
        check(st.size <= MAX_FILE_BYTES && (bytes += st.size) <= MAX_TOTAL_BYTES && files.length < 64, 'SKILL_CONTENT_LIMIT');
        const raw = await readFile(absolute);
        const content = new TextDecoder('utf-8', { fatal: true }).decode(raw);
        check(!content.includes('\u0000'), 'SKILL_BINARY_UNSUPPORTED');
        files.push({ path: rel, digest: hash(raw), content });
      }
    }
  }
  await walk(dir);
  const main = files.find(file => file.path === 'SKILL.md');
  check(main, 'SKILL_MD_MISSING');
  return { name, payload: parseSkill(main.content, name), files, digest: skillDigest(files) };
}
export async function loadInputs(options, root = REPO_ROOT) {
  check(typeof options.registry === 'string' && path.isAbsolute(options.registry), 'REGISTRY_MUST_BE_ABSOLUTE');
  check(typeof options.node === 'string' && path.isAbsolute(options.node), 'NODE_MUST_BE_ABSOLUTE');
  const registry = path.normalize(options.registry);
  const node = path.normalize(options.node);
  const gateway = path.join(root, 'gateway', 'src', 'cli.mjs');
  await regular(node); const registryStat = await regular(registry); await regular(gateway);
  check(registryStat.size <= 1024 * 1024, 'REGISTRY_TOO_LARGE');
  let config;
  try { config = JSON.parse(await readFile(registry, 'utf8')); }
  catch { throw new InstallError('REGISTRY_INVALID_JSON'); }
  try { validateRegistry(config); } catch { throw new InstallError('REGISTRY_INVALID_CONFIG'); }
  // Only hashes are persisted. Registry env/URLs may contain secrets; never copy
  // registry content or process.env into a plan, receipt, error or MCP config.
  const skills = [];
  for (const name of SKILL_NAMES) skills.push(await localSkill(root, name));
  const gatewayFiles = (await readdir(path.dirname(gateway))).filter(name => name.endsWith('.mjs')).sort();
  const sourceDigests = [];
  for (const name of gatewayFiles) { const file = path.join(path.dirname(gateway), name); await regular(file); sourceDigests.push({ name, digest: await fileHash(file) }); }
  const mcp = { name: GATEWAY_NAME, transport: 'stdio', command: node, args: ['--max-old-space-size=256', gateway], env: { WEB3_REGISTRY_FILE: registry }, url: '', enabled: true, insecure: false, timeout_seconds: 15 };
  const descriptor = { api: apiURL(options.api, options.allowInsecureHttp), registry, node, gateway,
    nodeDigest: await fileHash(node), registryDigest: await fileHash(registry), sourceDigests,
    skills: skills.map(({ name, digest }) => ({ name, digest })), mcp, targets: TARGET_KEYS };
  return { descriptor, skills };
}
