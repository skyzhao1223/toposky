/**
 * 影响面计算 —— 单一实现。
 *
 * 口径（与 /impact 页面、/api/impact 一致）：
 *   **受影响集合 = 上游 ∪ 下游 ∪ 自身**，沿依赖图双向传播，深度受限（depth 层）。
 *
 * 本模块保持纯计算，仅运行时导入共享 evidence.ts（显式扩展名），因此可被三处共用：
 *   1. 页面：src/app/impact/page.tsx
 *   2. 服务端：src/app/api/impact/route.ts（供内部/外部/后续 MCP 工具调用）
 *   3. Node 原生脚本：直接 import .ts，无需额外依赖
 *
 * 本模块是影响面的唯一实现，避免多处口径漂移。
 */
import type { BusinessFlow, ProcessHost, RelationConfidence, SystemNode, SystemRelation, TopologyData } from '../types'
import { CONFIDENCE_RANK, EVIDENCE_STATE_RANK, describeEvidence } from './evidence.ts'
import type { EvidenceReviewFlag, EvidenceState, EvidenceView } from './evidence.ts'

/** 传播深度上限（与页面选择器一致） */
export const MAX_IMPACT_DEPTH = 3
export const DEFAULT_IMPACT_DEPTH = 2

/** 影响面口径说明（对外输出时一并返回，避免误读为代码级结论） */
export const IMPACT_CAVEATS = [
  '元数据图谱级口径：受影响 = 业务流程路径触及了受影响系统，不等于该变更必然导致其故障。',
  '节点粒度为「系统/服务」，边为调用/依赖/消息等粗粒度关系，不含接口字段与条件分支。',
  '结论用于圈定范围、通知团队、初筛回归；精确定位请结合变更 diff、接口契约与测试用例。',
  '路径强度取 evidence.ts 的有效最弱一环；high 必须全程 high + supports，缺证据/weak/absent 至多为线索，refutes 路径仅为反证待核候选，不作为已确认事实。',
  '多路径选有效强度最强者，同强度短路径优先，再按稳定关系 ID 排序；paths 与 reviewFlags 保留其他弱/反证路径，不代表它们已被核销。',
  'trust 按上下游唯一节点的最佳路径计数（不含分析对象）；上下游方向条目可能重叠，不应相加作为总数。',
  'coverage.complete=false 表示达到每方向路径探索上限：结果是已探索候选下界，不能声称全量范围或据缺失判断无依赖；verified/supports 仅指录入记录，不是本工具重新核验。',
]

export function normalizeDepth(input: unknown, fallback = DEFAULT_IMPACT_DEPTH): number {
  // 即使调用方传非法 fallback，也保证深度始终 1..3。
  const safeFallback = Number.isFinite(fallback)
    ? Math.min(Math.max(Math.trunc(fallback), 1), MAX_IMPACT_DEPTH) : DEFAULT_IMPACT_DEPTH
  if (input === null || input === undefined || input === '') return safeFallback
  const n = typeof input === 'number' ? input : Number(input)
  if (!Number.isFinite(n)) return safeFallback
  return Math.min(Math.max(Math.trunc(n), 1), MAX_IMPACT_DEPTH)
}

export type ImpactReviewFlag = EvidenceReviewFlag | 'alternative-needs-review' | 'conflicting-path-evidence' | 'exploration-incomplete'

export interface ImpactPath {
  /** 选定路径的长度，不保证为最短图距离：强路径优先。 */
  depth: number
  via: string[]
  nodeIds: string[]
  relationIds: string[]
  /** evidence.ts 有效强度的最弱一环；并列最弱边取稳定 ID 最小者。 */
  confidence: RelationConfidence
  weakestRelationId?: string
  /** 路径上最需复核的证据状态，不与「最弱边」混为一谈。 */
  evidenceState: EvidenceState
  /** verified 仅表示每条边都有录入 verdict，不是本工具重新核验。 */
  verified: boolean
  supported: boolean
  committable: boolean
  refuted: boolean
  hasLocator: boolean
  needsReview: boolean
  reviewFlags: ImpactReviewFlag[]
}

export interface ImpactNode extends ImpactPath {
  id: string
  /** 所有已探索简单路径，按选路规则排序；第 0 条为代表路径，注解各自独立。 */
  paths: ImpactPath[]
  /** needsReview/reviewFlags 聚合全部 paths；其他字段属于代表路径，不混合两条路径的证据。 */
}

/** 可信度分层：按上/下游唯一节点（排除 focus）的最佳路径统计。 */
export interface TrustBreakdown {
  high: number
  medium: number
  low: number
  doubtful: number
}

