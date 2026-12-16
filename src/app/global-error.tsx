'use client'

import { useEffect } from 'react'

/** 根布局级别的兜底：连 layout 都渲染失败时仍然给出可读说明，而不是空白页 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('TopoSky 根布局渲染失败', error)
  }, [error])

  return (
    <html lang="zh-CN">
      <body style={{ fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif', margin: 0, background: '#f3f6fb' }}>
        <main style={{ maxWidth: 640, margin: '18vh auto', padding: '0 24px', color: '#16243a' }}>
          <h1 style={{ fontSize: 20 }}>应用没有启动成功</h1>
          <p style={{ color: '#53657d', lineHeight: 1.7 }}>
            根布局渲染失败。数据文件本身没有被修改；请检查数据路径与文件内容，或先在可写实例外校验一份本地 JSON。
          </p>
          <p style={{ color: '#53657d', fontSize: 13 }}>错误标识：{error.digest || '未提供'}</p>
          <button
            type="button"
            onClick={() => reset()}
            style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #dce4ef', background: '#fff', color: '#2563eb', cursor: 'pointer' }}
          >
            重新尝试
          </button>
        </main>
      </body>
    </html>
  )
}
