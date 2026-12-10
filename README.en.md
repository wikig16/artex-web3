# ARTEX Web3

[中文](<README.md>) · [Capabilities and limits](<docs/CAPABILITIES.md>) · [Architecture](<docs/ARCHITECTURE.md>) · [ARTEX integration](<docs/INSTALL-ARTEX.md>)

**Status: a source extraction preview of an existing Web3 extension—not an official ARTEX release, a native host plugin or a product verified by auditing a real protocol.** This repository organizes the lazy MCP gateway, existing backend wrappers and three method skills into independently readable/configurable source. It does not copy ARTEX, Norma, model accounts, databases, historical tasks or user evidence, and does not bundle third-party executables.

## What it provides

For explicitly authorized Web3/DeFi analysis: discover candidates from an HTTPS URL or supplied material; keep page/API/chain/contract evidence separate; use read-only EVM queries, restricted Solidity analysis, offline tests and explicit-parameter economic calculations on demand. Tool output is not a security conclusion.

- **20 logical backend modules / 64 backend tools**: 15 one-tool modules + four RPC instances × six tools + one online browser module with 25 tools. The RPC instances share one implementation; source-directory counts are not module-instance counts.
- **Only three model-facing gateway tools**: `catalog` → `describe` → `execute`. The host does not inject 64 backend schemas every turn or initialize 20 eagerly bound MCP servers.
- **Three method skills**: [URL workflow](<skills/web3-url-workflow/SKILL.md>), [evidence review](<skills/web3-evidence-audit/SKILL.md>) and [economic review](<skills/web3-economic-review/SKILL.md>), all declaring `mcps: web3_lazy`.
- Default ARTEX integration affects **Worker / Pentest only**, adding those skills and `web3_lazy`. Auto, Main, Planner, Reporter and a standalone entry receive no new Web3 skill/MCP binding. Existing configuration is preserved: no pinned model, replacement role prompt or general PATH override.

**64 is the full catalog's expected allowlist, not the number already usable or verified on every machine.** The external browser version, enabled modules, actual `tools/list` results and registry permission determine the callable intersection. See [module contracts](<docs/MODULES.md>) and the [capability matrix](<docs/CAPABILITIES.md>) for implementation paths and limitations.

## Repository layout

```text
bin/ + lib/          Configuration, inventory and stat-only doctor CLI
gateway/             Lazy stdio MCP gateway and protocol tests
modules/             Actual backend implementations and tool contracts
skills/              URL, evidence and economic-review methodology
integrations/artex/  Plan-first ARTEX management API installer
config/ + schemas/   Default/optional configuration and fixed tool inventory
presets/ + prompts/  Optional task-entry reference for manual setup
docs/ + toolchains/  Architecture, capabilities, installation and dependencies
provenance/          Source-release labels and original source digests
test/ + scripts/     Offline regressions and complete MCP smoke checks
```

## Start with offline inspection and configuration

Use **native Node.js 24.x or 26.x** (24 LTS is recommended; local validation uses Node 24). Core code uses built-in modules only: no `npm install` is required. Extract/clone the repository and run the following commands from its root. Reading, generating configuration and running local mocks do not require a Linux toolchain or browser. Do not start Docker, WSL, a VM or another ARTEX service for this workflow.

1. Read [security boundaries](<docs/SECURITY.md>) and [host compatibility](<docs/HOST-COMPATIBILITY.md>). Use trusted absolute Node/script paths. Keep model, database and wallet credentials out of the registry.
2. Use the [local CLI](<bin/artex-web3.mjs>) to inspect the inventory or generate configuration. Its `catalog` is a local inventory, not MCP discovery against real backends.

```sh
node bin/artex-web3.mjs catalog
node bin/artex-web3.mjs configure --config config/offline.example.json --out /absolute/private-output
node bin/artex-web3.mjs doctor --registry /absolute/private-output/registry.json
```

The [minimal configuration](<config/offline.example.json>) is `{"version":1}` and enables only **nine offline modules**. The [optional example](<config/optional.example.json>) does not enable networking/native execution for the operator. `configure` only writes the private output registry and artifacts; it does not download dependencies or start a backend. `doctor` checks platform/dependency file stats only: no process spawn, network request or env-value output. The [config schema](<schemas/config.schema.json>) and [CLI implementation](<bin/artex-web3.mjs>) define the fields. The output directory must not exist and its parent must already exist; even an existing empty directory is refused, and `--force` is unsupported. Absolute paths shown here are operator placeholders; on Windows use real drive-qualified absolute paths.

