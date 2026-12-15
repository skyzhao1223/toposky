import type { TopologyData } from '@/types'
import { validateTopology } from './validateTopology.ts'
import type { ValidationResult } from './validateTopology.ts'

/** 5 MiB，按 UTF-8 字节数而非字符串长度计算；文件读取前也应先检查 File.size。 */
export const MAX_TOPOLOGY_BYTES = 5 * 1024 * 1024

export type PreviewResult =
  | (ValidationResult & { ok: true; data: TopologyData })
  | (ValidationResult & { ok: false; data?: never; line?: number })

function failure(error: string, line?: number): PreviewResult {
  return { ok: false, errors: [error], warnings: [], ...(line ? { line } : {}) }
}

/** 仅解析输入边界；引用、词表、证据等业务规则全部由唯一 validateTopology 判定。 */
export function parseTopologyPreview(text: string): PreviewResult {
  if (text.length > MAX_TOPOLOGY_BYTES || new TextEncoder().encode(text).byteLength > MAX_TOPOLOGY_BYTES) {
    return failure('JSON 超过 5 MiB 上限，请缩小文件后重试。')
  }
  const input = text.replace(/^\uFEFF/, '')
  if (!input.trim()) return failure('文件或粘贴内容为空，请提供拓扑 JSON。')

  let value: unknown
  try {
    value = JSON.parse(input)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '无法解析 JSON'
    const position = /position\s+(\d+)/i.exec(message)
    const reportedLine = /line\s+(\d+)/i.exec(message)
    const line = position
      ? input.slice(0, Number(position[1])).split('\n').length
      : reportedLine ? Number(reportedLine[1]) : undefined
    return failure(`JSON 语法错误${line ? `（第 ${line} 行）` : ''}：${message}`, line)
  }

  try {
    // 类型/容器守卫也在唯一 runtime validator 中；接入层不复制 schema 或业务规则。
    const result = validateTopology(value)
    return result.ok ? { ...result, ok: true, data: value as TopologyData } : { ...result, ok: false }
  } catch {
    // 任意不合法嵌套结构不得导致整页崩溃，也不暴露输入内容或校验器调用栈。
    return failure('数据结构无法校验：请检查节点、关系和可选字段的类型，并按最小示例修改。')
  }
}
