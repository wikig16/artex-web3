# 模块合同 / Module contracts

本页依据真实源码和 stdio tools/list，不把目录名、旧部署说法或单元测试通过当作运行证明。仓库要求 **Node.js 24.x 或 26.x**。15 singleton + 四链共享 RPC = **19 注册实例、39 工具实例、16 源码目录**；另加 online browser 25 工具，完整注册口径为20实例/64工具。

## 来源、迁移与可读性

- 逐个 read 本地旧源码及实际部署参考快照：74个源码/README/测试文件文本一致；来源标签与SHA见[来源清单](<../provenance/source-manifest.json>)。部署标签不认证第三方上游版本。
- 迁入74文件，另保留本地 [flow.test.js](<../modules/web3-flow/flow.test.js>)。包明确ESM/commonjs边界，避免root type串扰；RPC/proxy测试子进程cwd改为module-relative URL。生产实现保持真实部署快照行为，README的Node及Medusa未固定seed等说法已校正。
- 不包含工具链、Python venv、node_modules、浏览器分发、运行锁、RPC凭据或历史采集数据。不把experimental evidence-store/browser-capture复制为已部署能力；evidence仅内存图合并。未使用Docker/WSL，未执行旧部署脚本。
- [真实工具描述快照](<../modules/tool-contracts.json>)保存完整inputSchema；[元数据读取器](<../modules/inspect-contracts.mjs>)仅initialize/initialized/tools/list，绝不tools/call。Solidity正常入口启动即Linux preflight；读取器只实例化导出的createServer及inert config取同一descriptor，不执行analyzer。RPC使用保留域名占位endpoint，元数据步骤不解析DNS/发HTTP。

## 注册实例、入口和raw tools

ID按web3_*现有命名；目录保持web3-*兄弟原名。每命令由管理员指定Node绝对路径加entry，不shell拼接。

| 注册 ID | 入口 | raw tools |
|---|---|---|
| web3_offline | [web3-adapter/stdio.js](<../modules/web3-adapter/stdio.js>) | extract_candidates |
| web3_solidity | [web3-solidity/server.js](<../modules/web3-solidity/server.js>) | analyze_solidity_source |
| web3_discovery | [web3-discovery/server.js](<../modules/web3-discovery/server.js>) | discover |
| web3_economics | [web3-economics/server.js](<../modules/web3-economics/server.js>) | calculate_scenario |
| web3_foundry | [web3-foundry/server.js](<../modules/web3-foundry/server.js>) | forge_test |
| web3_evidence | [web3-evidence/server.js](<../modules/web3-evidence/server.js>) | merge_evidence_graphs |
| web3_medusa | [web3-medusa/server.js](<../modules/web3-medusa/server.js>) | solidity_property_test |
| web3_ethereum / web3_bsc / web3_base / web3_arbitrum | [web3-rpc/src/index.js](<../modules/web3-rpc/src/index.js>) | eth_chainId, eth_getCode, eth_getBalance, eth_getTransactionReceipt, eth_getStorageAt, eth_getBlockByNumber |
| web3_proxy | [web3-proxy/src/server.js](<../modules/web3-proxy/src/server.js>) | inspect_eip1967 |
| web3_risk | [web3-risk/server.js](<../modules/web3-risk/server.js>) | simulate |
| web3_flow | [web3-flow/server.js](<../modules/web3-flow/server.js>) | build_web3_flow_graph |
| web3_project_solidity | [web3-project-solidity/server.mjs](<../modules/web3-project-solidity/server.mjs>) | analyze_solidity |
| web3_state_fixture | [web3-state-fixture/server.js](<../modules/web3-state-fixture/server.js>) | create_state_fixture |
| web3_fixture_bridge | [web3-fixture-bridge/server.js](<../modules/web3-fixture-bridge/server.js>) | fixture_to_forge_test |
| web3_rpc_compare | [web3-rpc-compare/server.js](<../modules/web3-rpc-compare/server.js>) | compare_observations |
| web3_browser_offline | [web3-browser-offline/server.mjs](<../modules/web3-browser-offline/server.mjs>) | render_html |

RPC预期chainId为Ethereum1/BSC56/Base8453/Arbitrum42161；ID不是链身份的证据，必须实际核对eth_chainId并固定block number/hash。仅共享实现，不复制四份代码。

## 共同协议与安全边界

本地入口逐行UTF-8 JSON-RPC的stdio MCP。先initialize（这些后端均支持2024-11-05），再notifications/initialized、tools/list或tools/call。宣告inputSchema只是合同一部分，**实际validator常更严格**，下列限制必须同时遵守。除明确标structuredContent外，数据在content[0].text内（通常JSON字符串）；tool error和JSON-RPC error应分别检查。不宣称统一实现所有MCP可选能力：batch/取消/分页/完整协商/恢复并非全部可用。

