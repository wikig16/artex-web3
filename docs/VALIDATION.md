# Validation record / 验证记录

Release: **0.2.0**, checked 2026-12-11 (Asia/Shanghai), native Windows Node **v24.21.0**. This record separates implementation, mock integration, distribution checks and live-host validation. It is not a security certificate or a claim that the 158-item research plan has been implemented.

## Later native-host acceptance / 本次真实宿主验收

On 2026-12-11, an operator-authorized native Ubuntu22.04 x86_64 host was deployed using Node26.15.0, a dedicated PostgreSQL14 cluster and ARTEX0.7.1-cachefix1. Actual management-API install and owned configuration upgrade passed; after service restart, ordinary login, readiness and three cached gateway tools passed from the separate Windows controller. Seven skills remain additive to Worker/Pentest; model selections were retained, no historical task/chat data copied. Live uninstall was not performed on the delivered service.

- The installed full registry contains28 logical modules/86 tools. Public RPC endpoints were configured, not probed against external business targets.
- UID10001 actually executed single-file/project Slither, positive/negative Foundry controls, exercised true/false Medusa properties, an offline inline-script DOM marker and online blank-page navigation/snapshot/close. Versions: Slither0.11.6, solc0.8.30, Foundry1.10.1, Medusa1.5.1, Playwright MCP0.0.83 and matching Chromium. Isolation and Chromium sandbox remained enabled.
- Target Linux full regression: **357 tests /356 pass /0 fail /1 platform skip**. The root-owned installed source remained read-only; tests ran in a separate executor-owned copy. A previous test run against the protected installation correctly failed write access and was stopped; a later run exposed a SIGTERM stdin-lifetime bug that was fixed before the final passing run.
- Portability fixes bind the selected Node executable inside the offline browser sandbox, bound Foundry to one worker, support explicit root-owned0640 executor-group registry diagnostics and destroy module stdin during shutdown. Foundry also used an administrator-controlled CPU-affinity/prlimit wrapper on this host, retaining original resource limits.
- Controlled service restart and systemd enabled state passed; the whole machine was not rebooted. Registry was executor-readable/nonwritable, backend keys executor-unreadable; ARTEX reported isolated.
- Model availability is a separate limitation: the preserved default OpenCode profile reached its official API but returned weekly allowance exhausted(429). Paid balance was not enabled; no default was substituted. The other retained profiles depend on an old LAN gateway that was not listening; temporary network validation changes were removed.
- No business audit task, target scan, transaction signing/broadcast, Docker or WSL was used. This is deployment acceptance, not comprehensive security certification.

## Initial source-release checks / 首次源码发布结果

| Check | Actual result | Scope |
| --- | --- | --- |
| Root regression, `node scripts/test.mjs` | **356 tests, 355 pass, 0 fail, 1 skip** | 43 test files; counts include subtests and overlap package-specific runs |
| Platform skip | Gateway POSIX SIGTERM case | Windows EOF/backend/descendant cleanup cases ran; this is not a general cleanup certification |
| Static checker | JSON, JavaScript syntax, relative documentation links and selected deployment-secret/path patterns passed | Does not authenticate sources or prove security |
| Tool inventory | **28 logical modules / 86 backend tools** | Harmless metadata generation, no backend spawning; actual availability is configuration/dependency/discovery intersection |
| Default configuration | **13 offline modules / 27 tools**, seven method skills | Network/native/browser backends remain opt-in |
| Generated gateway config | Absolute Node, gateway and registry paths; `--registry ABS` with explicit empty env | Eliminates the old masked-env ambiguity for this new configuration; does not silently migrate old resources |
| Real offline MCP smoke | Generated registry → initialize → catalog → all selected actual schemas → extractor plus Solana/TRON/Cosmos/node synthetic calls | No URL fetch, live RPC, target program execution or model call |
| Installer lifecycle | **36/36 pass** through independent loopback HTTP mocks | Install, reuse, owned upgrade, drift refusal, partial-state refusal, seven real repository skill contents and conservative uninstall |
| New module suites | Solana 35, TRON 28, Cosmos 32, chain RPC 30 tests passed in their scoped runs | Offline, synthetic, mocked transport and/or actual stdio; not actual chains |
| Configuration/browser-wrapper suite | **23/23 pass** | Strict config, per-chain argv/env, legacy config compatibility, stat-only doctor; no real browser launch |
| Source package suite | **12/12 pass** | Exact manifest/hash roundtrip, examples inclusion, corruption/path/link/size/overwrite refusal and partial-output cleanup |
| Independent static review | One confirmed output-envelope boundary gap fixed; no remaining confirmed must-fix in the reviewed scope | Not a full audit of all upstream code or dependencies |

