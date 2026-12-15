# 用最小 JSON 开始

Toposky 展示已有的拓扑与证据记录，并按它们分析影响；它不会因为导入一个 JSON 就自动扫描代码、发现真实依赖或同步到云端。

## 路径一：只在浏览器中预览（推荐先试）

1. 打开应用的 `/connect`（「JSON 接入」）。接入页自身不会自动请求服务器拓扑。
2. 点击「下载虚构最小 JSON」，或「填入虚构样例」。下载使用打包的 [最小样例](../examples/minimal/topology.json) 与浏览器 Blob，不依赖额外静态路径。样例的节点、接口与证据均严格虚构。
3. 选择本地 JSON 文件，或切到「粘贴 JSON」。单份输入最多 **5 MiB（UTF-8 字节）**。选择文件、填入样例不会立即替换数据；空文件、非法 JSON、`null`、错误结构和悬空关系都不能进入预览。
4. 点击主操作「校验并预览」。引用、枚举和证据提醒统一由现有 `validateTopology` 生成。语法错误能定位时会显示行号；业务错误显示字段/索引，不能保证精确到源文件行。
5. 校验成功后，当前数据源变成 **file-preview / 只读**。页面显示节点、关系及支持/待查/反证记录数量；提醒不等于硬错误，尤其要阅读待复核的证据。
6. 选择节点，点击「查看这个节点的影响」，客户端导航到 `/impact?node=<节点 id>`，同一应用内存数据继续可用。
7. 要退出预览，点击「丢弃预览，恢复服务器」（静态演示为「恢复虚构样例」），并确认。此前的预览不会被发送；若服务器加载失败，页面明确报错，点击「明确重试」才重试。

### 必须理解的存储边界

- 导入文件和粘贴内容仅进入**当前标签页的应用内存**，不上传、不调用 PUT、不写服务器、不写 `localStorage` / `IndexedDB`。
- **刷新页面、关闭标签页或完整重新打开页面会丢失预览**。客户端内部导航可继续查看；其他标签页不会自动共享。
- file-preview 禁止保存；静态演示也只读。普通刷新数据操作不能隐式丢弃预览，必须显式确认恢复来源。
- 失败的校验保留原数据与原来源元数据；不会用空图覆盖已有图谱。
- 静态站没有服务器 API；本地预览仍可用，但保存、版本快照、历史回滚不可用。
- 页面其他功能可能读取服务器自身的历史/快照；本流程没有把这些服务端能力扩展到预览数据。

## 最小数据怎么写

顶层至少包含 `nodes` 和 `relations` 数组。一个无关系的节点可从下面开始：

```json
{
  "nodes": [
    {
      "id": "fictional-service",
      "name": "虚构教学服务",
      "description": "不对应真实系统",
      "category": "application",
      "layer": "application"
    }
  ],
  "relations": []
}
```

节点需提供字符串 `id`、`name`、`description`，为关系填写唯一 `id`、存在的 `source` / `target`、`relationType`；推荐填写 `contract` 和 `evidence`。业务流需包含 `steps` 数组，流程目录需有对应的嵌套数组，不能用 `null` / 对象替代它们。完整字段与枚举见 [数据模型](DATA-MODEL.md)。runtime 与 CLI 先调用同一个基础类型/容器守卫，随后执行既有业务校验；缺失证据/分层等仍只是提醒。这不是完整 JSON Schema 验证，也不证明数据来自真实采集。节点/环境 URL 和链接拒绝 `javascript:` / `data:` / `file:` 等非网页协议；校验与预览不会自动获取所填地址。

[三节点最小样例](../examples/minimal/topology.json) 包含三种刻意不同的证据记录：

| 记录 | 正确解读 |
| --- | --- |
| `supports` | 有支持记录；强度还须结合 `confidence`，并非导入时重新核实 |
| `absent` | 按该来源未检索到，仍需检查；**不等于不存在** |
| `refutes` | 有明确反证，应复核/删除/降级；不可以「没找到」代替反证 |

样例出处明确标为不存在的教学材料，**不能当作真实核验结果或对外承诺**。证据与影响口径由已有共享模块计算，接入页没有另写统计规则。

## 路径二：维护本地服务器实例（与浏览器预览分开）

需要持久化时，在自己的私有环境中维护实例 JSON，而不是尝试「保存」file-preview。

```bash
npm install
npm run data:init
# 初始化的默认实例目录为 ./data；不会覆盖已有文件。
# 在私有环境手工编辑实例 topology.json，勿把真实数据放进 examples/。
npm run validate
npm run dev
```

Node 需 ≥ 22.18。自定义目录可显式设置 `TOPOLOGY_DATA_DIR`；单文件可用 `TOPOLOGY_DATA`，详情见 [工程约定](ENGINEERING.md) 与 [环境变量示例](../.env.example)。真实数据只能放 gitignore 的实例目录或仓库外，勿提交到公开代码仓库。

当前应用 `/api/topology` 的 GET 读取配置好的实例（也可能是只读虚构回退来源），PUT 校验并写回服务器实例；客户端会读取 `X-Topology-Source` / `X-Topology-Demo` / `X-Topology-Version`。服务器来源可写时，现有元数据编辑功能才可调用保存；服务器是否产生 Git 审计取决于实际配置，不能承诺每次保存必有 Git 提交。**接入页从不调用 PUT**。

没有登录鉴权、自动采集或云同步；不要直接暴露含真实数据的服务。生产使用需自行配置访问限制、认证与 HTTPS，参阅 [安全说明](../SECURITY.zh-CN.md)。

## 供 UI 消费的共享接口

`useTopology({ autoLoad?: boolean })` 保持原有 `data` / `loading` / `error` / `refresh()`；新增：

- `source: { kind: 'demo' | 'server' | 'file-preview', display: string, readonly: boolean, version: string | null }`。
- `status: 'idle' | 'loading' | 'ready' | 'error'`。失败后的 `loading=false`；不会自动循环请求。`data` 为上次有效数据，未加载时为 `{ nodes: [], relations: [] }`，不能据此把失败解释为健康空图。
- `loadPreview(text, display?)`：同步返回 `{ ok, errors, warnings, data? , line? }`。只有 `ok=true` 才原子切换；无网络/持久化副作用。
- `resetPreview({ confirmed: true })`：返回恢复来源的 `Promise<TopologyData>`；确认后丢弃预览，静态 demo 载入打包样例，否则 GET 服务器。未确认会拒绝且保留预览。
- `refresh()`：明确重试服务器/演示来源；在 file-preview 时保留预览且不联网。

模块方法为 `loadTopologyPreview` / `resetTopologyPreview`。`getTopologySnapshot()` 与 `getTopologyServerSnapshot()` 返回稳定的 **完整快照对象**，不再直接返回数据/null；这是本次 hook 内部接口升级。快照未变化时对象引用不变；数据、元数据、错误、加载状态统一发布，使 `useSyncExternalStore` 能消费错误变化。

原有 `fetchTopology(force?)` / `loadTopology(force?)` / `saveTopology(data, opts?)` 的函数签名保留。只读来源的保存直接返回 `success=false` 且不发网；缺失新版本头或保存版本时清除旧 `version`。正在返回的旧请求不能覆盖新预览。
