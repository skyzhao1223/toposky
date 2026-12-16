'use client'

import { useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRightOutlined, ApartmentOutlined } from '@ant-design/icons'
import { useTopology } from '@/hooks/useTopology'
import { computeImpact } from '@/lib/impact.ts'
import { describeEvidence } from '@/lib/evidence.ts'
import { advanceSampleJourney, canStartSampleJourney, SAMPLE_FOCUS_ID, sampleJourneyInstruction } from '@/lib/sampleJourney.ts'
import { getWorkbenchDataKey, readWorkbenchSession, rememberWorkbenchSession } from '@/lib/workbenchSession.ts'
import type { WorkbenchUIContext } from '@/lib/workbenchSession.ts'
import type { TopologySourceMetadata } from '@/services/topology'
import { RELATION_LABELS } from '@/types'
import type { SystemNode, SystemRelation, TopologyData } from '@/types'
import RelationEvidence, { EvidenceStatus } from './RelationEvidence'
import styles from './workbench.module.css'

const GRAPH_HEIGHT = 320
const MAX_GRAPH_SIDE = 5

function RelationList({ relations, focusId, nodes, selectedId, onSelect }: {
  relations: SystemRelation[]; focusId: string; nodes: SystemNode[]; selectedId: string | null; onSelect: (relation: SystemRelation) => void
}) {
  const nameOf = (id: string) => nodes.find((node) => node.id === id)?.name || id
  const groups = [
    { title: '上游 · 指向当前对象', relations: relations.filter((relation) => relation.target === focusId && relation.source !== focusId) },
    { title: '下游 / 自身 · 从当前对象出发', relations: relations.filter((relation) => relation.source === focusId) },
  ]
  return <div className={styles.relationList}>
    {groups.map((group) => <section key={group.title} className={styles.relationGroup}>
      <h3>{group.title} · {group.relations.length} 条直接关系</h3>
      {group.relations.length ? <ul>{group.relations.map((relation) => <li key={relation.id}>
        <button type="button" className={styles.relationRow} data-relation-row={relation.id} aria-pressed={selectedId === relation.id} aria-controls="home-evidence" onClick={() => onSelect(relation)}>
          <span className={styles.relationNames}>{nameOf(relation.source)} <b aria-hidden="true">→</b> {nameOf(relation.target)}</span>
          <span className={styles.relationRowMeta}><span>{relation.label || RELATION_LABELS[relation.relationType]}</span><EvidenceStatus relation={relation} /><span>{selectedId === relation.id ? '已选择 · 依据在下方' : '查看依据'}</span></span>
          <code className={styles.objectId}>{relation.source} → {relation.target}</code>
        </button>
      </li>)}</ul> : <p className={styles.detailNote}>当前图谱未登记这一方向的直接关系。</p>}
    </section>)}
  </div>
}

