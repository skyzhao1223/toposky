import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = process.cwd()
const { GET } = await import(pathToFileURL(path.join(ROOT, 'src/app/api/impact/route.ts')).href)
const { computeImpact, summarizeImpact, collectContracts, collectOwners, collectRepos, nodeRef, IMPACT_CAVEATS } = await import(
  pathToFileURL(path.join(ROOT, 'src/lib/impact.ts')).href,
)
const jsonValue = (value) => JSON.parse(JSON.stringify(value))
const node = (id, extra = {}) => ({ id, name: id, description: id, category: 'application', layer: 'application', ...extra })
const rel = (id, source, target, extra = {}) => ({
  id, source, target, relationType: 'calls', confidence: 'high',
  evidence: { kind: 'code', verdict: 'supports', ref: `${id}.ts:1` }, ...extra,
})

// 独立虚构临时数据，显式覆盖所有数据环境；不读取或写入真实实例。
function fixture(t, data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'toposky-impact-api-test-'))
  const file = path.join(dir, 'fictional-topology.json')
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data))
  const keys = ['TOPOLOGY_DATA', 'TOPOLOGY_DATA_DIR', 'TOPOLOGY_ROOT']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  process.env.TOPOLOGY_DATA = file
  process.env.TOPOLOGY_ROOT = dir
  delete process.env.TOPOLOGY_DATA_DIR
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
    const target = path.resolve(dir)
    assert.equal(target, dir)
    assert.equal(path.dirname(target), path.resolve(os.tmpdir()))
    assert.ok(path.basename(target).startsWith('toposky-impact-api-test-'))
    fs.rmSync(target, { recursive: true, force: true })
  })
  return { dir, file }
}
const request = (query) => new Request(`http://localhost/api/impact?${query}`)

const data = {
  nodes: [node('a', { owner: 'Team A', links: { repo: 'https://example.invalid/repo-a' } }), node('b'), node('c'), node('x'), node('isolated')],
  relations: [
    rel('a-refute', 'a', 'x', { evidence: { kind: 'doc', verdict: 'refutes' } }),
    rel('ab', 'a', 'b', { contract: { kind: 'http', target: '/fictional' } }),
    rel('bx', 'b', 'x'), rel('xc', 'x', 'c', { evidence: { kind: 'code', verdict: 'absent' } }),
    rel('ca', 'c', 'a'),
  ],
  businessFlows: [{ id: 'flow', name: 'Fictional flow', domain: 'demo', steps: [{ nodeId: 'x', label: 'Step X' }] }],
  processCatalog: { domains: [{ id: 'demo', groups: [{ name: 'Group', processes: [{ id: 'process', name: 'Fictional process', systems: ['x'], host: 'new' }] }] }] },
}

test('GET 与 Node 纯函数结果一致，保留旧字段并输出独立路径证据及覆盖率', async (t) => {
  fixture(t, data)
  for (const depth of [1, 2, 3]) {
    const response = await GET(request(`id=a&depth=${depth}`))
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /application\/json/)
    const body = await response.json()
    const analysis = computeImpact(data, 'a', depth)
    const output = (n) => ({ ...nodeRef(data, n.id), ...n, distance: n.depth })
    assert.equal(body.level, 'metadata')
    assert.ok(Number.isFinite(Date.parse(body.generatedAt)))
    assert.deepEqual(body.focus, jsonValue(nodeRef(data, 'a')))
    assert.equal(body.depth, analysis.depth)
    assert.deepEqual(body.summary, jsonValue(summarizeImpact(data, analysis)))
    assert.deepEqual(body.coverage, analysis.coverage)
    assert.deepEqual(body.upstream, jsonValue(analysis.up.map(output)))
    assert.deepEqual(body.downstream, jsonValue(analysis.down.map(output)))
    assert.deepEqual(body.processes, analysis.affectedProcesses)
    assert.deepEqual(body.owners, collectOwners(data, analysis.impactIds))
    assert.deepEqual(body.repos, collectRepos(data, analysis.impactIds))
    assert.deepEqual(body.contracts, jsonValue(collectContracts(data, 'a')))
    assert.deepEqual(body.caveats, IMPACT_CAVEATS)
    assert.deepEqual(body.businessFlows[0].hitSteps, [{ id: 'x', name: 'x', label: 'Step X' }])
    for (const n of [...body.upstream, ...body.downstream]) {
      assert.equal(n.distance, n.depth)
      assert.ok(n.weakestRelationId)
      assert.ok(Array.isArray(n.via))
      assert.ok(Array.isArray(n.paths))
      assert.equal(n.paths[0].confidence, n.confidence)
      assert.equal(typeof n.committable, 'boolean')
      assert.equal(typeof n.refuted, 'boolean')
      assert.equal(typeof n.needsReview, 'boolean')
      assert.equal(typeof n.hasLocator, 'boolean')
    }
    assert.equal(Object.values(body.summary.trust).reduce((a, b) => a + b, 0), body.summary.total)
  }
})

