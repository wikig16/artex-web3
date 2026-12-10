import { check, hash, sorted, same } from './common.mjs';
import { GATEWAY_NAME, SKILL_NAMES, validSkillPath, skillDigest } from './inputs.mjs';

export function numericID(value) {
  const text = String(value);
  check(/^[1-9][0-9]*$/.test(text) && Number.isSafeInteger(Number(text)), 'API_ID_UNSUPPORTED');
  return text;
}
export function mcpPublic(value) {
  return { name: value.name, transport: value.transport, command: value.command || '', args: value.args || [], url: value.url || '', enabled: value.enabled, insecure: value.insecure, timeout_seconds: value.timeout_seconds };
}
export function publicMcpHash(value) { return hash(mcpPublic(value)); }
export function observedMcp(value) {
  check(value && typeof value.name === 'string', 'API_MCP_INVALID');
  return { id: numericID(value.id), name: value.name, publicHash: publicMcpHash(value), envHash: hash(value.env || {}) };
}
export async function remoteSkill(api, name) {
  const response = await api.get('/api/skills/' + name + '/files');
  check(Array.isArray(response.files) && response.files.length <= 128, 'API_SKILL_FILES_INVALID');
  const files = []; const directories = [];
  for (const value of sorted(response.files)) {
    check(typeof value === 'string', 'API_SKILL_PATH_INVALID');
    const rel = value.replace(/\\/g, '/');
    if (rel.endsWith('/')) { directories.push(validSkillPath(rel.slice(0, -1))); continue; }
    validSkillPath(rel);
    const result = await api.get('/api/skills/' + name + '/files/' + rel.split('/').map(encodeURIComponent).join('/'));
    check(typeof result.content === 'string', 'API_SKILL_CONTENT_INVALID');
    files.push({ path: rel, digest: hash(result.content) });
  }
  return { name, files, directories, digest: hash({ filesDigest: skillDigest(files), directories: sorted(directories) }) };
}
export function localSkillObservation(skill) {
  const directories = sorted(skill.files.flatMap(file => {
    const pieces = file.path.split('/');
    return pieces.slice(0, -1).map((_, index) => pieces.slice(0, index + 1).join('/'));
  }));
  const files = skill.files.map(({ path, digest }) => ({ path, digest }));
  return { name: skill.name, files, directories, digest: hash({ filesDigest: skillDigest(files), directories }) };
}
export async function takeSnapshot(api) {
  const rawAgents = (await api.get('/api/agents')).agents;
  check(Array.isArray(rawAgents) && rawAgents.length <= 128, 'API_AGENTS_INVALID');
  const agents = []; const visibility = {};
  for (const item of rawAgents) {
    check(item && /^[a-z][a-z0-9_]*$/.test(item.key), 'API_AGENT_KEY_INVALID');
    const id = numericID(item.id);
    const config = { ...item }; delete config.mcp_count; delete config.skill_count; delete config.tool_count;
    agents.push({ key: item.key, id, configHash: hash(config) });
    check(!visibility[item.key], 'API_DUPLICATE_AGENT_KEY');
    const response = await api.get('/api/agents/' + item.key + '/visibility');
    check((Array.isArray(response.mcp) || response.mcp === null) && Array.isArray(response.skill) && response.skill.every(v => typeof v === 'string'), 'API_VISIBILITY_INVALID');
    visibility[item.key] = { mcp: sorted((response.mcp || []).map(numericID)), skill: sorted(response.skill) };
  }
  agents.sort((a, b) => a.key.localeCompare(b.key, 'en'));
  const rawMcp = (await api.get('/api/mcp')).servers;
  check(Array.isArray(rawMcp), 'API_MCP_LIST_INVALID');
  const mcp = rawMcp.filter(item => item.name === GATEWAY_NAME).map(observedMcp).sort((a, b) => a.id.localeCompare(b.id));
  const rawSkills = (await api.get('/api/skills')).skills;
  check(Array.isArray(rawSkills), 'API_SKILLS_LIST_INVALID');
  const skills = [];
  for (const name of SKILL_NAMES) {
    const matches = rawSkills.filter(item => item.name === name);
    check(matches.length <= 1, 'API_DUPLICATE_SKILL_NAME');
    if (matches.length) skills.push(await remoteSkill(api, name));
  }
  return { agents, visibility, mcp, skills };
}
export async function expectSnapshot(api, expected) {
  const current = await takeSnapshot(api);
  check(same(current, expected), 'EXPECTED_STATE_CHANGED');
  return current;
}