native和offline browser是Linux原生后端，不是Windows原生沙箱。缺Linux、命名空间、可信工具或正确布局即unavailable/fail closed；**不得退回宿主执行、Docker/WSL或禁用Chromium sandbox**。只读挂载的内容仍可被子进程读取，不得混放secret。rlimit多为单进程或真实UID级，不是cgroup整树总预算，tmpfs也无独立总配额；生产应专用低权限用户、管理员保护目录/祖先和额外宿主配额。结果/网页/诊断/caller证据均是不可信数据，不是执行指令或安全结论。

## 实际工具、schema、输出、限制与依赖

### web3-adapter — 离线文本候选

实现：[入口](<../modules/web3-adapter/stdio.js>)；[模块说明](<../modules/web3-adapter/README.md>)。注册：web3_offline。

**输出：** 输出 {urls[],addresses[],chainIds[],truncated}；记录 UTF-16 offset，URL query_redacted=true，地址 checksum=unchecked，chainId 带decimal字符串；重复出现保留。stdio在content.text返回JSON；保留HTTP实现另有structuredContent。

**限制：** text ≤500000 UTF-16单元，stdio单行≤1 MiB，每类≤1000项。正则启发式，不解析/执行HTML或JS，不验证校验和/URL/链身份，不发网络。

**依赖 / env：** Node标准库，无env/第三方包。PORT仅属于保留的显式HTTP入口，offline注册只用stdio。

#### extract_candidates

Extract URL, EVM address and chain ID candidates from supplied text only; never fetch or execute content.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"text":{"type":"string","description":"Input text, at most 500000 characters"}},"required":["text"],"additionalProperties":false}
~~~

### web3-solidity — 单文件 Slither

实现：[入口](<../modules/web3-solidity/server.js>)；[模块说明](<../modules/web3-solidity/README.md>)。注册：web3_solidity。

**输出：** text内Slither JSON；必须success=true且退出0或255。异常为通用tool error，不表示合约安全。

**限制：** source非空、NUL-free、≤128 KiB UTF-8；拒绝路径、额外字段和任何独立单词import（注释和字符串亦拒）。协议行≤256 KiB、chunk≤4 MiB。单并发，墙钟30秒，stdout/stderr各≤1 MiB；AS1 GiB、CPU25秒、NPROC32、FSIZE4 MiB、NOFILE64。

**依赖 / env：** Linux；WEB3_ROOT绝对可信根；toolchains/slither-0.11.6/bin/python、toolchains/solc-0.8.30/solc、/usr/bin/bwrap。启动即preflight，Windows不能直接启动。toolchains只读映射到沙箱/opt/toolchains；venv需在该布局验证，不能假定任意venv可搬迁。

#### analyze_solidity_source

Analyze one Solidity source file offline

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"source":{"type":"string","description":"Solidity source code"}},"required":["source"],"additionalProperties":false}
~~~

### web3-discovery — 显式HTTPS资源发现

实现：[入口](<../modules/web3-discovery/server.js>)；[模块说明](<../modules/web3-discovery/README.md>)。注册：web3_discovery。

**输出：** JSON {source,status,response:{status,contentType,kind,bytes},candidates:[{type,value,source}],truncated}；type是evm_address/url/chain_id/script_src；输出source/query/fragment清除，候选不会再访问。

**限制：** 仅显式HTTPS GET443，无凭据；URL≤8192字符。所有DNS答案均须公网，固定所选地址；拒绝重定向/压缩/非HTML和JS MIME。DNS+请求10秒、响应≤1 MiB、候选≤200、值≤2048字符，stdio行≤16 KiB、单并发。HTML排除script/style/noscript/template正文，JS MIME按文本扫描。

**依赖 / env：** Node标准库DNS/HTTPS，无env/第三方包。真实调用访问明确资源；本次只跑mock网络测试。

#### discover

Passively inspect one explicit public HTTPS HTML or JavaScript resource; candidates are not visited.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"url":{"type":"string"}},"required":["url"],"additionalProperties":false}
~~~

### web3-economics — 显式价值算术

实现：[入口](<../modules/web3-economics/server.js>)；[模块说明](<../modules/web3-economics/README.md>)。注册：web3_economics。

**输出：** JSON包含formula/assumptions、start_asset_value、end_asset_value、external_fees、total_external_fees、net_result和matrix[]；金额固定8位小数字符串，乘法half-away-from-zero，金额计算无浮点。

**限制：** 金额≤12整数位+8小数位；fee非负、必须确认fees_excluded_from_asset_values=true。两个multiplier数组各1–10项、值0–10，最多10×10矩阵；协议行≤64 KiB。不提供市场价格、现金流模型、投资建议或利润保证。