function NeighborhoodGraph({ focus, relations, nodes, selectedId, onSelect, onFocus }: {
  focus: SystemNode; relations: SystemRelation[]; nodes: SystemNode[]; selectedId: string | null;
  onSelect: (relation: SystemRelation) => void; onFocus: (id: string) => void
}) {
  const markerId = useId().replace(/:/g, '')
  const selected = relations.find((relation) => relation.id === selectedId)
  const incoming = relations.filter((relation) => relation.target === focus.id && relation.source !== focus.id).slice(0, MAX_GRAPH_SIDE)
  const outgoing = relations.filter((relation) => relation.source === focus.id && relation.target !== focus.id).slice(0, MAX_GRAPH_SIDE)
  const display = [
    ...incoming.map((relation, index) => ({ relation, direction: 'in' as const, y: GRAPH_HEIGHT * (index + 1) / (incoming.length + 1) })),
    ...outgoing.map((relation, index) => ({ relation, direction: 'out' as const, y: GRAPH_HEIGHT * (index + 1) / (outgoing.length + 1) })),
  ]
  const nodeOf = (id: string) => nodes.find((node) => node.id === id)!
  const selfCount = relations.filter((relation) => relation.source === focus.id && relation.target === focus.id).length

  return <div className={styles.desktopGraph}>
    <div className={styles.graphDirections}><span>上游 · 指向当前对象</span><span>下游 · 从当前对象出发</span></div>
    <div className={styles.graphStage}>
      <svg className={styles.graphSvg} viewBox={`0 0 1000 ${GRAPH_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" /></marker></defs>
        {display.map(({ relation, direction, y }) => {
          const centerY = GRAPH_HEIGHT / 2
          const path = direction === 'in' ? `M250 ${y} L315 ${y} C375 ${y} 340 ${centerY} 390 ${centerY}` : `M610 ${centerY} C655 ${centerY} 650 ${y} 695 ${y} L750 ${y}`
          const refuted = describeEvidence(relation).refuted
          return <g key={relation.id}>
            <path d={path} className={`${styles.graphLine} ${selectedId === relation.id ? styles.selectedLine : ''} ${refuted ? styles.refutedLine : ''}`} markerEnd={`url(#${markerId})`} />
            <path d={path} className={styles.lineHit} onClick={() => onSelect(relation)} />
          </g>
        })}
      </svg>
      {display.map(({ relation, direction, y }) => {
        const neighbor = nodeOf(direction === 'in' ? relation.source : relation.target)
        return <button key={`${relation.id}-node`} type="button" className={`${styles.graphNode} ${selected && (selected.source === neighbor.id || selected.target === neighbor.id) ? styles.nodeEndpoint : ''}`} style={{ left: direction === 'in' ? '3%' : '75%', top: `${y / GRAPH_HEIGHT * 100}%` }} aria-label={`将 ${neighbor.name}（${neighbor.id}）设为当前对象`} onClick={() => onFocus(neighbor.id)}><strong>{neighbor.name}</strong><code>{neighbor.id}</code></button>
      })}
      <div className={`${styles.graphNode} ${styles.focusNode} ${selected ? styles.nodeEndpoint : ''}`}><span>当前复核对象</span><strong>{focus.name}</strong><code>{focus.id}</code></div>
      {display.map(({ relation, direction, y }) => <button key={`${relation.id}-edge`} type="button" className={styles.edgeButton} style={{ left: direction === 'in' ? '31.5%' : '68.5%', top: `${y / GRAPH_HEIGHT * 100}%` }} aria-label={`${nodeOf(relation.source).name}（${relation.source}）→ ${nodeOf(relation.target).name}（${relation.target}）：${relation.label || RELATION_LABELS[relation.relationType]}，${describeEvidence(relation).headline}，查看依据`} aria-pressed={selectedId === relation.id} aria-controls="home-evidence" onClick={() => onSelect(relation)}>
        <span>{relation.label || RELATION_LABELS[relation.relationType]}</span><EvidenceStatus relation={relation} />
      </button>)}
    </div>
    {(relations.length > display.length || selfCount > 0) && <p className={styles.graphFooter}>画布展示 {display.length}/{relations.length} 条直接关系；其余关系{selfCount ? '（含自身关系）' : ''}请在关系列表中查看。</p>}
  </div>
}

