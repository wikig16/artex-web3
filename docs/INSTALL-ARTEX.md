# ARTEX 管理 API 安装器 v0.2

入口：[install.mjs](../integrations/artex/install.mjs)。纯 Node ESM，使用 Node 内置模块和仓库 gateway 的 registry 验证器。要求 Node 24+。本轮验证为 Windows 原生 Node 的临时目录 / loopback HTTP mock，以及对实际 ARTEX host 源码的静态核对；**不代表 v0.2 已通过真实 ARTEX 部署验收**。不会启动 Docker、WSL、虚拟机、shell 或本地 gateway。

## 默认与范围

- 省略动作即 **plan**。所有预览只发送 GET；本地仅排他新建指定 plan，不写 receipt。
- **apply** 应用安装 plan；**upgrade / uninstall** 无确认时生成对应 plan，有确认时应用该 plan。每次应用必须显式提供完整 fingerprint。
- 从 [manifest.json](../manifest.json) 的 resources 读取 MCP 名称、targetAgentKeys 和 skills。默认 all 选择当前七项离线方法指导。只向 worker / pentest 增加绑定；保留 auto / main / planner 的原有配置。
- 不改模型、LLM profile、prompt、PATH、系统环境、默认 agent 或全量 visibility，不创建 web3_master。没有 --force、自动迁移、远端重试或自动回滚。
- registry / Node / gateway 必须在 ARTEX 进程所在主机上具有相同绝对路径和访问权限。管理 API 不上传这些程序与 registry。
- 不调用生产 API、链 RPC、钱包、扫描器或数据库，不读取 jwt.key，不伪造 token。

## MCP 配置与兼容性

新 MCP 固定使用公开 argv 传 registry：

~~~json
{
  "name": "web3_lazy",
  "transport": "stdio",
  "command": "<--node 指定的绝对路径>",
  "args": ["--max-old-space-size=256", "<repo>/gateway/src/cli.mjs", "--registry", "<registry 绝对路径>"],
  "env": {},
  "url": "",
  "enabled": true,
  "insecure": false,
  "timeout_seconds": 15
}
~~~

registry 路径属于公开配置，不能在路径本身夹带凭据。registry 内容不复制到 plan、receipt、输出或 MCP env，仅保存 SHA-256。gateway 的旧 WEB3_REGISTRY_FILE 运行兼容性不意味着 installer 能安全迁移旧 MCP。

**同名新式 MCP 只有所有公开字段完全匹配、且 GET /api/mcp 显式返回 env:{} 才复用。** 缺失、null、数组、含任何 key 的 env 都不算空。公开参数不同或旧 WEB3_REGISTRY_FILE 经 mask 后不可核实的同名 MCP 一律冲突，必须人工核对迁移；不 overwrite host。复用的资源和安装前已有 bindings 不被 receipt 认领。

ARTEX 新增 enabled MCP 时会自动 discovery，可能启动 gateway；安装器自身不调用 refresh 或任何 Web3 工具。MCP 更新为 POST /api/mcp 加数字 id，host 当前实现不会对普通更新自动 discovery。

## CLI 合约

~~~text
node integrations/artex/install.mjs [plan|apply|upgrade|uninstall]
  --api URL --state PATH --registry ABS --node ABS --plan PATH
  [--profile all|SKILL_NAME,...]
  [--confirm FINGERPRINT]
  [--token-stdin] [--allow-insecure-http]
~~~

| 参数 / 动作 | 语义 |
| --- | --- |
| plan / 默认 | 预览首次安装；已有 receipt 时拒绝盲装。不能带 --confirm。 |
| apply | 仅应用 install plan，必须带 --confirm。 |
| upgrade | 不带确认时预览；带确认应用已有 upgrade plan。 |
| uninstall | 不带确认时预览；带确认应用已有 uninstall plan。 |
| --api | ARTEX 根 URL，可带部署前缀；禁止 userinfo/query/fragment。 |
| --state | 本地私有 receipt；首次应用排他创建，其后原子更新。 |
| --registry | 主机可读的 registry 绝对路径，最多 1 MiB，有效 JSON 且通过 gateway validateRegistry。 |
| --node | 主机可执行的 Node 绝对路径，不执行探测、不修改 PATH。 |
| --plan | 新建预览不得覆盖已有文件；应用只读此 plan。 |
| --profile | 默认 all；或逗号分隔的 manifest skill names，按 manifest 顺序规范化。未知、重复、空项拒绝。预览与应用必须选择相同集合。 |
| --confirm | 审阅后的完整 64 位小写 SHA-256 fingerprint，不接受 yes 或布尔值。 |
| --token-stdin | 从管道读 token；不能同时设置 ARTEX_MGMT_TOKEN。 |
| --allow-insecure-http | 仅明确允许非 loopback HTTP，不是 TLS bypass。 |