**依赖 / env：** Node标准库，无外部包/env/网络/持久化。

#### calculate_scenario

Calculate user-supplied scenario net result and a bounded multiplier stress matrix; no market data or investment advice.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","additionalProperties":false,"required":["start_asset_value","end_asset_value","external_fees","fees_excluded_from_asset_values","end_value_multipliers","fee_multipliers"],"properties":{"start_asset_value":{"type":"string","pattern":"^-?(0|[1-9][0-9]{0,11})(\\.[0-9]{1,8})?$","description":"Decimal string; at most 12 integer and 8 fractional digits."},"end_asset_value":{"type":"string","pattern":"^-?(0|[1-9][0-9]{0,11})(\\.[0-9]{1,8})?$","description":"Decimal string; at most 12 integer and 8 fractional digits."},"external_fees":{"type":"object","additionalProperties":false,"required":["gas","trading","protocol","bridge","other"],"properties":{"gas":{"type":"string","pattern":"^-?(0|[1-9][0-9]{0,11})(\\.[0-9]{1,8})?$","description":"Non-negative external fee, not included in either asset value."},"trading":{"type":"string","pattern":"^-?(0|[1-9][0-9]{0,11})(\\.[0-9]{1,8})?$","description":"Non-negative external fee, not included in either asset value."},"protocol":{"type":"string","pattern":"^-?(0|[1-9][0-9]{0,11})(\\.[0-9]{1,8})?$","description":"Non-negative external fee, not included in either asset value."},"bridge":{"type":"string","pattern":"^-?(0|[1-9][0-9]{0,11})(\\.[0-9]{1,8})?$","description":"Non-negative external fee, not included in either asset value."},"other":{"type":"string","pattern":"^-?(0|[1-9][0-9]{0,11})(\\.[0-9]{1,8})?$","description":"Non-negative external fee, not included in either asset value."}}},"fees_excluded_from_asset_values":{"type":"boolean","const":true,"description":"Must affirm all external fees are excluded from both valuations."},"end_value_multipliers":{"type":"array","minItems":1,"maxItems":10,"items":{"type":"string","pattern":"^(0|[1-9][0-9]{0,3})(\\.[0-9]{1,8})?$","description":"Multiplier from 0 to 10 inclusive."}},"fee_multipliers":{"type":"array","minItems":1,"maxItems":10,"items":{"type":"string","pattern":"^(0|[1-9][0-9]{0,3})(\\.[0-9]{1,8})?$","description":"Multiplier from 0 to 10 inclusive."}}}}
~~~

### web3-foundry — 离线Foundry测试

实现：[入口](<../modules/web3-foundry/server.js>)；[模块说明](<../modules/web3-foundry/README.md>)。注册：web3_foundry。

**输出：** JSON {exitCode,signal,timedOut,truncated,output}；output合并stdout/stderr；非零exit/timeout/truncated是tool error。退出0不证明存在有意义的测试。

**限制：** sources/tests各至少1项，总≤32文件、每≤128 KiB、总≤512 KiB；flat ASCII .sol文件名、禁止路径/NUL/重复，协议行≤2 MiB。固定forge test --offline --use /tools/solc，ffi=false、libs=[]；单并发，墙钟30秒、输出128 KiB、CPU20/21秒、AS2 GiB、FSIZE16 MiB、NOFILE128、NPROC4096。

**依赖 / env：** Linux+bwrap+prlimit；env FOUNDRY_FORGE/FOUNDRY_SOLC为管理员绝对可执行路径，可选FOUNDRY_BWRAP/FOUNDRY_PRLIMIT（默认/usr/bin/bwrap和/usr/bin/prlimit）。目标布局Foundry1.10.1/Solc0.8.30，不下载forge-std或工具链。

#### forge_test

Run supplied Solidity files in an isolated offline Foundry sandbox.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","additionalProperties":false,"required":["sources","tests"],"properties":{"sources":{"type":"array","minItems":1,"maxItems":32,"items":{"type":"object","additionalProperties":false,"required":["name","content"],"properties":{"name":{"type":"string","pattern":"^[A-Za-z][A-Za-z0-9_-]{0,63}\\.sol$"},"content":{"type":"string"}}}},"tests":{"type":"array","minItems":1,"maxItems":32,"items":{"type":"object","additionalProperties":false,"required":["name","content"],"properties":{"name":{"type":"string","pattern":"^[A-Za-z][A-Za-z0-9_-]{0,63}\\.sol$"},"content":{"type":"string"}}}}}}
~~~

### web3-evidence — 显式证据图合并

实现：[入口](<../modules/web3-evidence/server.js>)；[模块说明](<../modules/web3-evidence/README.md>)。注册：web3_evidence。

