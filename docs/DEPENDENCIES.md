# Dependencies / 依赖与安装边界

本仓库的默认离线模块（原九项加 Solana、TRON、Cosmos、node review 四项）仅依赖 Node.js 内建模块，**不需要 npm install、Slither、solc、Foundry、Medusa 或浏览器**。当前支持 **Node.js 24.x / 26.x**；根包的最低门槛为 >=24，模块声明受支持的 24/26 系列。旧部署 README 中的 18/20 或先前 22+ 建议不构成当前全套测试/支持承诺。

本页与[工具链准备](<../toolchains/README.md>)、[版本需求清单](<../toolchains/versions.json>)和[官方引用/核验范围](<REFERENCES.md>)配套。核验日期为 **2026-12-11（Asia/Shanghai）**；仅做本地源码和公开官方文档只读核对，没有安装、下载或执行第三方二进制，没有运行原生 Linux 集成。引用上游文档不等于本仓库实现其全部功能。

## Default offline baseline / 默认离线模块

[最小配置](<../config/offline.example.json>)为 {"version":1}。[固定模块定义](<../lib/module-definitions.mjs>)默认启用：

| 模块 ID | 纯离线能力 | 依赖边界 |
|---|---|---|
| web3_offline | 从显式文本提取 URL/地址/chain-ID 候选 | 不访问候选 URL |
| web3_economics | 调用者输入的情景计算 | 不获取市场数据 |
| web3_evidence | 合并显式 evidence graphs | 不认证输入来源、不补造证据 |
| web3_proxy | 解码显式提供的 EIP-1967 slot | 不查询链或 beacon |
| web3_risk | 假设借贷风险计算 | 不是交易或实时风险引擎 |
| web3_flow | 把输入 observations/links 整理为图 | 不自动推断边 |
| web3_state_fixture | 整理输入状态为 fixture | 不是真实认证 fork |
| web3_fixture_bridge | 生成 fixture 测试材料 | 不执行 Forge |
| web3_rpc_compare | 比较两份输入 observation | 名称中 RPC 不代表会发网络请求 |
| web3_solana | supplied account / Anchor IDL / transaction / source / comparison | 结构事实与源码启发式；不执行 SBF、编译、fuzz 或认证链状态 |
| web3_tron | supplied address / permission / transaction / TVM source / comparison | 地址校验与声明事实；不运行 TVM/Java 节点、不签名写入 |
| web3_cosmos | profile / contract / Wasm parser / source / IBC / comparison | 有界静态解析与启发式；不编译 Go/Rust、不执行 Wasm、不验证共识/IBC proof |
| web3_node_review | structured configuration review / comparison | 不读取原始配置、不扫描节点或运行网络测试 |

这些纯 Node 接口不需要 Linux 工具链；Windows/Linux 可走原生 Node 路径，macOS/其他平台的实际测试范围见[兼容性](<HOST-COMPATIBILITY.md>)。它们的实际输入、输出与限制以[工具契约](<../modules/tool-contracts.json>)和代码为准。启用或列出 catalog 不应被当作对可选后端的安装动作。

## Optional dependency matrix / 可选依赖