test('GET 多路径反证标记不隐去，字段不从弱路径泄漏到强代表路径', async (t) => {
  fixture(t, data)
  const body = await (await GET(request('id=a&depth=2'))).json()
  const x = body.downstream.find((n) => n.id === 'x')
  assert.equal(x.confidence, 'high')
  assert.deepEqual(x.relationIds, ['ab', 'bx'])
  assert.equal(x.weakestRelationId, 'ab')
  assert.equal(x.evidenceState, 'supports')
  assert.equal(x.refuted, false)
  assert.equal(x.committable, true)
  assert.equal(x.needsReview, true)
  assert.ok(x.reviewFlags.includes('conflicting-path-evidence'))
  assert.equal(x.paths[1].refuted, true)
  assert.equal(x.paths[1].committable, false)
})

test('GET confidence 缺省/无 evidence/weak/absent/refutes 都与共享证据口径一致', async (t) => {
  const d = {
    nodes: ['a', 'missing-confidence', 'missing-evidence', 'weak', 'absent', 'refutes', 'supported'].map((id) => node(id)),
    relations: [
      rel('missing-confidence', 'a', 'missing-confidence', { confidence: undefined }),
      rel('missing-evidence', 'a', 'missing-evidence', { evidence: undefined }),
      ...['weak', 'absent', 'refutes'].map((verdict) => rel(verdict, 'a', verdict, { evidence: { kind: 'code', verdict } })),
      rel('supported', 'a', 'supported'),
    ],
  }
  fixture(t, d)
  const response = await GET(request('id=a&depth=1'))
  assert.equal(response.status, 200)
  const body = await response.json()
  const expected = computeImpact(d, 'a', 1)
  assert.deepEqual(body.summary, jsonValue(summarizeImpact(d, expected)))
  const byId = Object.fromEntries(body.downstream.map((n) => [n.id, n]))
  assert.equal(byId['missing-confidence'].confidence, 'doubtful')
  assert.equal(byId['missing-evidence'].confidence, 'low')
  assert.equal(byId.weak.confidence, 'low')
  assert.equal(byId.absent.confidence, 'low')
  assert.equal(byId.refutes.confidence, 'doubtful')
  assert.equal(byId.refutes.refuted, true)
  assert.equal(byId.supported.confidence, 'high')
  assert.equal(body.summary.trustCommittable, 1)
})

test('GET id 必填、未知 focus 返回 404，不伪造节点或误触数据读取', async (t) => {
  const { file } = fixture(t, data)
  process.env.TOPOLOGY_DATA = `${file}.not-present`
  for (const query of ['', 'id=', 'id=%20%20']) {
    const response = await GET(request(query))
    assert.equal(response.status, 400)
  }
  process.env.TOPOLOGY_DATA = file
  const response = await GET(request('id=ghost'))
  assert.equal(response.status, 404)
  assert.deepEqual(await response.json(), { error: '系统不存在：ghost' })
})

