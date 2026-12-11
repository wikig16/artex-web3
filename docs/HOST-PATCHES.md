# Host fixes and addon ownership / 宿主修复与附属包边界

The v0.2.0 capability addon does not ship or replace an ARTEX executable, rewrite its model profile, patch its database or automatically apply earlier session/cache fixes. The default integration uses existing MCP and Skill management endpoints, binding seven advisory methods and one lazy gateway to Worker/Pentest while preserving model inheritance.

本仓库不替换 ARTEX 可执行文件，不改模型配置、数据库或原角色提示词，也不自动应用此前的宿主修复。默认接入依赖现有 MCP 与 Skill 管理接口，向 Worker/Pentest 增量绑定七项方法和一个 gateway；模型继续继承宿主策略。

| Concern / 项目 | Ownership / 应归属 | Integration implication / 接入边界 |
|---|---|---|
| Conversation panel model selection at task creation | ARTEX host / 宿主 | An external entry prompt cannot fix server-side model precedence. Use a host version with the expected inheritance or configure it explicitly as operator policy. Never pin a model in this pack. |
| Upload-reference handoff | ARTEX host / 宿主 | Skills must not promise automatic copy/extraction. Grant input access through the host; this pack does not read arbitrary caller uploads. |
| Resume unsigned reasoning / cache usage counters | ARTEX + Norma provider adapters | Generic compatibility fixes, not a Web3 feature. No fixed aggregate cache-hit guarantee. |
| Settlement tool restrictions | Host harness / 宿主工具执行层 | Keeping schemas stable must not remove runtime execution restrictions. The pack neither implements nor bypasses host settlement. |
| Task scope across shell/browser/custom tools | Host enforcement plus OS/network isolation | The MCP allowlist covers only calls routed through this gateway. Skills and metadata are not a host-wide security boundary. |
| Transaction signing/broadcast | Separate reviewed signer and explicit action approval | Not implemented by this pack. Do not equate a read-only RPC wrapper with authority over other tools. |

## Compatibility baseline / 兼容基线

- ARTEX source reference: https://github.com/BaaRai/ARTEX/tree/6479ed70f339057118e32b93df238850eed658b7
- Effective Norma dependency in that deployment: https://github.com/BaaRai/Norma/tree/v0.4.13
- The inspected deployment used local host compatibility patches. That is not an official upstream release or proof of all future host versions.
- This repository's management integration must be validated against the actual API contract, including masked MCP environment values and ongoing-run lifecycle. See [ARTEX installation](INSTALL-ARTEX.md) and [host compatibility](HOST-COMPATIBILITY.md).

The generated gateway uses public `--registry <absolute-path>` args with explicit `env: {}` so compatible management APIs can verify exact reuse and owned deletion. This is an addon installer change, not a host env-mask patch. Legacy nonempty/masked env remains a manual migration conflict. Upgrade is receipt-owned only, rejects current-state drift and preserves reused/foreign resources and models.

Source bundle installation is same-host placement: configure, doctor and reviewed plan/apply run where ARTEX resolves those Node/script/registry paths. Packaging does not upload files to an arbitrary API host or install Python/Go/Java/tool/browser binaries. See the [implementation ledger](<IMPLEMENTATION-STATUS.md>) for the exact release claims; mock tests do not establish a real host deployment.

## Required mode caveat / required 模式注意

The inspected host can deliberately refuse local stdio MCP when its required sandbox policy says that the panel must not launch local agent processes. This pack must not bypass that decision. Use an operator-approved execution placement/transport compatible with the host, or leave the module unavailable. Do not silently switch to a local unsandboxed path or start Docker/WSL.

This repository does not implement a native Go plugin loader, hot revocation across all tools, or a host-wide chain-id/contract-address policy hook. Those remain explicit integration work rather than claims of this release.