export interface AffectedProcess {
  id: string
  name: string
  domainId: string
  groupName: string
  host?: ProcessHost
}

/** 每个方向至多记录这些候选路径，避免密集导入图指数膨胀。 */
export const MAX_IMPACT_PATHS = 10_000
export interface ImpactCoverage {
  complete: boolean
  exploredPaths: number
  /** 每方向上限；总探索数量不超过 2 * limit。 */
  limit: number
  /** 每方向：complete=false 时，1..completeThroughDepth 跳的路径仍已穷举 */
  up: { complete: boolean; exploredPaths: number; completeThroughDepth: number }
  down: { complete: boolean; exploredPaths: number; completeThroughDepth: number }
  ignoredDanglingRelations: number
}

export interface ImpactAnalysis {
  focusId: string
  validFocus: boolean
  depth: number
  up: ImpactNode[]
  down: ImpactNode[]
  /** 上游 ∪ 下游 ∪ 自身；无效 focus 则为空，绝不制造节点。 */
  impactIds: Set<string>
  affectedFlows: BusinessFlow[]
  affectedProcesses: AffectedProcess[]
  trust: TrustBreakdown
  coverage: ImpactCoverage
}

const compareId = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0
const compareIds = (a: string[], b: string[]): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const result = compareId(a[i], b[i])
    if (result) return result
  }
  return a.length - b.length
}
const comparePaths = (a: ImpactPath, b: ImpactPath): number =>
  CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence] ||
  a.depth - b.depth || compareIds(a.relationIds, b.relationIds) || compareIds(a.nodeIds, b.nodeIds)

function annotatePath(nodeIds: string[], edges: { relation: SystemRelation; evidence: EvidenceView }[]): ImpactPath {
  const weakest = [...edges].sort((a, b) =>
    CONFIDENCE_RANK[a.evidence.effectiveConfidence] - CONFIDENCE_RANK[b.evidence.effectiveConfidence] ||
    compareId(a.relation.id, b.relation.id),
  )[0]
  const state = edges.map((e) => e.evidence.evidenceState).sort((a, b) => EVIDENCE_STATE_RANK[b] - EVIDENCE_STATE_RANK[a])[0]
  const reviewFlags = [...new Set(edges.flatMap((e) => e.evidence.reviewFlags))].sort(compareId)
  return {
    depth: edges.length,
    via: edges.map((e) => e.relation.label || e.relation.relationType),
    nodeIds,
    relationIds: edges.map((e) => e.relation.id),
    confidence: weakest.evidence.effectiveConfidence,
    weakestRelationId: weakest.relation.id,
    evidenceState: state,
    verified: edges.every((e) => e.evidence.verified),
    supported: edges.every((e) => e.evidence.verdict === 'supports'),
    committable: edges.every((e) => e.evidence.committable),
    refuted: edges.some((e) => e.evidence.refuted),
    hasLocator: edges.every((e) => e.evidence.hasLocator),
    needsReview: edges.some((e) => e.evidence.needsReview),
    reviewFlags,
  }
}

/**
 * 有界枚举上/下游的简单路径；不可用「节点已见过」剪枝，否则会漏掉较长强路径及其剩余深度预算。
 * 入边/出边先稳定排序，故完整及截断结果均不受 nodes/relations 数组顺序影响。
 * 完整性仅针对当前图谱、指定深度，不代表外部依赖已全部采集或重新核验。
 *
 * 枚举按**深度分层**（BFS）而不是一路深入：预算耗尽的代价应落在最远的层，
 * 不能因为第一个邻居的子树太深，把其余直接依赖（最重要的候选）挤掉。
 */