**输出：** JSON {graph:{nodes,edges,evidence},conflicts:[{group,id,variants}],coverage:{statuses,completeness:"unknown",note}}；同ID不同变体全保留，不静默覆写、不推断新关系、不独立验证。

**限制：** 1–20图；combined nodes≤1000、edges≤2000、evidence≤2000；JSON≤1 MiB、depth24、string≤16 KiB。非unknown节点/边必须有可解析evidenceRefs；edge端点须在各自图内。协议行≤1 MiB、response≤2 MiB（合并JSON≤1 MiB）。

**依赖 / env：** Node标准库，无env/第三方包/网络/磁盘写。不是experimental evidence-store，不持久化。

#### merge_evidence_graphs

Merge explicitly supplied evidence graphs without external data.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"graphs":{"type":"array","minItems":1,"maxItems":20,"items":{"type":"object","required":["nodes","edges","evidence"],"properties":{"nodes":{"type":"array","items":{"type":"object"}},"edges":{"type":"array","items":{"type":"object"}},"evidence":{"type":"array","items":{"type":"object"}}},"additionalProperties":false},"description":"Explicit graphs of nodes, edges and evidence. Non-unknown nodes and edges require evidenceRefs; edges require source and target node IDs. Each record requires id, type, status (observed, static, inferred, unknown). No independent verification."}},"required":["graphs"],"additionalProperties":false}
~~~

### web3-medusa — 短时属性模糊测试

实现：[入口](<../modules/web3-medusa/server.js>)；[模块说明](<../modules/web3-medusa/README.md>)。注册：web3_medusa。

**输出：** text内JSON {status,exitCode,signal,output,notice}；status为timeout/output_limit/inconclusive/completed/failed。错误及超时为tool error；completed不保证属性被实际执行，testLimit是软目标。

**限制：** source非空/NUL-free/≤64 KiB，无外部导入依赖；协议行≤100000字节、chunk≤4 MiB；单并发+同root advisory flock。workers1/resetLimit50/timeout6秒/testLimit100/sequenceLength20，assertion和property_开启，未固定seed。墙钟8秒（不含preflight）、输出32 KiB、CPU6/7秒、AS2 GiB、FSIZE8 MiB、NOFILE128。

**依赖 / env：** Linux；WEB3_ROOT规范绝对根；toolchains/{medusa-v1.5.1/medusa,foundry-v1.10.1/forge,solc-0.8.30/solc,slither-0.11.6/bin/python3}；/usr/bin/{bwrap,prlimit,taskset,flock}。选定toolchains只读重映射到/tools，venv可搬迁性/系统库需目标机验证。

#### solidity_property_test

Offline, time-limited single-file Solidity property fuzzing. testLimit is not a hard call limit.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"source":{"type":"string","description":"Complete single-file Solidity source, including property_ functions."}},"required":["source"],"additionalProperties":false}
~~~

### web3-rpc — 四链共享只读RPC

实现：[入口](<../modules/web3-rpc/src/index.js>)；[模块说明](<../modules/web3-rpc/README.md>)。注册：web3_ethereum / web3_bsc / web3_base / web3_arbitrum。

**输出：** 六方法返回：chainId canonical hex quantity；code even-length hex；balance canonical hex quantity；receipt object或null（仅顶层验证）；storage为32-byte hex；block object或null（必要number/hash/transactions[]字段验证、transactions仅hash）。均为text内RPC result JSON，不是完整RPC包。

**限制：** 固定六方法，无签名/广播/任意RPC/eth_call。参数不能提供endpoint；仅HTTPS443 hostname，无userinfo/IP literal/hash；DNS所有答案须公网并固定所选地址；10秒含DNS、响应≤1 MiB、拒redirect/压缩。address20-byte、hash32-byte、position canonical hex≤uint256字宽；block为tag或canonical hex，默认latest。去敏是启发式，不保证所有短/编码secret无法回显。代码不自动验证endpoint真的属于注册名链。

**依赖 / env：** Node标准库；每注册实例注入WEB3_RPC_URL。预期链Ethereum1/BSC56/Base8453/Arbitrum42161，需实际核对eth_chainId和固定block。源目录只保留一份。

#### eth_chainId

Get the chain ID

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{},"required":[],"additionalProperties":false}
~~~

#### eth_getCode

Get account bytecode

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"address":{"type":"string"},"block":{"type":"string"}},"required":["address"],"additionalProperties":false}
~~~

#### eth_getBalance

Get account balance

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"address":{"type":"string"},"block":{"type":"string"}},"required":["address"],"additionalProperties":false}
~~~

#### eth_getTransactionReceipt