test('GET 深度归一化与库一致，isolated 合法并输出零 trust/total', async (t) => {
  fixture(t, data)
  for (const [query, expected] of [['', 2], ['&depth=abc', 2], ['&depth=', 2], ['&depth=99', 3], ['&depth=-1', 1], ['&depth=2.9', 2]]) {
    const response = await GET(request(`id=%20isolated%20${query}`))
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.focus.id, 'isolated')
    assert.equal(body.depth, expected)
    assert.equal(body.summary.total, 0)
    assert.equal(body.summary.trustCommittable, 0)
    assert.deepEqual(body.upstream, [])
    assert.deepEqual(body.downstream, [])
    assert.equal(body.coverage.complete, true)
  }
})

test('GET dense 图触发默认上限，API/summary 明示 incomplete 而不冒充全量', async (t) => {
  const layers = Array.from({ length: 3 }, (_, layer) => Array.from({ length: 22 }, (_, i) => `layer-${layer}-${i}`))
  const relations = []
  for (const to of layers[0]) relations.push(rel(`focus-${to}`, 'focus', to))
  for (let layer = 0; layer < 2; layer += 1) {
    for (const from of layers[layer]) {
      for (const to of layers[layer + 1]) relations.push(rel(`${from}-${to}`, from, to))
    }
  }
  const d = { nodes: ['focus', ...layers.flat()].map((id) => node(id)), relations }
  fixture(t, d)
  const response = await GET(request('id=focus&depth=3'))
  assert.equal(response.status, 200)
  const body = await response.json()
  const analysis = computeImpact(d, 'focus', 3)
  assert.equal(body.coverage.complete, false)
  assert.equal(body.coverage.exploredPaths, 10_000)
  assert.deepEqual(body.coverage, analysis.coverage)
  assert.deepEqual(body.summary, jsonValue(summarizeImpact(d, analysis)))
  assert.ok(body.downstream.every((n) => n.needsReview && n.reviewFlags.includes('exploration-incomplete')))
  assert.ok(body.caveats.some((caveat) => caveat.includes('不能声称全量')))
})

test('GET 文件缺失返回安全500，不回传本地路径或异常原文', async (t) => {
  const { dir } = fixture(t, data)
  process.env.TOPOLOGY_DATA = path.join(dir, 'private-local-marker-not-found.json')
  const response = await GET(request('id=a'))
  assert.equal(response.status, 500)
  const body = await response.json()
  assert.equal(body.code, 'IMPACT_DATA_ERROR')
  assert.ok(!JSON.stringify(body).includes(dir))
  assert.ok(!JSON.stringify(body).includes('private-local-marker'))
  assert.ok(!JSON.stringify(body).includes('ENOENT'))
})

test('GET 损坏JSON返回安全500，不回传文件内容/解析器消息', async (t) => {
  fixture(t, '{"private-json-content-marker": broken')
  const response = await GET(request('id=a'))
  assert.equal(response.status, 500)
  const body = await response.json()
  assert.equal(body.code, 'IMPACT_DATA_ERROR')
  assert.ok(!JSON.stringify(body).includes('private-json-content-marker'))
  assert.ok(!JSON.stringify(body).includes('SyntaxError'))
})

test('可解析但结构非法的数据返回 503（与 GET /api/topology 同语义），并带数据版本', async (t) => {
  // 缺 nodes 数组：computeImpact 直接崩溃的旧路径，不能让客户端拿到 500 以为是服务器故障
  fixture(t, { relations: [], businessFlows: [] })
  const broken = await GET(request('id=a&depth=2'))
  assert.equal(broken.status, 503)
  assert.equal((await broken.json()).code, 'TOPOLOGY_DATA_UNAVAILABLE')

  // 合法数据要能回答「结果基于哪一版」
  fixture(t, data)
  const ok = await GET(request('id=a&depth=2'))
  assert.equal(ok.status, 200)
  assert.match((await ok.json()).dataVersion, /^(fs:[0-9a-f]{16}|[0-9a-f]{40})$/)
})