export function computeImpact(
  data: TopologyData,
  focusId: string,
  depth: unknown = DEFAULT_IMPACT_DEPTH,
  options: { maxPaths?: number } = {},
): ImpactAnalysis {
  const d = normalizeDepth(depth)
  const limit = Number.isFinite(options.maxPaths)
    ? Math.min(MAX_IMPACT_PATHS, Math.max(1, Math.trunc(options.maxPaths!))) : MAX_IMPACT_PATHS
  const nodeIds = new Set(data.nodes.map((n) => n.id))
  const validFocus = nodeIds.has(focusId)
  const relations = data.relations || []
  const usable = relations.filter((r) => nodeIds.has(r.source) && nodeIds.has(r.target))
  const incoming = new Map<string, SystemRelation[]>()
  const outgoing = new Map<string, SystemRelation[]>()
  for (const r of usable) {
    if (!incoming.has(r.target)) incoming.set(r.target, [])
    if (!outgoing.has(r.source)) outgoing.set(r.source, [])
    incoming.get(r.target)!.push(r)
    outgoing.get(r.source)!.push(r)
  }
  for (const adjacent of [incoming, outgoing]) {
    for (const edges of adjacent.values()) edges.sort((a, b) => compareId(a.id, b.id))
  }
  const evidence = new Map(usable.map((r) => [r, describeEvidence(r)]))

  function traverse(direction: 'up' | 'down') {
    const pathsByNode = new Map<string, ImpactPath[]>()
    const coverage = { complete: true, exploredPaths: 0, completeThroughDepth: d }
    const adjacent = direction === 'up' ? incoming : outgoing
    type PathState = { ids: string[]; edges: { relation: SystemRelation; evidence: EvidenceView }[] }
    function expand(): void {
      if (!validFocus) return
      let frontier: PathState[] = [{ ids: [focusId], edges: [] }]
      // 逐层推进：第 k 轮只记录 k 跳路径，浅层（直接依赖）永远先于深层被枚举
      for (let level = 0; level < d && frontier.length > 0; level += 1) {
        const next: PathState[] = []
        for (const state of frontier) {
          const cur = state.ids[state.ids.length - 1]
          for (const r of adjacent.get(cur) || []) {
            const target = direction === 'up' ? r.source : r.target
            if (state.ids.includes(target)) continue // 环与自环不重复进入路径，也不把 focus 加入 trust。
            if (coverage.exploredPaths >= limit) {
              coverage.complete = false
              // 第 level 轮记录的是 level+1 跳路径；更浅的层已经穷举
              coverage.completeThroughDepth = Math.min(coverage.completeThroughDepth, level)
              return
            }
            const nextIds = [...state.ids, target]
            const nextEdges = [...state.edges, { relation: r, evidence: evidence.get(r)! }]
            const paths = pathsByNode.get(target) || []
            paths.push(annotatePath(nextIds, nextEdges))
            pathsByNode.set(target, paths)
            coverage.exploredPaths += 1
            if (level + 1 < d) next.push({ ids: nextIds, edges: nextEdges })
          }
        }
        frontier = next
      }
    }
    expand()
    const list: ImpactNode[] = [...pathsByNode].map(([id, paths]) => {
      paths.sort(comparePaths)
      const flags = new Set<ImpactReviewFlag>(paths.flatMap((p) => p.reviewFlags))
      if (paths.slice(1).some((p) => p.needsReview)) flags.add('alternative-needs-review')
      if (paths.some((p) => p.supported) && paths.some((p) => p.refuted)) flags.add('conflicting-path-evidence')
      return { ...paths[0], id, paths, needsReview: paths.some((p) => p.needsReview), reviewFlags: [...flags].sort(compareId) }
    }).sort((a, b) => a.depth - b.depth || compareId(a.id, b.id))
    return { list, coverage }
  }

  const upResult = traverse('up')
  const downResult = traverse('down')
  const up = upResult.list
  const down = downResult.list
  const coverage: ImpactCoverage = {
    complete: upResult.coverage.complete && downResult.coverage.complete,
    exploredPaths: upResult.coverage.exploredPaths + downResult.coverage.exploredPaths,
    limit,
    up: upResult.coverage,
    down: downResult.coverage,
    ignoredDanglingRelations: relations.length - usable.length,
  }
  if (!coverage.complete) {
    for (const n of [...up, ...down]) {
      n.needsReview = true
      n.reviewFlags = [...new Set<ImpactReviewFlag>([...n.reviewFlags, 'exploration-incomplete'])].sort(compareId)
    }
  }
  const impactIds = new Set<string>(validFocus
    ? [focusId, ...[...new Set([...up, ...down].map((n) => n.id))].sort(compareId)] : [])
  const affectedFlows = (data.businessFlows || []).filter((f) =>
    f.steps.some((s) => impactIds.has(s.nodeId)),
  ).sort((a, b) => compareId(a.id, b.id))
  const affectedProcesses: AffectedProcess[] = []
  data.processCatalog?.domains.forEach((dom) =>
    dom.groups.forEach((g) =>
      g.processes.forEach((p) => {
        if ((p.systems || []).some((sid) => impactIds.has(sid))) {
          affectedProcesses.push({ id: p.id, name: p.name, domainId: dom.id, groupName: g.name, host: p.host })
        }
      }),
    ),
  )
  affectedProcesses.sort((a, b) => compareId(a.id, b.id))
  const trust: TrustBreakdown = { high: 0, medium: 0, low: 0, doubtful: 0 }
  const bestByNode = new Map<string, ImpactPath>()
  for (const n of [...up, ...down]) {
    const current = bestByNode.get(n.id)
    if (!current || comparePaths(n, current) < 0) bestByNode.set(n.id, n)
  }
  for (const path of bestByNode.values()) trust[path.confidence] += 1
  return { focusId, validFocus, depth: d, up, down, impactIds, affectedFlows, affectedProcesses, trust, coverage }
}

