# ARTEX Web3

[English](<README.en.md>) · [能力与限制](<docs/CAPABILITIES.md>) · [架构](<docs/ARCHITECTURE.md>) · [ARTEX 接入](<docs/INSTALL-ARTEX.md>)

**状态：现有 Web3 扩展的源码抽取预览（extraction preview），不是 ARTEX 官方发行、宿主原生插件或已通过真实协议审计的产品。** 本仓库将按需 MCP 网关、已存在的后端包装器和三项方法技能整理为可阅读、可配置的独立源码。它不复制 ARTEX、Norma、模型账号、数据库、历史任务或用户证据，也不捆绑第三方可执行文件。

## 能做什么

面向明确授权的 Web3 / DeFi 分析：从 HTTPS URL 或已提供的材料发现候选，分别整理页面/API/链/合约证据，按需进行只读 EVM 查询、受限 Solidity 分析、离线测试与显式参数的经济情景计算。工具输出不是安全结论。

- **20 个逻辑后端模块，64 个后端工具**：15 个单工具模块 + 4 个 RPC 实例 × 每实例 6 个工具 + 1 个在线浏览器模块的 25 个工具。RPC 实例共享一份实现，不能按源码目录数计算。
- **模型侧只有 3 个网关入口**：`catalog` → `describe` → `execute`。不是每轮向模型注入 64 个 schema，也不是绑定 20 个 eager MCP 服务。
- **3 项方法技能**：[URL 工作流](<skills/web3-url-workflow/SKILL.md>)、[证据审计](<skills/web3-evidence-audit/SKILL.md>)、[经济评估](<skills/web3-economic-review/SKILL.md>)，均声明 `mcps: web3_lazy`。
- 默认 ARTEX 接入范围只有 **Worker / Pentest**：增量绑定 3 项技能和 `web3_lazy`；Auto、Main、Planner、Reporter 及独立入口不绑定 Web3 技能或 MCP。保留原有配置，不固定模型，不替换原角色提示词，不覆盖通用 PATH。

**64 是配置目录的预期上限，不是每台主机已经可用或已经验证的工具数量。** 外置浏览器版本、已配置模块、实际 `tools/list` 和 registry 许可决定可调用交集。完整清单与实现入口见[模块文档](<docs/MODULES.md>)和[能力矩阵](<docs/CAPABILITIES.md>)。

## 仓库结构

```text
bin/ + lib/          配置、目录与 stat-only 诊断 CLI
gateway/             按需 stdio MCP 网关及协议测试
modules/             实际后端实现与工具契约
skills/              URL、证据、经济评估方法
integrations/artex/  计划优先的 ARTEX 管理 API 安装器
config/ + schemas/   默认/可选配置、工具清单与格式定义
presets/ + prompts/  可选专用入口的人工参考
docs/ + toolchains/  架构、能力、安装、安全和外部依赖说明
provenance/          来源版本标签及源文件摘要
test/ + scripts/     离线回归、配置验证与端到端 MCP 演练
```

## 快速开始：先离线阅读和生成配置

需要原生 Node.js 24.x 或 26.x（推荐 24 LTS；本地验证使用 Node 24）。核心代码只用内建模块，不需要运行 `npm install`；可直接解压/克隆仓库、进入仓库根目录执行下列命令。仅阅读、生成配置和本地 mock 测试不需要 Linux 工具链或浏览器。不要为此启动 Docker、WSL、虚拟机或新 ARTEX 服务。

1. 阅读[安全边界](<docs/SECURITY.md>)和[主机兼容性](<docs/HOST-COMPATIBILITY.md>)。配置可信的绝对 Node/脚本路径，registry 中不要放模型、数据库或钱包凭据。
2. 使用[本地 CLI](<bin/artex-web3.mjs>)查看目录或生成配置；`catalog` 是本地清单，不是对真实后端执行 MCP 发现。

```sh
node bin/artex-web3.mjs catalog
node bin/artex-web3.mjs configure --config config/offline.example.json --out /absolute/private-output
node bin/artex-web3.mjs doctor --registry /absolute/private-output/registry.json
```

[最小配置](<config/offline.example.json>)为 `{"version":1}`，只启用 9 个离线模块；[可选配置示例](<config/optional.example.json>)不会替操作员启用网络或原生执行。`configure` 只生成私有输出目录下的 registry 和 artifacts，不下载依赖、不启动后端；`doctor` 只进行平台/依赖文件 stat 检查，不 spawn 或联网，也不输出 env 值。配置字段以[配置 schema](<schemas/config.schema.json>)及[CLI 实现](<bin/artex-web3.mjs>)为准。输出目录必须尚不存在，父目录必须已存在；即使现有目录为空也拒绝，`--force` 不受支持。示例绝对路径都是操作员占位符；Windows 请使用本机的盘符绝对路径。

