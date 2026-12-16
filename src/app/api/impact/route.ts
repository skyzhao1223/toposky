import fs from 'node:fs'
import type { TopologyData } from '../../../types'
import {
  IMPACT_CAVEATS,
  collectContracts,
  collectOwners,
  collectRepos,
  computeImpact,
  nodeRef,
  normalizeDepth,
  summarizeImpact,
} from '../../../lib/impact.ts'

import { requireDataFile } from '../../../lib/dataPath.ts'
import { currentVersion } from '../../../lib/gitStore.ts'

function readData(): TopologyData {
  return JSON.parse(fs.readFileSync(requireDataFile().file, 'utf-8')) as TopologyData
}

/** 轻量结构守卫：只确认计算需要的顶层容器，避免「可解析但结构非法」被算成 500 */
function hasAnalyzableShape(data: unknown): data is TopologyData {
  const d = data as TopologyData | null
  return !!d && typeof d === 'object'
    && Array.isArray(d.nodes) && Array.isArray(d.relations)
    && (d.businessFlows === undefined || Array.isArray(d.businessFlows))
    // processCatalog 是 { domains: [...] } 对象，不是数组
    && (d.processCatalog === undefined || (typeof d.processCatalog === 'object' && d.processCatalog !== null))
}

/**
 * GET /api/impact?id=<系统id>&depth=<1-3>
 *
 * 元数据图谱级影响面：受影响集合 = 上游 ∪ 下游 ∪ 自身（深度受限），
 * 并返回受影响的业务流 / 流程 / 代码仓库 / 负责人 / 直接依赖契约。
 *
 * 计算口径与 /impact 页面共用 src/lib/impact.ts，避免两处漂移。
 * 供内部调用与后续 MCP 工具（topology-mcp）使用。
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const id = (url.searchParams.get('id') || '').trim()
    if (!id) {
      return Response.json(
        { error: '缺少参数 id（系统节点 id），例：/api/impact?id=mysql&depth=3' },
        { status: 400 },
      )
    }

    const data = readData()
    // 与 GET /api/topology 同一语义：结构非法是 503（数据不可用），不是分析器的 500
    if (!hasAnalyzableShape(data)) {
      return Response.json(
        { error: '拓扑数据结构不完整，无法分析。请检查服务端数据配置。', code: 'TOPOLOGY_DATA_UNAVAILABLE' },
        { status: 503 },
      )
    }
    const depth = normalizeDepth(url.searchParams.get('depth'))
    const analysis = computeImpact(data, id, depth)
    if (!analysis.validFocus) {
      return Response.json({ error: `系统不存在：${id}` }, { status: 404 })
    }

    const res = Response.json({
      level: 'metadata',
      generatedAt: new Date().toISOString(),
      // 结果基于哪一版数据：调用方无法从内容反推，缺了就无法判断是否过期
      dataVersion: currentVersion(),
      focus: nodeRef(data, id),
      depth: analysis.depth,
      summary: summarizeImpact(data, analysis),
      coverage: analysis.coverage,
      upstream: analysis.up.map((u) => ({ ...nodeRef(data, u.id), ...u, distance: u.depth })),
      downstream: analysis.down.map((u) => ({ ...nodeRef(data, u.id), ...u, distance: u.depth })),
      businessFlows: analysis.affectedFlows.map((f) => ({
        id: f.id,
        name: f.name,
        criticality: f.criticality,
        domain: f.domain,
        owner: f.owner,
        hitSteps: f.steps
          .filter((s) => analysis.impactIds.has(s.nodeId))
          .map((s) => ({ id: s.nodeId, name: nodeRef(data, s.nodeId).name, label: s.label })),
      })),
      processes: analysis.affectedProcesses,
      repos: collectRepos(data, analysis.impactIds),
      owners: collectOwners(data, analysis.impactIds),
      contracts: collectContracts(data, id),
      caveats: IMPACT_CAVEATS,
    })
    return res
  } catch {
    // fs / JSON 错误可能包含实例绝对路径和本地内容，不向客户端泄漏。
    return Response.json({ error: '无法读取或分析拓扑数据，请检查服务端数据配置。', code: 'IMPACT_DATA_ERROR' }, { status: 500 })
  }
}