/** 受影响范围涉及的负责人（按系统数降序） */
export function collectOwners(data: TopologyData, impactIds: Set<string>): { owner: string; count: number }[] {
  const counts = new Map<string, number>()
  impactIds.forEach((id) => {
    const owner = data.nodes.find((n) => n.id === id)?.owner
    if (owner) counts.set(owner, (counts.get(owner) || 0) + 1)
  })
  return Array.from(counts.entries())
    .map(([owner, count]) => ({ owner, count }))
    .sort((a, b) => b.count - a.count || compareId(a.owner, b.owner))
}

/** 受影响范围涉及的代码仓库（按系统数降序） */
export function collectRepos(data: TopologyData, impactIds: Set<string>): { repo: string; count: number; systems: { id: string; name: string }[] }[] {
  const map = new Map<string, { id: string; name: string }[]>()
  impactIds.forEach((id) => {
    const node = data.nodes.find((n) => n.id === id)
    const repo = node?.links?.repo
    if (!node || !repo) return
    if (!map.has(repo)) map.set(repo, [])
    map.get(repo)!.push({ id: node.id, name: node.name })
  })
  return Array.from(map.entries())
    .map(([repo, systems]) => ({ repo, count: systems.length, systems: systems.sort((a, b) => compareId(a.id, b.id)) }))
    .sort((a, b) => b.count - a.count || compareId(a.repo, b.repo))
}

/** 分析对象的直接依赖契约（接口/topic/表） */
export function collectContracts(data: TopologyData, focusId: string) {
  const ids = new Set(data.nodes.map((n) => n.id))
  if (!ids.has(focusId)) return []
  const nameOf = (id: string): string => data.nodes.find((n) => n.id === id)?.name || id
  return (data.relations || [])
    .filter((r) => ids.has(r.source) && ids.has(r.target) && (r.source === focusId || r.target === focusId))
    .sort((a, b) => compareId(a.id, b.id))
    .map((r) => ({
      relationId: r.id,
      evidence: describeEvidence(r),
      direction: r.source === focusId ? 'out' : 'in',
      from: { id: r.source, name: nameOf(r.source) },
      to: { id: r.target, name: nameOf(r.target) },
      relation: r.label || r.relationType,
      contract: r.contract ?? null,
    }))
}

/** nodeIds is exploration order; upstream must be reversed to display the registered dependency direction. */
export function dependencyPathNodeIds(nodeIds: readonly string[], direction: 'up' | 'down'): string[] {
  return direction === 'up' ? [...nodeIds].reverse() : [...nodeIds]
}

/** 摘要数字 */
export function summarizeImpact(data: TopologyData, analysis: ImpactAnalysis) {
  return {
    upstream: analysis.up.length,
    downstream: analysis.down.length,
    total: analysis.validFocus ? analysis.impactIds.size - 1 : 0,
    validFocus: analysis.validFocus,
    coverage: analysis.coverage,
    businessFlows: analysis.affectedFlows.length,
    processes: analysis.affectedProcesses.length,
    repos: collectRepos(data, analysis.impactIds).length,
    owners: collectOwners(data, analysis.impactIds).length,
    contracts: collectContracts(data, analysis.focusId).length,
    // 可信度分层：一次影响分析里，哪些结论建立在强证据上、哪些只是线索
    trust: analysis.trust,
    /** 唯一节点中有全程 high + supports 路径的数量；录入支持记录不是本工具重新核验或发布保证。 */
    trustCommittable: analysis.trust.high,
    /** 结论仅可作线索的条数（路径含 low/doubtful） */
    trustIndicative: analysis.trust.low + analysis.trust.doubtful,
  }
}

/** 节点快照（供 API/MCP 输出，避免调用方再查一次） */
export function nodeRef(data: TopologyData, id: string): { id: string; name: string; layer?: string; businessLine?: string; owner?: string } {
  const n: SystemNode | undefined = data.nodes.find((x) => x.id === id)
  return { id, name: n?.name || id, layer: n?.layer, businessLine: n?.businessLine, owner: n?.owner }
}