未知、重复、token argv / token 文件、覆盖、强制开关全部拒绝。apply 不能代替 upgrade / uninstall；plan action 与 CLI action 不一致时零远端写入。

## 执行器分离时的 registry 权限

默认 configure 仍生成0600 registry与0700产物目录。root运行ARTEX且工具以独立UID执行时，可由管理员将配置目录设为root:执行器组0750、registry设为root:执行器组0640；代码和配置祖先必须root拥有且禁止组/其他用户写入，产物目录另设为执行器拥有0700。此时使用 `doctor --registry ABS --executor-gid GID` 显式核对只读共享布局；不传该参数仍检查0600。不可把数据库凭据或后端密钥放进执行器可读的registry，也不可把registry所有权交给工具进程。诊断不代替实际执行身份、ACL或内核隔离验证。

## 七项 skills 与选择

默认 all 当前包含：web3-url-workflow、web3-evidence-audit、web3-economic-review、solana-program-review、tron-contract-review、cosmos-chain-review、chain-node-rpc-review。它们是方法指导，不会使缺失的工具或 RPC 变为可用，不提供扫描、签名或广播授权。

只选两项的例子：--profile solana-program-review,chain-node-rpc-review。六项或七项均按 manifest 提供的名称选择，无硬编码数量或数值 host id。资源条目支持字符串名称，也支持 {name,path} descriptor（path 必须位于 skills/）。

同名 skill 仅完整文件集、目录集和 UTF-8 内容 fingerprint 相同时可复用。拒绝 symlink、父路径绕出仓库、特殊文件、路径穿越、二进制、空白正文及不支持的 frontmatter。支持 name / description / mcps / license / compatibility 单行 metadata，mcps 必须与 manifest MCP 名称一致。新 skill 先验证 host scaffold，再逐文件上传原始文本并读回；mock 使用独立源码派生 fixture，未导入 installer scaffold builder。

## 安装与确认

token 必须由操作者正常登录获得，仅从 ARTEX_MGMT_TOKEN 或 --token-stdin 管道注入。不要把 token 放进命令参数、URL、plan、receipt 或 shell history。下面 Bash 例子假定凭据管理器已安全注入环境，输出目录已存在且仅操作者可访问：

~~~bash
ARTEX_NODE=/absolute/path/to/node
ARTEX_REGISTRY=/absolute/path/to/registry.json
ARTEX_STATE=/private/artifacts/artex-web3.receipt.json
ARTEX_PLAN=/private/artifacts/artex-web3.install-plan.json
ARTEX_API=https://artex.example.test

"$ARTEX_NODE" integrations/artex/install.mjs plan --api "$ARTEX_API" --state "$ARTEX_STATE" --registry "$ARTEX_REGISTRY" --node "$ARTEX_NODE" --plan "$ARTEX_PLAN"
~~~

审阅 plan 的 options、expected、operations、preserved 和 limitations，再人工复制输出 fingerprint：

~~~bash
"$ARTEX_NODE" integrations/artex/install.mjs apply --api "$ARTEX_API" --state "$ARTEX_STATE" --registry "$ARTEX_REGISTRY" --node "$ARTEX_NODE" --plan "$ARTEX_PLAN" --confirm "FINGERPRINT_FROM_REVIEWED_PLAN"
~~~

## Upgrade

