import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { check, hash, same, clone, sorted, safeCode, privateRead, atomicJSON, withStateLock, InstallError } from './common.mjs';
import { loadInputs, REPO_ROOT, GATEWAY_NAME, TARGET_KEYS, SKILL_NAMES, scaffoldSkill } from './inputs.mjs';
import { takeSnapshot, expectSnapshot, localSkillObservation, numericID, publicMcpHash } from './snapshot.mjs';

const VERSION = 1;
const OWNER = 'artex-web3-installer';
const now = () => new Date().toISOString();
const agent = (snapshot, key) => snapshot.agents.find(item => item.key === key);
const resource = (snapshot, name) => snapshot.skills.find(item => item.name === name);
function seal(plan) { const copy = { ...plan }; delete copy.fingerprint; return { ...copy, fingerprint: hash(copy) }; }
function stateDigest(state) { return state === null ? null : hash(state); }
function paths(options, root = REPO_ROOT) {
  check(typeof options.state === 'string' && typeof options.plan === 'string' && options.state && options.plan, 'STATE_AND_PLAN_REQUIRED');
  const state = path.resolve(options.state); const plan = path.resolve(options.plan);
  check(state !== plan && ![plan, state].includes(state + '.lock') && ![options.node, options.registry].map(p => path.resolve(p)).includes(plan) && ![options.node, options.registry].map(p => path.resolve(p)).includes(state), 'ARTIFACT_PATH_COLLISION');
  for (const candidate of [state, plan]) {
    const relative = path.relative(root, candidate);
    check(!['gateway', 'skills', 'modules', 'integrations', 'test', 'docs'].some(dir => relative === dir || relative.startsWith(dir + path.sep)), 'ARTIFACT_COLLIDES_WITH_REPO_SOURCE');
  }
  return { state, plan };
}
function validateState(state, api) {
  check(state && state.version === VERSION && state.owner === OWNER && typeof state.ownerId === 'string' && state.api === api && Array.isArray(state.resources) && Array.isArray(state.bindings) && Array.isArray(state.attempts), 'STATE_INVALID_OR_OTHER_OWNER');
}
function installOperations(inputs, snapshot) {
  check(snapshot.mcp.length === 0, 'MCP_NAME_CONFLICT_MASKED_ENV_UNVERIFIABLE');
  for (const key of TARGET_KEYS) check(agent(snapshot, key), 'TARGET_AGENT_KEY_MISSING');
  const operations = [{ type: 'create-mcp', name: GATEWAY_NAME }];
  for (const skill of inputs.skills) {
    const existing = resource(snapshot, skill.name);
    if (existing) check(existing.digest === localSkillObservation(skill).digest, 'SKILL_NAME_CONFIG_CONFLICT');
    else {
      operations.push({ type: 'create-skill', name: skill.name });
      for (const file of skill.files) operations.push({ type: 'put-skill-file', name: skill.name, file: file.path, digest: file.digest });
    }
  }
  for (const key of TARGET_KEYS) {
    operations.push({ type: 'bind', kind: 'mcp', key, name: GATEWAY_NAME });
    for (const name of SKILL_NAMES) if (!snapshot.visibility[key].skill.includes(name)) operations.push({ type: 'bind', kind: 'skill', key, name });
  }
  return operations;
}
function uninstallOperations(state, snapshot) {
  const operations = []; const preserved = [];
  const possibleUnknown = state.attempts.some(attempt => attempt.status !== 'complete' && attempt.steps.some(step => ['intent', 'uncertain'].includes(step.status)));
  if (possibleUnknown) preserved.push({ kind: 'journal', reason: 'UNCERTAIN_STEP_REQUIRES_MANUAL_RECONCILIATION' });
  // The management API masks every non-empty env value. A saved receipt cannot
  // prove that WEB3_REGISTRY_FILE was not edited later. Never delete/rebind it.
  if (state.resources.some(item => item.kind === 'mcp' && item.active !== false) || state.bindings.some(item => item.kind === 'mcp' && item.active !== false)) {
    preserved.push({ kind: 'mcp', name: GATEWAY_NAME, reason: 'MASKED_ENV_UNVERIFIABLE_MANUAL_REVIEW' });
  }
  for (const name of SKILL_NAMES) {
    const owned = state.resources.find(item => item.kind === 'skill' && item.name === name && item.active !== false);
    const bindings = state.bindings.filter(item => item.kind === 'skill' && item.name === name && item.active !== false);
    if (!owned && !bindings.length) continue;
    const current = resource(snapshot, name);
    if (!current) { preserved.push({ kind: 'skill', name, reason: 'ALREADY_ABSENT_NOT_DELETED_AGAIN' }); continue; }
    const expectedDigest = owned?.digest || bindings[0].resourceDigest;
    if (current.digest !== expectedDigest || bindings.some(item => item.resourceDigest !== expectedDigest)) {
      preserved.push({ kind: 'skill', name, reason: 'RESOURCE_CHANGED_PRESERVED_WITH_BINDINGS' }); continue;
    }
    const removing = [];
    for (const binding of bindings) {
      const currentAgent = agent(snapshot, binding.key);
      if (!currentAgent || currentAgent.id !== binding.agentId || currentAgent.configHash !== binding.agentConfigHash) {
        preserved.push({ kind: 'binding', name, key: binding.key, reason: 'AGENT_CHANGED_OR_REPLACED' }); continue;
      }
      if (!snapshot.visibility[binding.key].skill.includes(name)) continue;
      operations.push({ type: 'unbind', kind: 'skill', key: binding.key, name, bindingId: binding.id });
      removing.push(binding.key);
    }
    const remaining = snapshot.agents.filter(item => snapshot.visibility[item.key].skill.includes(name) && !removing.includes(item.key));
    if (owned && !remaining.length && !possibleUnknown) operations.push({ type: 'delete-skill', name });
    else if (owned) preserved.push({ kind: 'skill', name, reason: possibleUnknown ? 'UNCERTAIN_STEP_RESOURCE_PRESERVED' : 'OTHER_OR_CHANGED_AGENT_BINDINGS_PRESERVED' });
  }
  return { operations, preserved };
}
export async function createPlan(options, api, { root } = {}) {
  const locations = paths(options, root);
  const inputs = await loadInputs(options, root);
  const state = await privateRead(locations.state, { optional: true });
  const action = options.action === 'uninstall' ? 'uninstall' : 'install';
  if (state) validateState(state, inputs.descriptor.api);
  if (action === 'install') check(state === null, 'STATE_EXISTS_NO_BLIND_REINSTALL');
  else check(state !== null, 'UNINSTALL_REQUIRES_RECEIPT');
  const expected = await takeSnapshot(api);
  let operations; let preserved = [];
  if (action === 'install') operations = installOperations(inputs, expected);
  else ({ operations, preserved } = uninstallOperations(state, expected));
  const plan = seal({ version: VERSION, owner: OWNER, ownerId: state?.ownerId || randomUUID(), action, createdAt: now(),
    options: { ...inputs.descriptor, state: locations.state, allowInsecureHttp: Boolean(options.allowInsecureHttp) },
    stateDigest: stateDigest(state), expected, operations, preserved,
    limitations: ['Management API has no CAS/ETag; do not concurrently edit these resources while applying.', 'MCP env is masked; existing same-name MCP is a conflict and owned MCP/bindings require manual uninstall review.'] });
  await atomicJSON(locations.plan, plan, { exclusive: true });
  return { status: 'planned', action, fingerprint: plan.fingerprint, operations: operations.length, preserved, exitCode: action === 'uninstall' && preserved.length ? 2 : 0 };
}
function verifyPlan(plan) {
  check(plan && plan.version === VERSION && plan.owner === OWNER && ['install', 'uninstall'].includes(plan.action) && Array.isArray(plan.operations) && Array.isArray(plan.preserved), 'PLAN_INVALID');
  check(plan.fingerprint === seal(plan).fingerprint, 'PLAN_FINGERPRINT_MISMATCH');
}
function checkTransition(before, after, operation, inputs, result) {
  const predicted = clone(before);
  if (operation.type === 'create-mcp') {
    check(after.mcp.length === 1 && after.mcp[0].id === numericID(result.id) && after.mcp[0].publicHash === publicMcpHash(inputs.descriptor.mcp), 'CREATED_MCP_READBACK_MISMATCH');
    predicted.mcp = after.mcp;
  } else if (operation.type === 'create-skill') {
    const skill = inputs.skills.find(item => item.name === operation.name);
    const observed = resource(after, operation.name);
    const scaffold = localSkillObservation({ name: skill.name, files: [{ path: 'SKILL.md', digest: hash(scaffoldSkill(skill.payload)) }] });
    check(observed && observed.digest === scaffold.digest, 'CREATED_SKILL_READBACK_MISMATCH');
    predicted.skills.push(observed);
    predicted.skills.sort((a, b) => SKILL_NAMES.indexOf(a.name) - SKILL_NAMES.indexOf(b.name));
  } else if (operation.type === 'put-skill-file') {
    const observed = resource(after, operation.name);
    const previous = resource(predicted, operation.name);
    check(previous && observed, 'SKILL_DISAPPEARED');
    const files = clone(previous.files).filter(item => item.path !== operation.file);
    files.push({ path: operation.file, digest: operation.digest });
    const expectedSkill = localSkillObservation({ name: operation.name, files });
    // Empty directories present in the prior API view are also meaningful edits.
    expectedSkill.directories = sorted([...expectedSkill.directories, ...previous.directories]);
    expectedSkill.digest = hash({ filesDigest: hash(files.map(item => ({ path: item.path, digest: item.digest })).sort((a, b) => a.path.localeCompare(b.path, 'en'))), directories: expectedSkill.directories });
    check(observed.digest === expectedSkill.digest, 'SKILL_WRITE_READBACK_MISMATCH');
    predicted.skills = predicted.skills.map(item => item.name === operation.name ? observed : item);
  } else if (operation.type === 'bind' || operation.type === 'unbind') {
    const list = predicted.visibility[operation.key][operation.kind];
    const value = operation.kind === 'mcp' ? before.mcp[0].id : operation.name;
    predicted.visibility[operation.key][operation.kind] = operation.type === 'bind' ? sorted([...list, value]) : list.filter(item => item !== value);
  } else if (operation.type === 'delete-skill') {
    predicted.skills = predicted.skills.filter(item => item.name !== operation.name);
    check(!Object.values(predicted.visibility).some(item => item.skill.includes(operation.name)), 'SKILL_STILL_REFERENCED');
  } else throw new InstallError('OPERATION_UNSUPPORTED');
  check(same(predicted, after), 'STEP_READBACK_UNEXPECTED_STATE');
}
async function execute(api, operation, inputs, before) {
  const skill = inputs.skills.find(item => item.name === operation.name);
  if (operation.type === 'create-mcp') return api.request('POST', '/api/mcp', inputs.descriptor.mcp);
  if (operation.type === 'create-skill') return api.request('POST', '/api/skills', skill.payload);
  if (operation.type === 'put-skill-file') return api.request('PUT', '/api/skills/' + operation.name + '/files/' + operation.file.split('/').map(encodeURIComponent).join('/'), { content: skill.files.find(item => item.path === operation.file).content });
  if (operation.type === 'bind' || operation.type === 'unbind') {
    const identity = agent(before, operation.key);
    check(identity && TARGET_KEYS.includes(operation.key), 'BINDING_TARGET_FORBIDDEN');
    if (operation.kind === 'skill') return api.request('POST', '/api/visibility/skill/toggle', { agent_id: identity.id, skill_name: operation.name, visible: operation.type === 'bind' });
    return api.request('POST', '/api/visibility/toggle', { agent_id: identity.id, kind: 'mcp', resource_id: Number(before.mcp[0].id), visible: operation.type === 'bind' });
  }
  if (operation.type === 'delete-skill') return api.request('DELETE', '/api/skills/' + operation.name);
  throw new InstallError('OPERATION_UNSUPPORTED');
}
function recordOwnership(state, operation, after) {
  if (operation.type === 'create-mcp') state.resources.push({ kind: 'mcp', name: GATEWAY_NAME, id: after.mcp[0].id, publicHash: after.mcp[0].publicHash, active: true, envUnverifiable: true });
  if (operation.type === 'create-skill') state.resources.push({ kind: 'skill', name: operation.name, digest: resource(after, operation.name).digest, active: true });
  if (operation.type === 'put-skill-file') state.resources.find(item => item.kind === 'skill' && item.name === operation.name).digest = resource(after, operation.name).digest;
  if (operation.type === 'bind') {
    const identity = agent(after, operation.key);
    state.bindings.push({ id: randomUUID(), kind: operation.kind, name: operation.name, key: operation.key, agentId: identity.id, agentConfigHash: identity.configHash,
      resourceDigest: operation.kind === 'skill' ? resource(after, operation.name).digest : after.mcp[0].publicHash, resourceId: operation.kind === 'mcp' ? after.mcp[0].id : null, active: true });
  }
  if (operation.type === 'unbind') state.bindings.find(item => item.id === operation.bindingId).active = false;
  if (operation.type === 'delete-skill') state.resources.find(item => item.kind === 'skill' && item.name === operation.name).active = false;
}
export async function applyPlan(options, api, { root } = {}) {
  const locations = paths(options, root);
  return withStateLock(locations.state, async () => {
    const plan = await privateRead(locations.plan); verifyPlan(plan);
    check(options.confirm && options.confirm === plan.fingerprint, 'EXPLICIT_FINGERPRINT_CONFIRMATION_REQUIRED');
    const wantedAction = options.action === 'uninstall' ? 'uninstall' : 'install';
    check(plan.action === wantedAction, 'PLAN_ACTION_MISMATCH');
    const inputs = await loadInputs(options, root);
    check(same(plan.options, { ...inputs.descriptor, state: locations.state, allowInsecureHttp: Boolean(options.allowInsecureHttp) }), 'PLAN_INPUTS_CHANGED');
    let state = await privateRead(locations.state, { optional: true });
    check(stateDigest(state) === plan.stateDigest, 'EXPECTED_RECEIPT_CHANGED_NO_BLIND_RETRY');
    if (state) validateState(state, inputs.descriptor.api);
    let before = await expectSnapshot(api, plan.expected);
    // Re-derive operations instead of trusting an edited plan body, even when an
    // operator has recomputed its public fingerprint.
    const derived = wantedAction === 'install' ? { operations: installOperations(inputs, before), preserved: [] } : uninstallOperations(state, before);
    check(same(derived.operations, plan.operations) && same(derived.preserved, plan.preserved), 'PLAN_OPERATIONS_CHANGED');
    if (!state) state = { version: VERSION, owner: OWNER, ownerId: plan.ownerId, api: inputs.descriptor.api, createdAt: now(), resources: [], bindings: [], attempts: [] };
    const attempt = { id: randomUUID(), action: plan.action, fingerprint: plan.fingerprint, startedAt: now(), status: 'applying', steps: [], preserved: plan.preserved };
    state.attempts.push(attempt);
    await atomicJSON(locations.state, state, { exclusive: plan.stateDigest === null });
    try {
      for (const operation of plan.operations) {
        // All planning and recheck requests are GET. Each mutation has a durable
        // intent before transmission. A failed/ambiguous response is NEVER retried.
        await expectSnapshot(api, before);
        const freshInputs = await loadInputs(options, root);
        check(same(freshInputs.descriptor, inputs.descriptor), 'LOCAL_INPUTS_CHANGED_DURING_APPLY');
        const step = { index: attempt.steps.length, operation, status: 'intent', startedAt: now() };
        attempt.steps.push(step); await atomicJSON(locations.state, state);
        try {
          const result = await execute(api, operation, inputs, before);
          const after = await takeSnapshot(api);
          checkTransition(before, after, operation, inputs, result);
          recordOwnership(state, operation, after);
          step.status = 'confirmed'; step.completedAt = now(); step.afterDigest = hash(after);
          await atomicJSON(locations.state, state); before = after;
        } catch (error) {
          step.status = 'uncertain'; step.code = safeCode(error); step.finishedAt = now();
          throw error;
        }
      }
      attempt.status = 'complete'; attempt.completedAt = now();
      state.status = wantedAction === 'install' ? 'installed' : plan.preserved.length ? 'uninstall-incomplete-manual-review' : 'uninstalled';
      await atomicJSON(locations.state, state);
      return { status: state.status, confirmedSteps: attempt.steps.length, preserved: plan.preserved, exitCode: wantedAction === 'uninstall' && plan.preserved.length ? 2 : 0 };
    } catch (error) {
      attempt.status = 'partial'; attempt.finishedAt = now(); attempt.code = safeCode(error); state.status = 'partial-manual-review';
      await atomicJSON(locations.state, state);
      throw new InstallError('PARTIAL_APPLY_MANUAL_REVIEW_' + safeCode(error));
    }
  });
}
