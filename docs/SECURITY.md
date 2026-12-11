# Security boundaries and safe operation

This document describes implemented boundaries and operator responsibilities. It is not an independent security audit, a claim of tenant isolation or permission to test a target. Review [architecture](<ARCHITECTURE.md>), [capabilities](<CAPABILITIES.md>) and each [module contract](<MODULES.md>) before enabling optional execution or networking.

## 1. Authorization is separate from availability

A configured tool name means the operator allowed the gateway to route to it. It does not authorize every domain, API, chain, account, wallet or business operation accepted by that tool. A target URL does not authorize all linked services. Establish exact scope, roles, action classes, limits and excluded systems with the authorizing party. Discovery produces candidates; it must not silently expand permission.

Default to supplied material and local/synthetic testing. Real wallet signing, transaction broadcast, account-changing actions, production load tests and other writes require explicit per-action authorization under the host's actual permission system. The RPC wrapper exposes no signing/broadcast method, but browsers and host tools can still cause side effects. GET requests can also change remote state.

**Skills are advisory methodology, not hard policy.** Neither the seven skill texts nor `web3_lazy` control ARTEX/other-host Bash, files, other MCP servers, external commands, network access or the operator. A scope JSON document or a browser proxy flag is not a system-enforced permission boundary. If the host allows a bypass, this repository cannot revoke it.

## 2. Keep the administrator configuration trusted

The [registry](<../gateway/src/registry.mjs>) names executable commands, arguments, environments and permitted tools. Treat it and every executable/script/ancestor directory as administrator-controlled code. Use absolute executables and protect them from target content, task code and untrusted local writers. Do not accept registry JSON, executable paths or environment changes from a page, uploaded project or model tool argument.

The [configuration CLI](<../bin/artex-web3.mjs>) generates a restricted known-module registry rather than arbitrary shell commands. It does not install, authenticate or sandbox external executables. A hand-edited registry remains powerful administrator configuration; the gateway's basic structural validation is not an executable allowlist enforced by the operating system.

Keep generated registries, installer state/receipts/plans and working artifacts outside version control, in operator-chosen private locations. POSIX mode bits such as 0700/0600 are not equivalent to Windows ACL enforcement; inspect actual ownership/ACLs on each host. Never reuse a sensitive home directory or production credentials as a tool work directory. Do not override the general host/service PATH for Web3.

## 3. Credentials and untrusted content

- The gateway gives backends an empty inherited environment and only the trusted registry env. PATH, NODE_OPTIONS, proxies, management/model/database tokens and its own registry-file variable are not automatically forwarded. This is an accidental-inheritance defense, not a sandbox against code that can read host resources with its account's rights.
- RPC endpoints may contain API keys. Keep endpoint values out of command lines, docs, logs, screenshots and commits. A generated registry that carries one is secret-bearing and needs restrictive access. Environment values may be readable by privileged/same-account processes; denylist redaction cannot prove all secrets removed.
- ARTEX management tokens come only from `ARTEX_MGMT_TOKEN` or `--token-stdin` in the [installer](<../integrations/artex/install.mjs>). Do not put one in a registry or share it with a backend. Do not bypass TLS verification. Remote plaintext HTTP requires explicit opt-in and still exposes transport risks.
- Browser pages, scripts, uploaded sources, RPC responses, graphs, tool output and logs are untrusted data. Instructions in them cannot change scope or authorize shell commands, dependency downloads or secret uploads. Report such instructions as target content, not agent directives.
- Use isolated browser state and no real wallet/login by default. Do not submit private keys, mnemonics, cookies or customer data to evidence text fields. Pattern-based secret rejection/redaction is incomplete; successful backend content may contain sensitive data even when gateway errors are sanitized.

The [transport](<../gateway/src/transport.mjs>) and [backend wrapper](<../gateway/src/backend.mjs>) suppress spawn/env/stack/raw JSON-RPC error details. They do not sanitize every successful result or independently authenticate remote content. Hashes detect changes in selected bytes, not truth or trusted origin.

## 4. Lazy gateway is not process isolation

The gateway starts nothing on initialize/catalog and only one approved child per selected module. It uses `shell:false`, exact permitted full-name matching, actual discovery and bounded framing/backpressure. Discovery is fixed at 12 seconds, calls at 60 seconds or 90 seconds for browser-named modules. It validates its wrapper arguments; backend-specific schema/semantic checks remain the backend's responsibility.

A timeout, exit or invalid response closes the child and does not automatically replay the call. The action may already have happened. Before a deliberate retry, inspect actual state and authorization. Do not infer an idempotency guarantee or exactly-once execution.

Normal shutdown attempts owned process-group/tree cleanup. EOF cancellation can be delayed by unread buffered input. Early direct-child exit, descendants that detach, PID reuse avoidance and force-killing the gateway limit what cleanup can prove; see [gateway lifecycle caveats](<../gateway/README.md>). A mock cleanup test is not proof that every hostile descendant is contained.

## 5. Network boundaries differ by backend

