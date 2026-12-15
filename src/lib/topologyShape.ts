import type { TopologyData } from '../types'

/** 基础类型/容器边界的唯一实现；不判业务枚举、证据强度或引用完整性。 */
type Shape =
  | { kind: 'string'; url?: boolean }
  | { kind: 'number' }
  | { kind: 'boolean' }
  | { kind: 'array'; item: Shape }
  | { kind: 'object'; fields: Record<string, Shape>; required?: string[]; values?: Shape }

const string: Shape = { kind: 'string' }
const number: Shape = { kind: 'number' }
const boolean: Shape = { kind: 'boolean' }
const url: Shape = { kind: 'string', url: true }
const array = (item: Shape): Shape => ({ kind: 'array', item })
const object = (fields: Record<string, Shape>, required: string[] = [], values?: Shape): Shape => ({ kind: 'object', fields, required, values })
const strings = (keys: string): Record<string, Shape> => Object.fromEntries(keys.split(' ').map((key) => [key, string]))

const contact = object(strings('name role phone email im note'), ['name'])
const environment = object({ ...strings('status version lastDeploy notes'), url, deployUrl: url, replicas: number }, ['status'])
const node = object({
  ...strings('id name description category layer appType businessLine color owner vendor systemId repoPath'),
  url,
  systemPrimary: boolean,
  contacts: array(contact),
  // 所有已声明/扩展的链接都必须是字符串，且不能变成可执行外链。
  links: object({ ...Object.fromEntries(['repo', 'ones', 'wiki', 'ci', 'monitoring'].map((key) => [key, url])) }, [], url),
  environments: object({}, [], environment),
  position: object({ x: number, y: number }, ['x', 'y']),
}, ['id', 'name', 'description'])
const relation = object({
  ...strings('id source target relationType label description scope confidence'),
  environments: array(string),
  contract: object(strings('kind target note')),
  // 缺 evidence / kind / verdict 仍由现有业务校验告警，不升级为致命错误。
  evidence: object(strings('kind ref note verdict verifiedAt pendingData')),
}, ['id', 'source', 'target', 'relationType'])
const flow = object({ ...strings('id name description businessLine domain owner criticality trigger kpi'), steps: array(object(strings('nodeId label'), ['nodeId'])) }, ['id', 'name', 'steps'])
const process = object({ ...strings('id name nameEn desc host'), systems: array(string), flows: array(string) }, ['id', 'name'])
const group = object({ ...strings('id name nameEn'), processes: array(process) }, ['id', 'name', 'processes'])
const processDomain = object({ ...strings('id name nameEn'), groups: array(group) }, ['id', 'name', 'groups'])
const topology = object({
  ...strings('$schema _comment'),
  nodes: array(node),
  relations: array(relation),
  systems: array(object({ ...strings('id name description owner businessLine'), documented: boolean }, ['id', 'name'])),
  entryRoutes: array(object({ ...strings('env domain path target nodeId'), priority: number, appId: number, https: boolean }, ['env', 'domain', 'path'])),
  businessFlows: array(flow),
  businessLines: array(object(strings('id name color description owner group domain'), ['id', 'name'])),
  businessLineGroups: array(object({ ...strings('id name color description'), children: array(string) }, ['id', 'name', 'children'])),
  // name/color 的缺失保留原有 warning；有值但为 null/对象则属于结构错误。
  domains: array(object(strings('id name nameEn color description icon'), ['id'])),
  processHosts: array(object(strings('id name color description'), ['id'])),
  layers: array(object({ ...strings('id name description'), order: number }, ['id'])),
  processCatalog: object({ domains: array(processDomain), dependencies: array(object(strings('from to type note'), ['from', 'to'])) }, ['domains', 'dependencies']),
}, ['nodes', 'relations'])

export type TopologyShapeResult =
  | { ok: true; data: TopologyData; errors: string[] }
  | { ok: false; errors: string[]; data?: never }

/** 不读文件、不取 URL、不改变输入；仅防止任意 JSON 穿过类型化 UI 的安全边界。 */
export function checkTopologyShape(value: unknown): TopologyShapeResult {
  const errors: string[] = []
  const fail = (path: string, message: string) => {
    if (errors.length < 100) errors.push(`数据格式错误：${path} ${message}`)
  }
  function visit(input: unknown, shape: Shape, path: string): void {
    if (shape.kind === 'string') {
      if (typeof input !== 'string') { fail(path, '必须是字符串'); return }
      if (shape.url && input.trim()) {
        try {
          const parsed = new URL(input, 'https://preview.example.invalid/')
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') fail(path, '链接协议不安全，仅允许 http(s) 或相对地址')
        } catch { fail(path, '不是有效的网页链接') }
      }
    } else if (shape.kind === 'number') {
      if (typeof input !== 'number' || !Number.isFinite(input)) fail(path, '必须是有限数字')
    } else if (shape.kind === 'boolean') {
      if (typeof input !== 'boolean') fail(path, '必须是布尔值')
    } else if (shape.kind === 'array') {
      if (!Array.isArray(input)) { fail(path, '必须是数组'); return }
      input.forEach((item, index) => visit(item, shape.item, `${path}[${index}]`))
    } else {
      if (!input || typeof input !== 'object' || Array.isArray(input)) { fail(path, '必须是对象，不能为 null'); return }
      const record = input as Record<string, unknown>
      for (const key of shape.required || []) {
        if (!Object.hasOwn(record, key)) fail(`${path}.${key}`, '缺少必需字段')
      }
      for (const [key, field] of Object.entries(shape.fields)) {
        if (Object.hasOwn(record, key)) visit(record[key], field, `${path}.${key}`)
      }
      if (shape.values) {
        for (const [key, fieldValue] of Object.entries(record)) {
          if (!Object.hasOwn(shape.fields, key)) visit(fieldValue, shape.values, `${path}.${key}`)
        }
      }
    }
  }
  visit(value, topology, 'topology')
  return errors.length ? { ok: false, errors } : { ok: true, data: value as TopologyData, errors }
}