| 可选模块 | 平台与依赖 | 预装/配置方式 |
|---|---|---|
| web3_discovery | Node 内建 DNS/HTTPS；公共网络读取 | 默认关闭，显式启用；不需要浏览器 |
| web3_ethereum / web3_bsc / web3_base / web3_arbitrum | Node 内建模块与管理员指定的公共 HTTPS JSON-RPC endpoint | 各自 rpc.<id>.endpoint；默认关闭、旧六方法合同保留 |
| web3_solana_rpc / web3_tron_rpc / web3_cosmos_rpc / web3_comet_rpc | Node 内建模块与管理员指定的公共 HTTPS endpoint | chainRpc.<id>.endpoint；默认关闭、每实例一个有限 operation 只读工具；无预置凭据 |
| web3_solidity | 原生 Linux、bubblewrap、Python 3.10+ venv 内 Slither 0.11.6、原生 solc 0.8.30 | toolchainRoot；固定单文件模式，不接受 imports |
| web3_project_solidity | 上述 Slither/solc + prlimit | toolchainRoot；受限显式相对 import mapping，不自动发现宿主项目 |
| web3_foundry | 原生 Linux、bubblewrap、prlimit、forge v1.10.1、solc 0.8.30 | toolchainRoot 派生路径或四个受限 Foundry env override |
| web3_medusa | 原生 Linux、bubblewrap、prlimit、taskset、flock、Medusa v1.5.1、Foundry v1.10.1、solc 0.8.30、Slither 0.11.6 / crytic-compile 完整环境 | toolchainRoot；短时单文件 property_/assertion fuzzing |
| web3_browser_offline | 原生 Linux、/usr/bin/node、bwrap、prlimit、flock、嵌套 Chromium sandbox、Playwright 与匹配浏览器 | 独立 web3BrowserRoot，不是 toolchainRoot |
| web3_browser | 原生 Linux、已审核的 @playwright/mcp **0.0.83** 依赖树、匹配 Chromium、工作 sandbox | 显式 onlineBrowser 配置；在线且含 unsafe page-code 工具，非只读安全边界 |

source archive 包含 addon 源码、配置示例和生成器；解包后在最终执行宿主运行 configure，生成含 host MCP config 和 registry 的私有配置 bundle。不预置其他机器的绝对路径或凭据，也不代表自动安装 Node、Python/Go/Java 工具链或它们的二进制依赖。新链的默认审查模块无需这些编译器/节点。无须为了 TRON 启动 Java 节点，或为了 Cosmos 启动 Go 节点。既有可选 Solidity/fuzz/browser 路径仍按原生 Linux 合同保留。

不捆绑或自动获取任何可选工具链、node_modules、Python 环境或浏览器。仓库不启动 Docker、WSL、VM、安装器、远程模型或自动下载 fallback。原生工具/浏览器调用在所需平台、隔离或依赖缺失时必须失败；不能改为宿主无隔离执行。

## Native layout / 原生精确路径

以下布局是[当前实现](<../modules/web3-project-solidity/runner.mjs>)和[Medusa 实现](<../modules/web3-medusa/server.js>)使用的路径，不是可以自行缩写或省略的目录名：

~~~text
WEB3_ROOT/toolchains/slither-0.11.6/bin/python
WEB3_ROOT/toolchains/slither-0.11.6/bin/python3
WEB3_ROOT/toolchains/solc-0.8.30/solc
WEB3_ROOT/toolchains/medusa-v1.5.1/medusa
WEB3_ROOT/toolchains/foundry-v1.10.1/forge
~~~

WEB3_ROOT 来自 toolchainRoot，须是规范、管理员控制的绝对目录。既有可信环境可以放在仓库之外，通过配置指定；不需要复制到本仓库。Slither/Medusa 目前要求固定子目录树，**没有任意 Python/Slither/Medusa 可执行路径 override**。不要以 symlink 绕过 canonical-path 检查。

