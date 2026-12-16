import type { Metadata } from 'next'
import { AntdRegistry } from '@ant-design/nextjs-registry'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import './globals.css'
import PlatformNav from '@/components/PlatformNav'
import WorkbenchHeader from '@/components/WorkbenchHeader'
import { APP_NAME, APP_DESCRIPTION } from '@/lib/branding'

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <AntdRegistry>
          <ConfigProvider
            locale={zhCN}
            theme={{
              token: {
                colorPrimary: '#2563eb',
                colorBgLayout: '#f3f6fb',
                colorBgContainer: '#ffffff',
                colorText: '#16243a',
                colorTextSecondary: '#53657d',
                colorBorder: '#dce4ef',
                fontSize: 14,
                borderRadius: 10,
                controlHeight: 40,
                fontFamily: "-apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif",
              },
              components: {
                Card: { paddingLG: 20 },
                Table: { headerBg: '#f4f7fc', headerColor: '#53657d', fontSize: 14 },
                Button: { fontWeight: 500 },
                Tabs: { horizontalItemGutter: 24 },
              },
            }}
          >
            {/* 键盘用户可以跳过侧栏 8 个链接，直达主内容 */}
            <a className="wb-skip-link" href="#main-content">跳到主要内容</a>
            <div className="wb-shell">
              <PlatformNav />
              <div className="wb-main-column">
                <WorkbenchHeader />
                <main className="wb-content" id="main-content">{children}</main>
              </div>
            </div>
          </ConfigProvider>
        </AntdRegistry>
      </body>
    </html>
  )
}