3. 在支持 stdio MCP 的宿主中，仅注册一个名为 `web3_lazy` 的服务。下列是配置形状，替换占位符后才可使用：

```json
{
  "command": "<absolute-node-executable>",
  "args": ["--max-old-space-size=256", "<absolute-repo>/gateway/src/cli.mjs"],
  "env": {
    "WEB3_REGISTRY_FILE": "<absolute-private-registry.json>"
  }
}
```

不要把 20 个后端逐一注册到普通入口。网关自身不连接网络，但操作员选择的后端可能联网或执行代码。registry 是可信管理员的可执行配置，不是可以交给目标网页或模型随意改写的数据。详见[网关契约](<gateway/README.md>)与[registry 校验](<gateway/src/registry.mjs>)。

## ARTEX 管理 API 接入

接入脚本为[安装器](<integrations/artex/install.mjs>)，详细预览、确认、备份和卸载边界见[安装说明](<docs/INSTALL-ARTEX.md>)。**先把本仓库放到原生 ARTEX 执行宿主，在该宿主上运行 configure、doctor、plan/apply；Node、仓库和 registry 的绝对路径必须对 ARTEX 进程有相同含义且可访问。** 不能在 Windows 生成路径后直接给远程 Linux ARTEX 注册；远程 HTTPS 管理 API 不会上传仓库、Node 或工具链，本仓库也不自动 scp。先核实 API 与权限，再对显式端点生成计划；本仓库发布过程不应调用生产端点。

```sh
node integrations/artex/install.mjs plan --api https://artex.example.invalid --state /absolute/private/state.json --registry /absolute/private/registry.json --node /absolute/node --plan /absolute/private/plan.json
# 人工审阅 plan 并将 FINGERPRINT_FROM_REVIEWED_PLAN 替换为真实指纹后：
node integrations/artex/install.mjs apply --api https://artex.example.invalid --state /absolute/private/state.json --registry /absolute/private/registry.json --node /absolute/node --plan /absolute/private/plan.json --confirm "FINGERPRINT_FROM_REVIEWED_PLAN"
```

- 默认行为是 `plan`；`apply` 和实际 `uninstall` 需要 `--confirm <fingerprint>`。不带确认的卸载只预览。使用计划中真实的 fingerprint，不要编造。
- token 仅来自 `ARTEX_MGMT_TOKEN` 或 `--token-stdin`；不要放到命令行、README、registry 或版本控制。
- 明文 HTTP 仅回环默认允许；远程 HTTP 需要显式 `--allow-insecure-http`。不绕过 TLS 验证。
- 安装计划只涉及 `web3_lazy`、本仓库技能及 Worker/Pentest 的增量绑定。模型、模型供应商、默认模型、角色提示词、原有绑定、PATH 和服务设置不属于变更范围。冲突或 API 不兼容时停止并检查，不覆盖。
- **管理 API 的 env 掩码限制**：GET 会掩盖 MCP 的所有 env 值，包括 `WEB3_REGISTRY_FILE`。安装器无法验证已有 `web3_lazy` 是否等价，因此报 conflict 而不复用/覆盖。卸载会保留无法核验的 gateway 本体及其 MCP bindings 并要求人工复核；只自动处理 receipt/hash 可验证的安全新增项，不承诺一键清空。旧 live 配置需要人工审阅的迁移。

任务入口依然由 ARTEX 负责：普通文件管理使用宿主原工具；持续分析由入口真实派发任务，Worker/Pentest 再按需使用 Web3。面板模型继承属于宿主能力，扩展不选择 provider、不写模型 ID，也不保证未修补的上游版本具有相同传播行为。

## 可选专用任务入口（仅供人工参考）

[Web3 入口 preset](<presets/web3-master.json>)与[入口提示词](<prompts/web3-master.md>)是可选的人工创建/导入参考，**不是管理 API payload，默认安装器不创建或修改 `web3_master`**。如操作员确需专用入口，应在 ARTEX 同名冲突检查后自行创建，保留原任务派发/规划职责、空 Web3 MCP/技能绑定及继承模型策略，不复制 Worker 绑定或固定 provider/model。面板模型与附件传播仍依赖兼容宿主，提示词不能修复服务端实现。

## 按需调用方式

1. `catalog {}` 读取 registry 中模块和工具的缓存名称/描述，不启动后端。
2. `describe {"module":"<catalog 返回的模块名>"}` 才启动选定后端并取得实际 schema。发现与初始化共用 12 秒预算。
3. `execute {"tool_name":"<describe 返回的完整工具名>","arguments":{...}}` 使用真实 schema。只发送获 registry 许可且实际发现的工具；网关剥离前缀后向后端发送 raw 名称。

