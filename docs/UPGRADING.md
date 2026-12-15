# 升级与兼容说明 / Upgrade notes

> **English summary** — These changes exist only on the Unreleased branch; the package remains
> `0.1.0` and no new version has been published. Impact now uses evidence-aware effective confidence,
> deterministic bounded multi-path exploration, unique-node trust and additive API annotations.
> Browser previews are read-only tab memory, never a persisted server import. Local acceptance is
> recorded in the [acceptance report](<WORKBENCH-ACCEPTANCE.md>), with explicit coverage and tool
> limitations; it is not hosted CI, release or deployment verification.

## 状态：仅 Unreleased，不是已发布升级包

[package.json](<../package.json>) 的版本仍是 `0.1.0`。[CHANGELOG](<../CHANGELOG.md>) 将本轮变更记录在 **Unreleased**；没有新版本、tag、镜像或部署。下面描述当前分支契约，不表示旧的 `0.1.0` 发布物已包含修复。

**本地验收已记录。** 工程门禁、隔离生产构建、根路径与 `/toposky` 静态 demo、真实浏览器任务、独立视觉/UX 评审与修正复验见[验收报告](<WORKBENCH-ACCEPTANCE.md>)。具体覆盖范围与工具限制以报告为准；reset 的独立实走不改写早先未完成的过程 helper 报告，CSS 阅读放大不是浏览器原生缩放。不要在各文档重复固定测试总数。托管 CI 仍受账户 billing 限制，单列为未完成的远端验证，而不是代码测试失败或“全部 CI 成功”。

