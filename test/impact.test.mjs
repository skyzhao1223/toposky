/**
 * 影响面传播测试（src/lib/impact.ts 是页面与 API 的唯一实现）。
 *
 * 锁住的口径：
 *   - 受影响集合 = 上游 ∪ 下游 ∪ 自身；
 *   - 深度受限（1..3）；
 *   - 链路可信度 = 路径最弱一环（一条 doubtful 边会拖垮整条结论）；
 *   - 环上有界，不会死循环。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = process.cwd()
const { computeImpact, summarizeImpact, collectContracts, normalizeDepth, MAX_IMPACT_DEPTH, MAX_IMPACT_PATHS, DEFAULT_IMPACT_DEPTH, IMPACT_CAVEATS } = await import(
  pathToFileURL(path.join(ROOT, 'src/lib/impact.ts')).href
)

const node = (id) => ({ id, name: id, description: id, category: 'application', layer: 'application' })
const rel = (id, source, target, extra = {}) => ({
  id,
  source,
  target,
  relationType: 'calls',
  confidence: 'high',
  evidence: { kind: 'code', ref: `${id}.ts:1`, verdict: 'supports' },
  ...extra,
})

const data = {
  nodes: [node('web'), node('api'), node('db'), node('mq')],
  relations: [
    rel('r-web-api', 'web', 'api'),
    rel('r-api-db', 'api', 'db'),
    rel('r-api-mq', 'api', 'mq', { confidence: 'low' }),
  ],
  businessFlows: [
    {
      id: 'f1',
      name: '下单',
      description: '',
      domain: 'fin',
      steps: [
        { nodeId: 'web', label: '入口' },
        { nodeId: 'db', label: '落库' },
      ],
    },
    {
      id: 'f2',
      name: '无关流程',
      description: '',
      domain: 'hr',
      steps: [{ nodeId: 'other', label: '无关' }],
    },
  ],
  processCatalog: {
    domains: [
      {
        id: 'fin',
        name: '财务',
        groups: [
          {
            id: 'g1',
            name: '交易',
            processes: [{ id: 'p1', name: '下单流程', systems: ['mq'], flows: ['f1'], host: 'new' }],
          },
        ],
      },
    ],
    dependencies: [],
  },
}

test('基本传播：上下游各一层 + 自身', () => {
  const a = computeImpact(data, 'api', 1)
  assert.deepEqual(a.up.map((n) => n.id), ['web'])
  assert.deepEqual(a.down.map((n) => n.id).sort(), ['db', 'mq'])
  assert.equal(a.impactIds.size, 4)
  assert.equal(a.depth, 1)
})

test('深度受限：db 的上游按层展开', () => {
  const a = computeImpact(data, 'db', 2)
  const up = Object.fromEntries(a.up.map((n) => [n.id, n.depth]))
  assert.equal(up.api, 1)
  assert.equal(up.web, 2)
})

test('最弱一环：low 边会把下游结论降为 low，且记录最弱边 id', () => {
  const a = computeImpact(data, 'api', 1)
  const mq = a.down.find((n) => n.id === 'mq')
  const db = a.down.find((n) => n.id === 'db')
  assert.equal(mq.confidence, 'low')
  assert.equal(mq.weakestRelationId, 'r-api-mq')
  assert.equal(db.confidence, 'high')
  assert.deepEqual(a.trust, { high: 2, medium: 0, low: 1, doubtful: 0 })
})

test('缺省 confidence 视为未评估 doubtful，与 evidence.ts 一致', () => {
  const d = {
    nodes: [node('a'), node('b')],
    relations: [{ id: 'r1', source: 'a', target: 'b', relationType: 'calls' }],
  }
  const a = computeImpact(d, 'a', 1)
  assert.equal(a.down[0].confidence, 'doubtful')
  assert.equal(a.down[0].evidenceState, 'missing')
  assert.equal(a.down[0].committable, false)
})

test('环上有界：a↔b 不会死循环', () => {
  const d = {
    nodes: [node('a'), node('b'), node('c')],
    relations: [rel('r1', 'a', 'b'), rel('r2', 'b', 'a'), rel('r3', 'b', 'c')],
  }
  const a = computeImpact(d, 'a', MAX_IMPACT_DEPTH)
  assert.ok(a.impactIds.has('b'))
  assert.ok(a.impactIds.has('c'))
  assert.ok(a.up.length + a.down.length <= 3)
})

test('受影响业务流 / 流程按节点命中', () => {
  const a = computeImpact(data, 'api', 2)
  assert.deepEqual(a.affectedFlows.map((f) => f.id), ['f1'])
  assert.deepEqual(a.affectedProcesses.map((p) => p.id), ['p1'])
  assert.equal(a.affectedProcesses[0].domainId, 'fin')
})

const graph = (ids, relations) => ({ nodes: ids.map(node), relations })
const findDown = (analysis, id) => analysis.down.find((n) => n.id === id)
const canonical = (analysis) => ({ ...analysis, impactIds: [...analysis.impactIds] })
const trustTotal = (analysis) => Object.values(analysis.trust).reduce((sum, n) => sum + n, 0)

test('无 supports 的 high 只能作线索，四态沿多边链路传播，反证不是已确认事实', () => {
  const cases = [
    [undefined, 'missing', 'low', false],
    [{ kind: 'code' }, 'unverified', 'low', false],
    [{ kind: 'code', verdict: 'weak' }, 'weak', 'low', false],
    [{ kind: 'code', verdict: 'absent' }, 'absent', 'low', false],
    [{ kind: 'code', verdict: 'refutes' }, 'refutes', 'doubtful', true],
  ]
  for (const [evidence, state, confidence, refuted] of cases) {
    const d = graph(['a', 'b', 'c'], [rel('ab', 'a', 'b', { evidence }), rel('bc', 'b', 'c')])
    const a = computeImpact(d, 'a', 2)
    for (const id of ['b', 'c']) {
      const result = findDown(a, id)
      assert.equal(result.confidence, confidence)
      assert.equal(result.evidenceState, state)
      assert.equal(result.weakestRelationId, 'ab')
      assert.equal(result.committable, false)
      assert.equal(result.supported, false)
      assert.equal(result.refuted, refuted)
      assert.equal(result.needsReview, true)
    }
    assert.equal(summarizeImpact(d, a).trustCommittable, 0)
    assert.equal(trustTotal(a), summarizeImpact(d, a).total)
  }
})

test('全程 high+supports 才提供有支持记录的强路径，最弱边并列用稳定 ID', () => {
  const a = computeImpact(graph(['a', 'b', 'c'], [rel('z-first', 'a', 'b'), rel('a-second', 'b', 'c')]), 'a', 2)
  const c = findDown(a, 'c')
  assert.equal(c.confidence, 'high')
  assert.equal(c.weakestRelationId, 'a-second')
  assert.equal(c.committable, true)
  assert.equal(c.supported, true)
  assert.equal(c.hasLocator, true)
  assert.deepEqual(c.relationIds, ['z-first', 'a-second'])
})

test('diamond 强路径胜出，弱路径仍有独立 metadata，调换路径排列不漂移', () => {
  const d = graph(['a', 'b', 'c', 'd'], [
    rel('ab', 'a', 'b', { confidence: 'low', label: '弱入口' }),
    rel('bd', 'b', 'd', { label: '弱出口' }),
    rel('ac', 'a', 'c', { label: '强入口' }),
    rel('cd', 'c', 'd', { label: '强出口' }),
  ])
  const a = computeImpact(d, 'a', 2)
  const destination = findDown(a, 'd')
  assert.equal(destination.confidence, 'high')
  assert.equal(destination.depth, 2)
  assert.equal(destination.weakestRelationId, 'ac')
  assert.deepEqual(destination.via, ['强入口', '强出口'])
  assert.deepEqual(destination.relationIds, ['ac', 'cd'])
  assert.equal(destination.paths.length, 2)
  assert.equal(destination.paths[1].confidence, 'low')
  assert.equal(destination.paths[1].weakestRelationId, 'ab')
  assert.deepEqual(destination.paths[1].via, ['弱入口', '弱出口'])
  assert.deepEqual(canonical(computeImpact({ ...d, nodes: [...d.nodes].reverse(), relations: [...d.relations].reverse() }, 'a', 2)), canonical(a))
})

test('短弱 + 长强：代表路径强优先，但保留所有剩余深度预算，depth 1..3', () => {
  const d = graph(['a', 'b', 'x', 'y'], [
    rel('ax', 'a', 'x', { confidence: 'low' }),
    rel('ab', 'a', 'b'), rel('bx', 'b', 'x'), rel('xy', 'x', 'y'),
  ])
  const at1 = computeImpact(d, 'a', 1)
  assert.equal(findDown(at1, 'x').confidence, 'low')
  assert.equal(findDown(at1, 'y'), undefined)
  const at2 = computeImpact(d, 'a', 2)
  assert.equal(findDown(at2, 'x').confidence, 'high')
  assert.equal(findDown(at2, 'x').depth, 2)
  assert.equal(findDown(at2, 'y').confidence, 'low')
  assert.equal(findDown(at2, 'y').depth, 2)
  const at3 = computeImpact(d, 'a', 3)
  assert.equal(findDown(at3, 'y').confidence, 'high')
  assert.equal(findDown(at3, 'y').depth, 3)
  assert.deepEqual(findDown(at3, 'y').paths.map((p) => p.relationIds), [['ab', 'bx', 'xy'], ['ax', 'xy']])
})

test('同强度路径先短再稳定 ID，不能混合另一条路径的 via/weakest metadata', () => {
  const d = graph(['a', 'b', 'x'], [
    rel('z-direct', 'a', 'x', { confidence: 'medium', label: 'direct-z' }),
    rel('a-direct', 'a', 'x', { confidence: 'medium', label: 'direct-a' }),
    rel('ab', 'a', 'b', { confidence: 'medium', label: 'long-a' }),
    rel('bx', 'b', 'x', { label: 'long-b' }),
  ])
  const x = findDown(computeImpact(d, 'a', 3), 'x')
  assert.equal(x.depth, 1)
  assert.equal(x.weakestRelationId, 'a-direct')
  assert.deepEqual(x.via, ['direct-a'])
  assert.deepEqual(x.relationIds, ['a-direct'])
  assert.deepEqual(x.paths.map((p) => p.relationIds), [['a-direct'], ['z-direct'], ['ab', 'bx']])
})

test('多路径 supports/refutes 冲突不能消失：代表强路径独立，反证路径及复核标记保留', () => {
  const d = graph(['a', 'b', 'x'], [
    rel('a-refute', 'a', 'x', { evidence: { kind: 'code', verdict: 'refutes' }, label: '反证短路' }),
    rel('ab', 'a', 'b', { label: '有支持' }), rel('bx', 'b', 'x', { label: '有支持出口' }),
  ])
  const x = findDown(computeImpact(d, 'a', 2), 'x')
  assert.equal(x.confidence, 'high')
  assert.equal(x.evidenceState, 'supports')
  assert.equal(x.refuted, false)
  assert.equal(x.supported, true)
  assert.equal(x.committable, true) // 仅代表这条有支持记录路径，不表示冲突已核销。
  assert.equal(x.needsReview, true)
  assert.ok(x.reviewFlags.includes('refutes'))
  assert.ok(x.reviewFlags.includes('alternative-needs-review'))
  assert.ok(x.reviewFlags.includes('conflicting-path-evidence'))
  assert.equal(x.paths[0].needsReview, false)
  assert.equal(x.paths[1].evidenceState, 'refutes')
  assert.equal(x.paths[1].refuted, true)
  assert.equal(x.paths[1].committable, false)
  assert.equal(x.paths[1].weakestRelationId, 'a-refute')
  assert.deepEqual(x.paths[1].via, ['反证短路'])
})

test('所有节点/关系轮换和逆序结果确定，无输入 mutation', () => {
  const d = graph(['a', 'b', 'c', 'x'], [
    rel('ab', 'a', 'b'), rel('bc', 'b', 'c'),
    rel('cx', 'c', 'x'), rel('ax', 'a', 'x', { confidence: 'low' }),
    rel('ca', 'c', 'a', { evidence: { kind: 'doc', verdict: 'absent' } }),
  ])
  const before = structuredClone(d)
  const expected = canonical(computeImpact(d, 'a', 3))
  const rotate = (xs, n) => [...xs.slice(n), ...xs.slice(0, n)]
  for (let i = 0; i < d.nodes.length; i += 1) {
    for (let j = 0; j < d.relations.length; j += 1) {
      for (const reverse of [false, true]) {
        const nodes = rotate(d.nodes, i)
        const relations = rotate(d.relations, j)
        assert.deepEqual(canonical(computeImpact({ ...d, nodes: reverse ? nodes.reverse() : nodes, relations: reverse ? relations.reverse() : relations }, 'a', 3)), expected)
      }
    }
  }
  assert.deepEqual(d, before)
})

test('环/自环不重复节点路径，trust 上下游唯一计数并排除 focus', () => {
  const d = graph(['a', 'b', 'c'], [
    rel('self', 'a', 'a'), rel('ab', 'a', 'b'),
    rel('ba', 'b', 'a', { confidence: 'low' }), rel('bc', 'b', 'c'), rel('ca', 'c', 'a'),
  ])
  const a = computeImpact(d, 'a', 3)
  assert.equal(a.up.length, 2)
  assert.equal(a.down.length, 2)
  assert.equal(a.impactIds.size, 3)
  assert.equal(trustTotal(a), 2)
  assert.equal(summarizeImpact(d, a).total, 2)
  assert.deepEqual(a.trust, { high: 2, medium: 0, low: 0, doubtful: 0 })
  for (const result of [...a.up, ...a.down]) {
    for (const p of result.paths) {
      assert.equal(new Set(p.nodeIds).size, p.nodeIds.length)
      assert.equal(p.nodeIds[0], 'a')
      assert.equal(p.nodeIds.at(-1), result.id)
      assert.ok(!p.relationIds.includes('self'))
      assert.ok(p.depth <= 3)
    }
  }
})

test('孤立有效节点只含自身；无效 focus 不伪造流/流程/契约', () => {
  const d = {
    ...graph(['a', 'isolated'], [rel('ghost', 'missing', 'a')]),
    businessFlows: [{ id: 'ghost-flow', name: 'ghost', steps: [{ nodeId: 'missing' }] }],
    processCatalog: { domains: [{ id: 'dom', groups: [{ name: 'group', processes: [{ id: 'ghost-process', systems: ['missing'] }] }] }] },
  }
  const isolated = computeImpact(d, 'isolated', 3)
  assert.equal(isolated.validFocus, true)
  assert.deepEqual([...isolated.impactIds], ['isolated'])
  assert.equal(summarizeImpact(d, isolated).total, 0)
  assert.equal(trustTotal(isolated), 0)
  const missing = computeImpact(d, 'missing', 3)
  assert.equal(missing.validFocus, false)
  assert.equal(missing.impactIds.size, 0)
  assert.equal(missing.up.length + missing.down.length, 0)
  assert.equal(missing.affectedFlows.length + missing.affectedProcesses.length, 0)
  assert.equal(summarizeImpact(d, missing).total, 0)
  assert.equal(summarizeImpact(d, missing).contracts, 0)
})

test('悬空节点不能伪造传播，报告跳过的关系数', () => {
  const d = graph(['a', 'b'], [rel('ag', 'a', 'ghost'), rel('gb', 'ghost', 'b')])
  const a = computeImpact(d, 'a', 3)
  assert.deepEqual([...a.impactIds], ['a'])
  assert.equal(a.coverage.ignoredDanglingRelations, 2)
  assert.deepEqual(collectContracts(d, 'a'), [])
})

test('探索上限显式 coverage/incomplete，截断仍稳定，不能把未探索当无依赖', () => {
  const d = graph(['a', 'b', 'c', 'd', 'e'], [
    rel('ab', 'a', 'b'), rel('ac', 'a', 'c'), rel('ad', 'a', 'd'),
    rel('bc', 'b', 'c'), rel('bd', 'b', 'd'), rel('ce', 'c', 'e'),
  ])
  const a = computeImpact(d, 'a', 3, { maxPaths: 3 })
  assert.equal(a.coverage.complete, false)
  assert.equal(a.coverage.exploredPaths, 3)
  assert.equal(a.coverage.limit, 3)
  assert.equal(a.coverage.up.complete, true)
  assert.equal(a.coverage.down.complete, false)
  assert.equal(a.coverage.down.exploredPaths, 3)
  assert.equal(summarizeImpact(d, a).coverage.complete, false)
  for (const n of a.down) {
    assert.equal(n.needsReview, true)
    assert.ok(n.reviewFlags.includes('exploration-incomplete'))
  }
  assert.deepEqual(canonical(computeImpact({ ...d, nodes: [...d.nodes].reverse(), relations: [...d.relations].reverse() }, 'a', 3, { maxPaths: 3 })), canonical(a))
  assert.equal(computeImpact(d, 'a', 3, { maxPaths: Infinity }).coverage.limit, MAX_IMPACT_PATHS)
  assert.equal(computeImpact(d, 'a', 3, { maxPaths: 1e9 }).coverage.limit, MAX_IMPACT_PATHS)
})

test('dense 图默认 10,000 路径上限生效，仍与唯一节点 trust/total 自洽', () => {
  const layers = Array.from({ length: 3 }, (_, layer) => Array.from({ length: 22 }, (_, i) => `layer-${layer}-${i}`))
  const ids = ['focus', ...layers.flat()]
  const relations = []
  for (const to of layers[0]) relations.push(rel(`focus-${to}`, 'focus', to))
  for (let layer = 0; layer < 2; layer += 1) {
    for (const from of layers[layer]) {
      for (const to of layers[layer + 1]) relations.push(rel(`${from}-${to}`, from, to))
    }
  }
  const d = graph(ids, relations)
  const a = computeImpact(d, 'focus', 3)
  assert.equal(a.coverage.limit, 10_000)
  assert.equal(a.coverage.exploredPaths, 10_000)
  assert.equal(a.coverage.complete, false)
  assert.equal(a.coverage.down.exploredPaths, 10_000)
  assert.equal(trustTotal(a), summarizeImpact(d, a).total)
  assert.ok(a.down.every((n) => n.reviewFlags.includes('exploration-incomplete')))
})

test('截断时优先保住直接依赖：分层稠密图 depth=3 仍枚举全部 1 跳候选', () => {
  // 3 层 × 30 全连接：focus 的每个下游各带 900 条 2 跳路径，DFS 会把预算耗在第一棵子树上
  const layers = Array.from({ length: 3 }, (_, layer) => Array.from({ length: 30 }, (_, i) => `layer-${layer}-${i}`))
  const ids = ['focus', ...layers.flat()]
  const relations = []
  for (const to of layers[0]) relations.push(rel(`focus-${to}`, 'focus', to))
  for (let layer = 0; layer < 2; layer += 1) {
    for (const from of layers[layer]) {
      for (const to of layers[layer + 1]) relations.push(rel(`${from}-${to}`, from, to))
    }
  }
  const d = graph(ids, relations)
  const a = computeImpact(d, 'focus', 3)
  assert.equal(a.coverage.complete, false)
  // 关键断言：截断不能吞掉直接依赖。旧实现这里只找到 1 个 depth-1 下游。
  const depth1 = a.down.filter((n) => n.depth === 1)
  assert.equal(depth1.length, 30)
  assert.deepEqual(depth1.map((n) => n.id).sort(), [...layers[0]].sort())
  // 覆盖度必须说清「哪几跳仍是穷举的」：1–2 跳完整（30+900 条），3 跳被截断
  assert.equal(a.coverage.down.completeThroughDepth, 2)
  assert.equal(a.coverage.up.completeThroughDepth, 3)
})

test('恰好达到探索上限但已穷尽，coverage 仍为 complete；支持 default cap', () => {
  const d = graph(['a', 'b', 'c'], [rel('ab', 'a', 'b'), rel('bc', 'b', 'c')])
  const a = computeImpact(d, 'a', 2, { maxPaths: 2 })
  assert.equal(a.coverage.exploredPaths, 2)
  assert.equal(a.coverage.complete, true)
  assert.equal(computeImpact(d, 'a').coverage.limit, MAX_IMPACT_PATHS)
})

test('normalizeDepth：字符串数字、越界、非法值', () => {
  assert.equal(normalizeDepth('3'), 3)
  assert.equal(normalizeDepth(99), MAX_IMPACT_DEPTH)
  assert.equal(normalizeDepth(0), 1)
  assert.equal(normalizeDepth('abc'), DEFAULT_IMPACT_DEPTH)
  assert.equal(normalizeDepth(null), DEFAULT_IMPACT_DEPTH)
  assert.equal(normalizeDepth('', 99), MAX_IMPACT_DEPTH)
  assert.equal(normalizeDepth('bad', 0), 1)
  assert.equal(normalizeDepth(null, NaN), DEFAULT_IMPACT_DEPTH)
  assert.equal(normalizeDepth(2.9), 2)
  assert.equal(normalizeDepth(-20), 1)
  assert.ok(IMPACT_CAVEATS.length > 0)
})
