'use client'

import { useEffect } from 'react'
import Link from 'next/link'

/**
 * 路由级错误边界：数据驱动的渲染崩溃（例如脏字段被当标签渲染）不应该整页白屏。
 * 只说「这一页没渲染出来」，不让用户以为数据没了或系统真的没有依赖。
 */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // 保留在控制台，便于用户反馈时附带；不上报、不包含拓扑内容
    console.error('TopoSky 页面渲染失败', error)
  }, [error])

  return (
    <div className="wb-page">
      <section className="wb-panel wb-empty-state" role="alert">
        <h2>这一页没有渲染成功</h2>
        <p>
          页面组件在渲染时出错，这通常意味着数据里有取值不符合约定的字段。
          它不是「没有依赖」，也不代表实例数据被修改。
        </p>
        <p className="wb-muted">错误标识：{error.digest || '未提供'}（不含拓扑内容）</p>
        <button type="button" className="wb-button" onClick={() => reset()}>重新渲染这一页</button>
        <Link href="/connect" prefetch={false} className="wb-button">校验一份本地 JSON</Link>
        <Link href="/" prefetch={false} className="wb-button">回到工作台</Link>
      </section>
    </div>
  )
}
