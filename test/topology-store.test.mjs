import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const relative = specifier === '@/types' ? 'types/index' : specifier.slice(2)
      return nextResolve(new URL(`../src/${relative}.ts`, import.meta.url).href, context)
    }
    return nextResolve(specifier, context)
  },
})
process.env.NEXT_PUBLIC_DEMO = '0'
const sample = JSON.parse(readFileSync(new URL('../examples/minimal/topology.json', import.meta.url), 'utf8'))
const text = JSON.stringify(sample)
let sequence = 0
const fresh = () => import(`../src/services/topology.ts?case=${++sequence}`)
const response = (headers = {}, data = sample) => Response.json(data, { headers })
const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function mockFetch(t, implementation) {
  const original = globalThis.fetch
  globalThis.fetch = implementation
  t.after(() => { globalThis.fetch = original })
}

test('完整稳定快照：idle/loading/error 都改变引用；失败不再 loading 或自动重复请求', async (t) => {
  const store = await fresh()
  let requests = 0
  mockFetch(t, async () => { requests++; return new Response('', { status: 503 }) })
  const initial = store.getTopologySnapshot()
  assert.equal(initial.status, 'idle')
  assert.strictEqual(initial, store.getTopologySnapshot())
  assert.strictEqual(store.getTopologyServerSnapshot(), store.getTopologyServerSnapshot())
  const observed = []
  const unsubscribe = store.subscribeTopology(() => observed.push(store.getTopologySnapshot()))
  const pending = store.loadTopology()
  assert.equal(store.getTopologySnapshot().loading, true)
  assert.notStrictEqual(initial, store.getTopologySnapshot())
  await assert.rejects(pending, /HTTP 503/)
  const failure = store.getTopologySnapshot()
  assert.equal(failure.data, null)
  assert.equal(failure.loading, false)
  assert.equal(failure.status, 'error')
  assert.match(failure.error, /HTTP 503/)
  assert.strictEqual(failure, store.getTopologySnapshot())
  assert.strictEqual(store.getTopologyError(), failure.error)
  assert.deepEqual(observed.map((state) => state.status), ['loading', 'error'])
  assert.strictEqual(observed.at(-1), failure) // 发出通知后消费的就是新快照。
  await assert.rejects(store.loadTopology(), /HTTP 503/)
  await assert.rejects(store.fetchTopology(), /HTTP 503/)
  assert.equal(requests, 1)
  unsubscribe()
})

test('refresh(force) 明确重试；并发读取与并发 refresh 只发一个请求', async (t) => {
  const store = await fresh()
  let requests = 0
  let current = deferred()
  mockFetch(t, () => { requests++; return current.promise })
  const pending = store.loadTopology()
  const parallel = store.loadTopology(true)
  await Promise.resolve()
  assert.equal(requests, 1)
  current.resolve(new Response('', { status: 503 }))
  await Promise.all([assert.rejects(pending), assert.rejects(parallel)])
  current = deferred()
  const retry = store.loadTopology(true)
  const duplicate = store.fetchTopology()
  await Promise.resolve()
  assert.equal(requests, 2)
  current.resolve(response())
  await Promise.all([retry, duplicate])
  assert.equal(store.getTopologySnapshot().status, 'ready')
  assert.equal(store.getTopologySnapshot().error, null)
  assert.equal(store.getTopologySnapshot().loading, false)
})

test('缓存保留服务器来源 metadata；后续缺失版本 header 会清空旧 version', async (t) => {
  const store = await fresh()
  const responses = [response({ 'X-Topology-Source': 'private-instance', 'X-Topology-Version': 'old-version' }), response()]
  let requests = 0
  mockFetch(t, async () => { requests++; return responses.shift() })
  await store.loadTopology()
  assert.deepEqual(store.getTopologySnapshot().source, { kind: 'server', display: 'private-instance', readonly: false, version: 'old-version' })
  assert.equal(store.getTopologyVersion(), 'old-version')
  const first = store.getTopologySnapshot()
  await store.fetchTopology()
  assert.equal(requests, 1)
  assert.strictEqual(store.getTopologySnapshot(), first)
  await store.loadTopology(true)
  assert.equal(store.getTopologyVersion(), null)
  assert.equal(store.getTopologySnapshot().source.display, '服务器拓扑')
})

