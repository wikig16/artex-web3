# References and verification scope / 引用与核验范围

核验日期：**2026-12-11，Asia/Shanghai**。本页区分三个层次：①本仓库实际代码/本地部署来源；②只读获取成功的官方公开文档；③未成功获取的链接或仅供管理员后续使用的 release 校验入口。日期是本次文档核验日期，不是二进制、完整 release 或全部能力测试通过的日期。

**引用不等于实现。** 上游支持某工具、参数、编译框架或浏览器能力，不代表本仓库全部暴露、实现、集成验证或允许调用。这里没有运行安装、下载二进制、原生 Linux 工具链、浏览器或在线业务测试，也没有使用 Docker/WSL、API secret 或远程模型。

## Local implementation and provenance / 本地实现与来源

| 证据 | 可支持的结论 | 不能据此声称 |
|---|---|---|
| [源快照清单](<../provenance/source-manifest.json>) | 记录 configured deployment 的 component、source_release、文件 SHA-256 和 bytes；适合复核导入来源 | 不是上游官方 release 认证；release label 不是工具链版本的实际检测结果；不含第三方二进制、registry、密钥或用户文件 |
| [模块工具契约](<../modules/tool-contracts.json>)与[配置工具清单](<../config/tool-manifest.json>) | 本地 tools/list 及固定工具名；online allowlist 的来源单独标识为 deployed 0.0.83 | 描述符不等于真实 tools/call 执行成功；online schema 不应由文档虚构 |
| [固定模块定义](<../lib/module-definitions.mjs>)、[配置验证](<../lib/config.mjs>) | 默认十三个纯 Node 离线模块、可选模块、精确路径和允许的配置字段 | Metadata 不是宿主全局 scope、所有工具的网络拦截或强策略执行层 |
| [单文件 Slither](<../modules/web3-solidity/server.js>)、[固定 Python runner](<../modules/web3-solidity/runner.py>) | 固定 Slither/solc 路径、/opt/toolchains 映射、仅单文件 | 不等于 Slither 上游所有框架和 import 能力都可用 |
| [项目 Slither](<../modules/web3-project-solidity/runner.mjs>) | 固定 bin/python -I -m slither，工具链在 sandbox 中保持原始路径 | 不能把它描述成重定位到 /tools 导致 venv 失效；也不证明外部未挂载依赖可用 |
| [Foundry runner](<../modules/web3-foundry/runner.js>) | 固定 forge test --offline --use /tools/solc，无 FFI/自动依赖安装 | 不提供任意 Forge 子命令、交易签名、广播或通用 fork 环境 |
| [Medusa runner](<../modules/web3-medusa/server.js>) | 固定四工具链树、短时 property_/assertion fuzzing、/tools/slither 重映射 | 不保证任意 venv 可搬迁、固定随机 seed、完整属性覆盖，testLimit 也不是硬调用次数限制 |
| [离线浏览器 server](<../modules/web3-browser-offline/server.mjs>)与[worker](<../modules/web3-browser-offline/worker.cjs>) | 独立 root、0600 所有权受检锁、固定 Chromium sandbox 与网络 namespace；输入 HTML 而非 URL | HTML 脚本仍执行；不是无脚本的净化器、完整可访问树或恶意代码绝对安全保证 |
| [EIP-1967 decoder](<../modules/web3-proxy/src/decoder.js>) | 读取调用者显式提供的三个 storage 值，返回候选地址/unknown/empty | 不读取链，不调用 beacon implementation()，不验证实现身份或合约行为 |

## v0.2 implementation reference scope / 新版实现参考范围

