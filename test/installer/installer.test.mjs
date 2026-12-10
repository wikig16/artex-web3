import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, stat, chmod, symlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { spawn } from 'node:child_process';
import { createPlan, applyPlan } from '../../integrations/artex/installer.mjs';
import { loadInputs, SKILL_NAMES, REPO_ROOT, scaffoldSkill } from '../../integrations/artex/inputs.mjs';
import { HOST_PAYLOAD, HOST_OUTPUT, renderHostScaffold } from './host-scaffold-fixture.mjs';
import { hash, privateRead } from '../../integrations/artex/common.mjs';
import { ManagementAPI, apiURL, readToken } from '../../integrations/artex/api.mjs';
import { main, parseArgs } from '../../integrations/artex/install.mjs';
import { fixture, mockAPI, TEST_TOKEN } from './mock.mjs';

async function setup(t, config) {
  const f = await fixture(t); const m = await mockAPI(t, config);
  const options = { ...f.options, api: m.url };
  return { ...f, ...m, options };
}
async function install(f) {
  const plan = await createPlan(f.options, f.api, f);
  const result = await applyPlan({ ...f.options, action: 'apply', confirm: plan.fingerprint }, f.api, f);
  return { plan, result };
}
function cliArgs(options, action = 'plan', confirm) {
  return [action, '--api', options.api, '--state', options.state, '--registry', options.registry, '--node', options.node, '--plan', options.plan, ...(confirm ? ['--confirm', confirm] : [])];
}

test('host literal scaffold fixture matches punctuation, quotes and raw body newlines', () => {
  assert.equal(renderHostScaffold(HOST_PAYLOAD), HOST_OUTPUT);
  assert.equal(scaffoldSkill(HOST_PAYLOAD), HOST_OUTPUT);
});

