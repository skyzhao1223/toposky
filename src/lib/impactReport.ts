import type { TopologyData } from '../types'
import { IMPACT_CAVEATS, collectContracts, collectOwners, collectRepos, nodeRef, summarizeImpact, dependencyPathNodeIds } from './impact.ts'
import type { ImpactAnalysis, ImpactNode } from './impact.ts'

/**
 * Markdown 单元格转义：数据里的节点名/备注来自外部输入。
 * 只转义 `|` 不够——`<img onerror=…>` 会被部分渲染器执行，`[x](url)` 会变成链接，
 * 反斜杠不先转义又会把 `\|` 变成字面反斜杠 + 分隔符，直接把表格拆坏。
 */
const cell = (value: unknown) =>
  String(value ?? '—')
    .replace(/\\/g, '\\\\')
    .replace(/[|\[\]<>`]/g, (m) => `\\${m}`)
    .replace(/[\r\n]+/g, ' ')

/** Export is another consumer of the shared calculation, never a separate impact/evidence algorithm. */
export function buildImpactReport(data: TopologyData, analysis: ImpactAnalysis, generatedAt = new Date().toISOString()): string {
  const summary = summarizeImpact(data, analysis)
  const focus = nodeRef(data, analysis.focusId)
  const lines = [
    `# 候选影响复核 · ${cell(focus.name)}`, '',
    `- 分析对象：${cell(focus.name)}（${cell(focus.id)}）`,
    `- 生成时间：${cell(generatedAt)}`,
    `- 探索深度：${analysis.depth} 跳`,
    `- 去重候选节点：${summary.total}；上游方向条目 ${summary.upstream} / 下游方向条目 ${summary.downstream}`,
    `- 探索状态：${analysis.coverage.complete ? '指定深度内探索完成' : '未完整探索：只展示已探索候选下界'}`,
    `- 已探索路径：${analysis.coverage.exploredPaths}；每方向上限 ${analysis.coverage.limit}`,
    `- 已忽略悬空关系：${analysis.coverage.ignoredDanglingRelations}`,
    '', '> 这是基于录入元数据的复核材料，不是自动发现、故障预测或发布保证。缺失项不能被解释为没有依赖。', '',
    '## 唯一节点的路径强度', '',
    '| 有强支持记录路径 | 支持记录路径 | 线索路径 | 待核路径 |', '|---|---|---|---|',
    `| ${analysis.trust.high} | ${analysis.trust.medium} | ${analysis.trust.low} | ${analysis.trust.doubtful} |`, '',
    '以上按上下游唯一节点的最佳已探索路径计数。同一对象存在其他反证/待查路径时仍应逐项复核；支持记录不等于本工具重新核验。', '',
  ]
  const list = (title: string, nodes: ImpactNode[], direction: 'up' | 'down') => {
    lines.push(`## ${title}`, '', '| 节点 | 跳数 | 路径 | 有效强度 | 证据状态 | 定位完整 | 需复核 |', '|---|---|---|---|---|---|---|')
    for (const n of nodes) {
      lines.push(`| ${cell(nodeRef(data, n.id).name)} | ${n.depth} | ${cell(dependencyPathNodeIds(n.nodeIds, direction).map(id => nodeRef(data, id).name).join(' → '))} | ${n.confidence} | ${n.evidenceState} | ${n.hasLocator ? '是' : '否'} | ${cell(n.reviewFlags.join(', ') || '当前已探索路径无额外待查标记')} |`)
      for (const [index, p] of n.paths.entries()) lines.push(`- ${cell(n.id)} 路径 ${index + 1}：${cell(dependencyPathNodeIds(p.nodeIds, direction).join(' → '))}；关系 ${cell((direction === 'up' ? [...p.relationIds].reverse() : p.relationIds).join(' → '))}；${p.confidence} / ${p.evidenceState}${p.refuted ? ' / 有反证' : ''}`)
    }
    if (!nodes.length) lines.push('| 当前深度未发现已登记候选（不证明没有真实依赖） | — | — | — | — | — | — |')
    lines.push('')
  }
  lines.push('路径箭头按登记依赖方向排列，上游从调用方指向分析对象；不是从分析对象出发的探索顺序。', '')
  list('上游方向候选', analysis.up, 'up')
  list('下游方向候选', analysis.down, 'down')
  lines.push('## 已登记业务流与流程', '')
  for (const flow of analysis.affectedFlows) lines.push(`- 业务流：${cell(flow.name)}（${cell(flow.id)}）`)
  for (const process of analysis.affectedProcesses) lines.push(`- 流程：${cell(process.name)}（${cell(process.id)}）`)
  if (!analysis.affectedFlows.length && !analysis.affectedProcesses.length) lines.push('- 当前元数据未命中；请检查流程登记完整性。')
  lines.push('', '## 联系与仓库线索', '')
  for (const owner of collectOwners(data, analysis.impactIds)) lines.push(`- 负责人记录：${cell(owner.owner)}，涉及 ${owner.count} 个节点。`)
  for (const repo of collectRepos(data, analysis.impactIds)) lines.push(`- 仓库记录：${cell(repo.repo)}，涉及 ${repo.count} 个节点。`)
  lines.push('', '## 当前对象直接关系与证据', '')
  for (const contract of collectContracts(data, analysis.focusId)) {
    lines.push(`- ${cell(contract.from.name)} → ${cell(contract.to.name)}：${cell(contract.relation)}；${cell(contract.evidence.headline)}；有效强度 ${contract.evidence.effectiveConfidence}；${contract.evidence.hasLocator ? '已录入定位出处' : '出处未定位'}。`)
  }
  lines.push('', '## 口径与局限', '', ...IMPACT_CAVEATS.map(c => `- ${c}`), '', '---', 'TopoSky · 依赖与证据工作台', '')
  return lines.join('\n')
}
