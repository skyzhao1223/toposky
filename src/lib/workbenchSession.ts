import type { TopologyData } from '../types'
import type { SampleJourneyStep } from './sampleJourney.ts'

export interface WorkbenchUIContext {
  focusId: string
  selectedId: string | null
  expanded: boolean
  journey: SampleJourneyStep
  view: 'graph' | 'list'
}

/** Values contain only UI choices. Weak keys do not retain or copy the topology snapshot. */
const contexts = new WeakMap<TopologyData, WorkbenchUIContext>()
const identities = new WeakMap<TopologyData, number>()
let nextIdentity = 0

/** A new preview object must remount even when its filename/source/version matches the previous preview. */
export function getWorkbenchDataKey(data: TopologyData): number {
  const existing = identities.get(data)
  if (existing !== undefined) return existing
  const identity = ++nextIdentity
  identities.set(data, identity)
  return identity
}

function copyUI(context: WorkbenchUIContext): WorkbenchUIContext {
  return {
    focusId: context.focusId,
    selectedId: context.selectedId,
    expanded: context.expanded,
    journey: context.journey,
    view: context.view,
  }
}

/** Restore only from this exact in-memory snapshot; never by filename, shape, node ID, or source label. */
export function readWorkbenchSession(data: TopologyData, fallback: WorkbenchUIContext): WorkbenchUIContext {
  const remembered = contexts.get(data)
  if (!remembered || !data.nodes.some((node) => node.id === remembered.focusId)) return copyUI(fallback)
  const ids = new Set(data.nodes.map((node) => node.id))
  const selected = data.relations.find((relation) => relation.id === remembered.selectedId
    && ids.has(relation.source) && ids.has(relation.target)
    && (relation.source === remembered.focusId || relation.target === remembered.focusId))
  return { ...copyUI(remembered), selectedId: selected?.id || null, expanded: Boolean(selected && remembered.expanded) }
}

/** Called by real UI actions, not rendering. No storage, network, graph copy, or data mutation. */
export function rememberWorkbenchSession(data: TopologyData, context: WorkbenchUIContext): void {
  contexts.set(data, copyUI(context))
}
