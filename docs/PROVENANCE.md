# Provenance, upstream references and external dependencies

This repository is the **v0.2.0 installable Web3 capability addon** for ARTEX. It combines selected deployment-derived EVM wrapper source with new repository-owned multichain review, configuration and installation work. It is independently packaged, not an upstream ARTEX/Norma release or a deployment image. Links below are reference locations; listing one does not mean this release run fetched it or tested a live service.

## Local extraction record

The [source manifest](<../provenance/source-manifest.json>) records each selected component's relative source path, source-release label, byte size and SHA-256 before repository packaging. It contains no deployment registry, database snapshot, model account, credential, wallet, business task or captured user evidence. Source-release labels identify the historical component snapshot, **not** an upstream version tag, attestation, independent audit or current runtime identity.

Included packaging changes may alter relative imports, launch paths, README links and package metadata. The manifest's source hashes are not a claim that every packaged file remains byte-identical; use the actual tracked diff and tests for packaging changes. New CLI/config/installer/docs/skills and the Solana/TRON/Cosmos/node/chain-RPC modules are repository-owned implementation work, not extracted upstream host patches. The historical source manifest does not authenticate newly authored files; use current release hashes, tracked changes and actual tests for them. [Module documentation](<MODULES.md>) lists the shipped implementation paths.

The original design/repair/progress records were local operational context used to distinguish superseded eager/model-pinned configurations from the later lazy integration. They are not bundled user evidence. Neither a historic server status nor historic tool success is current-checkout verification. Sensitive machine paths, runtime record IDs, server addresses and credentials must not be copied into portable instructions.

## Fixed host compatibility references