3. Register **one** stdio MCP server named `web3_lazy` in a compatible host. This is the configuration shape, not a ready-to-run machine configuration:

```json
{
  "command": "<absolute-node-executable>",
  "args": ["--max-old-space-size=256", "<absolute-repo>/gateway/src/cli.mjs"],
  "env": {
    "WEB3_REGISTRY_FILE": "<absolute-private-registry.json>"
  }
}
```

Do not register all 20 backends individually on ordinary entry agents. The gateway itself makes no network connection, but administrator-selected backends may use the network or execute code. The registry is trusted executable administrator configuration—not data a target page or model should freely rewrite. Read the [gateway contract](<gateway/README.md>) and [registry validation](<gateway/src/registry.mjs>).

## ARTEX management API integration

The [installer](<integrations/artex/install.mjs>) is documented in the [installation guide](<docs/INSTALL-ARTEX.md>), including preview, confirmation, backup and uninstall limits. **First place this repository on the native ARTEX execution host and run configure, doctor and plan/apply there. Absolute Node, repository and registry paths must have the same meaning and be accessible to the ARTEX process.** Do not register Windows-generated paths with a remote Linux ARTEX. A remote HTTPS management API does not upload the repository, Node or toolchains, and this package performs no automatic scp. Verify the chosen API and permissions before planning against an explicit endpoint. Publishing this repository must not involve calling a production endpoint.

```sh
node integrations/artex/install.mjs plan --api https://artex.example.invalid --state /absolute/private/state.json --registry /absolute/private/registry.json --node /absolute/node --plan /absolute/private/plan.json
# After reviewing the plan, replace the placeholder with its real fingerprint:
node integrations/artex/install.mjs apply --api https://artex.example.invalid --state /absolute/private/state.json --registry /absolute/private/registry.json --node /absolute/node --plan /absolute/private/plan.json --confirm "FINGERPRINT_FROM_REVIEWED_PLAN"
```

- Default behavior is `plan`. `apply` and an executing `uninstall` require `--confirm <fingerprint>`; uninstall without confirmation is preview-only. Use the actual generated fingerprint, not an invented value.
- Supply tokens only through `ARTEX_MGMT_TOKEN` or `--token-stdin`. Do not put a token in command arguments, documentation, a registry or version control.
- Plain HTTP is allowed by default only for loopback; remote HTTP requires explicit `--allow-insecure-http`. TLS verification is not bypassed.
- Changes are limited to `web3_lazy`, the repository's skills and incremental Worker/Pentest bindings. Models, providers, defaults, role prompts, existing bindings, PATH and service settings are outside scope. Stop on conflicts or API incompatibility rather than overwriting.
- **Masked-env API limitation:** GET masks every MCP env value, including `WEB3_REGISTRY_FILE`. Therefore the installer cannot prove that an existing `web3_lazy` is equivalent and reports a conflict instead of reusing/overwriting it. Uninstall retains unverifiable gateway records and their MCP bindings for manual review. Only receipt/hash-verifiable safe additions are removed automatically; complete one-click removal is not promised. A legacy live configuration needs an operator-reviewed migration.

The task entry remains ARTEX's responsibility: ordinary file management uses the host's existing tools; sustained analysis must be dispatched as an actual task, after which Worker/Pentest load Web3 on demand. Panel-model inheritance is host behavior. The extension does not choose a provider, write a model ID or guarantee that an unpatched upstream build propagates models/attachments in the same way.

## Optional dedicated task entry: manual reference only

The [Web3 entry preset](<presets/web3-master.json>) and [entry prompt](<prompts/web3-master.md>) are optional references for manual creation/import, **not management API payloads**. The default installer does not create or modify `web3_master`. If an operator wants a dedicated entry, check same-name conflicts and create it explicitly, preserving task-dispatch/planner responsibilities, empty Web3 MCP/skill bindings and inherited-model policy. Do not copy Worker bindings or pin a provider/model. Panel model and attachment propagation still require compatible host behavior; prompt text cannot repair server-side implementation.

## Lazy tool use

1. `catalog {}` reads approved module/tool names and cached descriptions from the registry, starting no backend.
2. `describe {"module":"<module returned by catalog>"}` starts the selected backend and retrieves actual schemas. Startup, initialization and all discovery pages share a **12-second** budget.
3. `execute {"tool_name":"<full name returned by describe>","arguments":{...}}` follows the actual schema. Only registered and discovered names are callable; the gateway strips the module prefix when sending the raw name to the backend.

