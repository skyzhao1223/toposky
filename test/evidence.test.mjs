/**
 * 证据口径测试。
 *
 * 锁住的语义（来自 AGENTS.md 第二节，都是踩过的坑）：
 *   - 「填了 evidence」≠「核实过」：必须有 verdict；
 *   - absent（按该来源没搜到）≠ refutes（有反证）——性质完全不同；
 *   - 可承诺 = high + supports；
 *   - 未支持/缺省/弱依据/absent/refutes 都需复核；录入 verdict 不是运行时重新核验。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = process.cwd()
const { describeEvidence, effectiveConfidence, evidenceSummary, EVIDENCE_CAVEAT } = await import(
  pathToFileURL(path.join(ROOT, 'src/lib/evidence.ts')).href
)

const rel = (id, extra) => ({ id, source: 'a', target: 'b', relationType: 'calls', ...extra })

test('describeEvidence：有来源但没核实 ≠ 核实过', () => {
  const v = describeEvidence(rel('r1', { confidence: 'high', evidence: { kind: 'code', ref: 'x.ts:1' } }))
  assert.equal(v.verified, false)
  assert.equal(v.committable, false)
  assert.match(v.headline, /未核实/)
})

test('describeEvidence：high + supports 才算可承诺', () => {
  const v = describeEvidence(
    rel('r2', { confidence: 'high', evidence: { kind: 'code', ref: 'x.ts:1', verdict: 'supports' } }),
  )
  assert.equal(v.verified, true)
  assert.equal(v.committable, true)
  assert.match(v.headline, /有支持记录/)
  assert.equal(v.effectiveConfidence, 'high')
  assert.equal(v.hasLocator, true)
})

test('describeEvidence：absent 与 refutes 都要复核，但结论语义不同', () => {
  const absent = describeEvidence(rel('r3', { confidence: 'doubtful', evidence: { kind: 'code', verdict: 'absent' } }))
  const refutes = describeEvidence(rel('r4', { confidence: 'doubtful', evidence: { kind: 'code', verdict: 'refutes' } }))
  assert.equal(absent.needsReview, true)
  assert.equal(refutes.needsReview, true)
  assert.match(absent.headline, /未检索到证据/)
  assert.match(refutes.headline, /有反证/)
  assert.notEqual(absent.headline, refutes.headline)
})

test('evidenceSummary：分层统计与「在等什么数据」', () => {
  const relations = [
    rel('r1', { confidence: 'high', evidence: { kind: 'code', verdict: 'supports' } }),
    rel('r2', { confidence: 'low', evidence: { kind: 'doc', verdict: 'weak' } }),
    rel('r3', {
      confidence: 'doubtful',
      evidence: { kind: 'config', verdict: 'absent', pendingData: 'P0-gateway' },
    }),
    rel('r4', { confidence: 'doubtful', evidence: { kind: 'inference', verdict: 'refutes' } }),
  ]
  const s = evidenceSummary(relations)
  assert.equal(s.total, 4)
  assert.equal(s.withSource, 4)
  assert.equal(s.verified, 4)
  assert.equal(s.committable, 1)
  assert.equal(s.needsReview, 3) // weak 也不能冒充已经支持的事实
  assert.equal(s.byVerdict.supports, 1)
  assert.equal(s.byVerdict.absent, 1)
  assert.equal(s.byVerdict.refutes, 1)
  assert.equal(s.byPending['P0-gateway'], 1)
  assert.equal(s.byPending.manual, 2) // 弱依据/有反证但没写 pendingData → 归 manual
  assert.equal(s.verdictButDoubtful, 0)
})

test('evidenceSummary：supports 但 confidence=doubtful 会被单独计数（口径冲突）', () => {
  const s = evidenceSummary([
    rel('r1', { confidence: 'doubtful', evidence: { kind: 'code', verdict: 'supports' } }),
  ])
  assert.equal(s.verdictButDoubtful, 1)
  assert.equal(s.committable, 0)
})

test('缺 confidence 保持未评估，supports 不能擅自升级', () => {
  for (const extra of [{}, { evidence: { kind: 'code', verdict: 'supports' } }]) {
    const r = rel('missing-confidence', extra)
    const v = describeEvidence(r)
    assert.equal(v.confidence, 'doubtful')
    assert.equal(effectiveConfidence(r), 'doubtful')
    assert.equal(v.effectiveConfidence, 'doubtful')
    assert.equal(v.committable, false)
    assert.equal(v.needsReview, true)
    assert.ok(v.reviewFlags.includes('missing-confidence'))
  }
})

test('high 但缺证据、只有来源、weak、absent、refutes严格区分', () => {
  const cases = [
    [undefined, 'missing', 'low', false, false],
    [{ kind: 'code' }, 'unverified', 'low', false, false],
    [{ kind: 'code', verdict: 'weak' }, 'weak', 'low', true, false],
    [{ kind: 'code', verdict: 'absent' }, 'absent', 'low', true, false],
    [{ kind: 'code', verdict: 'refutes' }, 'refutes', 'doubtful', true, true],
  ]
  const headlines = new Set()
  for (const [evidence, state, confidence, verified, refuted] of cases) {
    const r = rel(state, { confidence: 'high', evidence })
    const v = describeEvidence(r)
    assert.equal(v.confidence, 'high') // 兼容录入强度，不能用于传播。
    assert.equal(v.effectiveConfidence, confidence)
    assert.equal(effectiveConfidence(r), confidence)
    assert.equal(v.evidenceState, state)
    assert.equal(v.verified, verified)
    assert.equal(v.refuted, refuted)
    assert.equal(v.committable, false)
    assert.equal(v.needsReview, true)
    headlines.add(v.headline)
  }
  assert.equal(headlines.size, cases.length)
})

test('supports 保留各档录入强度；缺 ref 显式标明而不改变兼容契约', () => {
  for (const confidence of ['high', 'medium', 'low', 'doubtful']) {
    const r = rel(confidence, { confidence, evidence: { kind: 'ledger', verdict: 'supports' } })
    const v = describeEvidence(r)
    assert.equal(v.effectiveConfidence, confidence)
    assert.equal(v.committable, confidence === 'high')
    assert.equal(v.hasLocator, false)
    assert.match(v.headline, /未定位出处/)
  }
  assert.equal(describeEvidence(rel('blank', { confidence: 'high', evidence: { kind: 'code', ref: '  ', verdict: 'supports' } })).hasLocator, false)
})

test('自由文本 note 不会被当成反证，只有显式 verdict 决定状态', () => {
  const v = describeEvidence(rel('note', { confidence: 'high', evidence: { kind: 'code', verdict: 'supports', note: '未接入/已删除' } }))
  assert.equal(v.refuted, false)
  assert.equal(v.evidenceState, 'supports')
  assert.equal(v.committable, true)
})

test('汇总覆盖缺证据、未核实、weak、absent、refutes，与有效强度一致', () => {
  const rows = [
    rel('missing', { confidence: 'high' }),
    rel('unverified', { confidence: 'high', evidence: { kind: 'code' } }),
    ...['weak', 'absent', 'refutes', 'supports'].map((verdict) => rel(verdict, { confidence: 'high', evidence: { kind: 'code', verdict } })),
    rel('unassessed', { evidence: { kind: 'code', verdict: 'supports' } }),
  ]
  const summary = evidenceSummary(rows)
  assert.equal(summary.total, 7)
  assert.equal(summary.withSource, 6)
  assert.equal(summary.verified, 5)
  assert.equal(summary.unverified, 2)
  assert.equal(summary.committable, 1)
  assert.equal(summary.needsReview, 6)
  assert.equal(summary.byPending.manual, 6)
  assert.equal(summary.verdictButDoubtful, 1)
})

test('口径说明常量为非空字符串（供界面与报告统一引用）', () => {
  assert.ok(typeof EVIDENCE_CAVEAT === 'string' && EVIDENCE_CAVEAT.length > 10)
})
