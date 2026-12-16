import type { TopologyData } from '@/types'
import { DEMO_MODE } from '../lib/demoMode.ts'
import { parseTopologyPreview } from '../lib/onboarding.ts'
import type { PreviewResult } from '../lib/onboarding.ts'

/** 共享的浏览器内存缓存。数据、来源与请求状态属于同一个稳定 external-store 快照。 */
export interface TopologySourceMetadata {
  kind: 'demo' | 'server' | 'file-preview'
  display: string
  readonly: boolean
  /** 缺失 header/保存版本时明确置 null，绝不沿用上一次的乐观锁版本。 */
  version: string | null
}

export interface TopologySnapshot {
  data: TopologyData | null
  loading: boolean
  error: string | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  source: TopologySourceMetadata
}

export const EMPTY_TOPOLOGY: TopologyData = { nodes: [], relations: [] }
const defaultSource = (): TopologySourceMetadata => ({
  kind: DEMO_MODE ? 'demo' : 'server',
  display: DEMO_MODE ? '内置虚构样例' : '服务器拓扑',
  readonly: DEMO_MODE,
  version: null,
})
const SERVER_SNAPSHOT: TopologySnapshot = {
  data: null, loading: false, error: null, status: 'idle', source: defaultSource(),
}
let snapshot = SERVER_SNAPSHOT
let inflight: Promise<TopologyData> | null = null
let generation = 0
const listeners = new Set<() => void>()

function publish(next: TopologySnapshot) {
  snapshot = next
  listeners.forEach((listener) => listener())
}

export function subscribeTopology(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function getTopologySnapshot(): TopologySnapshot { return snapshot }
export function getTopologyServerSnapshot(): TopologySnapshot { return SERVER_SNAPSHOT }
export function getTopologyError(): string | null { return snapshot.error }
export function getTopologyVersion(): string | null { return snapshot.source.version }

/**
 * 默认复用数据/并发请求；错误后不会隐式循环重试，force=true 才明确重试。
 * file-preview 即使 force=true 也不联网、不丢弃，恢复来源必须调用 resetTopologyPreview。
 */
export async function loadTopology(force = false): Promise<TopologyData> {
  if (snapshot.source.kind === 'file-preview' && snapshot.data) return snapshot.data
  if (inflight) return inflight
  if (!force && snapshot.status === 'error') throw new Error(snapshot.error || '加载拓扑数据失败')
  if (!force && snapshot.data) return snapshot.data

  const requestGeneration = ++generation
  publish({ ...snapshot, loading: true, error: null, status: 'loading' })
  // Promise microtask 保证 publish 后、请求开始前已设置 inflight，便于跨页面并发去重。
  const request = Promise.resolve().then(async () => {
    let data: TopologyData
    let source: TopologySourceMetadata
    if (DEMO_MODE) {
      const mod = (await import('../../examples/demo/topology.json')) as unknown as
        | { default?: TopologyData } | TopologyData
      data = ((mod as { default?: TopologyData }).default ?? mod) as TopologyData
      source = defaultSource()
    } else {
      const response = await fetch('/api/topology')
      if (!response.ok) throw new Error(`加载拓扑数据失败：HTTP ${response.status}；请检查服务器数据配置或使用本地预览。`)
      data = await response.json() as TopologyData
      const isDemo = response.headers.get('X-Topology-Demo') === '1'
      source = {
        kind: isDemo ? 'demo' : 'server',
        display: response.headers.get('X-Topology-Source') || (isDemo ? '内置虚构样例' : '服务器拓扑'),
        readonly: isDemo,
        version: response.headers.get('X-Topology-Version') || null,
      }
    }
    if (generation === requestGeneration) {
      inflight = null
      publish({ data, source, loading: false, error: null, status: 'ready' })
    }
    return data
  }).catch((error: unknown) => {
    if (generation === requestGeneration) {
      inflight = null
      publish({ ...snapshot, loading: false, status: 'error', error: error instanceof Error ? error.message : String(error) })
    }
    throw error
  })
  inflight = request
  return request
}

/** JSON 通过唯一校验器后原子替换缓存；失败时快照/原数据完全不变。没有网络或持久化副作用。 */
export function loadTopologyPreview(text: string, display = '粘贴的 JSON'): PreviewResult {
  const result = parseTopologyPreview(text)
  if (!result.ok) return result
  generation += 1 // 较早的 GET/保存结果不允许覆盖用户新预览。
  inflight = null
  publish({
    data: result.data, loading: false, error: null, status: 'ready',
    source: { kind: 'file-preview', display: display.trim() || '本地 JSON', readonly: true, version: null },
  })
  return result
}

/** 调用方必须先确认；只恢复配置好的服务器/静态演示来源，不把预览发送给服务器。 */
export async function resetTopologyPreview(options: { confirmed: boolean }): Promise<TopologyData> {
  if (!options.confirmed) throw new Error('请先确认丢弃本次浏览器内存预览。')
  generation += 1
  inflight = null
  publish({ data: null, loading: false, error: null, status: 'idle', source: defaultSource() })
  return loadTopology(true)
}

/**
 * 兼容保存调用方；只更新可写服务器来源，不能绕过本地预览/演示的只读边界。
 * 明确发布的新数据必须使**在途 GET** 失效：否则它返回后会把这里的新数据覆盖回旧快照。
 */
export function setTopology(data: TopologyData, version?: string | null) {
  if (snapshot.source.readonly) return
  generation += 1
  inflight = null
  publish({
    ...snapshot,
    data,
    loading: false,
    error: null,
    status: 'ready',
    source: version === undefined ? snapshot.source : { ...snapshot.source, version: version || null },
  })
}

/** 清除服务器缓存；本地预览必须通过显式确认的 resetTopologyPreview 丢弃。 */
export function invalidateTopology() {
  if (snapshot.source.kind === 'file-preview') return
  generation += 1
  inflight = null
  publish({ data: null, loading: false, error: null, status: 'idle', source: defaultSource() })
}

/** 兼容旧调用方 */
export async function fetchTopology(force = false): Promise<TopologyData> { return loadTopology(force) }

export interface SaveResult {
  success: boolean
  error?: string
  errors?: string[]
  warnings?: string[]
  conflict?: boolean
  version?: string
  committed?: boolean
  /** 未生成 git 提交时的原因（数据与代码分离模式/未纳入仓库） */
  commitSkipped?: string
}

export interface SaveOptions {
  author?: string
  email?: string
  message?: string
}

export async function saveTopology(data: TopologyData, opts?: SaveOptions): Promise<SaveResult> {
  if (snapshot.source.kind === 'file-preview') {
    return { success: false, error: '本地 JSON 仅在本次浏览器内存中只读预览，不能保存到服务器；请确认恢复服务器数据后再编辑。' }
  }
  if (DEMO_MODE || snapshot.source.readonly) {
    return { success: false, error: '虚构样例为只读：请配置本地实例数据后再编辑。' }
  }
  const saveGeneration = generation
  const response = await fetch('/api/topology', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data, author: opts?.author, email: opts?.email, message: opts?.message,
      baseVersion: snapshot.source.version,
    }),
  })
  const json = await response.json() as SaveResult
  if (json.success && generation === saveGeneration) {
    publish({
      data, loading: false, error: null, status: 'ready',
      source: { ...snapshot.source, version: json.version || null },
    })
  }
  return json
}
