# Capability inventory and claim limits

This matrix describes the extraction preview's implemented interfaces, not completed coverage of any real protocol. A module being listed, an executable existing or a mock test passing is not a successful authorized audit. Start with [architecture](<ARCHITECTURE.md>) and [module runtime contracts](<MODULES.md>).

## Counting the inventory correctly

- **15 singleton modules × 1 tool = 15**.
- **4 configured EVM RPC instances × 6 tools = 24**; the instances share one source implementation.
- **1 external online Playwright MCP module × 25 allowlisted tools = 25**.
- Total: **20 logical backend modules / 64 backend tools**. The model sees only the gateway's **3** schemas: `catalog`, `describe`, `execute`.

This is the full catalog's expected allowlist, not a promise that all tools are enabled/discovered. The default generated registry contains only **9 offline modules / 9 tools**. An online browser dependency can expose a different set; only registered and actually discovered tools are callable. Test counts, source-directory counts and registered-module counts are different quantities.

## Fifteen singleton modules

| Logical module | Tool | Implemented behavior | Essential limitations / implementation |
| --- | --- | --- | --- |
| `web3_offline` | `extract_candidates` | Scans supplied text for URL/address/chain-ID occurrences | Heuristic candidates only; no fetch, execution, identity or ownership proof. [stdio](<../modules/web3-adapter/stdio.js>), [extractor](<../modules/web3-adapter/extract.js>) |
| `web3_discovery` | `discover` | One explicit public HTTPS HTML/JS GET and static candidate extraction | 443, verified public DNS/IP binding, no redirects/JS/candidate following; not a crawler or full parser. [implementation](<../modules/web3-discovery/discovery.js>) |
| `web3_solidity` | `analyze_solidity_source` | Supplied single-file Slither analysis with fixed solc | No imports; Linux isolation and external tools required; no compiler/dependency auto-install. [server](<../modules/web3-solidity/server.js>), [runner](<../modules/web3-solidity/runner.py>) |
| `web3_project_solidity` | `analyze_solidity` | Supplied file map and entrypoint analyzed by Slither | At most 32 files, restricted `./` imports, solc 0.8.30; no packages, `../`, remappings or host project discovery. [validation](<../modules/web3-project-solidity/validation.mjs>), [runner](<../modules/web3-project-solidity/runner.mjs>) |
| `web3_foundry` | `forge_test` | Runs supplied offline source/tests using fixed Forge/solc | Restricted files/dependencies, no FFI or online fork; success is not proof of meaningful test coverage. [server](<../modules/web3-foundry/server.js>), [runner](<../modules/web3-foundry/runner.js>) |
| `web3_medusa` | `solidity_property_test` | Short single-file property/assertion fuzzing | Soft test target, limited time/sequence/inputs; not exhaustive or multi-file fuzzing. Actual exercised properties and versions must be reported. [server](<../modules/web3-medusa/server.js>) |
| `web3_proxy` | `inspect_eip1967` | Decodes supplied EIP-1967 implementation/admin/beacon slots | `candidate`/`empty`/`unknown` only; does not fetch chain data, establish proxy type or resolve beacon behavior. [decoder](<../modules/web3-proxy/src/decoder.js>) |
| `web3_risk` | `simulate` | Exact arithmetic for static lending positions and supplied price scenarios | No live prices, interest, fees, slippage or full liquidation mechanics. [model](<../modules/web3-risk/simulator.js>) |
| `web3_economics` | `calculate_scenario` | Supplied start/end values minus declared external fees and a stress matrix | Fees must be nonoverlapping and excluded from values; unknown cost is not zero. No realized-profit or market claim. [calculator](<../modules/web3-economics/calculate.js>) |
| `web3_evidence` | `merge_evidence_graphs` | Validates and merges explicit submitted graphs | No collection, truth verification, automatic conflict resolution or storage. [core](<../modules/web3-evidence/graph.js>) |
| `web3_flow` | `build_web3_flow_graph` | Maps supplied observations and explicit links into compatible graph records | No inferred edges or automatic cross-layer discovery; data is not authenticated. [mapper](<../modules/web3-flow/flow.js>) |
| `web3_state_fixture` | `create_state_fixture` | Normalizes caller-provided code, balances, nonce and storage into a fixed-label fixture | No chain reads, source verification, complete state or automatic execution. [server](<../modules/web3-state-fixture/server.js>) |
| `web3_fixture_bridge` | `fixture_to_forge_test` | Validates a fixture checksum and emits restricted Foundry inputs | Partial synthetic state only; blockHash remains a label, missing state is unknown. [bridge](<../modules/web3-fixture-bridge/bridge.js>) |
| `web3_rpc_compare` | `compare_observations` | Compares supplied context-compatible chain/block/code/storage observations | Agreement is not authenticity/independence; incompatible/missing context is unknown. [comparison](<../modules/web3-rpc-compare/compare.js>) |
| `web3_browser_offline` | `render_html` | Renders supplied HTML/scripts with external network isolated on Linux | Not live URL/login/wallet state; limited main-document text, no complete accessibility/iframe coverage. [server](<../modules/web3-browser-offline/server.mjs>), [worker](<../modules/web3-browser-offline/worker.cjs>) |