保留 GitHub banner 和旧专题素材，新增本轮真实运行的虚构工作台、手机、候选范围与接入截图；素材与本地验收边界见[验收报告](<WORKBENCH-ACCEPTANCE.md#展示素材>)。本地预览不等于在线 demo 已上线。

## 1. 证据与有效 confidence

录入值不被自动重写；影响传播使用 [evidence.ts](<../src/lib/evidence.ts>) 的 `effectiveConfidence`：

| 关系记录 | 新有效强度 |
|---|---|
| 缺 `confidence` | `doubtful`，表示未评估，不再由 impact 默认为 `low` |
| `verdict=supports` | 保留录入强度，不自动升至 `high` |
| 无 evidence、无 verdict、`weak` 或 `absent` | 至多 `low`，更低的 `doubtful` 保留 |
| `verdict=refutes` | 一律 `doubtful`，保留为反证待核候选，不当作已确认依赖事实 |

`absent` 仅为按此来源未检索到，不是依赖不存在的结论。`verified` 只表示已录入 verdict，不是工具重新扫描；`supported` 只表示全路径有支持记录。兼容 `committable` / `trustCommittable` 名字保留，但只说明存在全程 `high + supports` 的录入路径，不是发布保证或认证。

`hasLocator` 单列出处是否可定位；即使强支持路径仍应检查引用与新鲜度。缺 ref 当前不改变兼容强度、也不会自行加入 `reviewFlags`。无证据和反证必须分开。

**迁移建议：** 对比新旧统计时不要直接沿用旧阈值；检查原先无支持记录的 `high/medium` 边及缺 confidence 的关系，补充人工核实记录。无需为了恢复旧数字修改事实。

## 2. 多路径、距离与 coverage

[impact.ts](<../src/lib/impact.ts>) 不再 first-arrival wins；在指定深度 1–3 内有界探索上下游简单路径，排序为：

1. 有效最弱一环强度最强；
2. 同强度时更短路径；
3. 同长度时稳定的关系 ID 序列，再按节点 ID。

所以代表路径 `depth` / API `distance` 是**选定强优先路径的长度，不保证最短图距离**。不能再据其值推导最短拓扑层级。节点 `paths` 保存已探索的各条路径和独立证据注解；`needsReview` / `reviewFlags` 聚合所有已探索路径。强路径不核销另一路的 `absent/refutes`，不可把一条路径的 confidence 与另一条的 evidence 拼成“强支持”。

- `alternative-needs-review`：其他路径仍待查。
- `conflicting-path-evidence`：支持记录与反证路径同时存在。
- `exploration-incomplete`：达到探索限制，已展示节点也不能被当成完整结论。

默认**每方向 10,000 条候选路径上限**；`coverage` 含 `complete`、`exploredPaths`、`limit`、上下游分项及 `ignoredDanglingRelations`。`complete=false` 时输出仅为已探索候选下界，不可声称全量，也不可据缺失推断无依赖。`complete=true` 只代表当前图谱在该深度内探索完整，不表示外部系统已全部采集。

`trust` 按上游 ∪ 下游**唯一节点**的最佳路径去重、不含 focus。两个方向仍可显示同一节点，但方向条目长度不可相加为总数。环/自环不重复进入简单路径，也不会将分析对象纳入 trust。悬空关系被忽略并报告，不生成虚构节点。

业务流程 `process.systems` 仍按节点 ID 匹配，不自动展开系统注册表；仓库 `systems` 与负责人数量也仍指节点。它们不是本轮已修复的系统粒度转换。

## 3. 路径 API：保留 envelope，新增字段

[HTTP API](<API.md#metadata-level-impact>) 保留 `GET /api/impact?id=...&depth=...`、原顶层 envelope、`distance` / `via` 与 summary 字段；新增：

- 顶层和 summary 的 `coverage`、summary 的 `validFocus`。
- 上下游条目的 `depth`、`nodeIds`、`relationIds`、`confidence`、`weakestRelationId`、`evidenceState`、`verified`、`supported`、`committable`、`refuted`、`hasLocator`、`paths`、`needsReview`、`reviewFlags`。
- 直接关系 `contracts[]` 的 `relationId` 与共享 `evidence` 视图。

这是字段兼容新增，但**confidence、distance 和 trust 的语义/数字已变化**。严格响应解码器需容忍新字段；不要宣称旧客户端的结果判断完全兼容。数据读取/计算异常返回经清理的 `IMPACT_DATA_ERROR`，不会把文件路径或 JSON 片段传给客户端。

API 分析服务器配置的数据；浏览器 file-preview 由页面本地计算，不上传给 API。静态 demo 没有这些 HTTP 路由。API `nodeIds` 仍为从 focus 开始的探索顺序；UI 与 Markdown 材料展示上游箭头时逆序节点（材料中的关系 ID 也逆序），使箭头沿真实登记的调用方 → 依赖方向，下游顺序不变。显示转换不改变 API 数组或路径强度。

## 4. Source、只读预览与 store 内部接口

[store](<../src/services/topology.ts>) 与 [hook](<../src/hooks/useTopology.ts>) 统一发布数据、来源、错误及加载状态：

```ts
source: {
  kind: 'demo' | 'server' | 'file-preview'
  display: string
  readonly: boolean
  version: string | null
}
status: 'idle' | 'loading' | 'ready' | 'error'
```

- 正常服务器 GET 的 `X-Topology-Demo: 1` fallback 也映射为 **demo / readonly**；静态 demo 与 file-preview 同样禁止客户端 save，直接返回 `success=false`，不发送 PUT。
- `/connect` 文件/粘贴预览最多 5 MiB UTF-8，只有校验成功才原子切换；失败保留原数据与来源。
- 预览仅在当前标签页应用内存：不上传、不写服务器、不写 `localStorage/IndexedDB`；内部导航保留，刷新/完整重载/关页失效，其他标签页不共享。
- 普通 `refresh()` 保留预览，不联网；显式 `resetPreview({confirmed:true})` 才丢弃并恢复来源。静态 demo 恢复内置样例，普通服务器重新 GET；失败停止 loading，明确重试，不自动循环。
- 缺失版本头或 save 版本会清除旧版本；旧的在途 GET/save 响应不能覆盖新预览。

原 `fetchTopology(force?)` / `loadTopology(force?)` / `saveTopology(data,opts?)` 签名保留。
`getTopologySnapshot()` / `getTopologyServerSnapshot()` **从原始数据/null 变为完整稳定快照对象**；直接消费内部 store 的代码需更新。完整用法见[接入教程](<GETTING-STARTED.md#供-ui-消费的共享接口>)。

这些是**客户端来源约束，不是服务器鉴权**；直接调用普通服务器 HTTP 写接口仍需外部访问控制。预览不是持久实例，不拥有服务器历史/快照。持久化需单独维护私有实例 JSON。

## 5. Shape guard 与仍未解决的写入问题

runtime/CLI 共用 [基础 shape/container 守卫](<../src/lib/topologyShape.ts>) 后再跑业务校验，阻止已知字段类型错误、畸形嵌套、非网页 URL 协议。它不获取链接、不是完整 JSON Schema 执行，也不证明输入来源、事实、法律合规或安全认证。缺证据等仍为提醒，不一律升级为硬错误。

[当前限制](<LIMITATIONS.md#saving-git-audit-and-concurrent-edits>) 仍保留：多人 compare/write/commit 无完整事务、Git 失败未完整透传且 UI 根据 version 而非 committed 反馈、快照/索引未原子锁定、restore 未调用拓扑校验且无冲突检查/审计提交。新 preview guard 不等于 restore 已获得完整 schema 验证。

部署前自行设置访问限制、认证和 HTTPS；这些是个人开源项目的实际安全边界，不默认引入特定公司的审批制度。

## 6. 验证与发布分开

本轮本地结果已记录在[验收报告](<WORKBENCH-ACCEPTANCE.md#工程门禁>)，含实际分支/基线、虚构数据、命令与隔离构建边界；复验时应记录当前工作树，不把报告自动沿用到之后的改动。常用复验命令如下，具体构建参数和执行方式以报告为准：

```bash
npm run validate
npm run tsc
npm run lint
npm test
npm run build
# 如验收静态 demo，使用匹配的 base-path 构建后检查：
NEXT_PUBLIC_BASE_PATH=/toposky npm run build:demo
npm run check:demo -- --base-path /toposky
```

上面是复验命令清单；已执行的本地工程、构建与浏览器结果由[验收报告](<WORKBENCH-ACCEPTANCE.md>)统一记录。本次文档状态同步仅检查 Markdown 本地链接目标与指定文档 diff，未另行读取真实实例、跑全量测试/build、安装、提交或推送。

[Release workflow](<../.github/workflows/release.yml>) 在推送 `v*` tag 时会自动校验、推送 GHCR 镜像并创建 GitHub Release。**本轮绝不发 tag、镜像或部署。** 后续发布需另外明确授权，并按[发布文档](<RELEASING.md>)核对本地与远端结果；CI billing 锁、构建通过、浏览器验收及线上可用性必须分别报告。
