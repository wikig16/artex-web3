# Architecture and trust boundaries

This repository is the **v0.2.0 installable Web3 capability addon** for ARTEX. It combines retained EVM tooling with bounded offline Solana/TRON/Cosmos/node review and optional finite chain RPC reads. It is an external stdio MCP composition: the host runtime, permissions, models and task system remain separately owned. Installability is not complete audit coverage. See the [implementation ledger](<IMPLEMENTATION-STATUS.md>), [capabilities](<CAPABILITIES.md>), [security](<SECURITY.md>) and [source provenance](<PROVENANCE.md>).

## Components and ownership

```text
Operator authorization and chosen host model
                    |
                    v
Existing host entry / task dispatcher / planner
                    | real task context; no Web3 eager binding
                    v
        Worker or Pentest + seven method skills
                    | stdio MCP: catalog / describe / execute
                    v
              web3_lazy gateway
              |              |
    cached registry      lazily selected child process
    names/allowlist      initialize -> tools/list -> tools/call
                              |
            +-----------------+------------------+
            |                 |                  |
    offline JSON tools   opt-in HTTPS/RPC   opt-in native tooling
    and evidence maps    or online browser Linux execution only
            |                 |                  |
            +---- actual results / errors / limitations -----+
                              |
                 host-approved report/output storage
                 (not an automatic evidence service)
```

The host owns conversations, task creation, model selection, file access, Bash, permissions, budgets and report storage. The gateway owns its stdio transport, approved tool-name routing and child lifecycle. Each backend owns its own input checks and any network/execution behavior. The operator owns the trusted registry, external tools, host credentials and OS-level isolation. Skills only describe a method. No component here can turn advisory text into a hard restriction on host Bash or other tools.

## ARTEX integration, not replacement

The [installer](<../integrations/artex/install.mjs>) adds the seven methods listed in the [addon manifest](<../manifest.json>) and a single `web3_lazy` MCP to Worker/Pentest using the explicit management API contract. An explicit skill-name profile can select a subset; the default is all seven. It does not copy the original role prompts, tools, model records or database. Auto/Main/Planner/Reporter and a standalone entry receive no Web3 bindings by default. Existing bindings are preserved. Read [installation and uninstall limitations](<INSTALL-ARTEX.md>) before making changes.

In the repaired deployment that motivated this extraction, the entry performed actual task dispatch rather than trying an entire audit in a task-less chat. Ordinary directory/file work used existing host tools; sustained analysis used real task creation and follow-up. Panel model inheritance was host-side logic, not a skill or gateway feature. This repository does **not** bundle those ARTEX host patches or assert that an unpatched ARTEX build has identical model/attachment propagation. It does not pin a model/provider or write a hidden model environment override.

