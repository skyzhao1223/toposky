# 文档索引

> **English summary** — Start with the three routes in the bilingual README: fictional task,
> minimal JSON preview, then persistent self-hosting. GETTING-STARTED covers preview/storage;
> UPGRADING records Unreleased changes, API documents contracts and LIMITATIONS preserves actual
> remaining gaps. Contributors also need ENGINEERING and GOVERNANCE.

## 先选择路径

1. **体验虚构任务：** [English README](<../README.md#1-try-a-fictional-change>) / [中文 README](<../README.zh-CN.md#体验虚构任务>)：审批引擎调整数据库连接 → 查关系依据 → 看候选复核范围。
2. **接入三节点 JSON：** [接入教程](<GETTING-STARTED.md>)：file-preview 仅当前标签页内存/只读，不上传、刷新失效，确认 reset 才恢复来源。
3. **维护持久实例：** [自有数据](<../README.zh-CN.md#接入自己的数据>)与[工程约定](<ENGINEERING.md>)：私有 JSON、已有 Backstage import/export、可选 Git 审计。CSV/自动采集/云同步不是当前支持能力。

## 专题清单

| 文档 | 适合谁 | 讲什么 |
|---|---|---|
| [GETTING-STARTED](<GETTING-STARTED.md>) | 第一次接入的人 | 最小 JSON、输入校验、来源状态、只读内存与 reset |
| [UPGRADING](<UPGRADING.md>) | 升级分支 / API/store 消费者 | Unreleased evidence/impact/coverage/API/store 变化与验收状态 |
| [WORKBENCH-ACCEPTANCE](<WORKBENCH-ACCEPTANCE.md>) | 使用者 / 维护者 | 本地命令、构建、真实交互、评审修正与未覆盖边界 |
| [DATA-MODEL](<DATA-MODEL.md>) | 维护数据的人 | 字段、枚举、方向、词表与校验 |
| [GOVERNANCE](<GOVERNANCE.md>) | 数据负责人 / 评审者 | 覆盖率断言、机制判定、无证据≠反证与人工复核 |
| [API](<API.md>)（英文） | 接口接入者 | 请求/响应、新增路径字段、保存和恢复边界 |
| [LIMITATIONS](<LIMITATIONS.md>)（英文） | 部署者 / 数据维护者 | 实际未解决缺陷、已变化的旧限制、操作建议 |
| [ENGINEERING](<ENGINEERING.md>) | 贡献者 | 环境、命令、数据分离、开发/验收/发布边界 |
| [ARCHITECTURE](<ARCHITECTURE.md>) | 想改代码的人 | 数据流、结构、设计决策与部署形态 |
| [BACKSTAGE](<BACKSTAGE.md>) | 已有目录的人 | 当前可复用 CLI 导入/导出、映射与信息损失 |
| [RELEASING](<RELEASING.md>) | 维护者 | 公开导出、独立授权的发布检查 |

## 当前状态

本轮仅 **Unreleased**；[包版本](<../package.json>)仍为 `0.1.0`，没有新发布。**本地验收已记录**：工程门禁、隔离生产构建、根路径/子路径静态 demo、浏览器交互与独立评审后的复验见[验收报告](<WORKBENCH-ACCEPTANCE.md>)；具体覆盖与工具边界以报告为准，不重复固定测试总数。当前 `main` 提交已通过托管 CI、Docker 冒烟与 Pages 演示构建；这不代表发布或部署成功。

新工作台/手机/候选范围/接入截图来自本轮真实运行的虚构数据；旧专题素材保留但不作为新界面验收证据。独立评审、修正复验与 CSS 阅读放大（非浏览器原生缩放）的边界见[验收报告](<WORKBENCH-ACCEPTANCE.md>)。在线 demo 仍未由本轮部署验证。`v*` tag 会触发自动发镜像/Release，本轮不发 tag、镜像或部署。使用真实实例前同时阅读[限制](<LIMITATIONS.md>)与[安全说明](<../SECURITY.zh-CN.md>)；客户端只读 guard 不等于服务端鉴权，shape guard 也不是完整 Schema 或认证。

项目入口：[English](<../README.md>) · [简体中文](<../README.zh-CN.md>)；贡献方式：[中文](<../CONTRIBUTING.zh-CN.md>) / [English](<../CONTRIBUTING.md>)。
