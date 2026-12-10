---
name: web3-economic-review
description: Parameterized DeFi asset, debt, oracle, liquidity and cost analysis with reproducible assumptions and no claims of full MEV simulation
mcps: web3_lazy
---

# DeFi economic scenario review

Use for an explicitly authorized protocol mechanism, supplied position or economic hypothesis. The objective is to test a stated model, not predict profit, give investment advice or prove protocol safety. This is advisory methodology, not hard policy; it cannot constrain host Bash, other MCP tools, wallets, networks or operator behavior.

## Access tools on demand

Use `web3_lazy` in order: `catalog {}` → `describe {"module":"<exact catalog module>"}` → `execute {"tool_name":"<exact describe name>","arguments":{...}}`. Follow the real schema. Do not add endpoint, command, path, arbitrary flags or model-selection fields. The registry and toolchain are administrator-controlled. Gateway discovery is bounded to 12 seconds; calls to 60 seconds or 90 seconds for browser-named modules. Failures are not automatically replayed, and timeouts do not prove no external effect occurred.

## 1. State the mechanism and assumptions

Map assets, liabilities, shares, pool reserves, collateral, oracle inputs and update rules, fee accounting, API quotes, administrators and liquidation permissions. Separate implementation defects, economic design exposure, centralization assumptions and external dependency failures.

Record exact units, decimals, valuation currency, timestamp/block/source, fixed vs varying parameters, ordering, caller roles, credit/flash-liquidity constraints and uncertain variables. Unknown fees or prices are unknown, not zero. Supplied values and official documentation claims require their own evidence; neither is automatically live chain truth.

Prioritize questions about oracle freshness/manipulability, thin liquidity/slippage, borrow/repay/liquidate ordering, share inflation, rounding, fee-on-transfer/rebasing behavior, governance/upgrades, API-vs-chain accounting and failed/delayed settlement. Listing a risk is not evidence that it exists in the target.

## 2. Understand the two arithmetic backends

- The scenario calculator uses explicit start/end asset values and five external fee categories in a common quote unit. Its required declaration that fees are excluded from those values is caller supplied. Do not double count fees already reflected in balances, invent additional cash-flow support or treat an omitted cost as free. Its stress multipliers are multiplicative factors, not percentage changes.
- The lending-risk calculator evaluates supplied static collateral/debt positions and discrete price sets. Quantities and prices are decimal strings; liquidation thresholds are ratios. Positions/debt remain fixed along the supplied steps. In its model, zero debt gives a null health factor and no liquidation; a boundary equation alone is not a live liquidation rule. Use the exact result/status, not a rounded display value for comparisons.

Neither backend supplies live prices, pool liquidity, interest, market depth, liquidation incentives, execution constraints, oracle timing, actual flash liquidity or transaction ordering. Neither implements a complete AMM/MEV/market simulator. A mathematically positive number is not a realizable exploit or guaranteed profit; a nonpositive result is not proof of safety.

## 3. Make scenarios falsifiable

Define a baseline, an adversarial change, a range/sensitivity sweep and a negative control. State expected state transitions and a measurable invariant. Where appropriate, write a reproducible offline Foundry test with explicit pre/post asset balances, debt, share supply, oracle values and permissions. Record actual tested properties and traces, not just process success.

A useful net-result statement is: asset value change minus non-overlapping external costs that are not already included in the values. Report borrow/protocol/trading/bridge/gas/funding costs and other cash flows separately when the available calculator cannot represent them. Do not silently force unsupported economics into the tool.

Use the authorized native Linux isolation for Solidity execution. Foundry supports supplied offline sources/tests and fixed compiler/tooling, not an arbitrary dependency downloader or online fork. Medusa supports short single-file property fuzzing; its test target is not a hard call/transaction quota or exhaustive exploration guarantee. No property exercised, timeout, truncation or missing dependencies is inconclusive.

`state_fixture` → `fixture_bridge` → Foundry injects **partial synthetic state**. It does not verify block hash/state root, reconstruct historical ordering, include all counterparties or reproduce CEX, oracle, bridge or API state. Keep omitted state and synthetic assumptions explicit; do not call the result a historical fork or full-chain reproduction.

## 4. Correlate without overstating

Use [evidence methodology](<../web3-evidence-audit/SKILL.md>) to link the economic premise, source/code identity, chain/block context, observed test and derived consequence. Flow/evidence tools accept supplied records and links only; they do not independently authenticate assumptions or persist evidence.

For each conclusion include demonstrated impact, affected units, privileges required, uncertainty range, fee accounting, omitted variables, feasible ordering and constraints. Severity must not exceed the proven mechanism and measured consequence. Distinguish model sensitivity from a confirmed exploit, and record conflicts between API quotes, documentation, source and chain observations without silently resolving them.

Default to local/synthetic testing. Real wallet signing, transaction broadcast, production load tests and account-changing actions require explicit per-action authorization under the host's actual controls; a target URL or a profitable model is not authorization. Do not download arbitrary code or change host models/providers/PATH to make a test pass. Close task-created browser tabs/contexts when no longer needed. See [capabilities](<../../docs/CAPABILITIES.md>) and [security boundaries](<../../docs/SECURITY.md>).