upgrade 需要 v2 的完整 installed receipt。每个 active owned resource 必须与 receipt 的 expected state 精确匹配，每条 owned binding 的 agent key/id/configHash、resource digest 和当前可见性必须一致。任何 partial、uncertain、applying 或 legacy v1 receipt 都拒绝，不能重新 plan 绕过。

- 仅更新 receipt 已拥有且当前完整未改的资源。复用的资源不取得更新权；改变复用 skill / MCP 配置会拒绝。
- skill 可写入变更文本、添加资源文件、删除 obsolete owned files，再仅删除已读回为空的 obsolete directories。文件与目录类型互换要求人工处理。
- gateway config 可更新公开 command / args / registry 路径，仍保持 env:{}。通过 POST /api/mcp 传原数字 id；不修改 registry 内容或本地程序。
- 更新会影响所有绑定者，因此任何非 receipt owned 的当前绑定阻止该资源更新。不会通过更新间接改变 foreign agent 能力。
- 不自动扩张或删减 receipt 拥有的资源集合。新 profile 中尚未安装 / 未拥有的资源不能用 upgrade 安装；未选中的 owned skills 保留。需要另行规划安装新增资源时使用新的 receipt，已存在 MCP 只会被精确复用。

~~~bash
ARTEX_UPGRADE_PLAN=/private/artifacts/artex-web3.upgrade-plan.json
"$ARTEX_NODE" integrations/artex/install.mjs upgrade --api "$ARTEX_API" --state "$ARTEX_STATE" --registry "$ARTEX_REGISTRY" --node "$ARTEX_NODE" --plan "$ARTEX_UPGRADE_PLAN"
"$ARTEX_NODE" integrations/artex/install.mjs upgrade --api "$ARTEX_API" --state "$ARTEX_STATE" --registry "$ARTEX_REGISTRY" --node "$ARTEX_NODE" --plan "$ARTEX_UPGRADE_PLAN" --confirm "FINGERPRINT_FROM_REVIEWED_UPGRADE_PLAN"
~~~

## Uninstall

用同一 receipt 新建卸载 plan，再确认；不删除 checkout、registry、Node 或 toolchain。

~~~bash
ARTEX_UNINSTALL_PLAN=/private/artifacts/artex-web3.uninstall-plan.json
"$ARTEX_NODE" integrations/artex/install.mjs uninstall --api "$ARTEX_API" --state "$ARTEX_STATE" --registry "$ARTEX_REGISTRY" --node "$ARTEX_NODE" --plan "$ARTEX_UNINSTALL_PLAN"
"$ARTEX_NODE" integrations/artex/install.mjs uninstall --api "$ARTEX_API" --state "$ARTEX_STATE" --registry "$ARTEX_REGISTRY" --node "$ARTEX_NODE" --plan "$ARTEX_UNINSTALL_PLAN" --confirm "FINGERPRINT_FROM_REVIEWED_UNINSTALL_PLAN"
~~~

只解绑 receipt 新增、当前资源与 agent 身份 / 配置均精确匹配的 bindings；资源改变时连同对应 bindings 保留。只删除 receipt 创建且解绑后无任何剩余引用的资源。**新式 env:{} MCP 可完整卸载**；如 auto、main 或其他 foreign / changed agent 保留绑定，仅解绑 owned bindings，保留 MCP / skill。复用资源与安装前绑定永不删除。已缺失资源不会再次删。

preserved 明确列出需要人工审查的项目；没有保留项才返回 uninstalled。对删除 MCP 的特殊检查不能省略，因为 host DELETE 会级联删除其全部 bindings。

## 状态、漂移与中断

plan 绑定 API、绝对路径、Node/registry/manifest、所选 skills 全文、gateway 与 installer 源码及有界 package source hashes。package source 仅遍历 gateway/src、lib、runtime、modules、schema、bin、scripts 中脚本 / JSON / lock；排除依赖、隐藏和构建目录，若存在打包 checksum manifest 也记录其 hash。不读取 registry 凭据正文进入日志。

应用先锁 receipt，验证完整 fingerprint、当前 inputs / receipt / API expected state，重新推导 operations（即使重算过 fingerprint 的篡改 plan 也不能注入动作）。每一步前重新校验源与 API 状态；**先将 intent 原子落盘，再发送一次 mutation，随后完整读回验证，再记录 confirmed ownership**。

