'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { FileTextOutlined, LockOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { useTopology } from '@/hooks/useTopology'
import { normalizeRoutePath } from '../../scripts/lib/demo-path.mjs'

const TITLES: Record<string, string> = {
  '/': '依赖工作台', '/topology': '系统拓扑', '/processes': '业务流程',
  '/assets': '资产目录', '/impact': '影响复核', '/metadata': '元数据', '/connect': '接入数据',
}

export default function WorkbenchHeader() {
  const path = normalizeRoutePath(usePathname(), process.env.NEXT_PUBLIC_BASE_PATH || '')
  // Subscribe only: entering the local JSON connection page must not silently fetch server data.
  const { source, status, error } = useTopology({ autoLoad: false })
  const label = status === 'idle' ? '尚未加载数据' : source.kind === 'file-preview'
    ? '本次内存预览' : source.kind === 'demo' ? '虚构样例' : '实例数据'
  return (
    <header className="wb-topbar">
      <div className="wb-breadcrumb"><span>TopoSky</span><span aria-hidden="true">/</span><strong>{TITLES[path] || '工作区'}</strong></div>
      <div className="wb-topbar-actions">
        <span className={`wb-source-pill ${error ? 'is-error' : ''}`} title={source.display}>
          {source.readonly ? <LockOutlined aria-label="只读来源" /> : <FileTextOutlined />}
          {error ? '数据加载失败' : label}
        </span>
        {source.readonly && status !== 'idle' && <span className="wb-readonly-label" aria-label="当前来源只读，不会写回实例">只读</span>}
        <Link href="/connect" className="wb-topbar-link" prefetch={false}><SafetyCertificateOutlined /> 接入与存储边界</Link>
      </div>
    </header>
  )
}
