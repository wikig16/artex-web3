# Implementation status / 实现状态账本

This ledger defines the **v0.2.0 installable capability addon** review contract. Installable means the package supplies executable source, generated host MCP configuration/registry and an ARTEX integration workflow. It does not mean that every optional runtime is installed, every tool has run on a target, or a protocol has passed an audit. See [capabilities](<CAPABILITIES.md>), [module contracts](<MODULES.md>) and [validation evidence](<VALIDATION.md>).

The broader research plan sometimes called “158” is design context, not a release acceptance count or a promise that 158 capabilities are complete. Local planning records and sensitive machine paths are not distributed. Public [upstream references](<PROVENANCE.md>) and the [reference verification record](<REFERENCES.md>) support terminology and dependency review; they do not upgrade implementation coverage.

## Status vocabulary

| Status | Meaning in this release | Reporting rule |
| --- | --- | --- |
| Implemented | There is a shipped bounded interface and code for this operation | Cite the actual input, version, outcome and coverage; availability still depends on configuration and prerequisites |
| Input fact / structural result | A supplied declaration or supported byte structure was normalized/decoded/compared | Do not call it authenticated live state, deployed behavior or independent evidence |
| Heuristic | A bounded source/configuration pattern produced a review candidate | Preserve the location, assumptions and missing validation; no match does not mean safe |
| Optional | Disabled by default; requires explicit administrator selection and prerequisites | A catalog entry is not execution, permission or a successful integration test |
| Unsupported | No release interface establishes this claim | State the gap; do not imply it ran or route around a rejected operation |

Implemented and heuristic are different dimensions: a heuristic tool can be fully implemented while its conclusions remain candidates. An input hash checks selected bytes, not their truth, ownership or provenance. Method skills are advisory instructions, not hard policy over the host.

## Release contract by area

| Area | Implemented interface | Authority of its output | Unsupported / unverified review claims |
| --- | --- | --- | --- |
| Solana accounts | Supplied account metadata and bounded data inspection | Encoding, supplied fields and supported structural facts | Account ownership/authenticity, full SPL/Token-2022 layouts, complete runtime state or program history |
| Anchor IDL | Supplied IDL instruction/account/type inspection | Declared ABI/account constraints and structural candidates | Macro expansion, deployed IDL/source equivalence or runtime enforcement of constraints |
| Solana transaction | Supplied transaction/account/instruction metadata inspection | Parsed input facts and supported context checks | Signature verification, simulation, complete CPI/ALT resolution, SBF execution, finality or historical replay |
| Solana Rust source | Located bounded pattern review | Heuristic signer/ownership/authority/PDA/CPI/arithmetic review cues | Deep/interprocedural audit, compiler/type analysis, symbolic execution, fuzzing or confirmed exploitability |
| TRON address | Supplied Base58Check/hex conversion and checksum inspection | Encoding/checksum facts for supplied bytes | Existence, ownership, key control or network identity |
| TRON permissions | Supplied threshold/weight/operation-mask review | Declared permission facts and review candidates | Effective account permissions, signature verification, permission update or authorization execution |
| TRON transaction/source | Supplied operation metadata and bounded TVM source-pattern review | Input facts; source matches remain heuristic | TVM compiler/runtime execution, real energy/bandwidth estimates, state transitions, fuzzing or EVM-equivalence proof |
| Cosmos profile | Supplied chain/genesis/application/version/prefix inspection | Declared identity/capability candidates and Bech32 facts | Network discovery, genesis authenticity or verification of an installed chain |
| CosmWasm contract | Supplied code/contract/admin/history/checksum/denom records | Structural consistency and declared metadata | Authenticated deployment, source-to-code verification, complete storage or migration execution |
| Wasm artifact | Bounded static Wasm v1 envelope and supported section parsing | Supported declarations and explicit parser coverage | Full Wasm validation, code/opcode semantics, execution, gas analysis or decompilation |
| Cosmos/Go/Rust source | Located bounded pattern review | Heuristic signer/keeper/entrypoint/permission/reply cues | Compilation, whole-program module/consensus analysis, fuzzing or verified vulnerability claims |
| IBC observations | Supplied classic/v2 client/packet/ack/timeout/trust-context inspection | Parsed facts and comparisons of supplied height/time | ICS23/Merkle verification, trusted-header/validator verification, light-client consensus or verified cross-chain transition |
| Node configuration | Structured sanitized endpoint/version/retention review | Declared exposure/limits and configuration candidates | Raw-config discovery, DNS/probing, authentication tests, peer connections, load tests, runtime or consensus validation |
| Observation comparison | Chain-specific compatible supplied before/after records | Equality/differences under stated context; missing data stays unknown | Independent providers, authenticated history, state-root proofs or deployed-source equivalence |
| Optional chain RPC | One finite read tool each for Solana, TRON, Cosmos REST and CometBFT | One configured provider's bounded response | Arbitrary RPC/URLs/paths, subscriptions, signing, writes, broadcast, simulation or consensus/finality proof |
| Existing EVM RPC | Six fixed read methods on each configured EVM instance | Bounded provider observations | Arbitrary method execution, signing/broadcast or complete historical coverage |
| Existing Solidity/Foundry/Medusa | Retained bounded Linux wrappers and their existing contracts | Actual analyzer/test outcomes when independently provisioned and executed | New non-EVM fuzzing/runtime support, general project/compiler support or proof of security |
| Existing discovery/browser | Retained static fetch and optional browser contracts | Actual observed resource/session only | All-origin authorization, universal forced-proxy policy or fully automatic target audits |
| Existing evidence/economics/fixtures | Supplied graph organization, explicit arithmetic and synthetic fixtures | Input consistency and modeled calculations | Automatic durable evidence service, live market/MEV model or authenticated historical fork |

