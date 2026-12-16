import test from 'node:test'
import assert from 'node:assert/strict'
import { computeImpact, summarizeImpact, dependencyPathNodeIds } from '../src/lib/impact.ts'
import { buildImpactReport } from '../src/lib/impactReport.ts'

const node = (id, name = id) => ({ id, name, description: '', layer: 'application' })
const relation = (id, source, target, verdict = 'supports') => ({ id, source, target, relationType: 'calls', confidence: 'high', evidence: { kind: 'code', ref: 'fictional.ts:1', verdict } })
const data = {
  nodes: [node('a', '入口|服务'), node('b', '业务服务'), node('c', '存储')],
  relations: [relation('ab', 'a', 'b'), relation('bc', 'b', 'c', 'absent'), relation('ba', 'b', 'a', 'refutes')],
}

test('review export consumes the same unique scope, effective evidence and cycle metadata', () => {
  const analysis = computeImpact(data, 'a', 3)
  const summary = summarizeImpact(data, analysis)
  const report = buildImpactReport(data, analysis, '2026-11-18T00:00:00Z')
  assert.match(report, new RegExp(`去重候选节点：${summary.total}`))
  assert.match(report, /入口\\\|服务/)
  assert.match(report, /有反证/)
  assert.match(report, /absent/)
  assert.match(report, /fictional/)
  assert.doesNotMatch(report, /可直接承诺|自动发现全部|保证发布安全/)
  assert.match(report, /关系 ID|关系 ab|关系 ba/)
})

test('truncated exploration is prominently described as a candidate lower bound', () => {
  const analysis = computeImpact(data, 'a', 3, { maxPaths: 1 })
  assert.equal(analysis.coverage.complete, false)
  const report = buildImpactReport(data, analysis)
  assert.match(report, /未完整探索/)
  assert.match(report, /下界/)
  assert.match(report, /缺失项不能被解释为没有依赖/)
})

test('upstream arrows follow registered dependency direction, not exploration order', () => {
  const ids = ['focus', 'caller', 'entry']
  assert.deepEqual(dependencyPathNodeIds(ids, 'up'), ['entry', 'caller', 'focus'])
  assert.deepEqual(dependencyPathNodeIds(ids, 'down'), ids)
  assert.deepEqual(ids, ['focus', 'caller', 'entry'])
  const d = { nodes: [node('focus'), node('caller')], relations: [relation('caller-focus', 'caller', 'focus')] }
  const report = buildImpactReport(d, computeImpact(d, 'focus', 2))
  assert.match(report, /caller → focus/)
  assert.doesNotMatch(report, /focus → caller/)
})

test('isolated valid focus is zero candidates, not proof of absence', () => {
  const isolated = { nodes: [node('a')], relations: [] }
  const report = buildImpactReport(isolated, computeImpact(isolated, 'a', 2))
  assert.match(report, /去重候选节点：0/)
  assert.match(report, /不证明没有真实依赖/)
})

test('导出不会把外部文本当 HTML 或链接执行，反斜杠+管道不破坏表格', () => {
  const hostile = {
    nodes: [
      node('a', '<img src=x onerror=alert(1)>'),
      node('b', '[click](https://evil.example.invalid)'),
      node('c', 'a\\|b`code`'),
    ],
    relations: [relation('ab', 'a', 'b'), relation('bc', 'b', 'c')],
  }
  const report = buildImpactReport(hostile, computeImpact(hostile, 'a', 3), '2026-11-18T00:00:00Z')
  // 关键断言：不允许出现**未被转义**的原始 HTML / 链接语法
  assert.doesNotMatch(report, /(^|[^\\])<img src=x/)
  assert.doesNotMatch(report, /(^|[^\\])\]\(https:\/\/evil/)
  assert.match(report, /\\<img src=x onerror=alert\(1\)\\>/)
  assert.match(report, /\\\[click\\\]/)
  // 反斜杠先被转义：原文 a\|b 输出为 a\\\|b，渲染后仍是字面 a\|b，不会变成列分隔
  assert.match(report, /a\\\\\\\|b/)
})