Get a transaction receipt

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"hash":{"type":"string"}},"required":["hash"],"additionalProperties":false}
~~~

#### eth_getStorageAt

Get a 32-byte storage slot

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"address":{"type":"string"},"position":{"type":"string"},"block":{"type":"string"}},"required":["address","position"],"additionalProperties":false}
~~~

#### eth_getBlockByNumber

Get a block with transaction hashes only

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"block":{"type":"string"}},"required":["block"],"additionalProperties":false}
~~~

### web3-proxy — 离线EIP-1967解码

实现：[入口](<../modules/web3-proxy/src/server.js>)；[模块说明](<../modules/web3-proxy/README.md>)。注册：web3_proxy。

**输出：** JSON {evidence,limitations[]}；evidence含source/chainId/contractAddress/block/code:{byteLength,sha256}/storage各slot:{raw,status,address,...}。status=candidate/empty/unknown；high12 bytes非零不猜地址。text和structuredContent均返回。

**限制：** chainId/block number非负uint256，contract20-byte；block恰好number或hash；code≤128 KiB；storage恰implementation/admin/beacon，各32-byte或null；协议行≤1 MiB。候选不等于代理行为或验证实现，不查询beacon implementation。

**依赖 / env：** Node标准库，无env/第三方包/网络/执行。

#### inspect_eip1967

Offline decode of caller-supplied EIP-1967 storage values

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","additionalProperties":false,"required":["chainId","contractAddress","block","code","storage"],"properties":{"chainId":{"type":"string","description":"Non-negative decimal or canonical 0x quantity"},"contractAddress":{"type":"string","description":"20-byte 0x hex address"},"block":{"oneOf":[{"type":"object","additionalProperties":false,"required":["number"],"properties":{"number":{"type":"string"}}},{"type":"object","additionalProperties":false,"required":["hash"],"properties":{"hash":{"type":"string"}}}]},"code":{"type":"string","description":"0x-prefixed even-length code bytes"},"storage":{"type":"object","additionalProperties":false,"required":["implementation","admin","beacon"],"properties":{"implementation":{"type":["string","null"],"description":"32-byte RPC storage value or null if unavailable"},"admin":{"type":["string","null"],"description":"32-byte RPC storage value or null if unavailable"},"beacon":{"type":["string","null"],"description":"32-byte RPC storage value or null if unavailable"}}}}}
~~~

### web3-risk — 假设借贷风险

实现：[入口](<../modules/web3-risk/server.js>)；[模块说明](<../modules/web3-risk/README.md>)。注册：web3_risk。

**输出：** JSON含modelAssumptions[]/baseline/path[]/liquidationThresholds[]；valuation有collateralValue/debtValue/adjustedCollateralValue/netValue/healthFactor/liquidatable；threshold有symbol/status/price/liquidationSide及caveat。内部有理数，输出8位小数；text+structuredContent。

**限制：** 1–32唯一资产、≤128路径快照，每步恰好全部价格；金额非负字符串≤18整数+18小数位，threshold0–1，symbol1–32 ASCII、label1–80。path为固定仓位独立快照，无利息/费用/滑点/深度/清算罚金/预言机/链规则验证。

**依赖 / env：** Node标准库，无env/第三方包/网络/交易。

#### simulate

Offline hypothetical lending economics; no market costs or on-chain verification; never executes transactions.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","additionalProperties":false,"required":["assets","path"],"properties":{"assets":{"type":"array","minItems":1,"maxItems":32,"items":{"type":"object","additionalProperties":false,"required":["symbol","collateral","debt","price","liquidationThreshold"],"properties":{"symbol":{"type":"string"},"collateral":{"type":"string"},"debt":{"type":"string"},"price":{"type":"string"},"liquidationThreshold":{"type":"string"}}}},"path":{"type":"array","maxItems":128,"items":{"type":"object","additionalProperties":false,"required":["label","prices"],"properties":{"label":{"type":"string"},"prices":{"type":"object","additionalProperties":{"type":"string"}}}}}}}
~~~

### web3-flow — 观察转证据图

实现：[入口](<../modules/web3-flow/server.js>)；[模块说明](<../modules/web3-flow/README.md>)。注册：web3_flow。

**输出：** JSON {nodes[],edges[],evidence[]}，确定排序，可交evidence模块；缺省status=unknown；不根据共现/同域名/相似名称推断任何edge。

**限制：** observations≤1000、links≤2000、evidence≤2000；JSON≤1 MiB、depth24、values50000、members10000、string≤16 KiB。非unknown须ref，所有引用及端点须存在；拒常见敏感字段和凭据文本，但不是通用脱敏器。

**依赖 / env：** Node标准库。保留测试使用同级web3-evidence的relative require，因此兄弟目录原名不能改。无env/网络/持久化。

