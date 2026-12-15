'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import {
  EMPTY_TOPOLOGY,
  getTopologyServerSnapshot,
  getTopologySnapshot,
  loadTopology,
  loadTopologyPreview,
  resetTopologyPreview,
  subscribeTopology,
} from '@/services/topology'

/**
 * 订阅共享拓扑与来源/请求状态。失败是终态，只有 refresh 才明确重试。
 * /connect 可设置 autoLoad:false，选择/粘贴 JSON 时不自动请求服务器。
 * data 始终为对象；source.readonly 同时覆盖静态 demo 与本地 file-preview。
 */
export function useTopology(options: { autoLoad?: boolean } = {}) {
  const autoLoad = options.autoLoad !== false
  const snapshot = useSyncExternalStore(subscribeTopology, getTopologySnapshot, getTopologyServerSnapshot)

  useEffect(() => {
    if (autoLoad && snapshot.status === 'idle') loadTopology().catch(() => {})
  }, [autoLoad, snapshot.status])

  const refresh = useCallback(() => { loadTopology(true).catch(() => {}) }, [])

  return {
    data: snapshot.data || EMPTY_TOPOLOGY,
    loading: snapshot.loading || (autoLoad && snapshot.status === 'idle'),
    error: snapshot.error,
    source: snapshot.source,
    status: snapshot.status,
    refresh,
    loadPreview: loadTopologyPreview,
    resetPreview: resetTopologyPreview,
  }
}