test('失败刷新保留上次数据，并以新快照发布错误', async (t) => {
  const store = await fresh()
  let requests = 0
  mockFetch(t, async () => ++requests === 1 ? response() : new Response('', { status: 500 }))
  await store.loadTopology()
  const previousData = store.getTopologySnapshot().data
  await assert.rejects(store.loadTopology(true))
  assert.strictEqual(store.getTopologySnapshot().data, previousData)
  assert.equal(store.getTopologySnapshot().loading, false)
  assert.match(store.getTopologySnapshot().error, /500/)
})

test('file-preview 校验成功原子更新；不发网、不持久化、只读且 version=null', async (t) => {
  const store = await fresh()
  mockFetch(t, () => { throw new Error('must not fetch') })
  const notifications = []
  store.subscribeTopology(() => notifications.push(store.getTopologySnapshot()))
  const result = store.loadTopologyPreview(text, 'my-topology.json')
  assert.equal(result.ok, true)
  const preview = store.getTopologySnapshot()
  assert.deepEqual(preview.source, { kind: 'file-preview', display: 'my-topology.json', readonly: true, version: null })
  assert.equal(preview.data.nodes.length, 3)
  assert.equal(preview.status, 'ready')
  assert.equal(preview.loading, false)
  assert.strictEqual(notifications.at(-1), preview)
  assert.strictEqual(await store.loadTopology(true), preview.data)
  const saved = await store.saveTopology(sample)
  assert.equal(saved.success, false)
  assert.match(saved.error, /只读预览/)
  store.setTopology({ nodes: [], relations: [] })
  store.invalidateTopology()
  assert.strictEqual(store.getTopologySnapshot(), preview)
})

test('空/非法/悬空导入保留原数据、来源、错误、稳定快照，不 emit', async (t) => {
  const store = await fresh()
  mockFetch(t, async () => response({ 'X-Topology-Version': 'keep-me' }))
  await store.loadTopology()
  const original = store.getTopologySnapshot()
  let notifications = 0
  store.subscribeTopology(() => notifications++)
  const dangling = structuredClone(sample)
  dangling.relations[0].source = 'missing'
  for (const value of ['', '{oops', 'null', '{"nodes":{},"relations":[]}', JSON.stringify(dangling)]) {
    assert.equal(store.loadTopologyPreview(value).ok, false)
    assert.strictEqual(store.getTopologySnapshot(), original)
  }
  assert.equal(notifications, 0)
})

test('在 GET 期间导入预览，旧 GET 成功不能覆盖新数据或 metadata', async (t) => {
  const store = await fresh()
  const network = deferred()
  mockFetch(t, () => network.promise)
  const pending = store.loadTopology()
  await Promise.resolve()
  store.loadTopologyPreview(text, 'preview.json')
  const preview = store.getTopologySnapshot()
  network.resolve(response({ 'X-Topology-Version': 'stale' }, { nodes: [], relations: [] }))
  await pending
  assert.strictEqual(store.getTopologySnapshot(), preview)
})

test('旧 GET 失败也不能把新预览变成错误/loading 状态', async (t) => {
  const store = await fresh()
  const network = deferred()
  mockFetch(t, () => network.promise)
  const pending = store.loadTopology()
  await Promise.resolve()
  store.loadTopologyPreview(text)
  const preview = store.getTopologySnapshot()
  network.reject(new Error('late failure'))
  await assert.rejects(pending, /late failure/)
  assert.strictEqual(store.getTopologySnapshot(), preview)
})

test('未确认恢复拒绝并保留预览；确认后只 GET 不提交预览', async (t) => {
  const store = await fresh()
  const calls = []
  mockFetch(t, async (...args) => { calls.push(args); return response({ 'X-Topology-Version': 'restored' }) })
  store.loadTopologyPreview(text)
  const preview = store.getTopologySnapshot()
  await assert.rejects(store.resetTopologyPreview({ confirmed: false }), /确认/)
  assert.strictEqual(store.getTopologySnapshot(), preview)
  assert.equal(calls.length, 0)
  await store.resetTopologyPreview({ confirmed: true })
  assert.deepEqual(calls, [['/api/topology']])
  assert.equal(store.getTopologySnapshot().source.kind, 'server')
  assert.equal(store.getTopologyVersion(), 'restored')
})