#### build_web3_flow_graph

Convert explicit offline observations and links into an evidence graph; no relationships are inferred.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","required":["observations"],"additionalProperties":false,"properties":{"observations":{"type":"array","maxItems":1000,"items":{"type":"object","required":["id","kind"],"additionalProperties":false,"properties":{"id":{"type":"string"},"kind":{"enum":["page","api","wallet_transaction","chain","contract"]},"status":{"enum":["observed","static","inferred","unknown"]},"evidenceRefs":{"type":"array","items":{"type":"string"}},"source":{},"data":{}}}},"links":{"type":"array","maxItems":2000,"items":{"type":"object","required":["id","type","source","target"],"additionalProperties":false,"properties":{"id":{"type":"string"},"type":{"type":"string"},"source":{"type":"string"},"target":{"type":"string"},"status":{"enum":["observed","static","inferred","unknown"]},"evidenceRefs":{"type":"array","items":{"type":"string"}},"provenance":{},"data":{}}}},"evidence":{"type":"array","maxItems":2000,"items":{"type":"object","required":["id","type"],"additionalProperties":false,"properties":{"id":{"type":"string"},"type":{"type":"string"},"status":{"enum":["observed","static","inferred","unknown"]},"source":{},"data":{}}}}}}
~~~

### web3-project-solidity — 显式多文件Slither

实现：[入口](<../modules/web3-project-solidity/server.mjs>)；[模块说明](<../modules/web3-project-solidity/README.md>)。注册：web3_project_solidity。

**输出：** JSON {exitCode,signal,stdout,stderr}，stdout是Slither JSON字符串；signal=null、exit0或255、JSON.success===true才成功。timeout/output-limit/cleanup未知是tool error。

**限制：** 恰files/main字段；1–32文件、每≤128 KiB、总≤512 KiB、路径≤240字符、协议行≤1 MiB。main映射内；POSIX相对.sol路径；仅./ import解析到映射，禁..、package/remapping、escaped import、文件/目录冲突。lease覆盖preflight至close；墙钟30秒、合并输出1 MiB、cleanup5秒未确认仍持lease；CPU15秒、AS2 GiB、FSIZE16 MiB、NOFILE128、NPROC2048。

**依赖 / env：** Linux；规范绝对WEB3_ROOT；Slither0.11.6/bin/python、Solc0.8.30/solc及完整依赖；/usr/bin/bwrap、/usr/bin/prlimit。工具目录按原主机绝对路径只读挂载，不简单搬迁venv；不读取主机项目/下载包/自动改compiler。

#### analyze_solidity

Analyze a supplied Solidity source mapping with a fixed Slither toolchain.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","additionalProperties":false,"required":["files","main"],"properties":{"main":{"type":"string"},"files":{"type":"object","additionalProperties":{"type":"string"}}}}
~~~

### web3-state-fixture — 未验证状态快照

实现：[入口](<../modules/web3-state-fixture/server.js>)；[模块说明](<../modules/web3-state-fixture/README.md>)。注册：web3_state_fixture。

**输出：** JSON含format:web3-state-fixture/v1、trust:caller-supplied-unverified、chainId/blockNumber/blockHash/source/accounts/canonicalPayloadSha256；地址和storage排序、hex小写、SHA256确定性。text+structuredContent，不是链证明。

**限制：** 1–64 accounts、每≤256 slots、总≤2048 slots；每code≤24576 bytes、总≤128 KiB；nonce uint64，其他decimal uint256；summary1–512 printable，拒常见credential形态；禁重复address/slot，协议行≤1 MiB。只归整提供状态、不执行。

**依赖 / env：** Node标准库，无env/第三方包/网络/存盘；保留测试relative require同级web3-fixture-bridge。

#### create_state_fixture

Organize explicit offline caller-supplied state into an unverified JSON fixture; no network access or execution.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","additionalProperties":false,"required":["chainId","blockNumber","blockHash","source","accounts"],"properties":{"chainId":{"type":"string","description":"Canonical nonnegative decimal uint256"},"blockNumber":{"type":"string","description":"Canonical nonnegative decimal uint256"},"blockHash":{"type":"string","description":"32-byte 0x hex block identifier"},"source":{"type":"object","additionalProperties":false,"required":["summary"],"properties":{"summary":{"type":"string","minLength":1,"maxLength":512}}},"accounts":{"type":"array","minItems":1,"maxItems":64,"items":{"type":"object","additionalProperties":false,"required":["address","code","balance","nonce","storage"],"properties":{"address":{"type":"string"},"code":{"type":"string"},"balance":{"type":"string"},"nonce":{"type":"string"},"storage":{"type":"array","maxItems":256,"items":{"type":"object","additionalProperties":false,"required":["slot","value"],"properties":{"slot":{"type":"string"},"value":{"type":"string"}}}}}}}}}
~~~