任意网络错误、非成功状态、读回异常或本地写失败后停止。远端可能已提交，receipt 标为 partial-manual-review / uncertain，禁止盲重试、自动回滚、删除 receipt 或用新 plan 继续。崩溃时已落盘 intent 本身就是不确定证据；残留 lock 必须人工核对进程与远端后处理。v1 env-masked receipt 不自动迁移。

plan / receipt / lock 以 0600 建立，同目录 temp + fsync + 原子发布；POSIX 拒读组 / 其他用户可读 artifact。Windows chmod 不等于完整 ACL 隔离，操作者必须保证私有 NTFS 目录。输出父目录不得为 symlink / junction，不能覆盖 Node / registry / manifest 或仓库 source。

ARTEX API 没有 ETag / CAS / config revision，前后读取不能消除最后 GET 与 mutation 之间的竞态，也看不到改后又改回或 binding toggle 历史。应用期间冻结相关配置与本地源编辑。安装器不是跨用户强事务或 host 全局权限系统。

退出码：0=成功且没有保留项；1=参数 / 校验 / 网络 / partial 错误；2=预览或应用存在 preserved 人工审查项。

## 认证与网络

HTTP 默认只允许 127.0.0.0/8、[::1]、localhost。localhost 的全部解析地址必须为 loopback，且固定到该请求；远程 HTTP 需要明确 opt-in。HTTPS 正常验证证书，不用 NODE_TLS_REJECT_UNAUTHORIZED 绕过，不读代理环境；所有 3xx 拒绝且不跟随。每请求 60 秒 deadline、最多 8 MiB JSON，错误只输出固定代码，不回显远端正文、argv、token、env、原始异常或堆栈。

## 实际 host API 依据

静态核对任务 workspace 的 cache-fix-work/artex 源码，未访问 live API：

| API | 用途 | 源码位置 |
| --- | --- | --- |
| GET /api/agents、GET /api/agents/{key}/visibility | 实时 key/id/config 与当前 bindings | server/server_mgmt.go:335–355、817–828；server/dto.go:587–628 |
| GET /api/mcp | 公开配置与 masked env | server/server_mgmt.go:965–1017；db/config.go:883–898 |
| POST /api/mcp | 新建或按 payload id 更新 | server/server_mgmt.go:1072–1104；db/config.go:1005–1029 |
| DELETE /api/mcp/{id} | 无 foreign refs 时删除 owned MCP | server/server.go:1049；server/server_mgmt.go:1106–1117；db/config.go:1032–1044 |
| GET /api/skills、POST /api/skills | 查名 / 创建独立 scaffold | server/server_mgmt.go:1188–1239、1290–1370、1426–1430 |
| GET files、GET/PUT files/{file...} | 文件集 / 文本读写 | server/server_mgmt.go:1855–1979 |
| DELETE files/{file...} | owned obsolete file / 已空目录 | server/server.go:1071；server/server_mgmt.go:2019–2047 |
| POST /api/visibility/toggle | 单条 MCP binding；agent_id 字符串、resource_id 数字 | server/server_mgmt.go:2104–2124 |
| POST /api/visibility/skill/toggle | 单条 skill binding，agent_id 字符串 | server/server_mgmt.go:2066–2086 |
| DELETE /api/skills/{name} | 未被 foreign 引用的 owned skill | server/server_mgmt.go:1756–1782 |

不使用 agent config / prompt / LLM / 全量 visibility PUT / refresh / 数据库接口。超出 JS 安全整数的 id 拒绝。

## 测试

~~~bash
node --test test/installer/installer.test.mjs
~~~

使用随机 loopback mock、私有临时目录和独立 host fixture，覆盖七项真实 source 上传、6/7 profile、public+empty-env reuse、masked legacy conflict、完整 lifecycle、owned upgrade、foreign binding preserve / reject、obsolete files 与空目录、fingerprint / source / receipt / API drift、动态 id、partial/断网不重试、不回滚、redirect、token env/stdin 与 secret 不入日志。实际 host 的 parser、数据库和进程生命周期仍需单独真实环境验收。
