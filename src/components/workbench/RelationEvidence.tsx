'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircleOutlined, ExclamationCircleOutlined, CloseCircleOutlined, LinkOutlined } from '@ant-design/icons'
import { describeEvidence, confidenceUsage } from '@/lib/evidence.ts'
import { CONFIDENCE_LABELS, CONTRACT_KIND_LABELS, PENDING_DATA_LABELS, RELATION_LABELS } from '@/types'
import type { SystemNode, SystemRelation } from '@/types'
import type { EvidenceState } from '@/lib/evidence.ts'
import styles from './workbench.module.css'

export interface RelationEvidenceProps {
  relation: SystemRelation | null
  nodes: readonly SystemNode[]
  /** Optional controlled expansion; uncontrolled state is scoped to the selected relation. */
  expanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
  headingId?: string
  className?: string
}

/** 数据驱动的枚举键一律带兜底：未知/原型键不能当标签或 React 子节点渲染 */
export function pendingDataLabel(key: string | undefined, fallback = '需人工复核来源、契约与当前配置。'): string {
  if (!key) return fallback
  return Object.hasOwn(PENDING_DATA_LABELS, key) ? PENDING_DATA_LABELS[key as keyof typeof PENDING_DATA_LABELS] : fallback
}

export function evidenceStatusLabel(state: EvidenceState): string {
  switch (state) {
    case 'supports': return '支持记录'
    case 'refutes': return '有反证 · 待复核'
    case 'weak': return '弱依据 · 待复核'
    case 'absent': return '未检索到 · 待查'
    case 'unverified': return '来源未核实'
    default: return '缺证据 · 待查'
  }
}

export function EvidenceStatus({ relation }: { relation: SystemRelation }) {
  const evidence = describeEvidence(relation)
  const tone = evidence.refuted ? styles.danger : evidence.evidenceState === 'supports' ? styles.success : styles.warning
  const Icon = evidence.refuted ? CloseCircleOutlined : evidence.evidenceState === 'supports' ? CheckCircleOutlined : ExclamationCircleOutlined
  const [summary, review] = evidenceStatusLabel(evidence.evidenceState).split(' · ')
  return <span className={`${styles.status} ${tone}`}><Icon aria-hidden="true" /><span className={styles.statusWords}><span>{summary}</span>{review && <span> · {review}</span>}</span></span>
}

/** Shared read-only evidence rack for the workbench and candidate-range UI. No fetch or save side effects. */
export default function RelationEvidence({ relation, nodes, expanded, onExpandedChange, headingId = 'relation-evidence-title', className = '' }: RelationEvidenceProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const detailsRef = useRef<HTMLDivElement>(null)
  const isExpanded = Boolean(relation && (expanded ?? expandedId === relation.id))
  const relationId = relation?.id
  const previous = useRef({ relationId, isExpanded })

  useEffect(() => {
    const newlyOpened = isExpanded && (!previous.current.isExpanded || previous.current.relationId !== relationId)
    previous.current = { relationId, isExpanded }
    if (!newlyOpened) return
    const frame = requestAnimationFrame(() => {
      const details = detailsRef.current
      if (!details) return
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      details.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' })
      details.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [isExpanded, relationId])

  if (!relation) {
    return <section className={`${styles.evidence} ${className}`} aria-labelledby={headingId}>
      <span className="wb-kicker">关系依据</span>
      <h2 id={headingId} className={styles.evidenceTitle}>选择一条关系查看依据</h2>
      <p className={styles.evidenceHint}>点依赖线上的关系按钮，或打开关系列表。两端、方向和出处会在这里对应显示。</p>
      <p className={styles.caveat}><LinkOutlined aria-hidden="true" />没有选中关系时，不预填任何证据。</p>
    </section>
  }

  const evidence = describeEvidence(relation)
  const nodeOf = (id: string) => nodes.find((node) => node.id === id)
  const source = nodeOf(relation.source)
  const target = nodeOf(relation.target)
  const detailId = `${headingId}-detail`
  const toggle = () => {
    setExpandedId(isExpanded ? null : relation.id)
    onExpandedChange?.(!isExpanded)
  }

  return <section className={`${styles.evidence} ${className}`} aria-labelledby={headingId}>
    <div key={relation.id} className={styles.evidenceContent}>
      <div className={styles.evidenceTop}>
        <div>
          <span className="wb-kicker">所选关系依据</span>
          <h2 id={headingId} className={styles.evidenceTitle}>{source?.name || relation.source} <span className={styles.directionArrow}>→</span> {target?.name || relation.target}</h2>
          <div className={styles.relationMeta}><code>{relation.source} → {relation.target}</code><span>{RELATION_LABELS[relation.relationType] || relation.relationType} · {relation.label || relation.id}</span></div>
        </div>
        <EvidenceStatus relation={relation} />
      </div>
      <div className={styles.evidenceRecord}>
        <div><span className={styles.fieldLabel}>来源与定位</span><strong>{evidence.kindLabel || '未录入来源'}</strong><code className={styles.locator}>{evidence.ref?.trim() || '未录入可定位出处'}</code></div>
        <div><span className={styles.fieldLabel}>记录说明</span><p>{evidence.headline}</p></div>
      </div>
      <div className={styles.evidenceFooter}>
        <p className={styles.caveat}>支持记录不是工具重新核验；待查不等于不存在。</p>
        <button type="button" className={styles.textButton} aria-expanded={isExpanded} aria-controls={detailId} onClick={toggle}>{isExpanded ? '收起完整依据' : '展开完整依据'} <span aria-hidden="true">{isExpanded ? '−' : '+'}</span></button>
      </div>
      {isExpanded && <div id={detailId} className={styles.evidenceDetails} ref={detailsRef} tabIndex={-1} aria-label="完整依据：契约、强度与核实记录">
        <h3 className={styles.detailsTitle}>完整依据 · 请阅读契约与核实记录</h3>
        <dl>
          <div><dt>关系 ID</dt><dd><code>{relation.id}</code></dd></div>
          <div><dt>录入 / 有效强度</dt><dd>{relation.confidence ? CONFIDENCE_LABELS[relation.confidence] : '未评估'} / {CONFIDENCE_LABELS[evidence.effectiveConfidence]}<span className={styles.detailNote}>{confidenceUsage(evidence.effectiveConfidence)}</span></dd></div>
          <div><dt>定位契约</dt><dd>{relation.contract?.kind ? CONTRACT_KIND_LABELS[relation.contract.kind] : '未录入契约类型'}<code className={styles.locator}>{relation.contract?.target || '未录入接口 / Topic / 表定位'}</code>{relation.contract?.note && <span className={styles.detailNote}>{relation.contract.note}</span>}</dd></div>
          <div><dt>核实记录时间</dt><dd>{relation.evidence?.verifiedAt || '未录入'}<span className={styles.detailNote}>录入时间不是实时检查时间。</span></dd></div>
          {evidence.note && <div><dt>来源备注</dt><dd>{evidence.note}</dd></div>}
          {relation.description && <div><dt>关系描述</dt><dd>{relation.description}</dd></div>}
          {evidence.needsReview && <div><dt>待查 / 复核</dt><dd>{pendingDataLabel(evidence.pendingData)}{evidence.refuted && <span className={styles.detailNote}>已有反证记录，不能当作已确认依赖或发布保证。</span>}</dd></div>}
        </dl>
      </div>}
    </div>
  </section>
}