- 新增 [Solana](<../modules/web3-solana/README.md>)、[TRON](<../modules/web3-tron/README.md>)、[Cosmos](<../modules/web3-cosmos/README.md>)、[node review](<../modules/web3-node-review/README.md>) 与 [bounded chain RPC](<../modules/web3-chain-rpc/README.md>) 的支持与未知项以实际源码、schema、测试为准。并非以下旧部署快照的一部分。
- Solana loader v3 解析固定参照 [Solana v1.18.26 loader source](<https://github.com/solana-labs/solana/blob/v1.18.26/sdk/program/src/bpf_loader_upgradeable.rs>)；loader-v4 不推断布局，PDA/曲线及部署关联不验证。
- TRON 源引用见 [references.mjs](<../modules/web3-tron/references.mjs>)；这些入口并非已固定目标节点的运行语义或已执行验证。
- 新 RPC 映射是有限的公开 HTTPS 操作；提供商返回不认证链身份。Cosmos/Comet 版本、TRON walletsolidity 路由等不兼容时不自动切换或回退到变更状态接口。
- [实现状态](<IMPLEMENTATION-STATUS.md>) 区分结构事实、启发式、可选能力与未实现范围；[验证记录](<VALIDATION.md>)记录本版真实测试，而不重复使用旧版 Linux 验证作为新能力证明。

## Official public documentation fetched / 成功获取的官方公开文档

下表均使用只读 web_fetch 获取，收到 HTTP 200；只提取与依赖/协议有关的有限证据。当前文档可能晚于本仓库部署代码。使用版本 tag 的 URL 更具体，但 tag URL 本身仍不是内容不可变或 release 供应链签名的证明。

| 来源与版本 | 本次核到的事实 | 映射到本仓库的限制 |
|---|---|---|
| [MCP 2025-06-18 transports 官方源文档](<https://raw.githubusercontent.com/modelcontextprotocol/modelcontextprotocol/main/docs/specification/2025-06-18/basic/transports.mdx>) | stdio 以 UTF-8 JSON-RPC、换行分隔；stdout 只能输出有效 MCP 消息，stderr 可作日志 | 仅协议参考，不代表这些服务实现了协议全部 methods/features，也不等于 HTTP/SSE transport 全部可用 |
| [Slither 0.11.6 README](<https://raw.githubusercontent.com/crytic/slither/0.11.6/README.md>) | Python 3.10+；依赖 solc 或受支持编译框架；提供 pip 安装方式 | 本仓库要求固定 0.11.6、专用 venv，不采用其不固定版本或 shell pipe 安装示例，不暴露所有 detector/printer/框架入口 |
| [solc 0.8.30 安装文档](<https://docs.soliditylang.org/en/v0.8.30/installing-solidity.html#static-binaries>) | 原生静态编译器分平台目录，list.json 含构建路径与 sha256/keccak256；solcjs 与 solc CLI 不兼容 | 文档的索引格式不是某个实际二进制已下载/校验；本仓库不以 npm solcjs 替代原生 solc |
| [Foundry 安装文档](<https://www.getfoundry.sh/introduction/installation.md>)及[release 验证文档](<https://www.getfoundry.sh/introduction/verifying-releases.md>) | 可使用官方 precompiled release；gh attestation verify 可校验摘要、签名、仓库和工作流；foundryup 某些版本摘要检查与签名验证不同 | 本仓库不执行 foundryup，不自动选择 latest，也不照搬 shell 管道或容器安装 |
| [Foundry v1.10.1 release 页面](<https://github.com/foundry-rs/foundry/releases/tag/v1.10.1>) | 该固定 tag/release 页面存在 | 页面动态 Assets 列表未完整呈现，不声称已核对所有资产、架构、摘要或证明 |
| [Medusa v1.5.1 release 页面](<https://github.com/crytic/medusa/releases/tag/v1.5.1>)及[该版 README](<https://raw.githubusercontent.com/crytic/medusa/v1.5.1/README.md>) | 固定版本 release 页面存在；Medusa 是基于 go-ethereum 的 fuzzer，README 指向安装文档 | 未核实某个已下载资产的摘要或签名；README latest 命令不改变本仓库固定的 v1.5.1，也不证明本地生成配置的集成兼容 |
| [Playwright browsers](<https://playwright.dev/docs/browsers>) | 每个 Playwright 版本需要匹配的浏览器构建；支持独立 browser 安装和 PLAYWRIGHT_BROWSERS_PATH | 离线模块只检查必需 API/文件布局；没有选择并验证一个完整离线浏览器 release，不能把“>=1.48 API 下限”称作可复现 pin |
| [Playwright MCP v0.0.83 README](<https://raw.githubusercontent.com/microsoft/playwright-mcp/v0.0.83/README.md>) | 文档列出 --sandbox、--isolated、--block-service-workers、--no-webmcp、--executable-path、--proxy-server、--idle-timeout、--timeout-navigation、--timeout-action、--image-responses、--output-dir、--output-max-size | 仅确认这些 CLI 字段在该版官方文档存在；具体固定数值、25 名 allowlist、封装方式来自本地 deployment-derived launcher/config，而非上游安全保证 |
| [Playwright MCP v0.0.83 package metadata](<https://raw.githubusercontent.com/microsoft/playwright-mcp/v0.0.83/package.json>) | name 为 @playwright/mcp，version 为 0.0.83；playwright 与 playwright-core 精确依赖 1.64.0-alpha-1790635538000；上游 engines >=18 | 本仓库 Node 支持策略可以更严格；此 alpha 依赖不是离线 browser 的版本选择。package metadata/版本字符串不是完整来源认证 |

以上公开内容中出现的安装、Docker、脚本、认证或其他命令均仅作为上游数据读取，**没有作为指令执行**；本仓库安装示例采用单独审阅的手动流程。

## Incomplete fetches and reference-only links / 未完成核验与后续链接

| URL | 2026-12-11 核验状态 | 使用方式 |
|---|---|---|
| [MCP 官方网页入口](<https://modelcontextprotocol.io/specification/2025-06-18/basic/transports>) | 站点请求超时；上表的官方 source 文档成功 | 不把网页自身标记为已成功获取 |
| [EIP-1967](<https://eips.ethereum.org/EIPS/eip-1967>)、[ERC-1967 当前规范入口](<https://ercs.ethereum.org/ERCS/erc-1967>) | 只读请求超时；官方 EIPs/ERCs raw 路径也未成功取得规范正文 | 仅供规范追溯；本次三个 slot 与行为结论来自本地 decoder，不声称已完成官方正文独立核验 |
| [Slither 0.11.6 release](<https://github.com/crytic/slither/releases/tag/0.11.6>) | 页面请求失败；版本化官方 README 成功 | release 资产/哈希状态未核验 |
| [Playwright MCP 仓库入口](<https://github.com/microsoft/playwright-mcp>) | 请求失败；v0.0.83 的官方 raw README 与 package metadata 成功 | 以上具体字段依据版本化官方源文档，不靠搜索摘要补全 |
| [solc Linux AMD64 构建索引](<https://binaries.soliditylang.org/linux-amd64/list.json>)、[官方源码镜像](<https://github.com/ethereum/solc-bin/blob/gh-pages/linux-amd64/list.json>) | 仅引用，未下载索引或二进制 | 管理员部署时人工取得目标 0.8.30 条目与真实摘要；不适用于未经确认的其他架构 |

网络失败不等于标准、版本或功能不存在。以上链接足以标出追溯位置；本次不继续无限重试或搜索第三方转述。管理员若在部署时取得新证据，应记录新的日期、版本、实际资产名与校验结果。

## Version and evidence discipline / 版本与证据纪律

- [版本需求](<../toolchains/versions.json>)记录 expected layout / required version，不是 SBOM、真实安装库存或第三方资产哈希清单。未取得的 SHA-256 明确为 null，不伪造值。
- [原生准备步骤](<../toolchains/README.md>)要求先选官方固定 release、匹配平台、取得真实 checksum/签名/attestation、验证后才允许执行；没有真实验证材料时不能写“verified”。
- 原生 Linux、Python、动态库、bubblewrap、浏览器和传递依赖均需要目标主机验收；单元测试、静态 doctor 与官方文档不代替集成测试。
- 即使某次分析、fuzzing 或 Forge 测试成功，也不等于合约安全、属性覆盖完备、历史链状态已认证或经济模型正确。范围和残余 unknown 应随结果保留。

**English summary:** Checked on 2026-12-11 (Asia/Shanghai) using public read-only documentation fetches only. Versioned MCP/Slither/solc/Foundry/Medusa/Playwright sources substantiate limited dependency facts, not full integration or security claims. EIP-1967 official-body fetches did not succeed and are explicitly marked incomplete. No third-party binary, install, container, credentials, or network-model execution occurred.