The default nine are `web3_offline`, `web3_economics`, `web3_evidence`, `web3_proxy`, `web3_risk`, `web3_flow`, `web3_state_fixture`, `web3_fixture_bridge`, `web3_rpc_compare`. Offline describes their implementation's lack of network operations; it is not a global host egress policy.

## Four read-only RPC instances

| Instance | Expected chain ID | Shared implementation |
| --- | --- | --- |
| `web3_ethereum` | 1 | [RPC entry](<../modules/web3-rpc/src/index.js>) |
| `web3_bsc` | 56 | [RPC entry](<../modules/web3-rpc/src/index.js>) |
| `web3_base` | 8453 | [RPC entry](<../modules/web3-rpc/src/index.js>) |
| `web3_arbitrum` | 42161 | [RPC entry](<../modules/web3-rpc/src/index.js>) |

Each permits only six methods: `eth_chainId`, `eth_getCode`, `eth_getBalance`, `eth_getTransactionReceipt`, `eth_getStorageAt`, `eth_getBlockByNumber`. See the [method server](<../modules/web3-rpc/src/server.js>), [RPC implementation](<../modules/web3-rpc/src/rpc.js>) and [standalone constraints](<../modules/web3-rpc/README.md>).

No arbitrary RPC method, signing or broadcasting endpoint is exposed. The operator supplies the HTTPS endpoint; callers cannot choose it per tool call. Query actual chain ID and pin block number/hash before assigning identity. The configured instance name is not verification. Archive data, consensus authenticity, provider independence, receipt completeness and reorg/finality handling are not guaranteed. A public-only URL/IP check is not proof of authorization or a complete network perimeter.

## One online browser module

`web3_browser` is a launcher for an **externally installed** `@playwright/mcp` **0.0.83**, not a vendored browser implementation. Its 25-tool allowlist accounts for the remaining tools; query current schemas through `describe`, never assume browser tools/arguments from another version. The [launcher](<../modules/web3-browser/launch.mjs>) and [manifest](<../modules/web3-browser/manifest.json>) define the extraction's launch policy. The package and matching Chromium/runtime dependencies must be prepared explicitly.

The preserved allowlist includes `browser_evaluate`, `browser_network_request`, file upload and **`browser_run_code_unsafe`**, not merely observation tools. An isolated profile, Chromium sandbox, blocked service workers/WebMCP and proxy configuration reduce some risks; they do not demonstrate all-traffic proxy enforcement, exact-origin authorization, method restrictions, credential safety or production-readiness. Online navigation may have side effects even for GET requests. No real wallet, login or target business test is implied by packaging/mock checks. Close unused task tabs/contexts to release state and memory.

## Toolchain and platform scope

Native Solidity/fuzz/test wrappers are built around **solc 0.8.30**, **Slither 0.11.6**, **Foundry 1.10.1**, **Medusa 1.5.1**, and administrator-provided Linux utilities such as bubblewrap/prlimit/taskset/flock as required by each wrapper. Names of directories do not authenticate binary versions or hashes. Browser dependencies are also external. Nothing here downloads, installs or bundles those executable toolchains.

Windows can perform local configuration and supported pure-JavaScript/mock work, not the real Linux isolation paths. Read [host compatibility](<HOST-COMPATIBILITY.md>) before enabling execution. Rlimits are generally per process or shared UID, not cgroup totals; tmpfs and escaped-process limits remain relevant. Failure to establish isolation must not become an unsandboxed fallback.

## Explicitly incomplete or absent

- Full-chain/non-EVM coverage, full Solidity project/dependency/compiler support, general symbolic analysis and continuous monitoring.
- An authenticated historical fork, automatic RPC historical cross-checking, state-root/block-hash proofs or reconstructed missing state. The fixture/bridge path is a **partial synthetic snapshot**.
- Complete MEV search, order-book/AMM/flash-liquidity simulation, liquidation paths, external exchange/API state and full economic attack validation.
- Automatic task-level evidence acquisition/storage, tamper-proof provenance, automatic cross-layer edge inference or proof that input assertions are true. Experimental evidence-store/browser-capture components are not part of this 20-module inventory.
- A universal hard policy over host Bash, other MCP servers, files, networks, wallet actions or administrator configuration.
- Verified end-to-end autonomous model auditing of a real target, or a guarantee that tests discover all vulnerabilities. Historical deployment experiments are not current checkout tests.

## Reporting test coverage

Separate four levels: static source/config checks; local mock/protocol regression; real toolchain/browser/OS integration on a named authorized host; authorized target/business analysis. Passing an earlier level does not establish the next. Cite actual command, environment, result and omitted coverage. A timeout, skipped platform case, truncated output or no properties exercised is not a successful target check.

Methodology: [URL workflow](<../skills/web3-url-workflow/SKILL.md>), [evidence review](<../skills/web3-evidence-audit/SKILL.md>), [economic review](<../skills/web3-economic-review/SKILL.md>). External protocol/tool references: [provenance](<PROVENANCE.md>).
