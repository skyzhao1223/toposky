import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

// 只在此测试进程中解析项目 alias，业务代码仍使用唯一 validateTopology。
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const relative = specifier === '@/types' ? 'types/index' : specifier.slice(2)
      return nextResolve(new URL(`../src/${relative}.ts`, import.meta.url).href, context)
    }
    return nextResolve(specifier, context)
  },
})
const { parseTopologyPreview, MAX_TOPOLOGY_BYTES } = await import('../src/lib/onboarding.ts')
const { validateTopology } = await import('../src/lib/validateTopology.ts')
const { evidenceSummary } = await import('../src/lib/evidence.ts')
const sample = JSON.parse(readFileSync(new URL('../examples/minimal/topology.json', import.meta.url), 'utf8'))
const validText = JSON.stringify(sample)

for (const [label, text] of [
  ['空文件', ''], ['空白', ' \n\t'], ['非法 JSON', '{oops'], ['null', 'null'],
  ['数组顶层', '[]'], ['字符串顶层', '"topology"'], ['缺 nodes', '{"relations":[]}'],
  ['缺 relations', '{"nodes":[]}'], ['非数组 nodes', '{"nodes":{},"relations":[]}'],
  ['非数组 relations', '{"nodes":[],"relations":{}}'],
  ['非法嵌套节点', '{"nodes":[null],"relations":[]}'],
  ['非法嵌套关系', '{"nodes":[],"relations":[null]}'],
  ['非法注册表', '{"nodes":[],"relations":[],"systems":{}}'],
  ['对象 id', '{"nodes":[{"id":{},"name":"虚构","description":"教学"}],"relations":[]}'],
  ['null 名称', '{"nodes":[{"id":"fictional","name":null,"description":"教学"}],"relations":[]}'],
  ['缺少可搜索描述', '{"nodes":[{"id":"fictional","name":"虚构"}],"relations":[]}'],
  ['不安全 URL', '{"nodes":[{"id":"fictional","name":"虚构","description":"教学","url":"javascript:alert(1)"}],"relations":[]}'],
]) {
  test(`接入拒绝${label}且不抛异常`, () => {
    const result = parseTopologyPreview(text)
    assert.equal(result.ok, false)
    assert.ok(result.errors.length > 0)
    assert.equal(result.data, undefined)
  })
}

test('JSON 语法错误包含可定位的行号', () => {
  const result = parseTopologyPreview('{\n  "nodes": [],\n  "relations": [],\n}')
  assert.equal(result.ok, false)
  assert.equal(result.line, 4)
  assert.match(result.errors[0], /第 4 行/)
})

test('UTF-8 字节大小边界：恰好 5 MiB 可以解析，超出一个字节拒绝', () => {
  const envelope = '{"nodes":[],"relations":[],"_comment":""}'
  const exact = envelope.replace('"_comment":""', `"_comment":"${'a'.repeat(MAX_TOPOLOGY_BYTES - Buffer.byteLength(envelope))}"`)
  assert.equal(Buffer.byteLength(exact), MAX_TOPOLOGY_BYTES)
  assert.equal(parseTopologyPreview(exact).ok, true)
  assert.equal(parseTopologyPreview(`${exact} `).ok, false)
  const multiByte = JSON.stringify({ nodes: [], relations: [], _comment: '虚'.repeat(Math.ceil(MAX_TOPOLOGY_BYTES / 3)) })
  assert.ok(multiByte.length < MAX_TOPOLOGY_BYTES)
  assert.equal(parseTopologyPreview(multiByte).ok, false)
})

test('可接受 BOM，但空数组不是解析失败', () => {
  const result = parseTopologyPreview('\uFEFF{"nodes":[],"relations":[]}')
  assert.equal(result.ok, true)
  assert.deepEqual(result.data, { nodes: [], relations: [] })
})

test('悬空关系被唯一 validateTopology 拒绝', () => {
  const data = structuredClone(sample)
  data.relations[0].target = 'missing-node'
  const result = parseTopologyPreview(JSON.stringify(data))
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, validateTopology(data).errors)
  assert.match(result.errors.join('\n'), /不存在的节点/)
})

test('重复节点与非法关系枚举沿用唯一校验器', () => {
  const data = structuredClone(sample)
  data.nodes.push(data.nodes[0])
  data.relations[0].relationType = 'magic-sync'
  const result = parseTopologyPreview(JSON.stringify(data))
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, validateTopology(data).errors)
})

test('必填 relationType 空字符串不能绕过 runtime 业务枚举判定', () => {
  const data = structuredClone(sample)
  data.relations[0].relationType = ''
  const result = parseTopologyPreview(JSON.stringify(data))
  assert.equal(result.ok, false)
  assert.match(result.errors.join('\n'), /relationType 非法/)
})

test('最小样例是三节点、三关系，三类教学证据；校验提醒与唯一实现完全一致', () => {
  const result = parseTopologyPreview(validText)
  assert.equal(result.ok, true)
  assert.equal(result.data.nodes.length, 3)
  assert.equal(result.data.relations.length, 3)
  assert.deepEqual(result.warnings, validateTopology(sample).warnings)
  assert.deepEqual(result.errors, [])
  const summary = evidenceSummary(result.data.relations)
  assert.equal(summary.byVerdict.supports, 1)
  assert.equal(summary.byVerdict.absent, 1)
  assert.equal(summary.byVerdict.refutes, 1)
  assert.match(result.data._comment, /严格虚构/)
  assert.ok(result.data.relations.every((relation) => /虚构证据/.test(relation.evidence.ref)))
})