Production execution deadlines are fixed at **60 seconds**, or **90 seconds** when the module name contains `browser`. Timeout, exit or protocol error closes that backend. **Calls are not automatically replayed**; a later explicit call rediscovers it. A timeout does not prove the action had no effect. Browser state is reused within the same child session; close task tabs/contexts when no longer needed. Inspect the [gateway](<gateway/src/gateway.mjs>), [backend lifecycle](<gateway/src/backend.mjs>) and [local regressions](<gateway/test/gateway.test.mjs>) directly.

## Claims this repository does not make

- **Not all-chain/all-protocol coverage.** The predefined read-only instances are Ethereum, BSC, Base and Arbitrum, and their chain identities still require actual verification.
- The state-fixture → test-generation → Foundry path is **caller-supplied partial synthetic state**, not a historical fork with an authenticated block hash/state root.
- Profit/health-factor tools perform explicit-value arithmetic. They do not supply live prices, market depth, full liquidation mechanics or complete MEV/economic-attack simulation.
- Evidence/flow graph tools organize input; they do not prove it true, automatically collect evidence, infer cross-layer relationships or persist a task archive. Experimental evidence-store is outside this 20-module inventory.
- Unit/mock protocol tests do not establish hard host isolation, enforced online-browser egress, autonomous end-to-end auditing of a real protocol or “contract safety.”
- Skills are readable methodology, **not hard policy**. The gateway cannot constrain ARTEX/another host's Bash, file tools, other MCP servers, network or operator actions.

## Local checks: no real network/business operation

```sh
node scripts/check-repository.mjs
node scripts/test.mjs
node scripts/smoke-offline.mjs
```

The [static checker](<scripts/check-repository.mjs>), [unified mock/unit test entry](<scripts/test.mjs>) and [offline MCP smoke](<scripts/smoke-offline.mjs>) cover repository structure, simulated/protocol logic and the default offline call path. The smoke uses a real default registry generated by configure, describes the actual schemas of all nine offline modules, then calls text extraction on synthetic input. These checks do not start a real RPC connection, online browser, Linux toolchain or user audit. The unified test entry clears related Web3/Foundry/RPC/ARTEX-token environment variables to avoid consuming an existing operator configuration. Native Windows/Linux CI workflow definitions are not evidence that hosted CI has executed in this run. See [contribution guidance](<CONTRIBUTING.md>) and actual run records.

## Documentation map

| Document | Contents |
| --- | --- |
| [Architecture](<docs/ARCHITECTURE.md>) | Host, gateway, backend and evidence responsibilities/trust boundaries |
| [Capabilities](<docs/CAPABILITIES.md>) | The 20/64 count, supported scope and incomplete work |
| [Modules](<docs/MODULES.md>) | Source entrypoints, arguments and external runtime requirements |
| [ARTEX installation](<docs/INSTALL-ARTEX.md>) | Plan/apply/uninstall contract |
| [Host compatibility](<docs/HOST-COMPATIBILITY.md>) | Native Windows/Linux and non-native host integration |
| [Security](<docs/SECURITY.md>) | Administrator configuration, secrets, isolation and reporting |
| [Provenance](<docs/PROVENANCE.md>) | ARTEX/Norma baselines, protocols and tool documentation |
| [External dependencies](<docs/DEPENDENCIES.md>) | Explicit toolchain provisioning, versions and native prerequisites |
| [Reference verification](<docs/REFERENCES.md>) | Official references, verification outcomes and unverified limits |
| [Validation record](<docs/VALIDATION.md>) | Actual test environment/results and unexecuted checks |
| [Contributing](<CONTRIBUTING.md>) | Offline development, tests and change boundaries |

## License and sources

Included work is licensed under [GNU AGPL version 3](<LICENSE>); retain [NOTICE](<NOTICE>). This independent source extraction does not imply upstream endorsement. Fixed host references are [ARTEX `6479ed70f339057118e32b93df238850eed658b7`](https://github.com/BaaRai/ARTEX/tree/6479ed70f339057118e32b93df238850eed658b7) and effective [Norma `v0.4.13`](https://github.com/BaaRai/Norma/tree/v0.4.13); the gateway uses [MCP `2024-11-05`](https://modelcontextprotocol.io/specification/2024-11-05). Operators install external tools from their own sources and comply with their respective licenses; see [provenance](<docs/PROVENANCE.md>). No Foundry, solc, Slither, Medusa, Playwright/Chromium or ARTEX binaries are bundled.