function ReadyWorkbench({ data, source }: { data: TopologyData; source: TopologySourceMetadata }) {
  const eligible = canStartSampleJourney(source, data)
  const [ui, setUI] = useState<WorkbenchUIContext>(() => readWorkbenchSession(data, {
    focusId: eligible ? SAMPLE_FOCUS_ID : data.nodes[0].id,
    selectedId: null, expanded: false, view: 'graph', journey: 'idle',
  }))
  const { focusId, selectedId, expanded, view, journey } = ui
  const updateUI = (patch: Partial<WorkbenchUIContext>) => {
    const next = { ...ui, ...patch }
    rememberWorkbenchSession(data, next)
    setUI(next)
  }
  const relationArea = useRef<HTMLElement>(null)
  const evidenceArea = useRef<HTMLDivElement>(null)
  const focus = data.nodes.find((node) => node.id === focusId) || data.nodes[0]
  const knownIds = useMemo(() => new Set(data.nodes.map((node) => node.id)), [data.nodes])
  const direct = useMemo(() => data.relations.filter((relation) => knownIds.has(relation.source) && knownIds.has(relation.target) && (relation.source === focus.id || relation.target === focus.id)).sort((a, b) => a.id.localeCompare(b.id)), [data.relations, knownIds, focus.id])
  const selected = direct.find((relation) => relation.id === selectedId) || null
  const analysis = useMemo(() => computeImpact(data, focus.id, 2), [data, focus.id])
  const reviewCandidates = new Set([...analysis.up, ...analysis.down].filter((node) => node.needsReview).map((node) => node.id)).size
  const setObject = (id: string) => {
    updateUI({ focusId: id, selectedId: null, expanded: false, journey: advanceSampleJourney(journey, { type: 'select-node', nodeId: id }, eligible) })
  }
  const selectRelation = (relation: SystemRelation) => {
    updateUI({ selectedId: relation.id, expanded: false, journey: advanceSampleJourney(journey, { type: 'select-relation', relationId: relation.id }, eligible) })
    if (window.matchMedia('(max-width: 900px)').matches) requestAnimationFrame(() => evidenceArea.current?.scrollIntoView({ block: 'nearest' }))
  }
  const changeExpansion = (next: boolean) => {
    updateUI({ expanded: next, journey: next && selected ? advanceSampleJourney(journey, { type: 'expand-evidence', relationId: selected.id }, eligible) : journey })
  }
  const startJourney = () => {
    if (!eligible) return
    updateUI({ focusId: SAMPLE_FOCUS_ID, selectedId: null, expanded: false, journey: advanceSampleJourney(journey, { type: 'start' }, eligible) })
  }
  const chooseRelation = () => {
    updateUI({ view: 'list' })
    requestAnimationFrame(() => {
      const rows = relationArea.current?.querySelectorAll<HTMLButtonElement>('[data-relation-row]')
      if (rows) Array.from(rows).find((row) => row.offsetParent !== null)?.focus()
    })
  }
  const relationList = <RelationList relations={direct} focusId={focus.id} nodes={data.nodes} selectedId={selected?.id || null} onSelect={selectRelation} />

  return <div className={styles.workspace}>
    <div className={styles.objectBar}>
      <div className={styles.objectSelection}><h1 className="wb-title">{focus.name}</h1><label htmlFor="workbench-focus" className={styles.srOnly}>选择当前对象</label><select id="workbench-focus" value={focus.id} onChange={(event) => setObject(event.target.value)}>{data.nodes.map((node) => <option key={node.id} value={node.id}>{node.name} · {node.id}</option>)}</select></div>
      <div className={styles.sourceLine}><span><strong>{source.display}</strong> · {source.kind === 'file-preview' ? '本次内存 · 只读' : source.kind === 'demo' ? '虚构数据 · 只读' : source.readonly ? '只读来源' : '服务器来源'}</span><Link href="/connect" prefetch={false} className="wb-button">接入你的 JSON</Link></div>
    </div>
    {eligible && journey !== 'dismissed' && <aside className={styles.guide} aria-label="可跳过的虚构任务导览">
      <div className={styles.guideText}><strong>虚构任务</strong><p>{sampleJourneyInstruction(journey)}</p></div>
      {journey === 'idle' && <button type="button" className={styles.textButton} onClick={startJourney}>开始复核 <ArrowRightOutlined aria-hidden="true" /></button>}
      <button type="button" className={`${styles.textButton} ${styles.skipButton}`} onClick={() => updateUI({ journey: advanceSampleJourney(journey, { type: 'dismiss' }, eligible) })}>{journey === 'idle' ? '跳过' : '退出导览'}</button>
    </aside>}
    <section className={`wb-panel ${styles.graphPanel}`} aria-labelledby="direct-neighborhood-title" ref={relationArea}>
      <div className={styles.panelBar}><div><h2 id="direct-neighborhood-title"><ApartmentOutlined aria-hidden="true" /> {focus.name}的依赖邻域</h2><p>{direct.length} 条直接关系 · 箭头表示登记方向，点击关系查看依据</p></div><div className={styles.viewSwitch} role="group" aria-label="依赖邻域显示方式"><button type="button" aria-pressed={view === 'graph'} onClick={() => updateUI({ view: 'graph' })}>关系图</button><button type="button" aria-pressed={view === 'list'} onClick={() => updateUI({ view: 'list' })}>关系列表</button></div></div>
      {direct.length ? <>
        {view === 'graph' ? <NeighborhoodGraph focus={focus} relations={direct} nodes={data.nodes} selectedId={selected?.id || null} onSelect={selectRelation} onFocus={setObject} /> : <div className={styles.desktopGraph}>{relationList}</div>}
        <div className={styles.mobileList}>{relationList}</div>
        <p className={styles.graphFooter}>只展示当前对象的直接关系，不是全量影响范围；所有关系均来自当前数据。</p>
      </> : <div className={styles.isolated}><div><strong>{focus.name}</strong><code className={styles.objectId}>{focus.id}</code><p>当前图谱未登记这个对象的直接连接。<br />这不证明没有真实依赖；可以切换对象或接入一份待复核数据。</p></div></div>}
    </section>
    <div id="home-evidence" className={`wb-panel ${styles.evidencePanel}`} ref={evidenceArea}>
      <RelationEvidence relation={selected} nodes={data.nodes} expanded={Boolean(selected && expanded)} onExpandedChange={changeExpansion} headingId="home-evidence-title" />
      <div className={styles.actionRack}>
        {selected && expanded ? <Link href={`/impact?node=${encodeURIComponent(focus.id)}&depth=2`} prefetch={false} className={styles.primaryAction} onClick={() => updateUI({ journey: advanceSampleJourney(journey, { type: 'open-range', nodeId: focus.id }, eligible) })}>查看候选范围 <ArrowRightOutlined aria-hidden="true" /></Link> : <button type="button" className={styles.primaryAction} onClick={selected ? () => changeExpansion(true) : chooseRelation} disabled={!direct.length}>{selected ? '展开完整依据' : '选择关系看依据'} <ArrowRightOutlined aria-hidden="true" /></button>}
        <p>{selected && expanded ? '按当前对象探索 2 层候选路径，再复核调用方、来源与待查项。' : selected ? '先读这条关系的出处、核实记录与契约，再探索候选范围。' : direct.length ? '选择后，关系两端、方向与依据会同步对应。' : '没有直接关系可选，仍可探索当前登记范围。'}</p>
        {!direct.length && <Link href={`/impact?node=${encodeURIComponent(focus.id)}&depth=2`} prefetch={false} className={styles.textButton}>查看当前候选范围</Link>}
      </div>
    </div>
    <div role="status" className={styles.srOnly}>{selected ? `已选择 ${selected.source} 到 ${selected.target}；${expanded ? '完整依据已展开' : '依据显示在关系依据区'}` : '尚未选择关系'}</div>
    <footer className={styles.rangeSummary}><p>2 层候选范围：{Math.max(0, analysis.impactIds.size - 1)} 个去重对象 · {reviewCandidates} 个待复核对象。{analysis.coverage.complete ? '当前图谱在该深度内探索完整。' : '探索未完整，候选只是已探索下界。'}</p><p>登记元数据不代表实时流量或健康。</p></footer>
  </div>
}

