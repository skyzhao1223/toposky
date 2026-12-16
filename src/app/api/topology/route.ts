import { NextResponse } from 'next/server'
import fs from 'fs'
import { TopologyData } from '@/types'
import { validateTopology } from '@/lib/validateTopology'
import { commitData, currentVersion } from '@/lib/gitStore'
import { ensureWritableDataFile, requireDataFile } from '@/lib/dataPath'
import { MAX_TOPOLOGY_BYTES } from '@/lib/onboarding'
import { invalidateTopologyReadCache, readTopologyCached } from '@/lib/topologyReadCache'

const VERSION_HEADER = 'X-Topology-Version'
const SOURCE_HEADER = 'X-Topology-Source'
const DEMO_HEADER = 'X-Topology-Demo'

function writeData(data: TopologyData) {
  fs.writeFileSync(ensureWritableDataFile(), JSON.stringify(data, null, 2), 'utf-8')
}

export async function GET() {
  try {
    const loc = requireDataFile()
    // 解析与全量校验都走「路径 + mtime + size」缓存：文件没变就不重复计算
    const { data, validation } = readTopologyCached(validateTopology)
    if (!Array.isArray(data.nodes) || !Array.isArray(data.relations) || !validation?.ok) {
      throw new Error('Invalid topology data')
    }
    const version = currentVersion()
    const res = NextResponse.json(data)
    if (version) res.headers.set(VERSION_HEADER, version)
    res.headers.set(SOURCE_HEADER, loc.display)
    if (loc.isDemo) res.headers.set(DEMO_HEADER, '1')
    return res
  } catch {
    // Do not turn a missing/corrupt instance into a healthy empty graph, or disclose filesystem paths.
    return NextResponse.json(
      { error: 'Topology data is unavailable. Check the instance data configuration.', code: 'TOPOLOGY_DATA_UNAVAILABLE' },
      { status: 503 },
    )
  }
}

interface PutBody {
  data?: TopologyData
  author?: string
  email?: string
  message?: string
  baseVersion?: string
}

export async function PUT(request: Request) {
  let body: TopologyData | PutBody
  try {
    // 服务端必须有体量上限：客户端 5 MiB 检查只是体验，不是边界
    const declared = Number(request.headers.get('content-length') || 0)
    if (declared > MAX_TOPOLOGY_BYTES) {
      return NextResponse.json(
        { success: false, error: '请求体超过 5 MiB 上限', code: 'TOPOLOGY_TOO_LARGE' },
        { status: 413 },
      )
    }
    const text = await request.text()
    if (new TextEncoder().encode(text).byteLength > MAX_TOPOLOGY_BYTES) {
      return NextResponse.json(
        { success: false, error: '请求体超过 5 MiB 上限', code: 'TOPOLOGY_TOO_LARGE' },
        { status: 413 },
      )
    }
    body = JSON.parse(text) as TopologyData | PutBody
  } catch {
    // 解析失败是客户端问题，但不回传解析器原文（可能包含数据片段）
    return NextResponse.json(
      { success: false, error: '请求体不是合法 JSON', code: 'TOPOLOGY_BODY_INVALID' },
      { status: 400 },
    )
  }

  try {
    // 兼容旧格式（直接是数据）与新格式（带 author/message/baseVersion）
    const legacy = !body || Array.isArray((body as TopologyData).nodes)
    const data: TopologyData = legacy ? (body as TopologyData) : (body as PutBody).data!
    const author = (!legacy && (body as PutBody).author) || '平台维护者'
    const email = (!legacy && (body as PutBody).email) || 'platform@local'
    const message = (!legacy && (body as PutBody).message) || '更新元数据'
    const baseVersion = !legacy ? (body as PutBody).baseVersion : undefined

    if (!data) {
      return NextResponse.json({ success: false, error: '缺少数据' }, { status: 400 })
    }

    // 1) schema / 引用完整性校验
    const result = validateTopology(data)
    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: '数据校验未通过', errors: result.errors.slice(0, 50) },
        { status: 422 },
      )
    }

    // 2) 乐观锁：客户端持有的版本与当前不一致 → 冲突
    const ver = currentVersion()
    if (baseVersion && ver && baseVersion !== ver) {
      return NextResponse.json(
        { success: false, conflict: true, error: '数据已被他人修改，请刷新后重试', version: ver },
        { status: 409 },
      )
    }

    // 3) 落盘 + 提交本地 git（保存即一次 commit，形成审计历史）
    writeData(data)
    invalidateTopologyReadCache()
    const commit = commitData(author, email, message)

    return NextResponse.json({
      success: true,
      warnings: result.warnings,
      version: commit.version,
      committed: commit.committed,
      commitSkipped: commit.skipped,
    })
  } catch (e: unknown) {
    // 写盘失败（EACCES/ENOSPC 等）是服务器故障，不能假装成客户端 400，也不能回传绝对路径
    console.error('保存拓扑失败', e)
    return NextResponse.json(
      { success: false, error: '保存失败：服务端无法写入数据文件，请检查实例目录权限与磁盘空间。', code: 'TOPOLOGY_WRITE_FAILED' },
      { status: 500 },
    )
  }
}
