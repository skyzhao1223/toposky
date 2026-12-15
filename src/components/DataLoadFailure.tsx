'use client'

import Link from 'next/link'
import { Button } from 'antd'
import { WarningOutlined } from '@ant-design/icons'

export default function DataLoadFailure({ error, onRetry }: { error: string; onRetry: () => void }) {
  return <div className="wb-page"><section className="wb-panel wb-empty-state" role="alert"><WarningOutlined className="wb-empty-glyph"/><h2>数据尚未加载成功</h2><p>{error}。读取错误不会被解释为零个系统或没有依赖，也不会覆盖你的实例。</p><Button className="wb-button" onClick={onRetry}>明确重试</Button><Link href="/connect" prefetch={false} className="wb-button">校验一份本地 JSON</Link></section></div>
}