export default function DependencyWorkbench() {
  const { data, loading, error, source, status, refresh } = useTopology()
  return <div className={`wb-page ${styles.home}`}>
    {(loading || error || status === 'error' || !data.nodes.length) && <header className={`wb-header ${styles.homeHeader}`}><div><span className="wb-kicker">依赖与证据</span><h1 className="wb-title">工作台</h1><p className="wb-description">从一条关系的依据出发，圈定需要复核的候选范围。</p></div><Link href="/connect" prefetch={false} className="wb-button">接入你的 JSON</Link></header>}
    {loading ? <section className={`wb-panel ${styles.emptyState}`} role="status" aria-live="polite"><h2>正在读取拓扑</h2><p>载入当前数据和来源状态后，再展示对象与关系。</p></section>
      : error || status === 'error' ? <section className={`wb-panel ${styles.emptyState}`} role="alert"><h2>拓扑未能加载</h2><p>{error || '读取当前来源失败，请重试。'}</p><button type="button" onClick={refresh} className={styles.primaryAction}>重新读取</button><Link href="/connect" prefetch={false} className={styles.textButton}>改用本地 JSON 预览</Link></section>
      : !data.nodes.length ? <section className={`wb-panel ${styles.emptyState}`}><h2>当前数据没有节点</h2><p>没有可复核对象，不生成关系或候选数字。接入有效 JSON 后，可在这里查看实际关系与依据。</p><Link href="/connect" prefetch={false} className={styles.primaryAction}>接入你的 JSON</Link><button type="button" onClick={refresh} className={styles.textButton}>重新读取当前来源</button></section>
      : <ReadyWorkbench key={`${source.kind}:${getWorkbenchDataKey(data)}`} data={data} source={source} />}
    <div className={styles.mobileConnect}><Link href="/connect" prefetch={false} className={styles.textButton}>接入你的 JSON <ArrowRightOutlined aria-hidden="true" /></Link></div>
  </div>
}