| Reference | Exact baseline | How it is used |
| --- | --- | --- |
| ARTEX | [`6479ed70f339057118e32b93df238850eed658b7`](https://github.com/BaaRai/ARTEX/tree/6479ed70f339057118e32b93df238850eed658b7) | Source/API compatibility reference, not “latest ARTEX” |
| Effective Norma dependency | [`v0.4.13`](https://github.com/BaaRai/Norma/tree/v0.4.13) | Runtime/skill compatibility reference after the host's Go module replacement |

The referenced ARTEX [Go module](https://github.com/BaaRai/ARTEX/blob/6479ed70f339057118e32b93df238850eed658b7/go.mod) declares the historical import path `github.com/Autumn-27/norma` and replaces it with `github.com/BaaRai/Norma v0.4.13`. Quoting only the nominal require version would misidentify the effective dependency. The host's [MCP discovery implementation](https://github.com/BaaRai/ARTEX/blob/6479ed70f339057118e32b93df238850eed658b7/server/mcpdiscover.go) is an API/runtime reference, not a bundled copy.

Local deployment labels such as panel-repair/cachefix were additional host work, not official release tags for the above commit. This extension does not ship their binary or silently patch the host. Model inheritance and attachment handoff remain host-side behavior; inspect the [host patch notes](<HOST-PATCHES.md>) and [ARTEX installer contract](<INSTALL-ARTEX.md>) before assuming them. No model/provider/ID pin is part of this capability pack.

## Protocol references

- [MCP specification **2024-11-05**](https://modelcontextprotocol.io/specification/2024-11-05), including [lifecycle](https://modelcontextprotocol.io/specification/2024-11-05/basic/lifecycle), [stdio transport](https://modelcontextprotocol.io/specification/2024-11-05/basic/transports) and [tools](https://modelcontextprotocol.io/specification/2024-11-05/server/tools). The [gateway](<../gateway/src/backend.mjs>) negotiates this fixed version. Some standalone wrappers also accept other versions/transports; that does not make the gateway a complete implementation of all optional MCP capabilities or Streamable HTTP.
- [JSON-RPC 2.0](https://www.jsonrpc.org/specification). The gateway uses bounded newline-delimited UTF-8 frames over stdio and only the documented request families.
- [ERC/EIP-1967: Proxy Storage Slots](https://eips.ethereum.org/EIPS/eip-1967). The [decoder](<../modules/web3-proxy/src/decoder.js>) only interprets caller-provided implementation/admin/beacon words. It does not establish chain authenticity, proxy type or beacon resolution. Its SHA-256 digest is an evidence-content summary, not Ethereum Keccak code hash.
- [Ethereum JSON-RPC API](https://ethereum.org/en/developers/apis/json-rpc/). The [RPC wrapper](<../modules/web3-rpc/src/rpc.js>) implements a six-method read-only subset, not all JSON-RPC methods or proof verification.

## External tools: documented, not bundled

The versions below are the wrapper compatibility targets. Directory names do not authenticate the binaries actually present. Administrators must obtain, pin, verify and protect the exact programs/dependencies independently. This addon does not automatically provision Python/Go/Java toolchains, analyzers, browsers or host binaries, run them via Docker/WSL, or grant redistribution rights. Consult [dependency details](<DEPENDENCIES.md>) and each linked module contract before enabling it.

| External component | Wrapper reference | Official source / documentation | Local implementation connection |
| --- | --- | --- | --- |
| Node.js | **24.x or 26.x** supported repository runtime; module-specific constraints remain authoritative | [Node 24 documentation](https://nodejs.org/docs/latest-v24.x/api/) | [gateway CLI](<../gateway/src/cli.mjs>), [project CLI](<../bin/artex-web3.mjs>) |
| Solidity / solc | **0.8.30** | [versioned Solidity docs](https://docs.soliditylang.org/en/v0.8.30/), [compiler use](https://docs.soliditylang.org/en/v0.8.30/using-the-compiler.html) | [project wrapper](<../modules/web3-project-solidity/runner.mjs>), [single-file wrapper](<../modules/web3-solidity/runner.py>) |
| Slither | **0.11.6** | [source and docs](https://github.com/crytic/slither), [published package version](https://pypi.org/project/slither-analyzer/0.11.6/) | [Slither server](<../modules/web3-solidity/server.js>) |
| Foundry / Forge | **1.10.1** | [versioned release](https://github.com/foundry-rs/foundry/releases/tag/v1.10.1), [Forge testing](https://getfoundry.sh/forge/tests/overview/), [cheatcodes](https://getfoundry.sh/reference/cheatcodes/overview/) | [fixed offline runner](<../modules/web3-foundry/runner.js>), [synthetic fixture bridge](<../modules/web3-fixture-bridge/bridge.js>) |
| Medusa | **1.5.1** | [source](https://github.com/crytic/medusa), [documentation](https://secure-contracts.com/program-analysis/medusa/docs/src/) | [single-file bounded wrapper](<../modules/web3-medusa/server.js>) |
| crytic-compile | External Slither/Medusa dependency; exact installed version must be recorded | [source and docs](https://github.com/crytic/crytic-compile) | [Medusa toolchain wrapper](<../modules/web3-medusa/server.js>) |
| Playwright MCP | **`@playwright/mcp` 0.0.83** | [published version](https://www.npmjs.com/package/@playwright/mcp/v/0.0.83), [source/docs](https://github.com/microsoft/playwright-mcp) | [online launcher](<../modules/web3-browser/launch.mjs>), [allowlist manifest](<../modules/web3-browser/manifest.json>) |
| Playwright / Chromium | Externally provisioned matching runtime; offline worker needs routeWebSocket API introduced in Playwright 1.48 | [Playwright browsers](https://playwright.dev/docs/browsers), [routeWebSocket](https://playwright.dev/docs/api/class-browsercontext#browser-context-route-web-socket), [Chromium sandbox](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/linux/sandboxing.md) | [offline worker](<../modules/web3-browser-offline/worker.cjs>), [offline prerequisites](<../modules/web3-browser-offline/README.md>) |
| bubblewrap | Required native Linux namespace utility; version/host policy must be checked | [source/docs](https://github.com/containers/bubblewrap) | [Foundry isolation](<../modules/web3-foundry/runner.js>), [project isolation](<../modules/web3-project-solidity/runner.mjs>) |
| util-linux | prlimit, taskset, flock as used by each wrapper | [project](https://github.com/util-linux/util-linux), [prlimit docs](https://man7.org/linux/man-pages/man1/prlimit.1.html), [taskset docs](https://man7.org/linux/man-pages/man1/taskset.1.html), [flock docs](https://man7.org/linux/man-pages/man1/flock.1.html) | [Medusa](<../modules/web3-medusa/server.js>), [offline browser supervisor](<../modules/web3-browser-offline/supervisor.mjs>) |

Tool documentation can evolve separately from a pinned program. Record the actual executable version/hash, complete venv/browser dependency set, host/kernel and effective launch arguments in any real integration report. Do not infer signed provenance, installed version or isolation effectiveness from an example path.

## Multichain research versus implementation

The research plan known locally as “158” is not shipped as a completed capability matrix. It does not supply release proof, and its sensitive absolute paths are not copied. [IMPLEMENTATION-STATUS](<IMPLEMENTATION-STATUS.md>) states the implemented/input-fact/heuristic/unsupported review contract. References below describe upstream systems; none is a claim that their entire SDK, runtime, analyzer or protocol is bundled or implemented. They are reference-only links unless the [reference record](<REFERENCES.md>) explicitly reports a fetch.

| Area | Upstream reference | Release connection |
| --- | --- | --- |
| Solana / Anchor | [Core concepts](https://solana.com/docs/core), [RPC](https://solana.com/docs/rpc), [Anchor](https://www.anchor-lang.com/docs) | Supplied account/IDL/transaction/source inspection; optional finite RPC reads |
| TRON | [Developer docs](https://developers.tron.network/docs), [permissions](https://developers.tron.network/docs/multi-signature), [java-tron](https://github.com/tronprotocol/java-tron) | Supplied address/permission/transaction/source inspection; no Java node runtime bundled |
| Cosmos / CosmWasm | [Cosmos SDK](https://docs.cosmos.network/), [CosmWasm](https://cosmwasm.cosmos.network/) | Supplied profile/contract/Wasm/source inspection; no Go/Rust compilation |
| IBC / CometBFT | [IBC specifications](https://github.com/cosmos/ibc), [CometBFT](https://docs.cometbft.com/) | Supplied observations and finite provider reads; no light-client or consensus verification |
| WebAssembly | [Core specification](https://webassembly.github.io/spec/core/) | Bounded static section parser; not a complete validator, runtime or decompiler |

## Licenses and exclusions

The repository's included work is distributed under [GNU AGPL v3](<../LICENSE>); retain [NOTICE](<../NOTICE>) and relevant attribution. This is not legal advice or a claim that third-party tools have the same license. External components retain their own licenses; no license reference here authorizes bundling their binaries or bypassing obligations for a modified network-facing host.

Not included: ARTEX/Norma runtime code or binaries, solc/Forge/Medusa executables, Slither/crytic-compile Python environments, Playwright packages/Chromium binaries, toolchain locks or caches, model/provider credentials, production registries, original databases/conversations/tasks, captured evidence and experimental evidence-store/browser-capture services. The selected wrapper source and package metadata are not third-party executable distributions.

## How to verify a release responsibly

Review the actual tracked file list, source manifest and packaging diff, then run the repository's local static/mock checks. Any hosted CI result must be read from the actual run; merely supplying a workflow is not evidence that CI executed. Real Linux/browser/network or target-business validation requires separate explicit authorization and a distinct evidence record. See [contribution checks](<../CONTRIBUTING.md>) and [test claim levels](<CAPABILITIES.md>).