test('确认丢弃后恢复失败为可重试 error，不自动重试', async (t) => {
  const store = await fresh()
  let calls = 0
  mockFetch(t, async () => { calls++; return new Response('', { status: 503 }) })
  store.loadTopologyPreview(text)
  await assert.rejects(store.resetTopologyPreview({ confirmed: true }))
  assert.equal(store.getTopologySnapshot().source.kind, 'server')
  assert.equal(store.getTopologySnapshot().data, null)
  assert.equal(store.getTopologySnapshot().status, 'error')
  assert.equal(store.getTopologySnapshot().loading, false)
  assert.equal(calls, 1)
})

test('服务器虚构回退来源使用 X-Topology-Demo，禁用保存网络请求', async (t) => {
  const store = await fresh()
  let calls = 0
  mockFetch(t, async () => { calls++; return response({ 'X-Topology-Demo': '1', 'X-Topology-Source': 'fictional-fallback' }) })
  await store.loadTopology()
  assert.deepEqual(store.getTopologySnapshot().source, { kind: 'demo', display: 'fictional-fallback', readonly: true, version: null })
  assert.equal((await store.saveTopology(sample)).success, false)
  assert.equal(calls, 1)
})

test('保存兼容 opts/baseVersion，保存成功只发布一次且缺版本会清除旧值', async (t) => {
  const store = await fresh()
  const calls = []
  mockFetch(t, async (url, options) => {
    calls.push({ url, options })
    return options ? Response.json({ success: true }) : response({ 'X-Topology-Version': 'before-save' })
  })
  await store.loadTopology()
  const observed = []
  store.subscribeTopology(() => observed.push(store.getTopologySnapshot()))
  const result = await store.saveTopology(sample, { author: '虚构作者', email: 'author@example.invalid', message: '教学保存' })
  assert.equal(result.success, true)
  const body = JSON.parse(calls[1].options.body)
  assert.equal(calls[1].options.method, 'PUT')
  assert.equal(body.baseVersion, 'before-save')
  assert.equal(body.author, '虚构作者')
  assert.equal(store.getTopologyVersion(), null)
  assert.equal(observed.length, 1)
  assert.strictEqual(observed[0], store.getTopologySnapshot())
})

test('已发起的保存晚返回时不能覆盖新导入预览', async (t) => {
  const store = await fresh()
  const network = deferred()
  mockFetch(t, (url, options) => options ? network.promise : Promise.resolve(response()))
  await store.loadTopology()
  const saving = store.saveTopology(sample)
  store.loadTopologyPreview(text, 'new.json')
  const preview = store.getTopologySnapshot()
  network.resolve(Response.json({ success: true, version: 'late-save' }))
  assert.equal((await saving).success, true)
  assert.strictEqual(store.getTopologySnapshot(), preview)
})

test('静态 demo 可本地预览与确认恢复；整个流程不访问 fetch、不能 save', () => {
  // 隔离进程使编译期 demo 常量与主测试的 server 模式互不影响。
  const code = `
    import assert from 'node:assert/strict';
    import { registerHooks } from 'node:module';
    import { readFileSync } from 'node:fs';
    const root = ${JSON.stringify(new URL('../', import.meta.url).href)};
    registerHooks({
      resolve(specifier, context, next) {
        if (specifier.startsWith('@/')) return next(new URL('src/' + (specifier === '@/types' ? 'types/index' : specifier.slice(2)) + '.ts', root).href, context);
        return next(specifier, context);
      },
      load(url, context, next) {
        if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(new URL(url), 'utf8') };
        return next(url, context);
      }
    });
    process.env.NEXT_PUBLIC_DEMO = '1';
    globalThis.fetch = () => { throw new Error('demo must not fetch'); };
    const store = await import(new URL('src/services/topology.ts', root));
    const text = readFileSync(new URL('examples/minimal/topology.json', root), 'utf8');
    await store.loadTopology();
    assert.equal(store.getTopologySnapshot().source.kind, 'demo');
    assert.equal(store.getTopologySnapshot().source.readonly, true);
    assert.equal((await store.saveTopology(store.getTopologySnapshot().data)).success, false);
    assert.equal(store.loadTopologyPreview(text).ok, true);
    assert.equal(store.getTopologySnapshot().source.kind, 'file-preview');
    assert.equal((await store.saveTopology(store.getTopologySnapshot().data)).success, false);
    await store.resetTopologyPreview({ confirmed: true });
    assert.equal(store.getTopologySnapshot().source.kind, 'demo');
    assert.equal(store.getTopologyVersion(), null);
  `
  const run = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--input-type=module', '-e', code], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr || run.stdout)
})