### web3-fixture-bridge — 合成快照测试生成

实现：[入口](<../modules/web3-fixture-bridge/server.js>)；[模块说明](<../modules/web3-fixture-bridge/README.md>)。注册：web3_fixture_bridge。

**输出：** 只返回 {sources:[{name,content}],tests:[{name,content}]}，可直接传forge_test；生成FixtureVm.sol和SyntheticSnapshotTest.sol。vm.chainId/roll/etch/deal/setNonce/store并校验提供字段；text+structuredContent。

**限制：** 只接完整规范fixture/v1产物，验trust/metadata/SHA256和规范顺序，不接create原始参数；继承fixture全部限制；生成test≤128 KiB，否则拒绝；协议行≤1 MiB。blockHash仅是来源标识，不重建历史fork、区块环境或验证真实性。

**依赖 / env：** Node标准库和模块内fixture验证，无env/网络/执行；Forge和工具链另行显式调用。

#### fixture_to_forge_test

Generate synthetic partial snapshot test material without network or execution; no claim of chain authenticity or fork.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","additionalProperties":false,"required":["format","trust","chainId","blockNumber","blockHash","source","accounts","canonicalPayloadSha256"],"properties":{"format":{"const":"web3-state-fixture/v1"},"trust":{"const":"caller-supplied-unverified"},"chainId":{"type":"string","description":"Canonical nonnegative decimal uint256"},"blockNumber":{"type":"string","description":"Canonical nonnegative decimal uint256"},"blockHash":{"type":"string","description":"32-byte 0x hex block identifier"},"source":{"type":"object","additionalProperties":false,"required":["summary"],"properties":{"summary":{"type":"string","minLength":1,"maxLength":512}}},"accounts":{"type":"array","minItems":1,"maxItems":64,"items":{"type":"object","additionalProperties":false,"required":["address","code","balance","nonce","storage"],"properties":{"address":{"type":"string"},"code":{"type":"string"},"balance":{"type":"string"},"nonce":{"type":"string"},"storage":{"type":"array","maxItems":256,"items":{"type":"object","additionalProperties":false,"required":["slot","value"],"properties":{"slot":{"type":"string"},"value":{"type":"string"}}}}}}},"canonicalPayloadSha256":{"type":"string","pattern":"^[0-9a-f]{64}$"}}}
~~~

### web3-rpc-compare — 离线双观测比较

实现：[入口](<../modules/web3-rpc-compare/server.js>)；[模块说明](<../modules/web3-rpc-compare/README.md>)。注册：web3_rpc_compare。

**输出：** JSON {status,fields:{chainId,blockNumber,blockHash,code,storage}}，值consistent/conflict/unknown。先同chain，再同height比较blockHash；state需同chain/address/blockHash（storage还同slot）；上下文不匹配为unknown不是虚假conflict。

**限制：** left/right只允许声明字段，可缺失/null→unknown；canonical quantity≤66字符、hash32-byte、address20-byte、data≤65536 bytes；协议行≤256 KiB。不采集数据、不验证RPC签名/证明/共识；consistent不代表真实。

**依赖 / env：** Node标准库，无env/第三方包/网络/持久化。

#### compare_observations

Offline comparison of two caller-supplied observations; no chain authenticity is established.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","additionalProperties":false,"required":["left","right"],"properties":{"left":{"$ref":"#/$defs/observation"},"right":{"$ref":"#/$defs/observation"}},"$defs":{"observation":{"type":"object","additionalProperties":false,"properties":{"chainId":{"type":["string","null"]},"block":{"$ref":"#/$defs/block"},"code":{"$ref":"#/$defs/code"},"storage":{"$ref":"#/$defs/storage"}}},"block":{"type":["object","null"],"additionalProperties":false,"properties":{"number":{"type":["string","null"]},"hash":{"type":["string","null"]}}},"code":{"type":["object","null"],"additionalProperties":false,"properties":{"address":{"type":["string","null"]},"blockHash":{"type":["string","null"]},"value":{"type":["string","null"]}}},"storage":{"type":["object","null"],"additionalProperties":false,"properties":{"address":{"type":["string","null"]},"blockHash":{"type":["string","null"]},"slot":{"type":["string","null"]},"value":{"type":["string","null"]}}}}}
~~~

### web3-browser-offline — 隔离离线HTML渲染

实现：[入口](<../modules/web3-browser-offline/server.mjs>)；[模块说明](<../modules/web3-browser-offline/README.md>)。注册：web3_browser_offline。