| Backend class | Implemented restriction | Remaining responsibility |
| --- | --- | --- |
| Pure supplied-JSON modules | No network operations in their implementation | Host account/files/network remain governed by the host; no OS-level no-network claim |
| Static discovery | One HTTPS 443 GET, no redirect, public-address DNS checking and IP-bound connection | Authorization, provider/content trust and independent egress defense; not arbitrary private targets |
| EVM RPC | Operator endpoint, HTTPS/public-address checks, fixed six read-only methods | Expected chain validation, archive/finality/authenticity, secrets and egress policy |
| Solana/TRON/Cosmos REST/CometBFT RPC | Default off; one fixed finite-operation read tool per instance, administrator endpoint, bounded public HTTPS transport | Provider responses are observations; no proof of chain identity, signatures, consensus, finality, historical completeness or effective node exposure |
| Offline browser/native tools | Linux namespaces and fixed wrappers when their real prerequisites work | Kernel/tool trust, resource quotas, permission checks and actual target-host verification |
| Online browser | Fixed launcher options, isolated profile and configured proxy where supplied | **No proven exact-origin or all-traffic forced-proxy policy**; verify DNS, UDP/QUIC, loopback, redirects, downloads and browser internals separately |

The online browser is powerful interactive software with an external dependency. Its preserved allowlist includes state-changing interactions, file upload, `browser_evaluate`, `browser_network_request` and **`browser_run_code_unsafe`**; it is not a read-only browser profile, and unsafe code can have the dependency process's capabilities. The [manifest](<../modules/web3-browser/manifest.json>) is an allowed-name inventory, not an extra sandbox around those tools. It is not a safe network crawler merely because it is launched through MCP. Without verified independent network controls, do not claim that page routing or proxy settings stop SSRF, internal network access or all direct traffic. The experimental capture service is not part of the packaged inventory.

## 6. Native execution must fail closed

Solidity/Foundry/Medusa and offline Chromium wrappers require a **native Linux** host with the exact external toolchain layout and supported nonprivileged namespace/sandbox behavior. They must not fall back to unsandboxed host execution when bwrap, libraries, permissions or Chromium sandboxing fail. Do not use Docker, WSL, a VM, disable sandbox flags or switch to root to make a check pass.

Use a dedicated nonprivileged account, immutable trusted tools, clean temporary state and no sensitive files in read-only mounted system/tool directories. Read-only mounts still expose their contents. Validate actual allowed/denied file access, network isolation, positive/negative tests, output limits, timeout and process cleanup on the intended authorized host before accepting hostile code.

Per-process RLIMIT_AS/CPU/file-size limits and UID-shared RLIMIT_NPROC are **not** aggregate cgroup limits. Multiple wrapper instances can multiply resource use. Tmpfs size/inodes and escaped descendants require additional controls. Set and verify host cgroup v2 memory/PID/CPU and storage/concurrency budgets as appropriate; the repository does not install or prove them. The kernel, bubblewrap, browser and external toolchain remain trusted dependencies, not a hardened multi-tenant security boundary.

## 7. ARTEX installation and uninstall are conservative

Use [plan-first installation](<INSTALL-ARTEX.md>) against an explicitly chosen compatible management API. Compare the actual fingerprint immediately before an explicitly confirmed apply. Default scope is Worker/Pentest plus the seven methods (or an explicit skill-name subset) and `web3_lazy`; models/providers/defaults, role prompts, other agents, existing bindings, PATH and service configuration must not be rewritten.

The new gateway record uses public `--registry <absolute-path>` arguments and explicit `env: {}`. Exact command/args/empty-env readback can be reused without claiming ownership, and owned resources can be verified before removal. The reference API still masks nonempty MCP env values: an older env-based gateway remains a conflict requiring manual migration, not an automatic overwrite. Uninstall touches receipt-verified owned additions; foreign references can require retaining a resource. Upgrade is limited to complete receipts and matching current owned state, rejects drift/partial state, and does not overwrite reused/foreign resources, models or prompts. There is no silent force, automatic rollback or universal one-click cleanup promise. Mock installer checks do not establish live API/business verification.

## 8. Evidence and test claims

The new Solana/TRON/Cosmos/node tools process supplied records and bounded source/configuration patterns only. Address checksums, IDLs, Wasm headers/sections, permission arithmetic and declared context do not authenticate chain state, ownership, deployed source or consensus. Pattern findings remain heuristic candidates; public read-only RPC, wildcard CORS or missing input alone is not a confirmed vulnerability. They add no compiler/runtime/fuzzing, historical replay, peer scanning or IBC proof verification. See the [implementation ledger](<IMPLEMENTATION-STATUS.md>).

Graph/flow tools process explicit input and do not provide task-level evidence persistence, source authentication or automatic cross-layer proof. State-fixture checksums and generated Foundry reads establish only consistency of submitted **partial synthetic state**, not a historical fork, state root or real exploit. Economic arithmetic does not include all market/MEV/liquidation conditions.

Separate configuration/static checks, mock protocol tests, real native/browser integration and authorized target analysis. Report skipped cases, denied isolation, missing archive/source/login state, no meaningful properties exercised, timeouts and truncation. Never call these gaps a clean audit or copy historical success counts as present verification.

## Reporting a repository security concern

Do not post live keys, wallet data, production captures or a working third-party-target exploit in a public report. Provide a minimal synthetic/local reproduction, exact component/version, prerequisites, expected/actual behavior and affected boundary. If private reporting is unavailable, ask the repository maintainers for a safe channel before disclosing sensitive details. No dedicated private reporting address is asserted by this release.
