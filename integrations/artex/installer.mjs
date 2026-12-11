import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { check, hash, same, clone, sorted, safeCode, privateRead, atomicJSON, withStateLock, InstallError } from './common.mjs';
import { loadInputs, REPO_ROOT, scaffoldSkill } from './inputs.mjs';
import { takeSnapshot, expectSnapshot, localSkillObservation, numericID, publicMcpHash } from './snapshot.mjs';

const VERSION = 2;
const OWNER = 'artex-web3-installer';
const now = () => new Date().toISOString();
const agent = (snapshot, key) => snapshot.agents.find(item => item.key === key);
const resource = (snapshot, kind, name) => kind === 'mcp' ? snapshot.mcp.find(item => item.name === name) : snapshot.skills.find(item => item.name === name);
const active = item => item.active === true;
const digestOf = (kind, value) => kind === 'mcp' ? value.publicHash : value.digest;
function seal(plan) { const copy = { ...plan }; delete copy.fingerprint; return { ...copy, fingerprint: hash(copy) }; }
function stateDigest(state) { return state === null ? null : hash(state); }
function actionOf(options) {
  check(['plan', 'apply', 'upgrade', 'uninstall'].includes(options.action || 'plan'), 'CLI_ACTION_INVALID');
  return ['upgrade', 'uninstall'].includes(options.action) ? options.action : 'install';
}
function paths(options, root = REPO_ROOT) {
  check(typeof options.state === 'string' && typeof options.plan === 'string' && options.state && options.plan, 'STATE_AND_PLAN_REQUIRED');
  const state = path.resolve(options.state); const plan = path.resolve(options.plan);
  const norm = value => process.platform === 'win32' ? value.toLowerCase() : value;
  const protectedPaths = [options.node, options.registry, path.join(root, 'manifest.json')].map(value => norm(path.resolve(value)));
  check(norm(state) !== norm(plan) && norm(plan) !== norm(state + '.lock') && !protectedPaths.includes(norm(plan)) && !protectedPaths.includes(norm(state)), 'ARTIFACT_PATH_COLLISION');
  for (const candidate of [state, plan]) {
    const relative = path.relative(root, candidate);
    check(!['gateway', 'skills', 'modules', 'integrations', 'test', 'docs', 'lib', 'schema', 'config', 'bin', 'runtime', 'scripts', 'provenance'].some(dir => relative === dir || relative.startsWith(dir + path.sep)), 'ARTIFACT_COLLIDES_WITH_REPO_SOURCE');
  }
  return { state, plan };
}
function validateState(state, api) {
  check(state && state.version === VERSION && state.owner === OWNER && typeof state.ownerId === 'string' && state.api === api && typeof state.mcpName === 'string' && Array.isArray(state.selectedSkills) && Array.isArray(state.targets) && Array.isArray(state.resources) && Array.isArray(state.bindings) && Array.isArray(state.attempts), 'STATE_INVALID_OR_LEGACY_MANUAL_MIGRATION');
  check(state.attempts.length > 0 && state.attempts.every(attempt => attempt.status === 'complete' && Array.isArray(attempt.steps) && attempt.steps.every(step => step.status === 'confirmed')) && !['partial-manual-review', 'applying'].includes(state.status), 'PARTIAL_RECEIPT_REQUIRES_MANUAL_RECONCILIATION');
  check(['installed', 'uninstalled', 'uninstall-incomplete-manual-review'].includes(state.status), 'STATE_STATUS_INVALID');
  const names = new Set(); const ids = new Set();
  for (const owned of state.resources) {
    check(['mcp', 'skill'].includes(owned.kind) && typeof owned.name === 'string' && typeof owned.active === 'boolean', 'STATE_RESOURCE_INVALID');
    const key = owned.kind + ':' + owned.name;
    check(!names.has(key), 'STATE_DUPLICATE_RESOURCE'); names.add(key);
    check(owned.kind === 'mcp' ? owned.name === state.mcpName && owned.envEmpty === true && owned.envHash === hash({}) && /^[a-f0-9]{64}$/.test(owned.publicHash) && numericID(owned.id) === owned.id : /^[a-f0-9]{64}$/.test(owned.digest), 'STATE_RESOURCE_EXPECTATION_INVALID');
  }
  for (const binding of state.bindings) {
    check(typeof binding.id === 'string' && !ids.has(binding.id) && ['mcp', 'skill'].includes(binding.kind) && typeof binding.name === 'string' && state.targets.includes(binding.key) && ['worker', 'pentest'].includes(binding.key) && typeof binding.active === 'boolean' && /^[a-f0-9]{64}$/.test(binding.resourceDigest) && /^[a-f0-9]{64}$/.test(binding.agentConfigHash) && numericID(binding.agentId) === binding.agentId, 'STATE_BINDING_INVALID');
    ids.add(binding.id);
    if (binding.kind === 'mcp') check(binding.name === state.mcpName && binding.resourceEnvEmpty === true && numericID(binding.resourceId) === binding.resourceId, 'STATE_MCP_BINDING_INVALID');
  }
}
function scopeOf(inputs, state) {
  if (state) check(state.mcpName === inputs.descriptor.mcpName, 'RECEIPT_MCP_NAME_CHANGED');
  return { mcpName: inputs.descriptor.mcpName, skillNames: sorted([...inputs.descriptor.availableSkills, ...(state?.resources || []).filter(item => item.kind === 'skill').map(item => item.name), ...(state?.bindings || []).filter(item => item.kind === 'skill').map(item => item.name)]) };
}
function mcpMatches(value, expected) { return value && value.envEmpty === true && value.envHash === hash({}) && value.publicHash === expected.publicHash && (!expected.id || value.id === expected.id); }
function currentMatches(kind, value, expected) {
  return kind === 'mcp' ? mcpMatches(value, expected) : value && value.digest === expected.digest;
}
function bindingMatches(binding, snapshot) {
  const identity = agent(snapshot, binding.key);
  return identity && identity.id === binding.agentId && identity.configHash === binding.agentConfigHash;
}
function bound(snapshot, kind, key, value) { return snapshot.visibility[key][kind].includes(value); }
function installOperations(inputs, snapshot) {
  const { mcpName, targets } = inputs.descriptor;
  for (const key of targets) check(agent(snapshot, key), 'TARGET_AGENT_KEY_MISSING');
  const existingMcp = snapshot.mcp[0];
  if (existingMcp) check(mcpMatches(existingMcp, { publicHash: publicMcpHash(inputs.descriptor.mcp) }), 'MCP_NAME_CONFLICT_MANUAL_MIGRATION_REQUIRED');
  const operations = existingMcp ? [] : [{ type: 'create-mcp', name: mcpName }];
  for (const skill of inputs.skills) {
    const existing = resource(snapshot, 'skill', skill.name);
    if (existing) check(existing.digest === localSkillObservation(skill).digest, 'SKILL_NAME_CONFIG_CONFLICT');
    else {
      operations.push({ type: 'create-skill', name: skill.name });
      for (const file of skill.files) operations.push({ type: 'put-skill-file', name: skill.name, file: file.path, digest: file.digest });
    }
  }
  for (const key of targets) {
    if (!existingMcp || !bound(snapshot, 'mcp', key, existingMcp.id)) operations.push({ type: 'bind', kind: 'mcp', key, name: mcpName });
    for (const skill of inputs.skills) if (!bound(snapshot, 'skill', key, skill.name)) operations.push({ type: 'bind', kind: 'skill', key, name: skill.name });
  }
  return operations;
}
function uninstallOperations(state, snapshot) {
  const operations = []; const preserved = [];
  const groups = new Map();
  for (const item of [...state.resources, ...state.bindings].filter(active)) groups.set(item.kind + ':' + item.name, { kind: item.kind, name: item.name });
  for (const { kind, name } of groups.values()) {
    const owned = state.resources.find(item => item.kind === kind && item.name === name && active(item));
    const bindings = state.bindings.filter(item => item.kind === kind && item.name === name && active(item));
    const current = resource(snapshot, kind, name);
    if (!current) { preserved.push({ kind, name, reason: 'ALREADY_ABSENT_NOT_DELETED_AGAIN' }); continue; }
    const expected = owned || (kind === 'mcp' ? { id: bindings[0].resourceId, publicHash: bindings[0].resourceDigest } : { digest: bindings[0].resourceDigest });
    if (!currentMatches(kind, current, expected) || bindings.some(binding => binding.resourceDigest !== digestOf(kind, current) || (kind === 'mcp' && (binding.resourceId !== current.id || !binding.resourceEnvEmpty)))) {
      preserved.push({ kind, name, reason: 'RESOURCE_CHANGED_OR_ENV_UNVERIFIABLE_PRESERVED_WITH_BINDINGS' }); continue;
    }
    const removing = [];
    for (const binding of bindings) {
      if (!bindingMatches(binding, snapshot)) { preserved.push({ kind: 'binding', resourceKind: kind, name, key: binding.key, reason: 'AGENT_CHANGED_OR_REPLACED' }); continue; }
      const value = kind === 'mcp' ? current.id : name;
      if (!bound(snapshot, kind, binding.key, value)) continue;
      operations.push({ type: 'unbind', kind, key: binding.key, name, bindingId: binding.id });
      removing.push(binding.key);
    }
    const remaining = snapshot.agents.filter(identity => bound(snapshot, kind, identity.key, kind === 'mcp' ? current.id : name) && !removing.includes(identity.key));
    if (owned && !remaining.length) operations.push({ type: kind === 'mcp' ? 'delete-mcp' : 'delete-skill', name, ...(kind === 'mcp' ? { resourceId: current.id } : {}) });
    else if (owned) preserved.push({ kind, name, reason: 'FOREIGN_OR_CHANGED_AGENT_BINDINGS_RESOURCE_PRESERVED', keys: remaining.map(identity => identity.key) });
  }
  return { operations, preserved };
}
function upgradeOperations(inputs, state, snapshot) {
  check(state.status === 'installed', 'UPGRADE_REQUIRES_COMPLETE_INSTALLED_RECEIPT');
  const owned = state.resources.filter(active);
  for (const entry of owned) check(currentMatches(entry.kind, resource(snapshot, entry.kind, entry.name), entry), 'UPGRADE_OWNED_RESOURCE_DRIFT');
  for (const binding of state.bindings.filter(active)) {
    const current = resource(snapshot, binding.kind, binding.name);
    check(bindingMatches(binding, snapshot) && current && digestOf(binding.kind, current) === binding.resourceDigest && (binding.kind !== 'mcp' || mcpMatches(current, { id: binding.resourceId, publicHash: binding.resourceDigest })) && bound(snapshot, binding.kind, binding.key, binding.kind === 'mcp' ? binding.resourceId : binding.name), 'UPGRADE_OWNED_BINDING_DRIFT');
  }
  const operations = [];
  function requireNoForeign(kind, name, current) {
    const value = kind === 'mcp' ? current.id : name;
    const foreign = snapshot.agents.filter(identity => bound(snapshot, kind, identity.key, value) && !state.bindings.some(binding => active(binding) && binding.kind === kind && binding.name === name && binding.key === identity.key && bindingMatches(binding, snapshot)));
    check(!foreign.length, 'UPGRADE_FOREIGN_BINDINGS_REQUIRE_MANUAL_REVIEW');
  }
  const currentMcp = snapshot.mcp[0];
  check(currentMcp, 'UPGRADE_MCP_MISSING');
  const wantedHash = publicMcpHash(inputs.descriptor.mcp);
  if (!mcpMatches(currentMcp, { publicHash: wantedHash })) {
    check(owned.some(entry => entry.kind === 'mcp' && entry.id === currentMcp.id), 'UPGRADE_MCP_NOT_RECEIPT_OWNED');
    requireNoForeign('mcp', inputs.descriptor.mcpName, currentMcp);
    operations.push({ type: 'update-mcp', name: inputs.descriptor.mcpName, resourceId: currentMcp.id });
  }
  for (const skill of inputs.skills) {
    const current = resource(snapshot, 'skill', skill.name);
    check(current, 'UPGRADE_RESOURCE_NOT_RECEIPT_OWNED');
    const wanted = localSkillObservation(skill);
    if (current.digest === wanted.digest) continue;
    check(owned.some(entry => entry.kind === 'skill' && entry.name === skill.name), 'UPGRADE_RESOURCE_NOT_RECEIPT_OWNED');
    requireNoForeign('skill', skill.name, current);
    check(!skill.files.some(file => current.directories.includes(file.path)) && !wanted.directories.some(dir => current.files.some(file => file.path === dir)), 'UPGRADE_SKILL_PATH_TYPE_CHANGE_REQUIRES_MANUAL_REVIEW');
    for (const file of skill.files) if (!current.files.some(previous => previous.path === file.path && previous.digest === file.digest)) operations.push({ type: 'put-skill-file', name: skill.name, file: file.path, digest: file.digest });
    for (const file of current.files) if (!skill.files.some(next => next.path === file.path)) operations.push({ type: 'delete-skill-file', name: skill.name, file: file.path });
    for (const dir of [...current.directories].sort((a, b) => b.split('/').length - a.split('/').length || a.localeCompare(b, 'en'))) if (!wanted.directories.includes(dir)) operations.push({ type: 'delete-skill-dir', name: skill.name, file: dir });
  }
  return { operations, preserved: [] };
}
function derive(action, inputs, state, snapshot) {
  if (action === 'install') { check(state === null, 'STATE_EXISTS_NO_BLIND_REINSTALL'); return { operations: installOperations(inputs, snapshot), preserved: [] }; }
  check(state !== null, 'ACTION_REQUIRES_RECEIPT');
  check(state.status !== 'uninstalled', 'RECEIPT_ALREADY_UNINSTALLED');
  return action === 'upgrade' ? upgradeOperations(inputs, state, snapshot) : uninstallOperations(state, snapshot);
}
export async function createPlan(options, api, { root } = {}) {
  check(!options.confirm, 'PLAN_CANNOT_CONFIRM_MUTATIONS');
  const locations = paths(options, root);
  const inputs = await loadInputs(options, root);
  const state = await privateRead(locations.state, { optional: true });
  const action = actionOf(options);
  if (state) validateState(state, inputs.descriptor.api);
  if (action === 'install') check(state === null, 'STATE_EXISTS_NO_BLIND_REINSTALL');
  else check(state !== null, 'ACTION_REQUIRES_RECEIPT');
  const scope = scopeOf(inputs, state);
  const expected = await takeSnapshot(api, scope);
  const { operations, preserved } = derive(action, inputs, state, expected);
  const plan = seal({ version: VERSION, owner: OWNER, ownerId: state?.ownerId || randomUUID(), action, createdAt: now(),
    options: { ...inputs.descriptor, state: locations.state, allowInsecureHttp: Boolean(options.allowInsecureHttp) },
    scope, stateDigest: stateDigest(state), expected, operations, preserved,
    limitations: ['Management API has no CAS/ETag; freeze related configuration edits during apply.', 'Only explicit empty env plus exact public configuration can be reused, upgraded or removed.', 'Partial receipts require manual reconciliation; no remote retry or automatic rollback.', 'Upgrade updates existing owned resources only and preserves host models, prompts and PATH.'] });
  await atomicJSON(locations.plan, plan, { exclusive: true });
  return { status: 'planned', action, profile: inputs.descriptor.profile, fingerprint: plan.fingerprint, operations: operations.length, preserved, exitCode: preserved.length ? 2 : 0 };
}
function verifyPlan(plan) {
  check(plan && plan.version === VERSION && plan.owner === OWNER && ['install', 'upgrade', 'uninstall'].includes(plan.action) && typeof plan.ownerId === 'string' && Array.isArray(plan.operations) && Array.isArray(plan.preserved), 'PLAN_INVALID');
  check(plan.fingerprint === seal(plan).fingerprint, 'PLAN_FINGERPRINT_MISMATCH');
}
function checkTransition(before, after, operation, inputs, result) {
  const predicted = clone(before);
  if (operation.type === 'create-mcp' || operation.type === 'update-mcp') {
    check(after.mcp.length === 1 && after.mcp[0].id === numericID(result.id) && mcpMatches(after.mcp[0], { publicHash: publicMcpHash(inputs.descriptor.mcp), ...(operation.type === 'update-mcp' ? { id: operation.resourceId } : {}) }), 'MCP_WRITE_READBACK_MISMATCH');
    predicted.mcp = after.mcp;
  } else if (operation.type === 'create-skill') {
    const skill = inputs.skills.find(item => item.name === operation.name);
    const observed = resource(after, 'skill', operation.name);
    const scaffold = localSkillObservation({ name: skill.name, files: [{ path: 'SKILL.md', digest: hash(scaffoldSkill(skill.payload)) }] });
    check(observed && observed.digest === scaffold.digest, 'CREATED_SKILL_READBACK_MISMATCH');
    predicted.skills.push(observed); predicted.skills.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  } else if (['put-skill-file', 'delete-skill-file', 'delete-skill-dir'].includes(operation.type)) {
    const observed = resource(after, 'skill', operation.name);
    const previous = resource(predicted, 'skill', operation.name);
    check(previous && observed, 'SKILL_DISAPPEARED');
    let files = clone(previous.files); let directories = [...previous.directories];
    if (operation.type === 'put-skill-file') {
      files = files.filter(item => item.path !== operation.file); files.push({ path: operation.file, digest: operation.digest });
      directories = sorted([...directories, ...localSkillObservation({ name: operation.name, files }).directories]);
    } else if (operation.type === 'delete-skill-file') {
      check(files.some(item => item.path === operation.file), 'SKILL_FILE_DELETE_EXPECTATION_MISSING');
      files = files.filter(item => item.path !== operation.file);
    } else {
      check(directories.includes(operation.file) && !files.some(item => item.path.startsWith(operation.file + '/')) && !directories.some(dir => dir.startsWith(operation.file + '/')), 'SKILL_DIRECTORY_DELETE_NOT_EMPTY');
      directories = directories.filter(dir => dir !== operation.file);
    }
    const expectedSkill = localSkillObservation({ name: operation.name, files });
    expectedSkill.directories = sorted(directories);
    expectedSkill.digest = hash({ filesDigest: hash(expectedSkill.files), directories: expectedSkill.directories });
    check(observed.digest === expectedSkill.digest, 'SKILL_WRITE_READBACK_MISMATCH');
    predicted.skills = predicted.skills.map(item => item.name === operation.name ? observed : item);
  } else if (operation.type === 'bind' || operation.type === 'unbind') {
    const list = predicted.visibility[operation.key][operation.kind];
    const value = operation.kind === 'mcp' ? before.mcp[0].id : operation.name;
    predicted.visibility[operation.key][operation.kind] = operation.type === 'bind' ? sorted([...list, value]) : list.filter(item => item !== value);
  } else if (operation.type === 'delete-skill' || operation.type === 'delete-mcp') {
    const kind = operation.type === 'delete-mcp' ? 'mcp' : 'skill';
    const value = kind === 'mcp' ? operation.resourceId : operation.name;
    check(!Object.values(predicted.visibility).some(item => item[kind].includes(value)), 'RESOURCE_STILL_REFERENCED');
    if (kind === 'mcp') predicted.mcp = [];
    else predicted.skills = predicted.skills.filter(item => item.name !== operation.name);
  } else throw new InstallError('OPERATION_UNSUPPORTED');
  check(same(predicted, after), 'STEP_READBACK_UNEXPECTED_STATE');
}
async function execute(api, operation, inputs, before) {
  const skill = inputs.skills.find(item => item.name === operation.name);
  if (operation.type === 'create-mcp') return api.request('POST', '/api/mcp', inputs.descriptor.mcp);
  if (operation.type === 'update-mcp') return api.request('POST', '/api/mcp', { ...inputs.descriptor.mcp, id: Number(operation.resourceId) });
  if (operation.type === 'create-skill') return api.request('POST', '/api/skills', skill.payload);
  const fileRoute = () => '/api/skills/' + operation.name + '/files/' + operation.file.split('/').map(encodeURIComponent).join('/');
  if (operation.type === 'put-skill-file') return api.request('PUT', fileRoute(), { content: skill.files.find(item => item.path === operation.file).content });
  if (operation.type === 'delete-skill-file' || operation.type === 'delete-skill-dir') {
    const current = resource(before, 'skill', operation.name);
    if (operation.type === 'delete-skill-dir') check(!current.files.some(file => file.path.startsWith(operation.file + '/')) && !current.directories.some(dir => dir.startsWith(operation.file + '/')), 'SKILL_DIRECTORY_DELETE_NOT_EMPTY');
    return api.request('DELETE', fileRoute());
  }
  if (operation.type === 'bind' || operation.type === 'unbind') {
    const identity = agent(before, operation.key);
    check(identity && ['worker', 'pentest'].includes(operation.key), 'BINDING_TARGET_FORBIDDEN');
    if (operation.kind === 'skill') return api.request('POST', '/api/visibility/skill/toggle', { agent_id: identity.id, skill_name: operation.name, visible: operation.type === 'bind' });
    return api.request('POST', '/api/visibility/toggle', { agent_id: identity.id, kind: 'mcp', resource_id: Number(before.mcp[0].id), visible: operation.type === 'bind' });
  }
  if (operation.type === 'delete-skill') return api.request('DELETE', '/api/skills/' + operation.name);
  if (operation.type === 'delete-mcp') return api.request('DELETE', '/api/mcp/' + operation.resourceId);
  throw new InstallError('OPERATION_UNSUPPORTED');
}
function recordOwnership(state, operation, after) {
  if (operation.type === 'create-mcp') state.resources.push({ kind: 'mcp', name: operation.name, id: after.mcp[0].id, publicHash: after.mcp[0].publicHash, envHash: after.mcp[0].envHash, envEmpty: true, active: true });
  if (operation.type === 'create-skill') state.resources.push({ kind: 'skill', name: operation.name, digest: resource(after, 'skill', operation.name).digest, active: true });
  if (['update-mcp', 'put-skill-file', 'delete-skill-file', 'delete-skill-dir'].includes(operation.type)) {
    const kind = operation.type === 'update-mcp' ? 'mcp' : 'skill';
    const current = resource(after, kind, operation.name);
    const owned = state.resources.find(item => item.kind === kind && item.name === operation.name && active(item));
    check(owned, 'OWNERSHIP_REQUIRED_FOR_RESOURCE_WRITE');
    if (kind === 'mcp') { owned.publicHash = current.publicHash; owned.envHash = current.envHash; owned.envEmpty = true; }
    else owned.digest = current.digest;
    for (const binding of state.bindings.filter(item => active(item) && item.kind === kind && item.name === operation.name)) binding.resourceDigest = digestOf(kind, current);
  }
  if (operation.type === 'bind') {
    const identity = agent(after, operation.key);
    state.bindings.push({ id: randomUUID(), kind: operation.kind, name: operation.name, key: operation.key, agentId: identity.id, agentConfigHash: identity.configHash,
      resourceDigest: digestOf(operation.kind, resource(after, operation.kind, operation.name)), resourceId: operation.kind === 'mcp' ? after.mcp[0].id : null, resourceEnvEmpty: operation.kind === 'mcp' ? true : null, active: true });
  }
  if (operation.type === 'unbind') state.bindings.find(item => item.id === operation.bindingId).active = false;
  if (operation.type === 'delete-skill' || operation.type === 'delete-mcp') state.resources.find(item => item.kind === (operation.type === 'delete-mcp' ? 'mcp' : 'skill') && item.name === operation.name).active = false;
}
export async function applyPlan(options, api, { root } = {}) {
  check(options.action !== 'plan', 'PLAN_CANNOT_APPLY_MUTATIONS');
  const locations = paths(options, root);
  return withStateLock(locations.state, async () => {
    const plan = await privateRead(locations.plan); verifyPlan(plan);
    check(options.confirm && options.confirm === plan.fingerprint, 'EXPLICIT_FINGERPRINT_CONFIRMATION_REQUIRED');
    const wantedAction = actionOf(options);
    check(plan.action === wantedAction, 'PLAN_ACTION_MISMATCH');
    const inputs = await loadInputs(options, root);
    check(same(plan.options, { ...inputs.descriptor, state: locations.state, allowInsecureHttp: Boolean(options.allowInsecureHttp) }), 'PLAN_INPUTS_CHANGED');
    let state = await privateRead(locations.state, { optional: true });
    check(stateDigest(state) === plan.stateDigest, 'EXPECTED_RECEIPT_CHANGED_NO_BLIND_RETRY');
    if (state) { validateState(state, inputs.descriptor.api); check(state.ownerId === plan.ownerId, 'PLAN_RECEIPT_OWNER_MISMATCH'); }
    const scope = scopeOf(inputs, state);
    check(same(scope, plan.scope), 'PLAN_SCOPE_CHANGED');
    let before = await expectSnapshot(api, plan.expected, scope);
    // Re-derive from receipt, local source and current state, never trust edited
    // operations even if an operator has recomputed the public plan fingerprint.
    const derived = derive(wantedAction, inputs, state, before);
    check(same(derived.operations, plan.operations) && same(derived.preserved, plan.preserved), 'PLAN_OPERATIONS_CHANGED');
    if (!state) state = { version: VERSION, owner: OWNER, ownerId: plan.ownerId, api: inputs.descriptor.api, mcpName: inputs.descriptor.mcpName, selectedSkills: inputs.skills.map(skill => skill.name), targets: inputs.descriptor.targets, createdAt: now(), resources: [], bindings: [], attempts: [] };
    const attempt = { id: randomUUID(), action: plan.action, fingerprint: plan.fingerprint, startedAt: now(), status: 'applying', steps: [], preserved: plan.preserved };
    state.attempts.push(attempt); state.status = 'applying';
    await atomicJSON(locations.state, state, { exclusive: plan.stateDigest === null });
    try {
      for (const operation of plan.operations) {
        // Every remote mutation has durable intent and exact readback. No retry
        // after any HTTP failure or uncertain write, and no automatic rollback.
        await expectSnapshot(api, before, scope);
        const freshInputs = await loadInputs(options, root);
        check(same(freshInputs.descriptor, inputs.descriptor), 'LOCAL_INPUTS_CHANGED_DURING_APPLY');
        const step = { index: attempt.steps.length, operation, status: 'intent', startedAt: now() };
        attempt.steps.push(step); await atomicJSON(locations.state, state);
        try {
          const result = await execute(api, operation, inputs, before);
          const after = await takeSnapshot(api, scope);
          checkTransition(before, after, operation, inputs, result);
          recordOwnership(state, operation, after);
          step.status = 'confirmed'; step.completedAt = now(); step.afterDigest = hash(after);
          await atomicJSON(locations.state, state); before = after;
        } catch (error) {
          step.status = 'uncertain'; step.code = safeCode(error); step.finishedAt = now(); throw error;
        }
      }
      attempt.status = 'complete'; attempt.completedAt = now();
      state.status = wantedAction === 'uninstall' ? plan.preserved.length ? 'uninstall-incomplete-manual-review' : 'uninstalled' : 'installed';
      if (wantedAction !== 'uninstall') { state.inputDescriptor = inputs.descriptor; state.selectedSkills = sorted([...state.selectedSkills, ...inputs.skills.map(skill => skill.name)]); }
      await atomicJSON(locations.state, state);
      return { status: state.status, action: wantedAction, confirmedSteps: attempt.steps.length, preserved: plan.preserved, exitCode: plan.preserved.length ? 2 : 0 };
    } catch (error) {
      attempt.status = 'partial'; attempt.finishedAt = now(); attempt.code = safeCode(error); state.status = 'partial-manual-review';
      await atomicJSON(locations.state, state);
      throw new InstallError('PARTIAL_APPLY_MANUAL_REVIEW_' + safeCode(error));
    }
  });
}