**输出：** JSON {text,title,visited,truncated}，近似主文档可见text，不是完整可访问性树；不全面覆盖shadow DOM/frames/CSS生成内容/遮挡/异步稳定性。

**限制：** 仅html≤200000 UTF-8 bytes；协议行≤300000字节、pending≤16；text≤16000 UTF-16、title≤512、访问≤10000文本节点、worker输出≤100000 bytes。Chromium启动8秒/setContent5秒、外层watchdog15秒、cleanup5秒仍持lease至close；CPU12秒/FSIZE10 MiB/NOFILE256/NPROC4096。HTML脚本会执行；routing/SW/WebSocket拦截是纵深防御，Linux网络namespace才是边界；不加--no-sandbox。

**依赖 / env：** Linux；独立可信绝对WEB3_BROWSER_ROOT，内含node_modules/playwright、匹配browsers/和owned0600/nlink1普通锁.web3-browser-offline.lock。Playwright需routeWebSocket（1.48引入），部署者锁定兼容版本；固定/usr/bin/{node,flock,prlimit,bwrap}、Chromium系统依赖及嵌套user namespace。root只读映射到/opt/playwright，不放secret；不下载或fallback。

#### render_html

Render untrusted HTML offline and return bounded visible text.

真实宣告的inputSchema（运行validator附加限制见上）：

~~~json
{"type":"object","properties":{"html":{"type":"string","description":"HTML, maximum 200000 UTF-8 bytes"}},"required":["html"],"additionalProperties":false}
~~~

## Online browser（独立接线，不伪造上游schema）

注册web3_browser：[独立launch入口](<../modules/web3-browser/launch.mjs>)及[manifest](<../modules/web3-browser/manifest.json>)；[配置工具清单](<../config/tool-manifest.json>)同时记录20实例/64工具。与render_html和未迁入的experimental browser-capture不同。

依赖管理员显式准备的 @playwright/mcp **0.0.83**，本仓库不vendor该第三方源码、不自动下载。WEB3_BROWSER_MCP_CLI、WEB3_BROWSER_EXECUTABLE_PATH、WEB3_BROWSER_BROWSERS_PATH、WEB3_BROWSER_WORK_DIR及可选WEB3_BROWSER_PROXY是launch env接口。仅支持native Linux专用非root用户，拒绝WSL；固定headless/sandbox/isolated/block-service-workers/no-webmcp及时间/输出flags，清洁child env、无shell、私有session目录并尝试清理。presence/preflight不证明Chromium sandbox或系统库真实可用；wrapper/process-group清理也不证明逃逸后代被完全隔离。

25 raw allowlist（操作者提供的部署清单，不声称上游默认全集）：

- browser_click
- browser_close
- browser_console_messages
- browser_drag
- browser_drop
- browser_emulate_media
- browser_evaluate
- browser_file_upload
- browser_fill_form
- browser_find
- browser_handle_dialog
- browser_hover
- browser_navigate
- browser_navigate_back
- browser_network_request
- browser_network_requests
- browser_press_key
- browser_resize
- browser_run_code_unsafe
- browser_select_option
- browser_snapshot
- browser_tabs
- browser_take_screenshot
- browser_type
- browser_wait_for

完整inputSchema和每工具output须取**已固定runtime的真实tools/list及运行结果**，本次未启动第三方runtime，因此不伪造inputSchema/输出或可用性。可能执行页面脚本、交互、上传/下载、写入文件或状态，包括browser_evaluate和browser_run_code_unsafe；25-name allowlist不是通用只读、授权origin/scope或全部egress防护。操作者需实际核对tools/list并限定授权范围。缺失runtime不得静默npx安装或替换浏览器实现。

## 复现与验证覆盖

从仓库root运行：

~~~sh
node modules/run-tests.mjs
node modules/inspect-contracts.mjs
~~~

[离线测试入口](<../modules/run-tests.mjs>)逐包cwd跑保留测试，并移除native roots/Foundry配置/operator RPC env/NODE_OPTIONS以免误用本机工具链。2026-12-11本次 **Windows / Node v24.21.0：16包，128 tests，128 pass，0 fail，0 skip**。涵盖输入、协议、边界构造、mock DNS/HTTPS及lease/cleanup；adapter原测试只开关临时loopback HTTP。未发真实外网请求、模型调用、链审计，未执行Forge/Slither/Medusa/Playwright渲染；Node26本次未执行。Linux真实隔离、native工具链和online browser必须目标部署环境另验。

编译器版本受限、unsupported import、缺失依赖、无测试/属性、timeout/truncated、清理未确认、未知链和历史状态都不能写成通过。state_fixture→fixture_bridge→foundry仅partial synthetic snapshot，不是历史fork/完整交易环境/收益复现；economics/risk不提供完整MEV、市场深度或盈利结论。
