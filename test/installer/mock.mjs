import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { ManagementAPI } from '../../integrations/artex/api.mjs';
import { SKILL_NAMES } from '../../integrations/artex/inputs.mjs';
import { renderHostScaffold } from './host-scaffold-fixture.mjs';

export const TEST_TOKEN = 'mock-only-non-live-credential';
export async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'artex-installer-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'gateway', 'src'), { recursive: true });
  await writeFile(path.join(root, 'gateway', 'src', 'cli.mjs'), '// trusted mock gateway; never spawned\n');
  for (const name of SKILL_NAMES) {
    await mkdir(path.join(root, 'skills', name, 'references'), { recursive: true });
    await writeFile(path.join(root, 'skills', name, 'SKILL.md'), '---\nname: ' + name + '\ndescription: Safe mock guidance for ' + name + '\nmcps: web3_lazy\n---\n# Mock instructions\nDo not call live APIs.\n');
    await writeFile(path.join(root, 'skills', name, 'references', 'guide.md'), 'Offline reference\n');
  }
  const mockNode = path.join(root, 'mock-node');
  await writeFile(mockNode, 'not executed: mock node binary', { mode: 0o755 });
  const registry = path.join(root, 'registry.json');
  // An intentionally sensitive fixture proves registry values never enter logs.
  await writeFile(registry, JSON.stringify({ modules: [{ name: 'mock', command: process.execPath, args: [], env: { TEST_SECRET: 'registry-sensitive-sentinel' }, tools: [] }] }));
  return { root, registry, options: { action: 'plan', api: '', state: path.join(root, 'receipt.json'), registry, node: mockNode, plan: path.join(root, 'install-plan.json') } };
}
export async function mockAPI(t, config = {}) {
  const model = {
    agents: [
      { id: '910', key: 'auto', name: 'Auto', builtin: true, enabled: true, llm_profile_id: 81 },
      { id: '571', key: 'worker', name: 'Worker', builtin: true, enabled: true, llm_profile_id: null },
      { id: '829', key: 'pentest', name: 'Penetration Testing', builtin: true, enabled: true, llm_profile_id: 17 },
      { id: '334', key: 'main', name: 'Main', builtin: true, enabled: true, llm_profile_id: null },
      { id: '712', key: 'planner', name: 'Planner', builtin: true, enabled: true, llm_profile_id: 5 },
    ],
    visibility: {}, mcp: [], skills: {}, nextId: 4817, requests: [], mutations: 0,
  };
  for (const agent of model.agents) model.visibility[agent.key] = { mcp: [63], skill: ['user-existing'] };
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
    }
    if (req.method === 'GET' && req.url === '/api/agents') return send(200, { agents: structuredClone(model.agents).map(item => ({ ...item, mcp_count: model.visibility[item.key].mcp.length, skill_count: model.visibility[item.key].skill.length, tool_count: 0 })) });
    const visibility = /^\/api\/agents\/([a-z_]+)\/visibility$/.exec(req.url);
    if (req.method === 'GET' && visibility) return send(200, model.visibility[visibility[1]]);
    if (req.url === '/api/mcp') {
      if (req.method === 'GET') return send(200, { servers: model.mcp.map(item => ({ ...item, env: Object.fromEntries(Object.entries(item.env || {}).map(([key, value]) => [key, value ? '••••••••' : ''])), tools: ['web3_catalog'] })) });
      if (req.method === 'POST') {
        if (model.mcp.some(item => item.name === payload.name)) return send(409, { error: 'exists' });
        const id = model.nextId++; model.mcp.push({ ...payload, id }); return send(200, { id });
      }
    }
    if (req.url === '/api/skills') {
      if (req.method === 'GET') return send(200, { skills: Object.keys(model.skills).map(name => ({ name, files: Object.keys(model.skills[name]) })) });
      if (req.method === 'POST') {
        if (model.skills[payload.name]) return send(409, { error: 'exists' });
        model.skills[payload.name] = { 'SKILL.md': renderHostScaffold(payload) };
        return send(201, { name: payload.name });
      }
    }
    const fileList = /^\/api\/skills\/([^/]+)\/files$/.exec(req.url);
    if (fileList && req.method === 'GET') {
      const files = Object.keys(model.skills[fileList[1]] || {});
      const dirs = [...new Set(files.flatMap(file => { const pieces = file.split('/'); return pieces.slice(0, -1).map((_, i) => pieces.slice(0, i + 1).join('/') + '/'); }))];
      return send(200, { files: [...files, ...dirs] });
    }
    const file = /^\/api\/skills\/([^/]+)\/files\/(.+)$/.exec(req.url);
    if (file) {
      const name = file[1]; const rel = decodeURIComponent(file[2]);
      if (!model.skills[name]) return send(404, { error: 'skill not found' });
      if (req.method === 'GET') return send(200, { file: rel, content: model.skills[name][rel] });
      if (req.method === 'PUT') { model.skills[name][rel] = payload.content; return send(200, { ok: true }); }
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
      delete model.skills[deleteSkill[1]];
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