The compatibility reference is [ARTEX commit `6479ed70f339057118e32b93df238850eed658b7`](https://github.com/BaaRai/ARTEX/tree/6479ed70f339057118e32b93df238850eed658b7) with effective [Norma `v0.4.13`](https://github.com/BaaRai/Norma/tree/v0.4.13). Historical locally patched deployment labels are not upstream release tags. See [provenance](<PROVENANCE.md>).

## Static configuration versus runtime discovery

The [local CLI](<../bin/artex-web3.mjs>) uses strict operator configuration to generate a private registry, host gateway configuration and working artifacts. Its local `catalog` is the fixed inventory, not the gateway's MCP `catalog`, and starts no backend. The default includes the original nine pure offline modules plus `web3_solana`, `web3_tron`, `web3_cosmos` and `web3_node_review`. Their structural checks and source/configuration heuristics consume supplied input only. Native tools, public network/RPC and online browser operation require explicit opt-in and prerequisites. See [configuration examples](<../config/offline.example.json>), [capability counts](<CAPABILITIES.md>) and [module contracts](<MODULES.md>).

The four optional instances `web3_solana_rpc`, `web3_tron_rpc`, `web3_cosmos_rpc` and `web3_comet_rpc` share a [bounded chain RPC backend](<../modules/web3-chain-rpc/server.mjs>). Each exposes one finite operation tool against its own administrator-configured endpoint. They add provider observations, not consensus, finality, historical proof or an arbitrary network module. The retained EVM instances keep their separate six-method interface.

The [registry loader](<../gateway/src/registry.mjs>) takes a session snapshot at gateway startup, bounded to 1 MiB. A module has a trusted command, arguments, environment and approved tool names/descriptions. Updating the file requires restarting the gateway. The host starts the gateway with `--registry <absolute-registry>` and an explicit empty env; backend endpoint variables remain private registry entries. Public gateway args make exact host readback comparison possible without depending on masked environment values. It is executable administrator configuration, not untrusted task input. Use absolute executables; no arbitrary host cwd or shell override is exposed by gateway tool calls. The registry format itself is not an OS sandbox or a per-origin/chain authorization policy.

## Three stable model-facing tools

[Gateway implementation](<../gateway/src/gateway.mjs>) always returns three schemas from `tools/list`, regardless of the number of registered backends:

| Tool | Behavior | Authority |
| --- | --- | --- |
| `catalog {}` | Returns cached approved module/tool names and descriptions | Configuration metadata only; starts no backend |
| `describe {"module":"..."}` | Lazily spawns one child, initializes it and pages through actual `tools/list` | Actual schema intersected with the registry allowlist |
| `execute {"tool_name":"...","arguments":{...}}` | Looks up an exact approved full name, ensures actual discovery and sends the raw name to that child | A real backend call, not a global authorization grant |

`describe` supplies full `name`, `raw_name`, actual description and actual `inputSchema`. A registered but undiscovered tool is not callable; extra tools reported by a backend are not automatically allowed. The caller must follow the returned schema. The gateway validates its own wrapper arguments but does not independently validate arbitrary backend arguments against every returned JSON Schema; the backend remains responsible for input validation. Tool-name permission is not method-argument or business-scope permission.

The full name is `mcp__<module>__<raw>`. Use names discovered in the current installation, not a historic runtime ID or copied path. Host MCP wrappers may give the three gateway tools their own prefix; consult that host's actual tool discovery instead of guessing.

## Initialization, deadlines and failure semantics

[Backend lifecycle](<../gateway/src/backend.mjs>) uses MCP [2024-11-05](https://modelcontextprotocol.io/specification/2024-11-05), newline-delimited JSON-RPC 2.0, `initialize`, `notifications/initialized` and paginated `tools/list`. Discovery—including startup and all pages—shares a fixed **12-second** budget. Production calls have **60 seconds**, or **90 seconds** if the module name contains `browser` case-insensitively. CLI/env/tool arguments do not override these values.

A gateway session reuses one child and discovery result per module. This preserves online browser state across calls. Timeout, exit or protocol failure closes that child; a later explicit request can discover a new one. There is no automatic replay of an interrupted tool call, including a possibly state-changing browser action. An error or timeout does not prove that no external effect occurred.

Supported backend-initiated `ping` receives a local empty result; sampling/roots and other client capabilities are not advertised. Unsupported client requests are rejected. Valid backend CallToolResult content and isError are retained; invalid protocol/result shapes close the child. See [gateway details](<../gateway/README.md>) and [regressions](<../gateway/test/gateway.test.mjs>).

## Process, environment and transport boundaries

- Parent environment inheritance is empty: even PATH, NODE_OPTIONS, proxy values, management/model/database credentials and WEB3_REGISTRY_FILE are not copied. Only the trusted module registry env is passed. This reduces accidental inheritance; a local administrator who controls the registry can still supply executable behavior or secrets.
- Children use `shell:false`; stderr is ignored rather than relayed into protocol output. Spawn arguments, env, stack traces and raw backend JSON-RPC error bodies are not exposed by gateway errors. Successful backend result content is still untrusted and may itself contain sensitive information.
- [Transport](<../gateway/src/transport.mjs>) uses bounded byte frames, strict UTF-8 decoding, ordered output and backpressure. Gateway frame size is 1 MiB excluding LF; the effective end-to-end payload bound may be lower than a backend's standalone limit, including response wrapping. See [gateway I/O contract](<../gateway/README.md>).
- Normal session shutdown attempts child/group/tree cleanup. POSIX uses owned process groups; Windows uses system taskkill for a still-observed child tree. The implementation avoids signaling a numeric PID/group after the direct child is observed exited, to reduce PID-reuse risk. Escaped descendants, early owner exit or forced termination of the gateway cannot be treated as a fully proved cleanup boundary. EOF can be delayed by unread input/backpressure.
- Timeouts, rlimits and cleanup are not cgroup aggregate quotas, tenant isolation or safe execution guarantees. Native tool execution requires a separately validated Linux setup. No Docker, WSL or VM is used or required by this repository's offline checks.

## Packaging and same-host placement

The source release includes addon code/metadata and configuration generators. After extraction, configure creates a private bundle containing host MCP configuration and registry on the final host. Those paths describe the final ARTEX execution host. Extract on that host, then run configure → doctor → installer plan → reviewed apply/readback verification there. Moving a configured tree requires regenerating its absolute paths. An HTTPS management API does not upload the bundle or tools; this addon does not push, remotely deploy or automatically apply a live plan.

Node and optional Python/Go/Java/native/browser dependencies are not all installed by the bundle. Retained native wrappers remain native Linux only and require independent provisioning/verification. Host model/attachment/session patches are documented separately and are never silently applied.

## Evidence path and non-goals

The [flow mapper](<../modules/web3-flow/server.js>) builds only explicit relationships; the [graph merger](<../modules/web3-evidence/graph.js>) validates/merges supplied data. They do not fetch, authenticate or persist evidence. The [RPC comparator](<../modules/web3-rpc-compare/compare.js>) only compares supplied observations under compatible context. Output storage remains a host/operator decision, not an implicit tool side effect.

The [state fixture](<../modules/web3-state-fixture/server.js>) and [bridge](<../modules/web3-fixture-bridge/bridge.js>) create partial synthetic inputs for [offline Foundry](<../modules/web3-foundry/server.js>). They neither verify a chain state root/block hash nor reconstruct missing state/history. Economic modules are parameter arithmetic, not complete market/MEV simulation. See [capabilities and unsupported claims](<CAPABILITIES.md>).
