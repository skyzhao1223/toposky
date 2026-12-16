'use client'

import { Suspense, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Alert, Button, InputNumber, Segmented, Select, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { ArrowLeftOutlined, DownloadOutlined, NodeIndexOutlined, FileSearchOutlined, CheckCircleOutlined, WarningOutlined } from '@ant-design/icons'
import { useTopology } from '@/hooks/useTopology'
import { computeImpact, normalizeDepth, summarizeImpact, collectOwners, collectRepos, dependencyPathNodeIds } from '@/lib/impact'
import type { ImpactNode } from '@/lib/impact'
import { buildImpactReport } from '@/lib/impactReport'
import RelationEvidence, { evidenceStatusLabel } from '@/components/workbench/RelationEvidence'
import styles from './workbench-impact.module.css'

type CandidateRow = ImpactNode & { direction: 'up' | 'down'; key: string }

function ImpactWorkbench() {
  const params = useSearchParams()
  const { data, loading, error, source, refresh } = useTopology()
  const [chosen, setChosen] = useState<string | null>(null)
  const [chosenDepth, setChosenDepth] = useState<number | null>(null)
  const [filter, setFilter] = useState('all')
  const [mobileLimit, setMobileLimit] = useState(8)
  const [relationId, setRelationId] = useState<string | null>(null)
  const evidenceRack = useRef<HTMLElement>(null)
  const requested = chosen ?? params.get('node') ?? params.get('id') ?? ''
  const depth = chosenDepth ?? normalizeDepth(params.get('depth'))
  const nodeMap = useMemo(() => new Map(data.nodes.map(n => [n.id, n])), [data.nodes])
  const focus = nodeMap.get(requested)
  const analysis = useMemo(() => focus ? computeImpact(data, focus.id, depth) : null, [data, focus, depth])
  const summary = analysis ? summarizeImpact(data, analysis) : null
  const relation = data.relations.find(r => r.id === relationId) || null
  const rows = useMemo<CandidateRow[]>(() => analysis ? [
    ...analysis.up.map(n => ({ ...n, direction: 'up' as const, key: `up-${n.id}` })),
    ...analysis.down.map(n => ({ ...n, direction: 'down' as const, key: `down-${n.id}` })),
  ] : [], [analysis])
  const shown = rows.filter(n => filter === 'all' || (filter === 'review' ? n.needsReview : n.supported))
  const owners = analysis ? collectOwners(data, analysis.impactIds) : []
  const repos = analysis ? collectRepos(data, analysis.impactIds) : []
  const select = (id: string) => { setChosen(id); setRelationId(null) }
  const name = (id: string) => nodeMap.get(id)?.name || id
  const exportReport = () => {
    if (!analysis || !focus) return
    const url = URL.createObjectURL(new Blob([buildImpactReport(data, analysis)], { type: 'text/markdown;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `toposky-review-${focus.id.replace(/[^\w\u4e00-\u9fff-]/g, '_')}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const columns: ColumnsType<CandidateRow> = [
    { title: '候选节点', key: 'node', width: 210, render: (_, row) => <button className={styles.nodeLink} onClick={() => select(row.id)}><strong>{name(row.id)}</strong><small>{row.id}</small></button> },
    { title: '方向 / 跳数', key: 'direction', width: 125, render: (_, row) => <span>{row.direction === 'up' ? '上游调用方' : '下游依赖'}<small className={styles.subline}>{row.depth} 跳 · 选定路径</small></span> },
    { title: '依据与待查', key: 'trust', width: 245, render: (_, row) => <div className={styles.statusStack}><span className={`wb-status ${row.refuted ? 'is-danger' : row.evidenceState === 'supports' ? 'is-supports' : 'is-warning'}`}>{evidenceStatusLabel(row.evidenceState)}</span>{row.needsReview && <span className="wb-status is-warning">仍需复核</span>}{row.reviewFlags.includes('conflicting-path-evidence') && <span className="wb-status is-danger">另有反证路径</span>}{!row.hasLocator && <small className={styles.warning}>出处未完整定位</small>}</div> },
    { title: '登记方向与负责人', key: 'path', render: (_, row) => <div><span className={styles.pathText}>{dependencyPathNodeIds(row.nodeIds, row.direction).map(name).join(' → ')}</span><small className={styles.subline}>{row.paths.length} 条已探索路径 · {nodeMap.get(row.id)?.owner || '未登记负责人'}</small></div> },
    { title: '查看依据', key: 'evidence', width: 110, render: (_, row) => <Button size="small" className="wb-button" onClick={() => { setRelationId(row.weakestRelationId || null); requestAnimationFrame(() => { evidenceRack.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); evidenceRack.current?.focus({ preventScroll: true }) }) }} disabled={!row.weakestRelationId}>查看路径依据</Button> },
  ]

  if (error) return <div className="wb-page"><div className="wb-panel wb-empty-state"><WarningOutlined className="wb-empty-glyph"/><h2>数据没有加载成功</h2><p>{error}。原有数据不会被空图覆盖，请明确重试或接入一份 JSON。</p><Button className="wb-button" onClick={refresh} loading={loading}>重试加载</Button><Link href="/connect" prefetch={false} className="wb-button">接入 JSON</Link></div></div>
  if (loading) return <div className="wb-page"><div className="wb-panel wb-empty-state"><NodeIndexOutlined className="wb-empty-glyph"/><h2>正在读取关系与依据</h2><p>结果以当前数据为准，加载完成前不展示假数量。</p></div></div>
  return <div className="wb-page wb-enter">
    <header className={`wb-header ${styles.impactHeader}`}>
      <div><span className="wb-kicker">变更前检查</span><h1 className="wb-title">候选影响复核</h1><p className="wb-description">先圈定范围，再逐项查证。关系和核实记录由你维护，图谱不预测故障，也不替你批准发布。</p></div>
      <Link href="/" className="wb-button" prefetch={false}><ArrowLeftOutlined /> 回到依赖工作台</Link>
    </header>
    <div className={`wb-panel ${styles.controlBar}`}>
      <label className={styles.selector}><span>复核对象</span><Select aria-label="复核对象" showSearch optionFilterProp="label" placeholder="选择一个系统节点" value={focus?.id} onChange={select} options={data.nodes.map(n => ({ value: n.id, label: n.name }))} /></label>
      <label className={styles.depth}><span>探索深度</span><InputNumber aria-label="探索深度" min={1} max={3} value={depth} onChange={n => setChosenDepth(normalizeDepth(n))} /></label>
      <Button className="wb-button" icon={<DownloadOutlined />} onClick={exportReport} disabled={!analysis}>导出复核材料</Button>
    </div>
    {requested && !focus && <Alert showIcon type="warning" title="当前数据没有这个节点" description="可能已更换 JSON 或节点 ID；请选择当前数据中的对象，不能把空结果解释为没有依赖。" className={styles.notice}/>}
    {!analysis ? <div className="wb-panel wb-empty-state"><FileSearchOutlined className="wb-empty-glyph"/><h2>{data.nodes.length ? '从一个具体的变更对象开始' : '先接入少量节点和关系'}</h2><p>{source.kind === 'demo' ? '虚构任务：审批引擎准备调整数据库连接。请选择审批引擎，复核它的调用方、依赖和待查项。' : '选择一个节点，查看已登记的上下游与关系路径。只有结构校验通过，不代表关系已经真实核验。'}</p>{data.nodes.some(n => n.id === 'approval-api') && source.kind === 'demo' && <Button type="primary" className="wb-button" onClick={() => select('approval-api')}>复核虚构审批引擎</Button>}<Link href="/connect" prefetch={false} className="wb-button">接入最小 JSON</Link></div> : <>
      <section className={styles.scopeHero} aria-label="去重候选范围">
        <div className={styles.focusName}><span>当前对象</span><h2>{focus?.name}</h2><code>{focus?.id}</code></div>
        <div className={styles.scopeNumber}><strong>{summary?.total}</strong><span>个去重候选节点</span><small>上游 {analysis.up.length} / 下游 {analysis.down.length} 为方向条目，不直接相加</small></div>
        <div className={styles.scopeTrust}><span><CheckCircleOutlined/> 有强支持记录路径 <b>{analysis.trust.high}</b></span><span>支持记录路径 <b>{analysis.trust.medium}</b></span><span><WarningOutlined/> 线索 / 待核路径 <b>{analysis.trust.low + analysis.trust.doubtful}</b></span></div>
      </section>
      {!analysis.coverage.complete && <Alert type="warning" showIcon title="候选范围未完整探索" description={`已探索 ${analysis.coverage.exploredPaths} 条路径，每方向上限 ${analysis.coverage.limit}。当前仅为候选下界，不能据缺失判断无依赖；已找到的强路径也不能掩盖未探索范围。`} className={styles.notice}/>}
      {analysis.coverage.ignoredDanglingRelations > 0 && <Alert type="warning" showIcon title={`忽略了 ${analysis.coverage.ignoredDanglingRelations} 条悬空关系`} description="端点不存在的关系没有生成虚构候选，请修正数据后重新复核。" className={styles.notice}/>}
      <section className="wb-panel" aria-label="上下游候选清单">
        <div className={styles.sectionHead}><div><h2>先看候选，再回查路径</h2><p>以下是方向路径条目，同一节点可能出现在两侧。箭头按登记依赖方向排列；上游由调用方指向当前对象。强支持路径与其他待查／反证路径可以同时存在。</p></div><Segmented aria-label="候选筛选" value={filter} onChange={v => setFilter(String(v))} options={[{ value: 'all', label: '全部' }, { value: 'review', label: '需复核' }, { value: 'supported', label: '有支持记录' }]} /></div>
        <div className={styles.mobileCandidates}>
          {shown.slice(0, mobileLimit).map(row => <article key={row.key} className={styles.candidateCard}>
            <div><button className={styles.nodeLink} onClick={() => select(row.id)}><strong>{name(row.id)}</strong><small>{row.id}</small></button><span className={styles.candidateDirection}>{row.direction === 'up' ? '上游调用方' : '下游依赖'} · {row.depth} 跳</span></div>
            <p>{dependencyPathNodeIds(row.nodeIds, row.direction).map(name).join(' → ')}</p>
            <div className={styles.statusStack}><span className={`wb-status ${row.refuted ? 'is-danger' : row.evidenceState === 'supports' ? 'is-supports' : 'is-warning'}`}>{evidenceStatusLabel(row.evidenceState)}</span>{row.needsReview && <span className="wb-status is-warning">仍需复核</span>}{row.reviewFlags.includes('conflicting-path-evidence') && <span className="wb-status is-danger">另有反证路径</span>}</div>
            <Button className="wb-button" disabled={!row.weakestRelationId} onClick={() => { setRelationId(row.weakestRelationId || null); requestAnimationFrame(() => { evidenceRack.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); evidenceRack.current?.focus({ preventScroll: true }) }) }}>查看路径依据</Button>
            <details><summary>{row.paths.length} 条已探索路径</summary>{row.paths.slice(0, 20).map((p, i) => <p key={i}>{dependencyPathNodeIds(p.nodeIds, row.direction).map(name).join(' → ')} · {evidenceStatusLabel(p.evidenceState)}{!p.hasLocator ? ' · 出处未完整定位' : ''}</p>)}{row.paths.length > 20 && <p>其余 {row.paths.length - 20} 条请查看导出材料。</p>}</details>
          </article>)}
          {!shown.length && <p className={styles.emptyText}>当前筛选未发现已登记候选，不证明不存在真实依赖。</p>}
          {shown.length > mobileLimit && <Button className="wb-button" onClick={() => setMobileLimit(n => n + 8)}>显示更多候选（还剩 {shown.length - mobileLimit} 条）</Button>}
        </div>
        <div className={styles.desktopCandidates}><Table rowKey="key" size="middle" columns={columns} dataSource={shown} pagination={{ pageSize: 8, hideOnSinglePage: true }} scroll={{ x: 850 }} expandable={{ expandedRowRender: row => <div className={styles.alternatives}>{row.paths.slice(0, 20).map((p, index) => <div key={`${p.relationIds.join('/')}-${index}`}><strong>路径 {index + 1}{index === 0 ? ' · 代表路径' : ''}</strong><p>{dependencyPathNodeIds(p.nodeIds, row.direction).map(name).join(' → ')}</p><span>{p.confidence} / {p.evidenceState} · {p.hasLocator ? '有定位记录' : '出处不完整'}{p.refuted ? ' · 有反证' : ''}{p.needsReview ? ' · 待复核' : ''}</span><code>关系 ID：{p.relationIds.join(' → ')}</code></div>)}{row.paths.length > 20 && <p className={styles.emptyText}>另有 {row.paths.length - 20} 条已探索路径，界面先显示 20 条以保持可读；导出的复核材料包含全部已探索路径。</p>}</div> }} locale={{ emptyText: '当前筛选未发现已登记候选；不证明不存在真实依赖。' }}/></div>
        <p className="wb-data-boundary">指定深度内{analysis.coverage.complete ? '探索完成' : '探索未完成'} · 已探索 {analysis.coverage.exploredPaths} 条路径。数据记录、路径存在和实际变更影响是不同的判断。</p>
      </section>
      <section className="wb-panel" aria-label="路径依据" ref={evidenceRack} tabIndex={-1}><RelationEvidence relation={relation} nodes={data.nodes} headingId="impact-evidence-title"/></section>
      <div className={styles.relatedGrid}>
        <section className="wb-panel"><div className={styles.sectionHead}><div><h2>已登记业务与流程</h2><p>这里只匹配当前图谱中的节点，不是执行结果或故障监控。</p></div></div>{analysis.affectedFlows.map(f => <Link prefetch={false} className={styles.relatedRow} href={`/processes?tab=flows&flow=${encodeURIComponent(f.id)}`} key={f.id}><strong>{f.name}</strong><span>业务流 · {f.steps.filter(s => analysis.impactIds.has(s.nodeId)).length} 个已登记步骤触及候选</span></Link>)}{analysis.affectedProcesses.map(p => <Link prefetch={false} className={styles.relatedRow} href={`/processes?process=${encodeURIComponent(p.id)}`} key={p.id}><strong>{p.name}</strong><span>流程 · {p.groupName}</span></Link>)}{!analysis.affectedFlows.length && !analysis.affectedProcesses.length && <p className={styles.emptyText}>未命中已维护业务，需检查数据完整性，不能据此判断变更不涉及业务。</p>}</section>
        <section className="wb-panel"><div className={styles.sectionHead}><div><h2>联系与仓库线索</h2><p>来自节点登记信息，不是自动查找到的责任归属。</p></div></div>{owners.map(owner => <div key={owner.owner} className={styles.relatedRow}><strong>{owner.owner}</strong><span>{owner.count} 个节点的负责人记录</span></div>)}{repos.map(repo => <div key={repo.repo} className={styles.relatedRow}><strong>{repo.repo.split('/').pop() || repo.repo}</strong><span>{repo.count} 个节点 · {repo.repo}</span></div>)}{!owners.length && !repos.length && <p className={styles.emptyText}>尚未登记负责人或仓库。导出材料不会编造通知名单。</p>}</section>
      </div>
    </>}
  </div>
}

export default function ImpactPage() {
  return <Suspense fallback={<div className="wb-page"><div className="wb-panel wb-empty-state">正在读取复核对象…</div></div>}><ImpactWorkbench /></Suspense>
}
