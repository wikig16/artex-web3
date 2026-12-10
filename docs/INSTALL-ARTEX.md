# ARTEX 管理 API 安装器

入口：[install.mjs](../integrations/artex/install.mjs)。纯 Node ESM，只有 Node 内置模块以及仓库内 gateway 的 registry 验证器，不需要 npm 安装。要求 Node 24 LTS+；本轮在 Windows 原生 Node 24 上运行 mock HTTP 测试。不会启动 Docker、WSL、虚拟机、shell 或本地 gateway。

## 边界与默认值

- 省略动作即 **plan**。plan 只向管理 API 发 GET，不请求创建、更新、刷新、执行或删除；本地只新建明确指定的 plan，不写 receipt。
- **apply** 必须提供完整 plan fingerprint 明确确认。安装器通过正常登录获得的管理 Bearer token 工作，不读取 jwt.key、不生成或伪造 JWT、不访问 PostgreSQL。
- 只按 API 中稳定 key **worker / pentest** 查找实时 id，按 name 查 MCP/skills；不硬编码数值 id。
- 默认仅为 worker / pentest 增加 web3_lazy gateway 和三个 skills 的绑定。**auto / main / planner 不增加绑定**；已有无关绑定完整保留。
- 不更改任何 agent 模型、LLM profile、prompt、默认值、PATH、已有工具或系统环境。没有强制模型 pin，也不自动创建 web3_master。
- 同名不同配置拒绝，不覆盖。同名 skills 只有全部文件及目录指纹一致才可复用，且不取得其所有权。
- **重要：ARTEX GET /api/mcp 将所有非空 env 值脱敏，包括 WEB3_REGISTRY_FILE。既有同名 web3_lazy 即使公开字段相同，也无法核实 registry，安装器一律报冲突，不冒认兼容。**

## 前提与路径契约

先用仓库根配置工具或人工准备 registry，并保留当前 checkout 的 gateway 与三个 skills：

- [gateway/src/cli.mjs](../gateway/src/cli.mjs)
- [skills/web3-url-workflow/SKILL.md](../skills/web3-url-workflow/SKILL.md)
- [skills/web3-evidence-audit/SKILL.md](../skills/web3-evidence-audit/SKILL.md)
- [skills/web3-economic-review/SKILL.md](../skills/web3-economic-review/SKILL.md)

registry 必须是绝对路径、有效 JSON、最多 1 MiB，使用同一个 gateway validateRegistry 做结构校验。安装器只保存其 SHA-256，不把 registry 里的 env、RPC URL 或其他凭据复制到 plan/receipt/错误输出。skills 是有界 UTF-8 文本目录；拒绝 symlink、特殊文件、路径穿越、二进制内容和不支持的 YAML 结构。支持 name / description / mcps / license / compatibility 单行 frontmatter；mcps 必须仅为 web3_lazy。其余文本资源逐文件上传。

**这些路径必须对运行 ARTEX 的主机/进程有相同含义并可读可执行。** 远程管理 API 不会上传 Node 或 gateway 源码。应在 ARTEX 主机上运行安装器，或先保证共享绝对路径一致。Node 与 registry 路径须显式传入；安装器不会改 PATH、安装 toolchain 或补装依赖。

安装生成的 MCP 配置固定为：

~~~json
{
  "name": "web3_lazy",
  "transport": "stdio",
  "command": "<--node 指定的绝对路径>",
  "args": ["--max-old-space-size=256", "<当前仓库绝对路径>/gateway/src/cli.mjs"],
  "env": { "WEB3_REGISTRY_FILE": "<--registry 指定的绝对路径>" },
  "url": "",
  "enabled": true,
  "insecure": false,
  "timeout_seconds": 15
}
~~~

注意：管理 API 在新增 enabled MCP 时会自行尝试 tool discovery，可能启动 gateway。**plan 不触发此行为，apply 会触发**；安装器不主动调用 refresh 或任何 Web3 工具。

## CLI 合约

~~~text
node integrations/artex/install.mjs [plan|apply|uninstall]
  --api URL
  --state PATH
  --registry ABS
  --node ABS
  --plan PATH
  [--confirm FINGERPRINT]
  [--token-stdin]
  [--allow-insecure-http]
~~~

| 参数 | 语义 |
| --- | --- |
| --api | ARTEX 根 URL，可带部署前缀；不能带 userinfo、query、fragment。 |
| --state | 本地 receipt 路径。plan 只读检查；首次 apply 排他新建，之后原子更新。 |
| --registry | ARTEX 运行主机可读的 registry 绝对路径。 |
| --node | ARTEX 运行主机可用的 Node 可执行文件绝对路径，不会执行它做探测。 |
| --plan | 本地 plan 路径。预览必须新建，不覆盖已有文件；apply 只读。 |
| --confirm | 必须等于人工审阅的完整 64 位小写 SHA-256 fingerprint，不能用 yes/布尔值替代。 |
| --token-stdin | 从管道 stdin 读取 token；不能同时设置 ARTEX_MGMT_TOKEN。 |
| --allow-insecure-http | 仅明确允许非 loopback HTTP。与 TLS 证书检查无关，不提供 TLS bypass。 |