test('real repository skills install through independent mock scaffold and verify exact source', async t => {
  const f = await setup(t); f.root = REPO_ROOT;
  await install(f);
  for (const name of SKILL_NAMES) assert.equal(f.model.skills[name]['SKILL.md'], await readFile(path.join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8'));
});

test('plan uses only GET, creates private fingerprint plan but no receipt, no secret', async t => {
  const f = await setup(t); const result = await createPlan(f.options, f.api, f);
  assert.equal(result.status, 'planned'); assert.match(result.fingerprint, /^[a-f0-9]{64}$/);
  assert.ok(f.model.requests.every(item => item.method === 'GET'));
  await assert.rejects(stat(f.options.state), { code: 'ENOENT' });
  const planText = await readFile(f.options.plan, 'utf8');
  assert.ok(!planText.includes(TEST_TOKEN) && !planText.includes('registry-sensitive-sentinel'));
  if (process.platform !== 'win32') assert.equal((await stat(f.options.plan)).mode & 0o777, 0o600);
  await assert.rejects(createPlan(f.options, f.api, f), { code: 'EEXIST' });
});

test('apply resolves dynamic ids and adds only worker/pentest gateway plus skills', async t => {
  const f = await setup(t); const initialAgents = structuredClone(f.model.agents);
  const result = await install(f);
  assert.equal(result.result.status, 'installed');
  assert.deepEqual(f.model.agents, initialAgents);
  assert.equal(f.model.mcp.length, 1);
  assert.equal(f.model.mcp[0].name, 'web3_lazy');
  assert.equal(f.model.mcp[0].transport, 'stdio');
  assert.deepEqual(f.model.mcp[0].args, ['--max-old-space-size=256', path.join(f.root, 'gateway', 'src', 'cli.mjs')]);
  assert.deepEqual(f.model.mcp[0].env, { WEB3_REGISTRY_FILE: f.registry });
  for (const key of ['worker', 'pentest']) {
    assert.deepEqual(new Set(f.model.visibility[key].skill), new Set(['user-existing', ...SKILL_NAMES]));
    assert.deepEqual(f.model.visibility[key].mcp, [63, f.model.mcp[0].id]);
  }
  for (const key of ['auto', 'main', 'planner']) assert.deepEqual(f.model.visibility[key], { mcp: [63], skill: ['user-existing'] });
  const mutations = f.model.requests.filter(item => item.method !== 'GET');
  assert.ok(mutations.every(item => !item.route.includes('/config') && !item.route.includes('/prompt') && item.method !== 'PATCH'));
  assert.ok(!mutations.some(item => /\/agents\/.+\/visibility/.test(item.route)));
  const receipt = await privateRead(f.options.state);
  assert.equal(receipt.resources.length, 4); assert.equal(receipt.bindings.length, 8);
  assert.ok(receipt.attempts[0].steps.every(item => item.status === 'confirmed'));
  const receiptText = await readFile(f.options.state, 'utf8');
  assert.ok(!receiptText.includes(TEST_TOKEN) && !receiptText.includes('registry-sensitive-sentinel'));
  assert.ok(!receiptText.includes('llm_profile_id'));
  await assert.rejects(applyPlan({ ...f.options, action: 'apply', confirm: result.plan.fingerprint }, f.api, f), /EXPECTED_RECEIPT_CHANGED_NO_BLIND_RETRY/);
});

test('apply requires exact fingerprint and rejects plan tamper before HTTP mutations', async t => {
  const f = await setup(t); const result = await createPlan(f.options, f.api, f);
  await assert.rejects(applyPlan({ ...f.options, action: 'apply' }, f.api, f), /EXPLICIT_FINGERPRINT_CONFIRMATION_REQUIRED/);
  const plan = JSON.parse(await readFile(f.options.plan, 'utf8')); plan.operations.pop();
  await writeFile(f.options.plan, JSON.stringify(plan), { mode: 0o600 });
  await assert.rejects(applyPlan({ ...f.options, action: 'apply', confirm: result.fingerprint }, f.api, f), /PLAN_FINGERPRINT_MISMATCH/);
  assert.equal(f.model.mutations, 0);
});

test('apply rejects expected API drift and local registry drift', async t => {
  const f = await setup(t); const result = await createPlan(f.options, f.api, f);
  f.model.visibility.worker.skill.push('new-user-binding');
  await assert.rejects(applyPlan({ ...f.options, action: 'apply', confirm: result.fingerprint }, f.api, f), /EXPECTED_STATE_CHANGED/);
  f.model.visibility.worker.skill.pop();
  await writeFile(f.registry, JSON.stringify({ modules: [] }));
  await assert.rejects(applyPlan({ ...f.options, action: 'apply', confirm: result.fingerprint }, f.api, f), /PLAN_INPUTS_CHANGED/);
  assert.equal(f.model.mutations, 0);
});

test('existing same-name MCP is always fail-closed because env is masked', async t => {
  const f = await setup(t); const inputs = await loadInputs(f.options, f.root);
  f.model.mcp.push({ ...inputs.descriptor.mcp, id: 201 });
  await assert.rejects(createPlan(f.options, f.api, f), /MCP_NAME_CONFLICT_MASKED_ENV_UNVERIFIABLE/);
  assert.equal(f.model.mutations, 0);
});

test('same-name different skill config conflicts without overwriting', async t => {
  const f = await setup(t); f.model.skills[SKILL_NAMES[0]] = { 'SKILL.md': 'user original' };
  await assert.rejects(createPlan(f.options, f.api, f), /SKILL_NAME_CONFIG_CONFLICT/);
  assert.equal(f.model.mutations, 0);
});

test('uninstall removes only owned unchanged skills/new bindings; reports retained gateway', async t => {
  const f = await setup(t); await install(f);
  const options = { ...f.options, action: 'uninstall', plan: path.join(f.root, 'uninstall-plan.json') };
  const beforeCount = f.model.mutations; const plan = await createPlan(options, f.api, f);
  assert.equal(f.model.mutations, beforeCount); assert.equal(plan.exitCode, 2);
  const result = await applyPlan({ ...options, confirm: plan.fingerprint }, f.api, f);
  assert.equal(result.status, 'uninstall-incomplete-manual-review'); assert.equal(result.exitCode, 2);
  assert.ok(result.preserved.some(item => item.reason === 'MASKED_ENV_UNVERIFIABLE_MANUAL_REVIEW'));
  assert.equal(Object.keys(f.model.skills).length, 0);
  assert.equal(f.model.mcp.length, 1);
  for (const key of ['worker', 'pentest']) {
    assert.deepEqual(f.model.visibility[key].skill, ['user-existing']);
    assert.deepEqual(f.model.visibility[key].mcp, [63, f.model.mcp[0].id]);
  }
});

test('uninstall preserves user-modified skills and their bindings', async t => {
  const f = await setup(t); await install(f);
  f.model.skills[SKILL_NAMES[0]]['SKILL.md'] += '\nUser edit.\n';
  f.model.skills[SKILL_NAMES[1]]['user-new.md'] = 'preserve me';
  const options = { ...f.options, action: 'uninstall', plan: path.join(f.root, 'uninstall-plan.json') };
  const plan = await createPlan(options, f.api, f); await applyPlan({ ...options, confirm: plan.fingerprint }, f.api, f);
  for (const name of SKILL_NAMES.slice(0, 2)) {
    assert.ok(f.model.skills[name]); assert.ok(f.model.visibility.worker.skill.includes(name));
  }
  assert.ok(!f.model.skills[SKILL_NAMES[2]]);
});

test('uninstall does not claim or remove reused skills/pre-existing bindings', async t => {
  const f = await setup(t); const inputs = await loadInputs(f.options, f.root); const name = SKILL_NAMES[0];
  f.model.skills[name] = Object.fromEntries(inputs.skills[0].files.map(file => [file.path, file.content]));
  f.model.visibility.worker.skill.push(name);
  await install(f);
  const receipt = await privateRead(f.options.state);
  assert.ok(!receipt.resources.some(item => item.name === name));
  assert.ok(!receipt.bindings.some(item => item.name === name && item.key === 'worker'));
  const options = { ...f.options, action: 'uninstall', plan: path.join(f.root, 'uninstall-plan.json') };
  const plan = await createPlan(options, f.api, f); await applyPlan({ ...options, confirm: plan.fingerprint }, f.api, f);
  assert.ok(f.model.skills[name]); assert.ok(f.model.visibility.worker.skill.includes(name));
  assert.ok(!f.model.visibility.pentest.skill.includes(name));
});

test('uninstall preserves external references and user changed agent config', async t => {
  const f = await setup(t); await install(f);
  f.model.visibility.auto.skill.push(SKILL_NAMES[0]);
  f.model.agents.find(item => item.key === 'worker').llm_profile_id = 999;
  const options = { ...f.options, action: 'uninstall', plan: path.join(f.root, 'uninstall-plan.json') };
  const plan = await createPlan(options, f.api, f); const result = await applyPlan({ ...options, confirm: plan.fingerprint }, f.api, f);
  assert.ok(result.preserved.some(item => item.reason === 'AGENT_CHANGED_OR_REPLACED'));
  assert.ok(f.model.visibility.auto.skill.includes(SKILL_NAMES[0]));
  assert.ok(f.model.skills[SKILL_NAMES[0]]);
  assert.ok(f.model.visibility.worker.skill.includes(SKILL_NAMES[2]));
});

test('partial failure durably records intent, stops with no retry or rollback', async t => {
  const f = await setup(t, { failMutation: 3 }); const plan = await createPlan(f.options, f.api, f);
  await assert.rejects(applyPlan({ ...f.options, action: 'apply', confirm: plan.fingerprint }, f.api, f), /PARTIAL_APPLY_MANUAL_REVIEW_HTTP_STATUS_500/);
  assert.equal(f.model.mutations, 3); assert.equal(f.model.mcp.length, 1);
  const receipt = await privateRead(f.options.state);
  assert.equal(receipt.status, 'partial-manual-review');
  assert.equal(receipt.attempts[0].steps[2].status, 'uncertain');
  assert.equal(receipt.attempts[0].steps[0].status, 'confirmed');
  await assert.rejects(applyPlan({ ...f.options, action: 'apply', confirm: plan.fingerprint }, f.api, f), /EXPECTED_RECEIPT_CHANGED_NO_BLIND_RETRY/);
  assert.equal(f.model.mutations, 3);
  const text = await readFile(f.options.state, 'utf8'); assert.ok(!text.includes(TEST_TOKEN));
});

test('post-write network failure is uncertain, even when server committed', async t => {
  const f = await setup(t, { disconnectAfterMutation: 11 }); const plan = await createPlan(f.options, f.api, f);
  await assert.rejects(applyPlan({ ...f.options, action: 'apply', confirm: plan.fingerprint }, f.api, f), /PARTIAL_APPLY_MANUAL_REVIEW_HTTP_NETWORK_OUTCOME_UNKNOWN/);
  assert.equal(f.model.mutations, 11);
  const state = await privateRead(f.options.state); assert.equal(state.attempts[0].steps.at(-1).status, 'uncertain');
  assert.ok(f.model.visibility.worker.mcp.includes(f.model.mcp[0].id));
});

test('API URL rejects credential/query/fragment and remote HTTP without explicit opt-in', () => {
  for (const url of ['http://example.com', 'http://192.168.1.1', 'ftp://127.0.0.1', 'https://u:p@example.com', 'https://example.com?token=x', 'https://example.com#x']) assert.throws(() => apiURL(url));
  assert.equal(apiURL('http://127.1.2.3:99'), 'http://127.1.2.3:99');
  assert.equal(apiURL('http://[::1]:99'), 'http://[::1]:99');
  assert.equal(apiURL('http://example.com', true), 'http://example.com');
});

test('redirect is rejected without contacting its destination or leaking token', async t => {
  const sink = await mockAPI(t); const source = await mockAPI(t, { redirect: sink.url + '/api/agents' });
  await assert.rejects(source.api.get('/api/agents'), /HTTP_REDIRECT_REJECTED/);
  assert.equal(sink.model.requests.length, 0);
});

test('token only env/stdin, rejects argv/ambiguous/control and never prints secrets', async t => {
  assert.throws(() => parseArgs(['--token', 'secret']), /CLI_UNKNOWN_OPTION/);
  assert.throws(() => parseArgs(['--token=secret']), /CLI_UNKNOWN_OPTION/);
  assert.equal(await readToken({ ARTEX_MGMT_TOKEN: TEST_TOKEN }, null, false), TEST_TOKEN);
  assert.equal(await readToken({}, Readable.from([TEST_TOKEN + '\n']), true), TEST_TOKEN);
  await assert.rejects(readToken({ ARTEX_MGMT_TOKEN: TEST_TOKEN }, Readable.from([TEST_TOKEN]), true), /TOKEN_SOURCES_AMBIGUOUS/);
  await assert.rejects(readToken({ ARTEX_MGMT_TOKEN: 'line\nbreak' }, null, false), /TOKEN_INVALID_OR_MISSING/);
  let stdout = ''; let stderr = '';
  const f = await setup(t, { failMutation: 1 });
  const plan = await createPlan(f.options, f.api, f);
  const code = await main(cliArgs(f.options, 'apply', plan.fingerprint), { root: f.root, env: { ARTEX_MGMT_TOKEN: TEST_TOKEN }, stdout: { write: value => { stdout += value; } }, stderr: { write: value => { stderr += value; } } });
  assert.equal(code, 1); assert.ok(!stdout.includes(TEST_TOKEN) && !stderr.includes(TEST_TOKEN));
  assert.ok(!stderr.includes('registry-sensitive-sentinel'));
});

test('CLI subprocess defaults to readonly plan and accepts token only via stdin', async t => {
  const f = await setup(t);
  // Use real repo skill/gateway inputs for the subprocess entrypoint; the mock
  // management server is the only HTTP service used.
  const entry = path.resolve('integrations/artex/install.mjs');
  const args = cliArgs(f.options); args.shift(); args.push('--token-stdin');
  const child = spawn(process.execPath, [entry, ...args], { env: { ...process.env, ARTEX_MGMT_TOKEN: '' }, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = ''; let stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
  child.stdin.end(TEST_TOKEN + '\n');
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  assert.equal(code, 0, stderr); assert.equal(JSON.parse(stdout).status, 'planned');
  assert.ok(f.model.requests.every(item => item.method === 'GET'));
  assert.ok(!stdout.includes(TEST_TOKEN) && !stderr.includes(TEST_TOKEN));
});

test('registry strict validation and source artifact collision reject before any request', async t => {
  const f = await setup(t);
  await assert.rejects(createPlan({ ...f.options, plan: path.join(f.root, 'skills', SKILL_NAMES[0], 'new-plan.json') }, f.api, f), /ARTIFACT_COLLIDES_WITH_REPO_SOURCE/);
  await writeFile(f.registry, JSON.stringify({ modules: [{ name: 'invalid', command: '', args: [], env: {}, tools: [] }] }));
  await assert.rejects(createPlan(f.options, f.api, f), /REGISTRY_INVALID_CONFIG/);
  assert.equal(f.model.requests.length, 0);
});

test('reject symlink skill input and nonprivate plan on POSIX', async t => {
  const f = await setup(t);
  if (process.platform !== 'win32') {
    await symlink(f.registry, path.join(f.root, 'skills', SKILL_NAMES[0], 'danger.json'));
    await assert.rejects(loadInputs(f.options, f.root), /SKILL_SYMLINK_FORBIDDEN/);
    const file = path.join(f.root, 'public-plan.json'); await writeFile(file, '{}', { mode: 0o644 });
    await chmod(file, 0o644); await assert.rejects(privateRead(file), /ARTIFACT_PERMISSIONS_NOT_PRIVATE/);
  }
});
