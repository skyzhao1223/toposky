import { NextResponse } from 'next/server'
import fs from 'fs'
import type { TopologyData, VersionDiff } from '@/types'
import { requireDataFile, versionsDir } from '@/lib/dataPath'
import { assertVersionId, InvalidVersionPathError, snapshotPath } from '@/lib/versionPath'

/** 快照不存在时单独抛错：这是 404，不是服务器故障 */
class VersionNotFoundError extends Error {}

function loadVersion(id: string): TopologyData {
  if (id === 'current') {
    return JSON.parse(fs.readFileSync(requireDataFile().file, 'utf-8'))
  }
  const p = snapshotPath(versionsDir(), id)
  if (!fs.existsSync(p)) throw new VersionNotFoundError(`版本 ${id} 不存在`)
  return JSON.parse(fs.readFileSync(p, 'utf-8'))
}

/** 递归按键名排序后再比较：同样的内容只因键序不同不应报「修改」 */
function canonical(value: unknown): string {
  const norm = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(norm)
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.keys(v as Record<string, unknown>)
          .sort()
          .map((k) => [k, norm((v as Record<string, unknown>)[k])]),
      )
    }
    return v
  }
  return JSON.stringify(norm(value))
}

function diffFields(a: Record<string, unknown>, b: Record<string, unknown>, skip: string[]): string[] {
  const changes: string[] = []
  const allKeys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]))
  for (const key of allKeys) {
    if (skip.includes(key)) continue
    if (canonical(a[key]) !== canonical(b[key])) {
      changes.push(key)
    }
  }
  return changes
}

/** 节点/关系之外，同样会影响使用者的集合；不能因为只改了它们就说「完全一致」 */
const COLLECTIONS: { key: keyof TopologyData; label: string }[] = [
  { key: 'businessFlows', label: '业务流' },
  { key: 'processCatalog', label: '流程目录' },
  { key: 'systems', label: '系统注册表' },
  { key: 'businessLines', label: '业务线' },
  { key: 'businessLineGroups', label: '业务线分组' },
  { key: 'domains', label: '业务域' },
  { key: 'entryRoutes', label: '入口路由' },
  { key: 'processHosts', label: '流程宿主' },
  { key: 'layers', label: '分层' },
]

function diffCollections(from: TopologyData, to: TopologyData) {
  const out: VersionDiff['collectionChanges'] = []
  for (const { key, label } of COLLECTIONS) {
    const a = (from[key] as unknown as { id: string }[] | undefined) || []
    const b = (to[key] as unknown as { id: string }[] | undefined) || []
    const am = new Map(a.map((x) => [x.id, x]))
    const bm = new Map(b.map((x) => [x.id, x]))
    const added = b.filter((x) => !am.has(x.id)).length
    const removed = a.filter((x) => !bm.has(x.id)).length
    const modified = b.filter((x) => am.has(x.id) && canonical(am.get(x.id)) !== canonical(x)).length
    if (added || removed || modified) out.push({ key, label, added, removed, modified })
  }
  return out
}

function computeDiff(from: TopologyData, to: TopologyData): VersionDiff {
  const fromNodes = new Map(from.nodes.map((n) => [n.id, n]))
  const toNodes = new Map(to.nodes.map((n) => [n.id, n]))

  const addedNodes = to.nodes
    .filter((n) => !fromNodes.has(n.id))
    .map((n) => ({ id: n.id, name: n.name }))
  const removedNodes = from.nodes
    .filter((n) => !toNodes.has(n.id))
    .map((n) => ({ id: n.id, name: n.name }))
  const modifiedNodes = to.nodes
    .filter((n) => fromNodes.has(n.id))
    .map((n) => {
      const old = fromNodes.get(n.id)!
      const changes = diffFields(old as unknown as Record<string, unknown>, n as unknown as Record<string, unknown>, ['id'])
      return changes.length > 0 ? { id: n.id, name: n.name, changes } : null
    })
    .filter(Boolean) as VersionDiff['modifiedNodes']

  const fromRels = new Map(from.relations.map((r) => [r.id, r]))
  const toRels = new Map(to.relations.map((r) => [r.id, r]))

  const addedRelations = to.relations
    .filter((r) => !fromRels.has(r.id))
    .map((r) => ({ id: r.id, label: r.label, source: r.source, target: r.target }))
  const removedRelations = from.relations
    .filter((r) => !toRels.has(r.id))
    .map((r) => ({ id: r.id, label: r.label, source: r.source, target: r.target }))
  const modifiedRelations = to.relations
    .filter((r) => fromRels.has(r.id))
    .map((r) => {
      const old = fromRels.get(r.id)!
      const changes = diffFields(old as unknown as Record<string, unknown>, r as unknown as Record<string, unknown>, ['id'])
      return changes.length > 0 ? { id: r.id, changes } : null
    })
    .filter(Boolean) as VersionDiff['modifiedRelations']

  const parts: string[] = []
  if (addedNodes.length) parts.push(`新增 ${addedNodes.length} 个节点`)
  if (removedNodes.length) parts.push(`删除 ${removedNodes.length} 个节点`)
  if (modifiedNodes.length) parts.push(`修改 ${modifiedNodes.length} 个节点`)
  if (addedRelations.length) parts.push(`新增 ${addedRelations.length} 条关系`)
  if (removedRelations.length) parts.push(`删除 ${removedRelations.length} 条关系`)
  if (modifiedRelations.length) parts.push(`修改 ${modifiedRelations.length} 条关系`)
  const collectionChanges = diffCollections(from, to)
  for (const c of collectionChanges) {
    const bits = [c.added && `新增 ${c.added}`, c.removed && `删除 ${c.removed}`, c.modified && `修改 ${c.modified}`]
      .filter(Boolean)
      .join('/')
    parts.push(`${c.label} ${bits}`)
  }
  const summary = parts.length > 0 ? parts.join('，') : '无变更'

  return {
    addedNodes, removedNodes, modifiedNodes,
    addedRelations, removedRelations, modifiedRelations,
    collectionChanges,
    summary,
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const from = searchParams.get('from')
    const to = searchParams.get('to') || 'current'

    if (!from) {
      return NextResponse.json({ error: '缺少 from 参数' }, { status: 400 })
    }

    // Validate both inputs before any read, including when one is 'current'.
    assertVersionId(from, true)
    assertVersionId(to, true)
    const fromData = loadVersion(from)
    const toData = loadVersion(to)
    const diff = computeDiff(fromData, toData)

    return NextResponse.json(diff)
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Unknown error'
    const status = e instanceof InvalidVersionPathError ? 400 : e instanceof VersionNotFoundError ? 404 : 500
    return NextResponse.json({ error: msg }, { status })
  }
}