未知参数、重复参数、--token、--token=...、token 文件参数、覆盖/强制开关全部拒绝。apply 无确认拒绝；plan 加确认也拒绝。uninstall 不带确认是预览，带确认执行已存在的卸载 plan。

## 认证与网络

只能使用 **ARTEX_MGMT_TOKEN 环境变量**或 **--token-stdin 管道**。token 由操作者正常登录获得；不要放进命令参数、URL、plan、receipt、脚本常量或 shell history。下面假设环境变量已由凭据管理器安全注入；示例不展示真实 token。

- HTTP 默认仅 127.0.0.0/8、[::1]、localhost。localhost 的全部解析地址必须为 loopback，并在该请求中固定地址；任意远程 HTTP 必须额外明确允许。
- HTTPS 正常检查证书，代码显式 rejectUnauthorized=true；不读取 NODE_TLS_REJECT_UNAUTHORIZED 作为绕过开关，不使用代理环境变量。
- 所有 3xx **拒绝且不跟随**；不会把 token 转发到重定向目的地。不使用 cookie jar。
- 每个请求有 60 秒总截止时间；响应最多 8 MiB、必须 JSON。错误只输出固定代码，不回显远端正文、argv、token、env 或堆栈。

## 安装：先预览再确认

从仓库根运行，输出目录必须已存在且由操作者独占。以下 Bash 示例在 Linux 使用；Windows 可用等价绝对路径，并确保 ARTEX 看到同一组路径：

~~~bash
NODE=/absolute/path/to/node
REGISTRY=/absolute/path/to/registry.json
STATE=/private/artifacts/artex-web3.receipt.json
PLAN=/private/artifacts/artex-web3.install-plan.json
API=https://artex.example.test

"$NODE" integrations/artex/install.mjs plan --api "$API" --state "$STATE" --registry "$REGISTRY" --node "$NODE" --plan "$PLAN"
~~~

查看完整 plan，尤其是 expected、operations、options、limitations。核实仅 worker/pentest 的新增绑定、绝对路径及 registry fingerprint。然后将输出的 fingerprint **人工复制**到确认参数：

~~~bash
"$NODE" integrations/artex/install.mjs apply --api "$API" --state "$STATE" --registry "$REGISTRY" --node "$NODE" --plan "$PLAN" --confirm "FINGERPRINT_FROM_REVIEWED_PLAN"
~~~

示例中的 FINGERPRINT_FROM_REVIEWED_PLAN / FINGERPRINT_FROM_REVIEWED_UNINSTALL_PLAN 是占位字符串，必须替换成对应已审阅 plan 的实际 64 位 fingerprint（保留引号）。

也可将凭据管理器的 stdout 直接管给同一命令的 --token-stdin；不要同时设置 ARTEX_MGMT_TOKEN。这里不提供读取 jwt.key、自动登录、生成 token 或传 token 参数的捷径。

apply 会重验 plan fingerprint、重新推导操作、比对所有输入文件 hash / Node hash / receipt hash，并 GET 重验 expected API 状态。每一步 mutation 前再次 GET 重验状态、重读本地输入；mutation 后读回验证变化只有计划中的一项。只使用逐条 visibility toggle，绝不 PUT 全集合。

## Partial receipt 与重试纪律

receipt 有 owner、随机 ownerId、已确认创建的资源、实际新增 bindings、attempts 与每步 intent / confirmed / uncertain。**先 fsync intent，才发送 mutation**；读回吻合后才登记所有权。一旦超时、断网、错误响应、状态变化或读回不符，立刻停在 partial-manual-review，不自动重试、不自动整体 rollback。

- 失败响应可能发生在服务端已提交之后，不能假定“失败即未写入”。
- 相同 plan 再 apply 会因 receipt 已变化拒绝，不是可恢复事务协议。
- 保留 receipt 和服务端现状，先由操作者核对 uncertain 步骤，之后生成新的只读卸载预览处理已确认拥有的部分。未知步骤不自动取得所有权或删除。
- 原子日志写入失败时，磁盘上的 intent 本身就是“结果不确定”的记录；不要删 receipt 来骗过重试检查。
- 本地 receipt lock 防止同一路径并发；崩溃残留 lock 必须先人工核对进程与远端结果，不能盲删。

plan / receipt / lock 以 0600 创建，写入使用同目录临时文件、fsync 与原子发布。POSIX 拒绝读取组/其他用户可读的 plan/receipt。**Windows 的 chmod 不是完整 ACL 隔离保证**：必须把输出放在仅操作者可访问的目录，并自行检查 NTFS ACL。拒绝非普通文件和经 symlink/junction 的输出父路径；输出不能落在源码目录或覆盖 Node/registry。

