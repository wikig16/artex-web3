#!/usr/bin/env node
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, safeCode } from './common.mjs';
import { ManagementAPI, readToken } from './api.mjs';
import { createPlan, applyPlan } from './installer.mjs';

const USAGE = 'Usage: node integrations/artex/install.mjs [plan|apply|upgrade|uninstall] --api URL --state PATH --registry ABS --node ABS --plan PATH [--profile all|SKILL_NAME,...] [--confirm FINGERPRINT] [--token-stdin] [--allow-insecure-http]';
export function parseArgs(argv) {
  const args = [...argv]; const options = { action: 'plan' };
  if (args[0] && !args[0].startsWith('--')) options.action = args.shift();
  check(['plan', 'apply', 'upgrade', 'uninstall'].includes(options.action), 'CLI_ACTION_INVALID');
  const values = new Map([['--api', 'api'], ['--state', 'state'], ['--registry', 'registry'], ['--node', 'node'], ['--plan', 'plan'], ['--profile', 'profile'], ['--confirm', 'confirm']]);
  const flags = new Map([['--token-stdin', 'tokenStdin'], ['--allow-insecure-http', 'allowInsecureHttp'], ['--help', 'help']]);
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    check(!seen.has(flag), 'CLI_DUPLICATE_OPTION'); seen.add(flag);
    if (flags.has(flag)) options[flags.get(flag)] = true;
    else {
      // In particular, there is no --token, token file, JWT key, database URL,
      // shell command, PATH override, agent/model override or overwrite switch.
      check(values.has(flag), 'CLI_UNKNOWN_OPTION');
      const value = args[++i];
      check(typeof value === 'string' && value.length > 0 && !value.startsWith('--') && !value.includes('\u0000'), 'CLI_OPTION_VALUE_REQUIRED');
      options[values.get(flag)] = value;
    }
  }
  if (options.help) return options;
  for (const key of ['api', 'state', 'registry', 'node', 'plan']) check(options[key], 'CLI_REQUIRED_OPTION_MISSING');
  check(options.action !== 'plan' || !options.confirm, 'PLAN_CANNOT_CONFIRM_MUTATIONS');
  check(options.action !== 'apply' || options.confirm, 'EXPLICIT_FINGERPRINT_CONFIRMATION_REQUIRED');
  if (options.confirm) check(/^[a-f0-9]{64}$/.test(options.confirm), 'CONFIRM_FINGERPRINT_INVALID');
  return options;
}
export async function main(argv = process.argv.slice(2), context = {}) {
  const stdout = context.stdout || process.stdout; const stderr = context.stderr || process.stderr;
  try {
    const options = parseArgs(argv);
    if (options.help) { stdout.write(USAGE + '\n'); return 0; }
    const token = await readToken(context.env || process.env, context.stdin || process.stdin, options.tokenStdin);
    const api = new ManagementAPI({ api: options.api, token, allowInsecureHttp: options.allowInsecureHttp });
    const result = options.action === 'apply' || (['upgrade', 'uninstall'].includes(options.action) && options.confirm)
      ? await applyPlan(options, api, context) : await createPlan(options, api, context);
    stdout.write(JSON.stringify(result, null, 2) + '\n');
    return result.exitCode;
  } catch (error) {
    // Never echo argv, URLs, response bodies, environment, tokens or raw stacks.
    stderr.write('artex-web3-installer: ' + safeCode(error) + '\n');
    return 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main();
