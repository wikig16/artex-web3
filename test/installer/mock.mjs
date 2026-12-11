import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { ManagementAPI } from '../../integrations/artex/api.mjs';
import { renderHostScaffold, maskHostEnv } from './host-scaffold-fixture.mjs';

// Independent resource fixture: do not import installer names or payload builders.
export const FIXTURE_SKILLS = Object.freeze(['web3-url-workflow', 'web3-evidence-audit', 'web3-economic-review', 'solana-program-review', 'tron-contract-review', 'cosmos-chain-review', 'chain-node-rpc-review']);
export const TEST_TOKEN = 'mock-only-non-live-credential';
export async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'artex-installer-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'gateway', 'src'), { recursive: true });
  await writeFile(path.join(root, 'gateway', 'src', 'cli.mjs'), '// trusted mock gateway; never spawned\n');
  await writeFile(path.join(root, 'manifest.json'), JSON.stringify({ schemaVersion: 1, resources: { mcpName: 'web3_lazy', targetAgentKeys: ['worker', 'pentest'], skills: FIXTURE_SKILLS } }));
  for (const name of FIXTURE_SKILLS) {
    await mkdir(path.join(root, 'skills', name, 'references'), { recursive: true });
    await writeFile(path.join(root, 'skills', name, 'SKILL.md'), '---\nname: ' + name + '\ndescription: Safe mock guidance for ' + name + '\nmcps: web3_lazy\n---\n# Mock instructions\nDo not call live APIs.\n');
    await writeFile(path.join(root, 'skills', name, 'references', 'guide.md'), 'Offline reference\n');
  }
  const mockNode = path.join(root, 'mock-node');
  await writeFile(mockNode, 'not executed: mock node binary', { mode: 0o755 });
  const registry = path.join(root, 'registry.json');
  await writeFile(registry, JSON.stringify({ modules: [{ name: 'mock', command: process.execPath, args: [], env: { TEST_SECRET: 'registry-sensitive-sentinel' }, tools: [] }] }));
  return { root, registry, options: { action: 'plan', api: '', state: path.join(root, 'receipt.json'), registry, node: mockNode, plan: path.join(root, 'install-plan.json') } };
}
function directoriesOf(model, name) {
  const implied = Object.keys(model.skills[name] || {}).flatMap(file => { const pieces = file.split('/'); return pieces.slice(0, -1).map((_, i) => pieces.slice(0, i + 1).join('/')); });
  return [...new Set([...(model.directories[name] || []), ...implied])];
}
// Routes/types transcribed from server/server.go:1047-1071;
// pgSaveMCP and DB SaveMCP update by payload id using POST, not PUT/PATCH.
// File deletion leaves parent folders; MCP/skill deletion cascades bindings.
export async function mockAPI(t, config = {}) {
  const model = {
    agents: [
      { id: '910', key: 'auto', name: 'Auto', builtin: true, enabled: true, llm_profile_id: 81 },
      { id: '571', key: 'worker', name: 'Worker', builtin: true, enabled: true, llm_profile_id: null },
      { id: '829', key: 'pentest', name: 'Penetration Testing', builtin: true, enabled: true, llm_profile_id: 17 },
      { id: '334', key: 'main', name: 'Main', builtin: true, enabled: true, llm_profile_id: null },
      { id: '712', key: 'planner', name: 'Planner', builtin: true, enabled: true, llm_profile_id: 5 },
    ],
    visibility: {}, mcp: [], skills: {}, directories: {}, nextId: 4817, requests: [], mutations: 0,
  };
  for (const identity of model.agents) model.visibility[identity.key] = { mcp: [63], skill: ['user-existing'] };
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = raw ? JSON.parse(raw) : undefined;
    model.requests.push({ method: req.method, route: req.url, payload, authorization: req.headers.authorization });
    const send = (code, value) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (req.headers.authorization !== 'Bearer ' + TEST_TOKEN) return send(401, { error: 'unauthorized ' + TEST_TOKEN });
    if (config.redirect) { res.writeHead(302, { location: config.redirect }); return res.end(); }
    if (req.method !== 'GET') {
      model.mutations++;
      if (config.onMutation) await config.onMutation(model, req, payload);
      if (config.failMutation === model.mutations) return send(500, { error: 'do not echo ' + TEST_TOKEN + ' registry-sensitive-sentinel' });
    } else if (config.onRead) await config.onRead(model, req);
    if (req.method === 'GET' && req.url === '/api/agents') return send(200, { agents: structuredClone(model.agents).map(item => ({ ...item, mcp_count: model.visibility[item.key].mcp.length, skill_count: model.visibility[item.key].skill.length, tool_count: 0 })) });
    const visibility = /^\/api\/agents\/([a-z_]+)\/visibility$/.exec(req.url);
    if (req.method === 'GET' && visibility) return send(200, model.visibility[visibility[1]]);
    if (req.url === '/api/mcp') {
      if (req.method === 'GET') return send(200, { servers: model.mcp.map(item => { const result = { ...item, env: maskHostEnv(item.env), tools: ['web3_catalog'] }; return config.mapMcp ? config.mapMcp(result) : result; }) });
      if (req.method === 'POST') {
        if (payload.id) {
          const existing = model.mcp.find(item => item.id === payload.id);
          if (existing) Object.assign(existing, payload);
          return send(200, { id: payload.id });
        }
        if (model.mcp.some(item => item.name === payload.name)) return send(500, { error: 'duplicate key value violates unique constraint' });
        const id = model.nextId++; model.mcp.push({ ...payload, id }); return send(200, { id });
      }
    }
    const deleteMcp = /^\/api\/mcp\/([0-9]+)$/.exec(req.url);
    if (req.method === 'DELETE' && deleteMcp) {
      const id = Number(deleteMcp[1]); model.mcp = model.mcp.filter(item => item.id !== id);
      for (const entry of Object.values(model.visibility)) entry.mcp = entry.mcp.filter(item => item !== id);
      return send(200, { deleted: id });
    }
    if (req.url === '/api/skills') {
      if (req.method === 'GET') return send(200, { skills: Object.keys(model.skills).map(name => ({ name, files: Object.keys(model.skills[name]) })) });
      if (req.method === 'POST') {
        if (model.skills[payload.name]) return send(409, { error: 'skill already exists' });
        model.skills[payload.name] = { 'SKILL.md': renderHostScaffold(payload) }; model.directories[payload.name] = [];
        return send(201, { name: payload.name });
      }
    }
    const fileList = /^\/api\/skills\/([^/]+)\/files$/.exec(req.url);
    if (fileList && req.method === 'GET') {
      const name = fileList[1];
      if (!model.skills[name]) return send(404, { error: 'skill not found' });
      return send(200, { files: [...Object.keys(model.skills[name]), ...directoriesOf(model, name).map(dir => dir + '/')] });
    }
    const file = /^\/api\/skills\/([^/]+)\/files\/(.+)$/.exec(req.url);
    if (file) {
      const name = file[1]; const rel = decodeURIComponent(file[2]);
      if (!model.skills[name]) return send(404, { error: 'skill not found' });
      if (req.method === 'GET') return Object.hasOwn(model.skills[name], rel) ? send(200, { file: rel, content: model.skills[name][rel] }) : send(404, { error: 'file not found' });
      if (req.method === 'PUT') { model.skills[name][rel] = payload.content; model.directories[name] = directoriesOf(model, name); return send(200, { ok: true }); }
      if (req.method === 'DELETE') {
        model.directories[name] = directoriesOf(model, name);
        if (Object.hasOwn(model.skills[name], rel)) delete model.skills[name][rel];
        else {
          if (!model.directories[name].includes(rel)) return send(404, { error: 'not found' });
          for (const key of Object.keys(model.skills[name])) if (key.startsWith(rel + '/')) delete model.skills[name][key];
          model.directories[name] = model.directories[name].filter(dir => dir !== rel && !dir.startsWith(rel + '/'));
        }
        return send(200, { deleted: rel });
      }
    }
    if (req.method === 'POST' && ['/api/visibility/toggle', '/api/visibility/skill/toggle'].includes(req.url)) {
      const identity = model.agents.find(item => item.id === payload.agent_id);
      if (!identity) return send(400, { error: 'bad agent id' });
      const kind = req.url === '/api/visibility/toggle' ? 'mcp' : 'skill';
      const value = kind === 'mcp' ? payload.resource_id : payload.skill_name;
      const list = model.visibility[identity.key][kind];
      model.visibility[identity.key][kind] = payload.visible ? [...new Set([...list, value])] : list.filter(item => item !== value);
      if (config.disconnectAfterMutation === model.mutations) { req.socket.destroy(); return; }
      return send(200, { ok: true });
    }
    const deleteSkill = /^\/api\/skills\/([^/]+)$/.exec(req.url);
    if (req.method === 'DELETE' && deleteSkill) {
      delete model.skills[deleteSkill[1]]; delete model.directories[deleteSkill[1]];
      for (const entry of Object.values(model.visibility)) entry.skill = entry.skill.filter(item => item !== deleteSkill[1]);
      return send(200, { deleted: deleteSkill[1] });
    }
    send(404, { error: 'unexpected request' });
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const url = 'http://127.0.0.1:' + server.address().port;
  return { model, url, api: new ManagementAPI({ api: url, token: TEST_TOKEN, timeoutMs: 2000 }) };
}