ARTEX 此组 API 没有 ETag / CAS / config revision；前后重查不可能消除最终 GET 与 mutation 之间的竞争，也无法检测“用户改后又改回”或不可见的 binding toggle 历史。执行期间应冻结相关配置编辑；不要把该安装器当作跨用户强事务或权限策略系统。

## 卸载：同样必须预览与确认

卸载不删除 checkout、registry、Node、toolchain，不改模型或 prompt。用原 receipt 生成**新的**卸载 plan：

~~~bash
UNINSTALL_PLAN=/private/artifacts/artex-web3.uninstall-plan.json
"$NODE" integrations/artex/install.mjs uninstall --api "$API" --state "$STATE" --registry "$REGISTRY" --node "$NODE" --plan "$UNINSTALL_PLAN"
~~~

审阅 operations 和 preserved 后，带该卸载 plan 的 fingerprint 执行：

~~~bash
"$NODE" integrations/artex/install.mjs uninstall --api "$API" --state "$STATE" --registry "$REGISTRY" --node "$NODE" --plan "$UNINSTALL_PLAN" --confirm "FINGERPRINT_FROM_REVIEWED_UNINSTALL_PLAN"
~~~

规则：

1. 只移除 receipt 证明由本次新增、当前 skill 完整内容未改、agent 身份与配置未改的 skill bindings。
2. 只删除本次创建、所有文件及目录未改、且解绑后无其他 agent 引用的 skill。复用的用户 skill 从不删除；用户后加文件、修改 skill、修改 agent 或新增引用都会保留相应资源/绑定。
3. **web3_lazy gateway 及其 MCP bindings 保留**，因为 env 脱敏不能核实用户有无改 registry。即使 receipt 存在、公开配置相同也不作为删除授权。必须人工在管理界面确认并删除；没有 --force 绕过。
4. 有不确定步骤、用户改动或保留资源时明确输出 preserved，状态为 uninstall-incomplete-manual-review，退出码 **2**；绝不宣称完全卸载。

退出码：0=预览/执行成功且无保留项；1=参数/校验/网络/partial 错误；2=卸载预览或执行存在需要人工审查的保留项。正常新装后自动卸载也通常返回 2，这是有意的 fail-closed 行为。

## web3_master 可选项

本轮安装器不创建或修改 web3_master，不提供模型 pin 或 prompt 模板覆盖参数。如确有需要，后续由操作者在 ARTEX UI 单独创建 conversational agent、保持继承模型、人工选择所需技能。不要把它绑到 auto/main/planner，也不要绕过现有同名冲突。

## 已核实的管理 API 契约

依据任务提供的 cache-fix-work/artex 源码，未接触 live API：

| API | 本安装器用途 | 源码证据 |
| --- | --- | --- |
| GET /api/agents | 读取 key/id 与公开配置 hash | server/server.go:1016；server/server_mgmt.go:335–355；server/dto.go:587–628 |
| GET /api/agents/{key}/visibility | 每个 agent 的当前绑定，保留无关集合 | server/server_mgmt.go:817–828 |
| GET /api/mcp、POST /api/mcp | 名称查找 / 新建唯一 gateway，不更新旧配置 | server/server_mgmt.go:965–982、1004–1017、1072–1104；db/config.go:883–898、1005–1029 |
| GET /api/skills、POST /api/skills | 查名 / 创建 scaffold | server/server_mgmt.go:1188–1239、1290–1370 |
| GET /api/skills/{name}/files、GET/PUT files/{file...} | 文件集指纹 / 上传本次新建的文本资源 | server/server_mgmt.go:1855–1904、1906–1979 |
| POST /api/visibility/toggle | 一条 MCP 绑定，agent_id 为十进制字符串、resource_id 为数字 | server/server_mgmt.go:2104–2124 |
| POST /api/visibility/skill/toggle | 一条 skill 绑定，agent_id 为十进制字符串 | server/server_mgmt.go:2066–2086 |
| DELETE /api/skills/{name} | 仅已验证本次拥有且无其他引用的 skill | server/server_mgmt.go:1756–1782 |

没有使用 agent 创建/更新、config/prompt/LLM/工具配置、全量 visibility PUT、MCP refresh 或直接数据库接口。对超出 JS 安全整数的 id 拒绝而不精度截断。

## Mock 测试

~~~bash
node --test test/installer/installer.test.mjs
~~~

测试使用随机端口 loopback HTTP mock 与临时目录，覆盖只读计划、显式确认、fingerprint / expected state 漂移、动态 id、绑定增量、不覆盖同名异配、env 脱敏冲突、partial/断网不重试不回滚、owner 卸载、保留用户修改、redirect 拒绝、token env/stdin 和不入日志。不是 live 部署验证，也不承诺管理 API 的原子条件更新能力。