[Slither 上游 0.11.6 README](<https://raw.githubusercontent.com/crytic/slither/0.11.6/README.md>)要求 Python 3.10+。推荐在最终路径执行 python3 -m venv，再通过该 venv 的 bin/python -m pip install 'slither-analyzer==0.11.6'；不在系统 pip 中安装，不用 sudo pip。完整 apt/pip 手动示例和 release 资产验证步骤见[原生准备说明](<../toolchains/README.md>)。顶层版本固定不等于传递依赖锁定；管理员需要审阅并保留真实 lock/hash 材料。

### Python interpreter and mounts / 解释器路径与 bwrap

- **项目 Slither 保留原始绝对路径。** [runner](<../modules/web3-project-solidity/runner.mjs>)创建必要父目录并把两个工具链只读绑定到原路径，再用同一 bin/python -I -m slither。它不是把 venv 搬到 /tools；不要据路径变化推断不存在的 relocation error。
- [单文件 Slither](<../modules/web3-solidity/server.js>)把 toolchains 重映射到 /opt/toolchains；[Medusa](<../modules/web3-medusa/server.js>)把选定目录映射到 /tools/slither 等。固定解释器 wrappers 避免入口脚本的绝对 shebang，但**不保证任意 venv 可搬迁**。
- venv 必需的 Python 包、标准库、共享库与原始前缀必须在现有工具链或 /usr、/bin、/lib、/lib64 只读挂载中可用；不能依赖被隐藏的 home、自定义 PYTHONPATH 或外部未挂载目录。分别在目标原生 Linux 主机验证三个布局；不兼容则保持对应模块禁用，不关闭隔离。

<a id="browser-dependencies"></a>

## Browser dependencies / 浏览器依赖独立

### Offline renderer / 离线 HTML renderer

配置 web3BrowserRoot -> 子进程 WEB3_BROWSER_ROOT。使用与原生工具链**分开的**管理员受控目录，例如 /opt/artex-web3-offline-browser：

~~~text
WEB3_BROWSER_ROOT/
  node_modules/playwright/       # 完整包与依赖
  browsers/                     # 与该精确 Playwright 版本匹配的 Chromium
  .web3-browser-offline.lock     # regular file, service UID, mode 0600, nlink=1
~~~

[server](<../modules/web3-browser-offline/server.mjs>)将该 root 只读绑定到 /opt/playwright；[worker](<../modules/web3-browser-offline/worker.cjs>)固定 require('/opt/playwright/node_modules/playwright')，PLAYWRIGHT_BROWSERS_PATH=/opt/playwright/browsers。封装器把当前 process.execPath 的 canonical Node 二进制只读绑定到 sandbox 的 /usr/bin/node，避免使用宿主该路径的旧版本；不修改宿主系统 Node。仍须验证该二进制的动态库在现有只读系统挂载中可用。

Playwright 需要 BrowserContext.routeWebSocket（原模块说明的 API 下限为 1.48）；**本部署来源没有固定离线 Playwright 的精确版本**。管理员应选择/审核一个精确版本，锁定完整 npm 依赖和 matching Chromium，独立进行原生 Linux 集成验收。>=1.48 只是 API 下限，不是所有后续版本都测试通过，也不是可复现安装 pin。[官方浏览器说明](<https://playwright.dev/docs/browsers>)明确各 Playwright 版本需要匹配的 browser builds。

可供管理员审核的 npm 安装示例（只安装包，不安装或启动浏览器）：

~~~sh
# 仅人工准备示例；不要在本仓库根目录运行，不是 configure 的动作。
export WEB3_BROWSER_ROOT=/opt/artex-web3-offline-browser
: "${PLAYWRIGHT_VERSION:?Set an independently approved exact Playwright version with routeWebSocket support}"
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --prefix "$WEB3_BROWSER_ROOT" --save-exact --ignore-scripts "playwright@$PLAYWRIGHT_VERSION"
~~~

此命令会访问 npm 并写入依赖树。审阅后在独立安装根保留其 package-lock；它与 .web3-browser-offline.lock **不同**：后者是运行互斥锁，不是依赖版本 lockfile。浏览器资产由管理员从官方来源另行获取并验证，不能由仓库运行时隐式下载。官方 Chromium 系统依赖也应通过受信系统包管理器准备，主机专属包清单与嵌套 sandbox 能否工作需要人工验证。

互斥锁只能在没有任何实例运行、父目录已可信的前提下首次创建；确保归属于实际服务 UID、权限 0600、link count 1，并由管理员保护目录与所有祖先。运行中不得删除、替换或改锁。所有协作实例须使用同一个 root 才共享此 advisory flock。root 内所有文件在 sandbox 中可读，故不得放入敏感文件、socket 或无关数据。

HTML 脚本确实执行；输入不是 URL，禁止在线请求依靠网络 namespace，route/WebSocket/service-worker 阻断是附加措施。Chromium 固定 chromiumSandbox:true；不能用 --no-sandbox 解决失败。此模块不是净化器、恶意多租户边界或完整 accessibility coverage。

### Online Playwright MCP / 在线可选 MCP

[受控 launcher](<../modules/web3-browser/launch.mjs>)要求 **@playwright/mcp@0.0.83**，读取 CLI 旁的 package metadata 检查 name/version，不接受 latest 或任意 CLI argv。按[该版官方 metadata](<https://raw.githubusercontent.com/microsoft/playwright-mcp/v0.0.83/package.json>)，它依赖 playwright 和 playwright-core **1.64.0-alpha-1790635538000**。此 alpha 依赖与离线 renderer 的 API 下限不是同一个版本策略，不混装两个依赖树。

管理员可在**另一独立安装根**审核以下包准备示例；运行时从已存在的绝对 CLI 路径启动，不使用 npx 自动安装：

~~~sh
# ONLINE_BROWSER_ROOT 只是本页的管理员 shell 变量，不是仓库 config 字段。
export ONLINE_BROWSER_ROOT=/opt/artex-web3-online-browser
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --prefix "$ONLINE_BROWSER_ROOT" --save-exact --ignore-scripts '@playwright/mcp@0.0.83'
~~~

保留并审查完整 dependency lock 与 npm integrity/provenance 材料，再按该精确依赖选择匹配浏览器；这里不下载任何浏览器。仅验证 package.json 的版本字符串不认证整个依赖树或浏览器资产来源。

固定参数为 --headless --sandbox --isolated --block-service-workers --no-webmcp，以及 idle 60000 ms、navigation 20000 ms、action 10000 ms、image-responses omit、output-max-size 52428800 bytes；Node max-old-space-size 256 MiB。executable-path、可选 proxy-server 与 session output-dir 来自受限配置。上述 CLI 字段在[官方 v0.0.83 README](<https://raw.githubusercontent.com/microsoft/playwright-mcp/v0.0.83/README.md>)中已核到；具体数值、封装和 gateway allowlist **来自 deployment-derived 代码**，不冒充上游安全规范。

清空继承环境、私有 0700 workDir、独立 session、Chromium sandbox、进程组清理是已实现措施；output-max-size 是上游输出文件淘汰阈值，不是所有磁盘写入的硬配额。在线模块不是 bwrap 离线 renderer；它能够联网、上传或执行 unsafe page code，25 名 allowlist 不是所有 URL/egress 或系统工具的全局硬限制。只在明确授权且受主机策略保护的环境启用。它不会启动远程模型或要求业务 API secret。

<a id="configuration"></a>

## Configuration / 精确配置

配置契约见[配置验证实现](<../lib/config.mjs>)、[最小例子](<../config/offline.example.json>)与[可选例子](<../config/optional.example.json>)。后者仅提供 placeholder 绝对路径且全部可选模块为 false；不是已安装或已通过验收的环境。

| 字段 | 精确语义 |
|---|---|
| version | 支持 1（向后兼容）或 2；新配置按 schema 使用 |
| nodeAbsolute | Node 可执行文件绝对路径；省略时使用当前 process.execPath，不接受任意命令 |
| modules | [固定目录](<../lib/module-definitions.mjs>)中已知 module ID 的 boolean 覆盖；未列项沿用默认离线/其他关闭，不是调用者可传入的 argv |
| toolchainRoot | 传给 Slither/项目 Slither/Medusa 的 WEB3_ROOT；Foundry 也从中派生固定 forge/solc 路径 |
| web3BrowserRoot | 仅传给离线浏览器 WEB3_BROWSER_ROOT；不会自动寻找/安装 node_modules 或 browsers |
| env | **只允许** FOUNDRY_FORGE、FOUNDRY_SOLC、FOUNDRY_BWRAP、FOUNDRY_PRLIMIT 的绝对路径，不是任意环境变量透传接口 |
| rpc.<moduleId>.endpoint | 仅四个原 EVM RPC 模块使用；显式公共 HTTPS endpoint。默认离线模块不需要 |
| chainRpc.<moduleId>.endpoint | 四个新 chain RPC 实例使用；HTTPS root-only、无 userinfo/query/fragment，允许显式端口；不接受任意 URL/path 或 auth 透传 |
| onlineBrowser | mcpCli、executablePath、browsersPath、workDir 四个绝对路径与可选 proxy URL；未知字段/任意 argv 被拒绝 |

Foundry 默认使用 toolchainRoot/toolchains/foundry-v1.10.1/forge 与 toolchainRoot/toolchains/solc-0.8.30/solc；bwrap/prlimit 默认为 /usr/bin/bwrap 与 /usr/bin/prlimit。env 中已知 override 优先；可使用管理员**外部预装、已验证的真实绝对路径**，无须复制二进制。单独 Foundry 可省略 toolchainRoot，但须同时提供 FOUNDRY_FORGE 和 FOUNDRY_SOLC。其他 native 模块没有这些 override。

例如仅启用一个已经验收的外部 Foundry 环境：

~~~json
{
  "version": 1,
  "modules": { "web3_foundry": true },
  "env": {
    "FOUNDRY_FORGE": "/srv/trusted/foundry-v1.10.1/forge",
    "FOUNDRY_SOLC": "/srv/trusted/solc-0.8.30/solc",
    "FOUNDRY_BWRAP": "/usr/bin/bwrap",
    "FOUNDRY_PRLIMIT": "/usr/bin/prlimit"
  }
}
~~~

onlineBrowser.mcpCli 指向已审核 @playwright/mcp 0.0.83 的 canonical CLI；executablePath 是实际 matching Chromium 的可执行路径，不假设固定 browser revision 目录名；browsersPath 是其预装资产根；workDir 须预建为真实非 symlink 的私有目录，权限 0700。proxy 仅接受无认证信息/路径的 HTTP(S)/SOCKS5 URL，省略即可；不预置某台机器的代理地址。config 生成受限浏览器环境，不接受任意继承变量。

## Verification and missing dependencies / 验证范围与缺失处理

[doctor 实现](<../lib/doctor.mjs>)只读检查配置、路径/权限和 pin 文件存在，不安装、不联网、不 spawn 原生工具或浏览器；即使静态检查成功，也不证明实际版本、来源签名、动态库、namespace、Chromium sandbox、超时清理或功能兼容。版本清单也不是运行时认证器。

管理员在启用可选模块前，需要先完成[官方资产选择/验证流程](<../toolchains/README.md>)，再在目标**原生 Linux**逐个验证成功与故意失败、路径/网络拒绝、import 限制、属性实际执行、并发锁、资源上限、超时和进程清理。缺依赖、非支持平台或隔离失败必须显示 unavailable/error，不静默安装、不宿主执行、不替换二进制。

本页不宣称这些 Linux 集成已完成。核到官方文档与有限 Node 测试不是安全认证；cgroup 总资源限制、动态库更新、供应链审核、宿主访问策略和模型选择仍由运营者负责。

**English summary:** The thirteen default offline modules use Node built-ins only; current supported runtimes are Node 24.x/26.x. Native analyzers and browsers are opt-in, use fixed operator-provisioned paths and never auto-install or download dependencies. Python 3.10+ Slither belongs in a pinned venv; project analysis preserves its original path while legacy single-file/Medusa layouts require separate relocation validation. Offline browser dependencies live under a separate WEB3_BROWSER_ROOT with a service-owned 0600 single-link lock. Online MCP is exactly 0.0.83, with its own dependency/browser tree and explicit configuration. Static doctor checks and upstream references do not prove native Linux execution or full feature coverage.
