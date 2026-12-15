import type { TopologyData } from '../types'

/** The guide only refers to IDs in the bundled fictional task, never to lookalike user data. */
export const SAMPLE_FOCUS_ID = 'approval-api'
export const SAMPLE_TARGET_ID = 'mysql'
export const SAMPLE_RELATION_ID = 'r-006'

export type SampleJourneyStep = 'idle' | 'select-relation' | 'read-evidence' | 'open-range' | 'range-opened' | 'dismissed'
export type SampleJourneyEvent =
  | { type: 'start' }
  | { type: 'dismiss' }
  | { type: 'select-node'; nodeId: string }
  | { type: 'select-relation'; relationId: string }
  | { type: 'expand-evidence'; relationId: string }
  | { type: 'open-range'; nodeId: string }

export function canStartSampleJourney(source: { kind: string }, data: TopologyData): boolean {
  return source.kind === 'demo'
    && data.nodes.some((node) => node.id === SAMPLE_FOCUS_ID)
    && data.nodes.some((node) => node.id === SAMPLE_TARGET_ID)
    && data.relations.some((relation) => relation.id === SAMPLE_RELATION_ID
      && relation.source === SAMPLE_FOCUS_ID && relation.target === SAMPLE_TARGET_ID)
}

/** UI-only, event-driven progression. It neither changes topology nor manufactures a completed review. */
export function advanceSampleJourney(
  step: SampleJourneyStep,
  event: SampleJourneyEvent,
  eligible: boolean,
): SampleJourneyStep {
  if (!eligible) return 'idle'
  if (event.type === 'dismiss') return 'dismissed'
  if (event.type === 'start') return 'select-relation'
  if (step === 'idle' || step === 'dismissed') return step
  if (event.type === 'select-node') return event.nodeId === SAMPLE_FOCUS_ID ? 'select-relation' : 'idle'
  if (event.type === 'select-relation') {
    return event.relationId === SAMPLE_RELATION_ID ? 'read-evidence' : 'select-relation'
  }
  if (event.type === 'expand-evidence' && step === 'read-evidence' && event.relationId === SAMPLE_RELATION_ID) return 'open-range'
  if (event.type === 'open-range' && step === 'open-range' && event.nodeId === SAMPLE_FOCUS_ID) return 'range-opened'
  return step
}

export function sampleJourneyInstruction(step: SampleJourneyStep): string {
  switch (step) {
    case 'select-relation': return '点击审批引擎 → MySQL，核对这条数据库关系。'
    case 'read-evidence': return '已选中数据库关系；展开完整依据，读出处与契约。'
    case 'open-range': return '完整依据已展开；请阅读契约、强度与核实记录，再查看候选范围。'
    case 'range-opened': return '已打开候选范围入口；候选仍需人工复核。'
    default: return '审批引擎准备调整数据库连接：核对 approval-api → mysql 记录，再看待复核调用方和待查项。'
  }
}
