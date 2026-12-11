import { readFile, readdir, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, hash, fileHash, regular, same, InstallError } from './common.mjs';
import { apiURL } from './api.mjs';
import { validateRegistry } from '../../gateway/src/registry.mjs';

export const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const INSTALLER_ROOT = fileURLToPath(new URL('./', import.meta.url));
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 6 * 1024 * 1024;
const validName = value => typeof value === 'string' && value.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

function scalar(text) {
  text = text.trim();
  if (text.startsWith('"')) { try { return JSON.parse(text); } catch { throw new InstallError('SKILL_SCALAR_INVALID'); } }
  if (text.startsWith("'")) { check(text.endsWith("'"), 'SKILL_SCALAR_INVALID'); return text.slice(1, -1).replace(/''/g, "'"); }
  check(!/[\r\n]/.test(text) && !/^[!&*|>]/.test(text), 'SKILL_SCALAR_UNSUPPORTED');
  return text;
}
export function parseSkill(content, name, mcpName) {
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
  check(parsedName === name && typeof description === 'string' && description.trim() && match[2].trim(), 'SKILL_METADATA_INVALID');
  let mcps = (meta.mcps || '').trim();
  if (mcps.startsWith('[')) { check(mcps.endsWith(']'), 'SKILL_SCALAR_INVALID'); mcps = mcps.slice(1, -1); }
  const names = mcps.split(',').map(scalar).filter(Boolean);
  check(same(names, [mcpName]), 'SKILL_MCP_MANIFEST_MISMATCH');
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

export async function loadCapabilityManifest(root = REPO_ROOT) {
  const manifestPath = path.join(root, 'manifest.json');
  const st = await regular(manifestPath);
  check(st.size <= 1024 * 1024, 'MANIFEST_TOO_LARGE');
  const raw = await readFile(manifestPath);
  let manifest;
  try { manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); }
  catch { throw new InstallError('MANIFEST_INVALID_JSON'); }
  const resources = manifest.resources;
  check(manifest.schemaVersion === 1 && resources && typeof resources.mcpName === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(resources.mcpName), 'MANIFEST_RESOURCES_INVALID');
  check(Array.isArray(resources.targetAgentKeys) && resources.targetAgentKeys.length > 0 && resources.targetAgentKeys.length <= 2 && resources.targetAgentKeys.every(key => ['worker', 'pentest'].includes(key)) && new Set(resources.targetAgentKeys).size === resources.targetAgentKeys.length, 'MANIFEST_TARGETS_INVALID');
  check(Array.isArray(resources.skills) && resources.skills.length > 0 && resources.skills.length <= 32, 'MANIFEST_SKILLS_INVALID');
  const skills = resources.skills.map(value => {
    const descriptor = typeof value === 'string' ? { name: value, path: 'skills/' + value } : value;
    check(descriptor && validName(descriptor.name) && typeof descriptor.path === 'string', 'MANIFEST_SKILL_DESCRIPTOR_INVALID');
    validSkillPath(descriptor.path);
    check(descriptor.path.startsWith('skills/'), 'MANIFEST_SKILL_PATH_OUTSIDE_SKILLS');
    return { name: descriptor.name, path: descriptor.path };
  });
  check(new Set(skills.map(skill => skill.name)).size === skills.length && new Set(skills.map(skill => skill.path.toLowerCase())).size === skills.length, 'MANIFEST_SKILL_DUPLICATE');
  return { digest: hash(raw), mcpName: resources.mcpName, targets: [...resources.targetAgentKeys], skills };
}
function selectSkills(manifest, profile) {
  const value = profile === undefined ? 'all' : profile;
  check(typeof value === 'string' && value.length <= 2048, 'PROFILE_INVALID');
  if (value === 'all') return { profile: 'all', skills: manifest.skills };
  const names = value.split(',');
  check(names.length > 0 && names.every(validName) && new Set(names).size === names.length && names.every(name => manifest.skills.some(skill => skill.name === name)), 'PROFILE_UNKNOWN_DUPLICATE_OR_INVALID');
  const selected = manifest.skills.filter(skill => names.includes(skill.name));
  return { profile: selected.map(skill => skill.name).join(','), skills: selected };
}
async function localSkill(root, descriptor, mcpName) {
  const { name } = descriptor;
  const dir = path.join(root, ...descriptor.path.split('/'));
  const dirStat = await lstat(dir);
  check(dirStat.isDirectory() && !dirStat.isSymbolicLink(), 'SKILL_DIRECTORY_INVALID');
  const rootActual = await realpath(root); const actual = await realpath(dir);
  const relative = path.relative(rootActual, actual);
  check(relative && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep) && actual === path.join(rootActual, ...descriptor.path.split('/')), 'SKILL_PARENT_SYMLINK_OR_OUTSIDE_ROOT');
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
        let content;
        try { content = new TextDecoder('utf-8', { fatal: true }).decode(raw); }
        catch { throw new InstallError('SKILL_UTF8_REQUIRED'); }
        check(!content.includes('\u0000'), 'SKILL_BINARY_UNSUPPORTED');
        files.push({ path: rel, digest: hash(raw), content });
      }
    }
  }
  await walk(dir);
  const main = files.find(file => file.path === 'SKILL.md');
  check(main, 'SKILL_MD_MISSING');
  return { name, payload: parseSkill(main.content, name, mcpName), files, digest: skillDigest(files) };
}
async function sourceDigests(directory) {
  const names = (await readdir(directory)).filter(name => name.endsWith('.mjs')).sort();
  const result = [];
  for (const name of names) { const file = path.join(directory, name); await regular(file); result.push({ name, digest: await fileHash(file) }); }
  return result;
}
// Hash only bounded source roots, never user data, dependency trees or secrets.
// Artifact checksums are an additional binding when present; module source is
// independently hashed so editing a checkout cannot reuse its old plan.
async function packageSourceDigests(root) {
  const result = []; let total = 0;
  const excluded = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', 'coverage', 'dist', 'build']);
  async function walk(directory, prefix, depth) {
    check(depth <= 12, 'PACKAGE_SOURCE_DEPTH_LIMIT');
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      if (excluded.has(entry.name) || entry.name.startsWith('.')) continue;
      const file = path.join(directory, entry.name); const name = prefix + entry.name;
      if (entry.isDirectory()) { await walk(file, name + '/', depth + 1); continue; }
      if (!/\.(?:mjs|cjs|js|json|py|sh|lock)$/.test(entry.name)) continue;
      const st = await regular(file, 'PACKAGE_SOURCE_NOT_REGULAR');
      check(result.length < 4096 && st.size <= 16 * 1024 * 1024 && (total += st.size) <= 64 * 1024 * 1024, 'PACKAGE_SOURCE_LIMIT');
      result.push({ name, digest: await fileHash(file) });
    }
  }
  for (const name of ['gateway/src', 'lib', 'runtime', 'modules', 'schema', 'bin', 'scripts']) await walk(path.join(root, ...name.split('/')), name + '/', 0);
  for (const name of ['package.json', 'package-lock.json', 'config/tool-manifest.json', 'package-checksums.json']) {
    const file = path.join(root, ...name.split('/'));
    try { await regular(file, 'PACKAGE_SOURCE_NOT_REGULAR'); result.push({ name, digest: await fileHash(file) }); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name, 'en'));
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
  // Persist only registry digests; its env/URLs are never copied into artifacts.
  const manifest = await loadCapabilityManifest(root);
  const selection = selectSkills(manifest, options.profile);
  const skills = [];
  for (const descriptor of selection.skills) skills.push(await localSkill(root, descriptor, manifest.mcpName));
  const mcp = { name: manifest.mcpName, transport: 'stdio', command: node, args: ['--max-old-space-size=256', gateway, '--registry', registry], env: {}, url: '', enabled: true, insecure: false, timeout_seconds: 15 };
  const descriptor = { api: apiURL(options.api, options.allowInsecureHttp), registry, node, gateway,
    nodeDigest: await fileHash(node), registryDigest: await fileHash(registry), sourceDigests: await sourceDigests(path.dirname(gateway)), installerSourceDigests: await sourceDigests(INSTALLER_ROOT),
    packageSourceDigests: await packageSourceDigests(root), manifestDigest: manifest.digest, profile: selection.profile, mcpName: manifest.mcpName, availableSkills: manifest.skills.map(skill => skill.name),
    skills: skills.map(({ name, digest }) => ({ name, digest })), mcp, targets: manifest.targets };
  return { descriptor, skills };
}
