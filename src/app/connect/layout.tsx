import type { Metadata } from 'next'
import { APP_NAME } from '@/lib/branding'

/** 每页一个标题：SPA 切换后读屏与浏览器历史才能区分页面 */
export const metadata: Metadata = {
  title: `接入 JSON · ${APP_NAME}`,
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
