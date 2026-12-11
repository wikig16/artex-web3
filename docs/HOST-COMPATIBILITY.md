# Host and platform compatibility

This is an external stdio MCP capability pack, not a native plugin for every agent host. Compatibility has three independent dimensions: host MCP/skill loading, ARTEX management API shape, and each backend's native runtime. Passing one does not establish the others. See [architecture](<ARCHITECTURE.md>), [module contracts](<MODULES.md>) and [security boundaries](<SECURITY.md>).

## Runtime baseline

Use **native Node.js 24.x or 26.x** for the repository CLI/gateway and local checks; individual modules retain their explicit supported-release constraints. The root [package metadata](<../package.json>) is the repository baseline. A host's embedded older Node or a command merely named `node` is not proof of a compatible executable. Supply the actual absolute executable when creating MCP configuration.

No Docker, WSL or virtual machine is used or required by the offline workflow. Do not start one to bypass a platform failure. No replacement ARTEX service or browser is started by local catalog/configuration/doctor checks. Third-party compilers, fuzzers, browsers and packages must be provisioned explicitly; the repository is not an all-dependencies installer.

## Platform matrix

| Operation | Native Windows | Native Linux | macOS / other |
| --- | --- | --- | --- |
| Read docs, local catalog and configuration generation | Supported JavaScript path with Node baseline | Supported JavaScript path with Node baseline | Portability not independently established; inspect actual results |
| Gateway plus supplied-JSON Solana/TRON/Cosmos/node and retained offline modules | Native process/stdio implementation and mock tests | Native process/stdio implementation; verify actual tests | POSIX behavior exists, but no blanket tested-support claim |
| Static HTTPS/RPC wrapper | Code is portable; networking is opt-in, not default validation | Same; real TLS/provider behavior needs authorized verification | No end-to-end support claim |
| Slither, project Solidity, Foundry, Medusa | **Not supported for real execution**; no Linux sandbox fallback | Requires trusted toolchain/layout, libraries, bwrap/prlimit/namespaces and module-specific utilities | Not supported by the shipped Linux isolation wrappers |
| Offline HTML/Chromium renderer | **Not supported for real execution** | Requires external Playwright/matching Chromium, nested sandbox support and protected lock/root | Not supported by the shipped Linux isolation wrapper |
| Packaged online browser launcher | Configuration generation is not execution support; the real launcher refuses non-Linux | Explicitly enabled native Linux path with external `@playwright/mcp` 0.0.83 and matching browser | Not supported by the launcher |
| ARTEX installer | Node client can operate a compatible explicit API; mock tests are not a live install | Same; all configured executable paths must make sense on the ARTEX execution host | Not a native integration claim |

Native execution failure must remain a failure. Do not disable Chromium sandboxing, remove bwrap, switch to root or use an unisolated host command to make a test pass. Rlimits/shared UID counts are not cgroup totals; a Linux label alone does not prove safe hostile-code execution.

## Generic stdio MCP hosts

A compatible host must be able to start one stdio server with an explicit command, argument array and environment, support MCP **2024-11-05** lifecycle/tool calls, and keep the session alive for browser state where needed. The [gateway](<../gateway/src/cli.mjs>) exposes only `catalog`, `describe`, `execute`; `describe` supplies actual backend schemas, not every backend schema at host startup.

The portable server configuration shape is:

```json
{
  "command": "<absolute-node-executable>",
  "args": ["--max-old-space-size=256", "<absolute-repo>/gateway/src/cli.mjs", "--registry", "<absolute-private-registry.json>"],
  "env": {}
}
```

The outer host-specific JSON wrapper, executable path syntax, process permissions and service account are not universal. Replace placeholders using that host's real configuration, not another machine's runtime ID/path. Windows requires a drive-qualified absolute executable/script path; batch files need a shell and are not direct gateway commands. The gateway does not inherit PATH or other ambient env into backends, so operator-specified absolute paths and explicit trusted env are important.

