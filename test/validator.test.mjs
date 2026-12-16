/**
 * 校验器测试（scripts/validate-topology.mjs —— CI 的阻断点）。
 *
 * 这里不打桩，直接拿示例数据当「合法基线」，逐项注入错误再跑子进程，
 * 验证：合法数据不误报、每类脏数据都能被拦住且给出可定位的提示。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const relative = specifier === '@/types' ? 'types/index' : specifier.slice(2)
      return nextResolve(new URL(`../src/${relative}.ts`, import.meta.url).href, context)
    }
    return nextResolve(specifier, context)
  },
})
const { validateTopology } = await import('../src/lib/validateTopology.ts')
const { checkTopologyShape } = await import('../src/lib/topologyShape.ts')
const summaryModule = await import('../src/lib/evidence.ts')

const ROOT = process.cwd()
const DEMO = path.join(ROOT, 'examples/demo/topology.json')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'topo-validator-test-'))

test.after(() => {
  // 清理前确认这是本测试刚创建的临时目录，不对实例 data/ 做删除。
  assert.equal(path.dirname(path.resolve(TMP)), path.resolve(os.tmpdir()))
  assert.ok(path.basename(TMP).startsWith('topo-validator-test-'))
  fs.rmSync(TMP, { recursive: true, force: true })
})

const demo = () => JSON.parse(fs.readFileSync(DEMO, 'utf-8'))

/** 跑 CI 校验器，返回 {status, output} */
function runValidate(data, name) {
  const file = path.join(TMP, `${name}.json`)
  fs.writeFileSync(file, JSON.stringify(data, null, 2))
  try {
    const out = execFileSync(
      process.execPath,
      ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/validate-topology.mjs'],
      {
        cwd: ROOT,
        env: { ...process.env, TOPOLOGY_DATA: file },
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    return { status: 0, output: out }
  } catch (e) {
    return { status: e.status, output: `${e.stdout || ''}${e.stderr || ''}` }
  }
}

test('合法示例数据：0 错误，且打印数据源（覆盖率断言）', () => {
  const r = runValidate(demo(), 'ok')
  assert.equal(r.status, 0)
  assert.match(r.output, /无致命错误/)
  assert.match(r.output, /数据源：/) // 不静默：告诉你校验的到底是哪份数据
  assert.match(r.output, /12 节点 \/ 16 关系/)
})

test('悬空关系：目标节点不存在 → 退出码 1', () => {
  const d = demo()
  d.relations[0].target = 'ghost-node'
  const r = runValidate(d, 'dangling')
  assert.equal(r.status, 1)
  assert.match(r.output, /悬空/)
})

test('非法枚举：关系类型不在值域 → 退出码 1', () => {
  const d = demo()
  d.relations[0].relationType = 'talks_to'
  const r = runValidate(d, 'bad-enum')
  assert.equal(r.status, 1)
  assert.match(r.output, /relationType 非法/)
})

test('词表外宿主引擎 → 退出码 1（词表数据化后的新约束）', () => {
  const d = demo()
  d.processCatalog.domains[0].groups[0].processes[0].host = 'unknown-engine'
  const r = runValidate(d, 'bad-host')
  assert.equal(r.status, 1)
  assert.match(r.output, /宿主引擎不在词表/)
})

test('词表外业务域 → 退出码 1', () => {
  const d = demo()
  d.businessFlows[0].domain = 'not-a-domain'
  const r = runValidate(d, 'bad-domain')
  assert.equal(r.status, 1)
  assert.match(r.output, /不在业务域词表/)
})

test('重复节点 id → 退出码 1', () => {
  const d = demo()
  d.nodes.push({ ...d.nodes[0] })
  const r = runValidate(d, 'dup-node')
  assert.equal(r.status, 1)
  assert.match(r.output, /id 重复/)
})

test('证据口径：refutes 但 confidence=high 只告警不阻断', () => {
  const d = demo()
  d.relations[0].evidence = { kind: 'code', verdict: 'refutes' }
  d.relations[0].confidence = 'high'
  const r = runValidate(d, 'refutes-high')
  assert.equal(r.status, 0)
  assert.match(r.output, /应降为 doubtful/)
})

test('读不到数据文件时给出可读报错（退出码非 0）', () => {
  let status = 0
  let out = ''
  try {
    execFileSync(
      process.execPath,
      ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/validate-topology.mjs'],
      {
        cwd: ROOT,
        env: { ...process.env, TOPOLOGY_DATA: path.join(TMP, 'does-not-exist.json') },
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
  } catch (e) {
    status = e.status
    out = `${e.stdout || ''}${e.stderr || ''}`
  }
  assert.notEqual(status, 0)
  assert.match(out, /未找到拓扑数据/)
})

const minimal = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/minimal/topology.json'), 'utf8'))
const badShapes = [
  ['null-top', () => null],
  ['array-top', () => []],
  ['missing-relations', (d) => { delete d.relations; return d }],
  ['relations-object', (d) => { d.relations = {}; return d }],
  ['null-node', (d) => { d.nodes[0] = null; return d }],
  ['object-id', (d) => { d.nodes[0].id = {}; return d }],
  ['null-id', (d) => { d.nodes[0].id = null; return d }],
  ['object-name', (d) => { d.nodes[0].name = {}; return d }],
  ['null-name', (d) => { d.nodes[0].name = null; return d }],
  ['object-description', (d) => { d.nodes[0].description = {}; return d }],
  ['missing-description', (d) => { delete d.nodes[0].description; return d }],
  ['relations-source-object', (d) => { d.relations[0].source = {}; return d }],
  ['relations-target-null', (d) => { d.relations[0].target = null; return d }],
  ['relations-id-number', (d) => { d.relations[0].id = 42; return d }],
  ['entryRoutes-object', (d) => { d.entryRoutes = {}; return d }],
  ['entryRoutes-null', (d) => { d.entryRoutes = null; return d }],
  ['entryRoutes-null-item', (d) => { d.entryRoutes = [null]; return d }],
  ['entryRoutes-bad-env', (d) => { d.entryRoutes = [{ env: {}, domain: 'fictional.example.invalid', path: '/' }]; return d }],
  ['links-string', (d) => { d.nodes[0].links = 'broken'; return d }],
  ['links-repo-object', (d) => { d.nodes[0].links = { repo: {} }; return d }],
  ['links-extension-object', (d) => { d.nodes[0].links = { custom: {} }; return d }],
  ['environment-array', (d) => { d.nodes[0].environments = []; return d }],
  ['environment-null', (d) => { d.nodes[0].environments = { production: null }; return d }],
  ['environment-status-object', (d) => { d.nodes[0].environments = { production: { status: {} } }; return d }],
  ['environment-replicas-string', (d) => { d.nodes[0].environments = { production: { status: 'running', replicas: '2' } }; return d }],
  ['contacts-object', (d) => { d.nodes[0].contacts = {}; return d }],
  ['contacts-name-null', (d) => { d.nodes[0].contacts = [{ name: null }]; return d }],
  ['position-null', (d) => { d.nodes[0].position = null; return d }],
  ['position-string', (d) => { d.nodes[0].position = { x: '1', y: 2 }; return d }],
  ['evidence-string', (d) => { d.relations[0].evidence = 'broken'; return d }],
  ['evidence-null', (d) => { d.relations[0].evidence = null; return d }],
  ['evidence-ref-object', (d) => { d.relations[0].evidence.ref = {}; return d }],
  ['contract-array', (d) => { d.relations[0].contract = []; return d }],
  ['relation-environments-object', (d) => { d.relations[0].environments = {}; return d }],
  ['processCatalog-null', (d) => { d.processCatalog = null; return d }],
  ['processCatalog-missing-domains', (d) => { d.processCatalog = { dependencies: [] }; return d }],
  ['processCatalog-groups-object', (d) => { d.processCatalog = { domains: [{ id: 'oa', name: '虚构域', groups: {} }], dependencies: [] }; return d }],
  ['businessFlows-steps-object', (d) => { d.businessFlows = [{ id: 'fictional-flow', name: '虚构流', steps: {} }]; return d }],
  ['businessFlows-missing-steps', (d) => { d.businessFlows = [{ id: 'fictional-flow', name: '虚构流' }]; return d }],
  ['businessLineGroups-children-null', (d) => { d.businessLineGroups = [{ id: 'fictional-group', name: '虚构分组', children: null }]; return d }],
  ['domains-null-item', (d) => { d.domains = [null]; return d }],
  ['systems-object-id', (d) => { d.systems = [{ id: {}, name: '虚构系统' }]; return d }],
  ['layers-order-object', (d) => { d.layers = [{ id: 'application', order: {} }]; return d }],
]

for (const [name, mutate] of badShapes) {
  test(`任意 JSON 基础结构：runtime/CLI 同一守卫拒绝 ${name}，无 TypeError`, () => {
    const value = mutate(minimal())
    const shape = checkTopologyShape(value)
    const runtime = validateTopology(value)
    assert.equal(shape.ok, false)
    assert.equal(runtime.ok, false)
    assert.deepEqual(runtime.errors, shape.errors)
    const cli = runValidate(value, `shape-${name}`)
    assert.equal(cli.status, 1)
    assert.match(cli.output, /基础结构校验失败/)
    assert.match(cli.output, /数据源：/)
    assert.doesNotMatch(cli.output, /TypeError|Cannot read properties|\.forEach is not a function/)
    for (const error of shape.errors) assert.ok(cli.output.includes(error), error)
  })
}

for (const [label, location, unsafeUrl] of [
  ['javascript-url', 'url', 'javascript:alert(1)'],
  ['mixed-control-protocol', 'url', ' \nJaVa\tsCrIpT:alert(1)'],
  ['data-url', 'url', 'data:text/html,<script>alert(1)</script>'],
  ['file-url', 'url', 'file:///fictional/example'],
  ['unsafe-repo', 'links', 'javascript:alert(1)'],
  ['unsafe-env', 'environments', 'vbscript:msgbox(1)'],
]) {
  test(`runtime/CLI 拒绝不安全外链 ${label}，从不 fetch URL`, () => {
    const value = minimal()
    if (location === 'links') value.nodes[0].links = { repo: unsafeUrl }
    else if (location === 'environments') value.nodes[0].environments = { production: { status: 'running', deployUrl: unsafeUrl } }
    else value.nodes[0].url = unsafeUrl
    const runtime = validateTopology(value)
    assert.equal(runtime.ok, false)
    assert.match(runtime.errors.join('\n'), /链接协议不安全/)
    const cli = runValidate(value, label)
    assert.equal(cli.status, 1)
    for (const error of runtime.errors) assert.ok(cli.output.includes(error), error)
  })
}

test('允许 http(s)/相对链接，不改变输入，也不自动获取这些 URL', () => {
  const value = minimal()
  value.nodes[0].url = 'https://fictional.example.invalid/app'
  value.nodes[0].links = { repo: 'https://fictional.example.invalid/repo', wiki: '/fictional/tutorial' }
  value.nodes[0].environments = { production: { status: 'running', url: '../fictional/app' } }
  const before = JSON.stringify(value)
  assert.equal(validateTopology(value).ok, true)
  assert.equal(JSON.stringify(value), before)
  assert.equal(runValidate(value, 'safe-links').status, 0)
})

test('缺证据/核实/强度仍只提醒；注册表缺 name/color 保留原有 warning', () => {
  const value = minimal()
  for (const relation of value.relations) { delete relation.evidence; delete relation.confidence }
  value.domains = [{ id: 'fictional-domain' }]
  value.processHosts = [{ id: 'fictional-engine' }]
  const runtime = validateTopology(value)
  assert.equal(runtime.ok, true)
  assert.match(runtime.warnings.join('\n'), /未填写 evidence/)
  assert.match(runtime.warnings.join('\n'), /缺少名称/)
  assert.match(runtime.warnings.join('\n'), /缺少颜色/)
  const cli = runValidate(value, 'missing-evidence-warnings')
  assert.equal(cli.status, 0)
  assert.match(cli.output, /未填写 evidence/)
})

test('系统级关系 + 悬空 source：报错但不抛 TypeError（PUT/预览会复用同一条路径）', () => {
  const value = minimal()
  value.relations.push({ id: 'sys-dangling', source: 'ghost', target: value.nodes[0].id, relationType: 'depends_on', scope: 'system' })
  let runtime
  assert.doesNotThrow(() => { runtime = validateTopology(value) })
  assert.equal(runtime.ok, false)
  assert.match(runtime.errors.join('\n'), /source 指向不存在的节点/)
  const cli = runValidate(value, 'sys-dangling')
  assert.equal(cli.status, 1)
  assert.doesNotMatch(cli.output, /TypeError/)
})

test('pendingData 与保留键：枚举外的值、__proto__/constructor 一律拒绝，不进标签与统计', () => {
  for (const bad of ['constructor', '__proto__', 'whatever']) {
    const value = minimal()
    value.relations[0].evidence = { kind: 'code', pendingData: bad }
    const runtime = validateTopology(value)
    assert.equal(runtime.ok, false, `pendingData=${bad} 应被拒绝`)
    assert.match(runtime.errors.join('\n'), /pendingData 非法/)
  }
  for (const reserved of ['__proto__', 'constructor']) {
    const value = minimal()
    // JSON.parse 里 __proto__ 只是普通键，必须显式拦下，否则标签/计数会被原型链劫持
    value.nodes.push(JSON.parse(`{"id":"${reserved}","name":"x","description":"y"}`))
    const runtime = validateTopology(value)
    assert.equal(runtime.ok, false)
    assert.match(runtime.errors.join('\n'), /保留键/)
  }
})

test('证据统计对原型键免疫：byPending/byKind 只累加数字，不返回函数', () => {
  const value = minimal()
  value.relations[0].evidence = { kind: '__proto__', pendingData: 'constructor' }
  const { evidenceSummary } = summaryModule
  const sum = evidenceSummary(value.relations)
  for (const n of Object.values(sum.byPending)) assert.equal(typeof n, 'number')
  for (const n of Object.values(sum.byKind)) assert.equal(typeof n, 'number')
  assert.equal(Object.getPrototypeOf(sum.byPending), null)
})

test('runtime 与 CLI 口径一致：业务线词表与 entryRoutes 引用同一套判定', () => {
  // 未声明 businessLines 时两端都回退内置词表；词表外的值两端都报错
  const value = minimal()
  delete value.businessLines
  value.nodes[0].businessLine = 'not-a-real-line'
  const runtime = validateTopology(value)
  const cli = runValidate(value, 'parity-business-line')
  assert.equal(runtime.ok, false)
  assert.equal(cli.status, 1)
  assert.match(runtime.errors.join('\n'), /businessLine 不在业务线注册表/)
  assert.match(cli.output, /businessLine 不在注册表/)

  // entryRoutes 悬空 nodeId：两端都要拦住，不能只由 CI 或只由保存拦截
  const routes = minimal()
  routes.entryRoutes = [{ domain: 'example.com', path: '/x', env: 'prod', nodeId: 'ghost-node' }]
  const runtime2 = validateTopology(routes)
  const cli2 = runValidate(routes, 'parity-entry-route')
  assert.equal(runtime2.ok, false)
  assert.equal(cli2.status, 1)
  assert.match(runtime2.errors.join('\n'), /nodeId 悬空/)
  assert.match(cli2.output, /nodeId 悬空/)
})