执行期限固定为普通模块 60 秒、名称含 `browser` 的模块 90 秒。超时/退出/协议错误会关闭当前后端；**不会自动重放调用**。下次显式调用才重新发现。浏览器会话在同一 child 中复用，结束后关闭不再使用的页面和上下文。[实现](<gateway/src/gateway.mjs>)、[生命周期](<gateway/src/backend.mjs>)与[本地回归](<gateway/test/gateway.test.mjs>)可直接核对。

## 不应宣称的能力

- 不是全链或全协议覆盖：预置只读实例只有 Ethereum、BSC、Base、Arbitrum，链身份仍需实际查询核实。
- 状态夹具 → 测试生成 → Foundry 是**调用者提供的部分合成状态**，不是验证过区块哈希/状态根的历史 fork。
- 收益/健康率工具是显式参数运算，不提供真实价格、市场深度、完整清算路径或完整 MEV/经济攻击模拟。
- 证据/流程图工具整理输入，不证明输入真实，也不自动采集、跨层推断或持久化。实验性 evidence-store 不在这 20 模块中。
- 单元测试和 mock 协议测试不等于宿主硬隔离、真实浏览器出口受限、模型自主执行端到端审计或“合约安全”。
- 技能是可读方法指导，**不是 hard policy**；网关也不能约束 ARTEX 或其他宿主的 Bash、文件工具、其他 MCP、网络或操作员行为。

## 本地验证（不做真实网络/业务）

```sh
node scripts/check-repository.mjs
node scripts/test.mjs
node scripts/smoke-offline.mjs
```

[静态检查](<scripts/check-repository.mjs>)、[统一 mock/单元测试入口](<scripts/test.mjs>)和[离线 MCP 演练](<scripts/smoke-offline.mjs>)分别验证仓库结构、模拟/协议逻辑和默认离线调用链。演练使用 configure 生成的真实默认 registry，逐一 describe 9 个离线模块的实际 schema，并以合成输入调用文本提取；不启动真实 RPC、在线浏览器、Linux 工具链或用户审计。统一测试入口清理相关 Web3/Foundry/RPC/ARTEX token 环境以避免误接现有配置。原生 Windows/Linux 的 CI 工作流存在不等于本轮已经执行 hosted CI；实际结果以真实运行记录为准。详细要求见[贡献说明](<CONTRIBUTING.md>)。

## 文档导航

| 文档 | 内容 |
| --- | --- |
| [架构](<docs/ARCHITECTURE.md>) | 宿主、网关、后端和证据的职责及信任边界 |
| [能力](<docs/CAPABILITIES.md>) | 20/64 口径、支持范围与未完成事项 |
| [模块](<docs/MODULES.md>) | 实现入口、参数与外部运行依赖 |
| [ARTEX 安装](<docs/INSTALL-ARTEX.md>) | plan/apply/uninstall 契约 |
| [主机兼容性](<docs/HOST-COMPATIBILITY.md>) | Windows/原生 Linux 与非原生宿主接入 |
| [安全](<docs/SECURITY.md>) | 管理员配置、凭据、隔离与报告要求 |
| [来源](<docs/PROVENANCE.md>) | ARTEX/Norma 基线、协议与工具文档 |
| [外部依赖](<docs/DEPENDENCIES.md>) | 显式工具链准备、版本与原生运行前提 |
| [参考核验](<docs/REFERENCES.md>) | 官方引用、核验结果及未核验边界 |
| [本轮验证](<docs/VALIDATION.md>) | 实际测试环境、结果和未执行项目 |
| [贡献](<CONTRIBUTING.md>) | 离线开发、测试与变更规则 |

## 许可证与来源

本仓库采用 [GNU AGPL v3](<LICENSE>)。这是独立整理的扩展源码，不暗示上游背书。宿主参考固定为 [ARTEX `6479ed70f339057118e32b93df238850eed658b7`](https://github.com/BaaRai/ARTEX/tree/6479ed70f339057118e32b93df238850eed658b7) 与 [Norma `v0.4.13`](https://github.com/BaaRai/Norma/tree/v0.4.13)；网关使用 [MCP `2024-11-05`](https://modelcontextprotocol.io/specification/2024-11-05)。第三方工具由操作员从各自来源独立安装并遵守各自许可，详见[来源说明](<docs/PROVENANCE.md>)。本仓库不捆绑 Foundry、solc、Slither、Medusa、Playwright/Chromium 或 ARTEX 二进制。