Hosts may prefix MCP tools differently. Discover the actual three tool identifiers rather than copying a host-specific wrapper name. Returned backend full names must be passed unchanged to `execute`; the gateway handles raw-name forwarding. A host with a shorter tool timeout can stop waiting before gateway/backend work settles; do not misinterpret that as no effect or safely replay it.

A generic MCP host may not read [SKILL frontmatter](<../skills/web3-url-workflow/SKILL.md>) or understand `mcps: web3_lazy`. The installer is ARTEX-specific; other hosts need explicit operator setup of both MCP and skill/method loading. Merely copying the skill folder does not register a tool or guarantee any policy enforcement. No native integration with DSH, Codex, Claude Code or another named product is asserted by this addon.

## ARTEX-specific compatibility

The source reference is [ARTEX `6479ed70f339057118e32b93df238850eed658b7`](https://github.com/BaaRai/ARTEX/tree/6479ed70f339057118e32b93df238850eed658b7) with effective [Norma `v0.4.13`](https://github.com/BaaRai/Norma/tree/v0.4.13), not an arbitrary latest release. Read the [installation contract](<INSTALL-ARTEX.md>) and [host patch notes](<HOST-PATCHES.md>) before applying it. The management API and deployment policy can differ on newer/older or unpatched hosts.

Default binding intent:

| ARTEX role / entry | New skills | New MCP binding | Model/provider change |
| --- | --- | --- | --- |
| Worker | Seven repository methods by default; explicit skill-name subset optional | `web3_lazy` only | None; inherit host policy |
| Pentest | Seven repository methods by default; explicit skill-name subset optional | `web3_lazy` only | None; inherit host policy |
| Auto / Main / Planner / Reporter | None | None | None |
| Standalone dispatch entry | None | None | None |

Existing role prompts and tools are not replaced or copied. The extension neither chooses a model/provider nor writes a model ID or hidden environment override. Model inheritance, task spawning and caller-attachment handoff are host features; the documented repaired deployment behavior is not silently installed by this package. With a sandbox mode that refuses panel-side stdio discovery, inspect the actual host error; do not change sandbox policy or relocate execution based on an assumption.

The API masks nonempty MCP env values. The v0.2.0 gateway configuration therefore puts the absolute registry path in public `--registry` arguments and uses explicit `env: {}`. An exact public match can be reused without claiming ownership; receipt-owned records can be read back before deletion. Older env-based records stay conflicts requiring manual migration. Upgrade/uninstall operate only on verified owned additions, reject drift or incomplete receipts, and retain resources required by foreign bindings. Do not promise full automatic rollback. Plans contact the selected management API using GET; writes require the matching operation plan and confirmation. They are not part of a no-network repository check.

Paths in a registry describe the **backend execution host**, not the client laptop by implication. Confirm where ARTEX starts stdio children and where source/tools actually reside before using the installer. A local file existing says nothing about a remote host's filesystem. The package does not copy toolchains or repository files to a remote host. Extract the source bundle on the intended host, then run configure → doctor → install plan → explicitly reviewed apply/readback there. A configured bundle includes host MCP configuration and registry, but its absolute paths are not portable to arbitrary remote hosts. Moving the source or changing execution accounts requires regenerating and checking configuration. Hash-manifest/archive checks establish selected-byte integrity, not publisher signature, tool installation or runtime compatibility.

## What local validation does and does not establish

Use the native commands in [contribution guidance](<../CONTRIBUTING.md>). Gateway mocks exercise lifecycle, framing, deadlines, environment filtering and process cleanup without real business operations. Windows cannot simulate catchable POSIX SIGTERM with Node child.kill; that platform-specific test is skipped while relevant EOF tree-cleanup tests can still run. A documented skip is not a pass.

The [doctor](<../bin/artex-web3.mjs>) inspects platform and dependency file stats, without spawning a backend, printing env values or contacting a network. Existence/permissions alone do not prove executable version, matching dependencies, working namespaces, sandbox enforcement, TLS reachability, correct chain data or meaningful tests. Similarly, providing Windows/Linux CI workflow definitions does not mean hosted CI has executed. Report actual observed results and keep native/browser/target verification separate.