## Distribution roundtrip / 分发制品验收

The source-only tar.gz contains code, method skills, templates, examples and generators. It does **not** contain generated machine-specific registry/MCP config, Node, an ARTEX executable, third-party toolchains, keys, provider accounts or user data. Configuration is generated on the actual ARTEX execution host.

Actual distribution acceptance **passed** using the shipped packer and unpacker, not a parent workspace copy: verify archive → unpack into a new directory → static checks → configure → doctor → actual offline MCP smoke → complete root tests. The unpacked artifact passed **356 tests / 355 pass / 0 fail / 1 platform skip**. Configure produced 13 offline modules / 27 tools; doctor found the five declared entrypoints and seven skills, while correctly reporting live-host verification as not performed. The tested archive digest and results are recorded in [machine-readable validation](../provenance/validation-summary.json). Final documentation records these outcomes; the final archive SHA-256 is delivered as a separate sidecar to avoid a recursive self-hash. Hash integrity is not a publisher signature or trusted-source attestation.

The repeatable `node scripts/verify-distribution.mjs` command also passed and is checked into the native CI workflow. It performs package/unpack/static/config/doctor/offline MCP checks; full root tests run separately. A configured workflow is not evidence of a hosted CI run.

Two real distribution checks found and corrected issues before release:

1. The initial source allowlist omitted `examples/`. Configuration and doctor passed, but unpacked smoke failed with missing sample text. The production allowlist now includes examples and a dedicated roundtrip regression checks its exact bytes and hashes.
2. An inner JSON size limit did not bound the larger escaped MCP response envelope. The shared runtime now checks the complete frame, emits a small bounded error and remains available for a subsequent call. A high-escape regression exercises this case.

## ARTEX host compatibility / 真实宿主验证边界

- The management API payloads and independent scaffolding fixture were checked against the inspected ARTEX source baseline: `6479ed70f339057118e32b93df238850eed658b7` (with the separately maintained host compatibility changes described in [host patches](HOST-PATCHES.md)).
- The installer uses existing normal management APIs and ordinary operator-supplied credentials. It neither writes PostgreSQL directly nor reads host signing keys to manufacture authentication tokens.
- At the initial source release, real native Linux host validation was not run because the credential vault was locked. The later authorized install/upgrade acceptance is recorded above; live uninstall remains untested on the delivered service. No authentication or sandbox restriction was bypassed.
- Native Linux validation recorded for [v0.1.0](VALIDATION-v0.1.0.md) is historical only; it does not count as validation of the new v0.2 runtime, modules or installer.
- The current release passed independent API mocks and actual unpacked-source tests. Operators must still use the installation plan, inspect drift/conflicts, confirm it explicitly and verify discovery/readback on their own compatible host. `doctor` reports live-host verification as not performed, not pass.
- Old nonempty or masked MCP env remains a conflict/manual-migration case. Reused resources are not claimed as installer-owned; upgrade cannot overwrite them, and uninstall preserves unrelated resources/bindings or modified state.

## Exclusions / 未执行范围

No production management mutation, user task/chat creation, real model request, live RPC/DNS endpoint probe, real-target scan, pressure test, transaction signing/broadcast, native Solidity/TVM/SBF/Wasm execution/fuzzing, real browser launch, Docker or WSL is part of the v0.2 verification. Transport tests use injected DNS/HTTPS doubles; installer API tests use explicit loopback mocks.

Source reviews are bounded lexical heuristics. Supplied-account/IDL/permission/Wasm/IBC/node results describe selected input facts and unknowns; no result establishes full AST/dataflow analysis, deployed-source equivalence, proof validation, consensus correctness, runtime authorization or confirmed exploitability. Optional native analyzers retain their original prerequisites and require separate host verification.

See [implementation status](IMPLEMENTATION-STATUS.md), [security boundaries](SECURITY.md), [packaging](PACKAGING.md), [dependencies](DEPENDENCIES.md) and [ARTEX installation](INSTALL-ARTEX.md).