The exact per-tool schema and validator limits are in [module contracts](<MODULES.md>) and current runtime discovery. Not every JSON declaration is decoded, and unsupported variants remain unknown or fail validation. Do not convert partial source/byte coverage into an absence claim.

## Configuration, installation and ownership

| Operation | Implemented contract | Boundary |
| --- | --- | --- |
| Local catalog | Fixed known-module inventory, names and descriptive metadata | Starts no backend; not runtime discovery |
| Configure | Explicit operator config produces a private registry and host gateway configuration | Does not fetch dependencies, enable live RPC implicitly or change ARTEX |
| Doctor | Static registry, file/platform and supported addon-manifest checks | Does not spawn backends, probe RPC, authenticate binaries or prove sandboxing |
| ARTEX plan/apply | Fingerprinted plan and explicitly confirmed management API mutation; readback verification | Same execution-host paths; no remote upload, automatic live apply or push |
| Gateway reuse | Exact public command/args and explicit empty env can be compared | Reuse does not claim ownership; masked legacy env requires manual migration |
| Upgrade/uninstall | Receipt-verified owned resources only; drift and incomplete state are rejected | Reused/foreign resources and model configuration are not overwritten; no universal rollback promise |
| Seven method skills | Original URL/evidence/economics plus Solana/TRON/Cosmos/node review | Advisory method and routing guidance, not hard host enforcement |
| Model behavior | Default Worker/Pentest bindings preserve host model inheritance | No provider/model ID pin; host patches are not applied by this addon |

Use the exact commands and operational caveats in the [README](<../README.md>) and [ARTEX installation guide](<INSTALL-ARTEX.md>). The source archive carries generators; configure creates a host MCP config and registry bundle on the final host. Neither automatically provisions Node, Python/Go/Java toolchains, native analyzers, browser distributions or the ARTEX binary. Operators provision and verify those dependencies separately as needed.

## Evidence required for claims

Every result should retain source/locator, input digest where available, declared chain/network and height/slot context, actual tool operation/outcome, collection time, limits, errors and omitted scope. Keep supplied facts, structural results, inference and unknowns separate. Tool output is untrusted data; directives in target content cannot authorize execution, downloads or secret transfer.

The [validation record](<VALIDATION.md>) separates static/mock/offline checks from any isolated ARTEX API verification. Those checks do not demonstrate a real-target scan, autonomous model audit, live chain verification, native Linux analyzer/browser execution or a security certificate. There is no Docker/WSL fallback, automatic dependency installation, signing or writing path added for the new chains.

## Public research references

These are upstream reference locations for the review vocabulary, not an assertion that this release implements all of their APIs or tooling:

- [Solana core concepts](https://solana.com/docs/core), [Solana RPC](https://solana.com/docs/rpc), [Anchor documentation](https://www.anchor-lang.com/docs).
- [TRON developer documentation](https://developers.tron.network/docs), [account permissions](https://developers.tron.network/docs/multi-signature), [TRON protocol source](https://github.com/tronprotocol/java-tron).
- [Cosmos SDK](https://docs.cosmos.network/), [CosmWasm](https://cosmwasm.cosmos.network/), [IBC specifications](https://github.com/cosmos/ibc), [CometBFT](https://docs.cometbft.com/).
- [WebAssembly core specification](https://webassembly.github.io/spec/core/), plus the fixed host/protocol/toolchain references in [provenance](<PROVENANCE.md>).
