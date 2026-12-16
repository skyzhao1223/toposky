import fs from 'node:fs'
import type { TopologyData } from '../types'
import { requireDataFile } from './dataPath.ts'

/**
 * 服务端数据读缓存。
 *
 * 每次 GET 都重新 readFile + JSON.parse + 全量校验（2000 节点级约 150ms 同步阻塞）
 * 会把并发请求串行化。这里按「路径 + mtime + size」缓存：文件一变就失效，
 * 不依赖进程内写回；写路径显式失效，避免读到旧内容。
 *
 * 只做缓存，不做校验策略：校验函数由调用方传入并一起缓存，
 * 保证 runtime 与 API 仍然共用唯一校验器（不在这里另写一套）。
 */
interface CachedRead {
  file: string
  mtimeMs: number
  size: number
  data: TopologyData
  validator: unknown
  validation: unknown
}

let cache: CachedRead | null = null

export function readTopologyCached<T>(validate?: (data: TopologyData) => T): { data: TopologyData; file: string; validation?: T } {
  const loc = requireDataFile()
  const stat = fs.statSync(loc.file)
  if (
    cache && cache.file === loc.file && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size
    && (validate === undefined || cache.validator === validate)
  ) {
    return { data: cache.data, file: cache.file, validation: cache.validation as T | undefined }
  }
  const data = JSON.parse(fs.readFileSync(loc.file, 'utf-8')) as TopologyData
  const validation = validate ? validate(data) : undefined
  cache = { file: loc.file, mtimeMs: stat.mtimeMs, size: stat.size, data, validator: validate, validation }
  return { data, file: loc.file, validation }
}

/** 写入后调用：下一次读取一定重新解析，不赌 mtime 精度 */
export function invalidateTopologyReadCache(): void {
  cache = null
}
