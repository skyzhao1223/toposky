<div align="center">

<img src="docs/assets/brand/banner.png" alt="TopoSky" width="900">

<p><a href="README.md">English</a> · <strong>简体中文</strong></p>

[![CI](<https://github.com/skyzhao1223/toposky/actions/workflows/ci.yml/badge.svg>)](<https://github.com/skyzhao1223/toposky/actions/workflows/ci.yml>)
[![License](<https://img.shields.io/badge/license-Apache--2.0-blue>)](<LICENSE>)
[![Node](<https://img.shields.io/badge/node-%E2%89%A522.18-brightgreen>)](<package.json>)

</div>

**用一份 JSON 维护系统关系、记录关系证据、圈定候选复核范围。**

TopoSky 是可自托管的依赖工作台。从一个具体变更出发，查看服务周围的关系，读清出处与核实记录，再整理需要复核的上下游、业务流程和负责人。数据保存在 JSON 中，不需要数据库；图谱与证据由你提供和维护。

| 从哪里开始 | 能得到什么 |
|---|---|
| [体验虚构任务](<#体验虚构任务>) | 审批引擎调整数据库连接 → 查关系依据 → 看候选复核范围 |
| [接入最小 JSON](<#接入最小-json>) | 三节点样例，在当前标签页内存中校验、只读预览 |
| [自托管持久实例](<#接入自己的数据>) | 私有实例文件、部分元数据编辑与可选 Git 审计 |

界面目前为**中文**。本轮工作台变更仅在 **Unreleased 分支**，[包版本](<package.json>)仍为 `0.1.0`，尚未发布新版本。本地工程门禁、实际浏览器走查与验证边界见[验收记录](<docs/WORKBENCH-ACCEPTANCE.md>)，兼容变化见[升级说明](<docs/UPGRADING.md>)。

## 体验虚构任务

需要 **Node 22.18 或更新版本**及 npm。在新克隆的仓库中执行：

```bash
git clone https://github.com/skyzhao1223/toposky.git
cd toposky
npm install
npm run dev -- --hostname 127.0.0.1
```

打开 <http://127.0.0.1:3000>。没有实例数据或显式路径配置时，服务器回退读取[内置虚构样例](<examples/demo/topology.json>)，来源为 **demo / 只读**。先核对页面数据来源及 `npm run data:status`；已有数据和环境变量优先，不要把自己的实例当成演示数据。这是本地体验流程，不代表在线 demo 已上线。

**虚构任务：审批引擎准备调整数据库连接。**

1. 在首页工作台（`/`）确认来源是 **虚构数据 · 只读**，点击 **开始复核**。这条可跳过的导览仅针对内置虚构任务，不会套用到同名用户数据。
2. 在关系图或 **关系列表** 选择 **审批引擎 → MySQL**（`approval-api → mysql`），核对两端和方向；点击 **展开完整依据**，阅读来源、核实记录与契约。样例中的记录均为虚构。
3. 点击 **查看候选范围**，进入 **候选影响复核**（`/impact`）。默认探索两层，可调整至 1–3 层；查看去重候选数、上下游方向条目、多条路径，以及 **需复核** 筛选和路径最弱边的依据。
4. 如需带走材料，点击 **导出复核材料**。Markdown 材料用于逐项核查，不是故障预测、审批记录或“全部依赖已采集”的证明。

可以随时跳过或退出导览。导览只更新本地交互状态，不改拓扑或证据结论；强支持路径也不会自动核销另一路径的待查或反证。

## 接入最小 JSON

打开 **JSON 接入**（`/connect`），点击 **填入虚构样例**，或下载[三节点最小 JSON](<examples/minimal/topology.json>)。支持选择本地 JSON 文件或粘贴内容，单份输入上限为 **5 MiB（UTF-8 字节）**。选择文件不是上传，也不会立即替换图谱；点击 **校验并预览** 成功后才切换。

成功后数据来源变为 **file-preview / 只读**。选择一个节点，点击 **查看这个节点的影响**，继续使用同一份内存数据。

- 内容只在**当前标签页的应用内存**中处理：不上传、不调用 PUT、不写服务器、不写 `localStorage` / `IndexedDB`。客户端内部导航可继续查看；刷新、关闭标签页或完整重新打开页面即失效，其他标签页不共享。
- 校验失败保留原有数据与来源。基础 shape/container 守卫和共享业务校验**不是完整 JSON Schema 验证**，也不是对证据的独立核验。
- file-preview、静态 demo 和服务器返回的 demo 来源都不能保存。**丢弃预览，恢复服务器**（静态 demo 为 **恢复虚构样例**）需要确认；普通刷新数据不会暗中丢弃预览。恢复加载失败会明确报错，需手动重试。

最小样例刻意展示 `supports`、`absent`、`refutes`：**`absent` 是按该来源没找到，仍待查；`refutes` 才是有反证。** `supports` 也只是录入的支持记录，不代表工具刚刚重新核验。字段与详细边界见[最小 JSON 教程](<docs/GETTING-STARTED.md>)。

## 接入自己的数据

浏览器预览与服务器持久化是两条独立路径。需要保存时，维护自己的实例 JSON，放在已忽略的默认实例目录，或仓库外的私有目录/私有数据仓库。不要把真实系统名、域名、团队和仓库地址放进[公开样例](<examples/demo/topology.json>)、截图、issue 或 PR。

请在 **TopoSky 仓库根目录**初始化并启动同一个私有目录：

```bash
TOPOLOGY_DATA_DIR=../my-topology-data npm run data:init
TOPOLOGY_DATA_DIR=../my-topology-data npm run validate
TOPOLOGY_DATA_DIR=../my-topology-data npm run dev -- --hostname 127.0.0.1
```

初始化复制虚构样例，不覆盖已有文件。按[数据模型](<docs/DATA-MODEL.md>)和 [JSON Schema](<topology.schema.json>)逐步替换自己的节点、关系与业务流；能定位的证据尽量记录出处和观察时间，阅读校验提醒与[治理口径](<docs/GOVERNANCE.md>)。

| 输入 / 功能 | 当前状态 |
|---|---|
| 本地 JSON 文件 / 粘贴 JSON | 标签页内存只读预览，不是服务器导入 |
| 私有实例 JSON | 服务器持久数据，编辑后先校验 |
| 元数据 UI | 可写服务器来源可编辑部分字段；关系证据和可信度目前只读 |
| Backstage 目录 | 已有 CLI 导入/导出可复用；导入默认 dry-run，确认[映射与信息损失](<docs/BACKSTAGE.md>)后才加 `--apply` |
| CSV 导入、自动采集/依赖发现、云同步 | **尚未实现**，不是当前输入方式 |

**系统拓扑**（`/topology`）、**业务流程**（`/processes`）、**资产目录**（`/assets`）、**元数据**（`/metadata`）是同一份图谱的其他视图。环境状态来自登记元数据，不是实时探针；业务流视图不执行工作流。

### 数据来源与保存

客户端提供来源 `kind`（`demo` / `server` / `file-preview`）、显示名、只读状态、Git 版本，以及 `idle/loading/ready/error` 加载状态。`server` 不代表真实或已核验：复制到实例的样例仍是虚构。缺失、损坏或结构不合法的服务器拓扑返回 **503**，不伪装成健康空图；失败会结束 loading，明确重试才重新加载，不要保存空图来“修复”读取失败。

`TOPOLOGY_DATA` 指定单文件，优先于 `TOPOLOGY_DATA_DIR`。未设置时先读默认实例，再尝试旧布局或内置 demo 回退；显式路径缺失不会回退示例。数据与快照应使用一致的路径设置，见[环境变量示例](<.env.example>)。`data:init` 不加载 `.env`，所以上述命令显式传入目录。

修改实例 JSON 后，使用相同路径变量运行 `npm run validate`、`npm run data:status`、`npm run report:quality`，再刷新。保存成功不等于 Git 提交成功；可选私有 Git 审计及条件版本检查见[工程约定](<docs/ENGINEERING.md>)和 [HTTP API](<docs/API.md>)。

### 生产与容器路径

```bash
npm run build
npm start -- --hostname 127.0.0.1

# 默认 Compose 挂载：先初始化 ./data。
npm run data:init
docker compose up --build
```

容器仅在真正为空的默认 `/data` 卷初始化虚构样例，不覆盖已有内容，也不初始化自定义显式路径。Linux 挂载需允许 UID 1001 写入；当前 runtime 镜像没有 Git。默认 npm 服务命令与 Compose 宿主端口绑定回环。**应用没有内置登录鉴权**：接入敏感数据或远程开放前，自行限制网络访问、配置认证和 HTTPS，同时保护读写接口。见[安全说明](<SECURITY.zh-CN.md#数据敏感性重要>)与[部署约定](<docs/ENGINEERING.md>)。

也可构建[本地只读静态 demo](<docs/ENGINEERING.md#演示构建>)：没有 HTTP API，本地 file-preview 可用，服务器保存、历史与快照不可用。公开 demo 部署仍待验证；本轮 Unreleased 工作不发 tag、不发布镜像、不部署。

## 截图

**围绕一个服务，看清登记方向，再查看每条关系的依据。**

![依赖工作台：严格虚构数据](<docs/assets/screenshots/workbench.png>)

| 候选影响复核 | 最小 JSON 接入 |
|---|---|
| ![候选复核清单](<docs/assets/screenshots/review-scope.png>) | ![本次内存预览入口](<docs/assets/screenshots/connect.png>) |

[查看手机关系列表](<docs/assets/screenshots/workbench-mobile.png>) · [系统拓扑视图](<docs/assets/screenshots/topology.png>) · [业务流程目录](<docs/assets/screenshots/processes.png>)。

工作台、候选页与接入页截图来自本轮真实运行的未发布版本，使用[虚构数据](<examples/demo/topology.json>)。拓扑与流程图为保留的较早辅助素材；截图不是线上部署。验收与剩余验证边界见[本地记录](<docs/WORKBENCH-ACCEPTANCE.md>)。

## 当前边界

- **候选复核，不是故障预测。** 路径强度统一结合证据与可信度；缺 confidence 为 `doubtful`，没有 `supports` 至多 `low`，`refutes` 保留为反证待核候选，不当作已确认依赖事实。
- **有界多路径探索。** 有效强度最强路径优先，同强度短路径优先，再按稳定 ID；跳数是选定路径长度，不保证最短图距离。`paths` / `reviewFlags` 保留其他路径；`trust` 按唯一节点去重、不含分析对象。`coverage.complete=false` 时只能说已探索候选下界。
- **保存、审计与恢复不是多人事务。** 条件 Git 版本检查、提交失败反馈与恢复仍有边界；恢复不走普通拓扑校验，也不产生审计提交。独立备份，协调写入者。
- **证据由使用者维护。** 不做自动发现、源码核验或实时监控；shape 校验通过、字段填写完整或 confidence 标签都不是正确性、安全或法律合规认证。

[限制说明](<docs/LIMITATIONS.md>)记录真实未解决问题，[升级说明](<docs/UPGRADING.md>)记录本轮已变更口径。本地校验与托管 CI 要分开：当前托管 CI 受账户 billing 限制，不能把未运行当成代码测试失败或成功。[本地验收记录](<docs/WORKBENCH-ACCEPTANCE.md>)列出已验证工作树与剩余边界，不将本地通过写成远端 CI 或部署成功。

## 深入文档

| 想了解什么 | 文档 |
|---|---|
| 最小 JSON 与预览存储边界 | [接入教程](<docs/GETTING-STARTED.md>) |
| 本轮未发布变更与兼容 | [升级说明](<docs/UPGRADING.md>) |
| 字段、枚举和示例 | [数据模型](<docs/DATA-MODEL.md>) · [JSON Schema](<topology.schema.json>) |
| 证据和人工复核规则 | [数据治理](<docs/GOVERNANCE.md>) |
| 接口与保存协议 | [HTTP API（英文）](<docs/API.md>) |
| 已知缺陷与使用边界 | [当前限制（英文）](<docs/LIMITATIONS.md>) |
| 命令、开发与部署 | [工程约定](<docs/ENGINEERING.md>) · [架构](<docs/ARCHITECTURE.md>) |
| 现有目录导入/导出 | [Backstage 互通](<docs/BACKSTAGE.md>) |
| 单独授权的发布流程 | [发布文档](<docs/RELEASING.md>) |

完整清单见[文档索引](<docs/README.md>)；专题文档多数仍为中文正文与英文摘要。

## 贡献

问题和需求见 [Issues](<https://github.com/skyzhao1223/toposky/issues>)，使用讨论见 [Discussions](<https://github.com/skyzhao1223/toposky/discussions>)。复现使用虚构数据，不上传真实拓扑、凭证或内部地址。

改动前读[贡献指南](<CONTRIBUTING.zh-CN.md>)和[工程规范](<AGENTS.md>)；安全问题按[安全说明](<SECURITY.zh-CN.md>)私下报告。社区行为约定见[行为准则](<CODE_OF_CONDUCT.zh-CN.md>)，各社区文档保留中英文版本。

### 贡献者

- [@skyzhao1223](<https://github.com/skyzhao1223>) — 项目发起与维护

## 后续优先事项

- 补齐原子保存、多人冲突检查、恢复校验与提交失败反馈。
- 增加自动证据源接入示例及「登记关系与观测结果」差异报告。
- 探索多实例和只读分享，补全英文专题文档，验证公开 demo 部署。

以上是方向，不是已有功能。个人开源项目采用与风险相称的发布检查，不默认引入特定公司的审批流程。

## Star 历史

<a href="https://star-history.com/#skyzhao1223/toposky&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=skyzhao1223/toposky&type=Date&theme=dark" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=skyzhao1223/toposky&type=Date" width="600" />
  </picture>
</a>

## 许可证

代码与虚构示例采用 [Apache-2.0](<LICENSE>)。第三方署名见 [NOTICE](<NOTICE>)，[完整生产依赖清单](<THIRD_PARTY_NOTICES.md>)包含传递依赖与平台可选包，包括 EPL、LGPL、Python-2.0 和 CC-BY 组件；镜像与静态演示附带许可声明。真实实例数据不随代码发布，其授权与处理由部署方负责。
