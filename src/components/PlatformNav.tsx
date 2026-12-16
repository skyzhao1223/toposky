'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ApartmentOutlined, DeploymentUnitOutlined, DatabaseOutlined, NodeIndexOutlined, ScheduleOutlined, ProfileOutlined, ImportOutlined, MenuOutlined, CloseOutlined, GithubOutlined } from '@ant-design/icons'
import { normalizeRoutePath } from '../../scripts/lib/demo-path.mjs'
import { APP_NAME } from '@/lib/branding'
import packageInfo from '../../package.json'

const NAV_ITEMS = [
  { href: '/', label: '依赖工作台', icon: <ApartmentOutlined /> },
  { href: '/topology', label: '系统拓扑', icon: <DeploymentUnitOutlined /> },
  { href: '/processes', label: '业务流程', icon: <ScheduleOutlined /> },
  { href: '/assets', label: '资产目录', icon: <DatabaseOutlined /> },
  { href: '/impact', label: '影响复核', icon: <NodeIndexOutlined /> },
  { href: '/metadata', label: '元数据', icon: <ProfileOutlined /> },
]

function BrandMark() {
  return <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><path d="M7 7 24 10 17 25 7 7" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="7" cy="7" r="3.3" fill="currentColor"/><circle cx="24" cy="10" r="3.3" fill="currentColor"/><circle cx="17" cy="25" r="3.3" fill="currentColor"/></svg>
}

export default function PlatformNav() {
  const path = normalizeRoutePath(usePathname(), process.env.NEXT_PUBLIC_BASE_PATH || '')
  const [open, setOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const navRef = useRef<HTMLElement>(null)

  // 键盘用户要能关掉抽屉并回到触发按钮；打开时把焦点移进导航
  useEffect(() => {
    if (!open) return
    navRef.current?.querySelector<HTMLElement>('a,button')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      toggleRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  return <>
    <div className="wb-mobile-brand">
      <Link href="/" prefetch={false} className="wb-brand-mobile"><BrandMark /><strong>{APP_NAME}</strong></Link>
      <button ref={toggleRef} type="button" className="wb-menu-toggle" aria-label={open ? '关闭导航' : '打开导航'} aria-expanded={open} aria-controls="workbench-navigation" onClick={() => setOpen(!open)}>{open ? <CloseOutlined /> : <MenuOutlined />}</button>
    </div>
    {open && <button type="button" className="wb-nav-backdrop" aria-label="关闭导航遮罩" tabIndex={-1} onClick={() => { setOpen(false); toggleRef.current?.focus() }} />}
    <aside ref={navRef} id="workbench-navigation" className={`wb-sidebar ${open ? 'is-open' : ''}`}>
      <Link href="/" prefetch={false} className="wb-brand" onClick={() => setOpen(false)}><span className="wb-brand-mark"><BrandMark /></span><span><strong>{APP_NAME}</strong><small>系统关系与依据</small></span></Link>
      <div className="wb-nav-section-label">工作区</div>
      <nav aria-label="主导航">
        {NAV_ITEMS.map(item => <Link key={item.href} href={item.href} prefetch={false} aria-current={path === item.href ? 'page' : undefined} className={`wb-nav-item ${path === item.href ? 'is-active' : ''}`} onClick={() => setOpen(false)}>{item.icon}<span>{item.label}</span>{path === item.href && <i aria-hidden="true" />}</Link>)}
      </nav>
      <div className="wb-nav-section-label wb-nav-section-gap">开始与接入</div>
      <Link href="/connect" prefetch={false} aria-current={path === '/connect' ? 'page' : undefined} className={`wb-nav-item ${path === '/connect' ? 'is-active' : ''}`} onClick={() => setOpen(false)}><ImportOutlined /><span>接入 JSON</span>{path === '/connect' && <i aria-hidden="true" />}</Link>
      <div className="wb-sidebar-footer">
        <p>地图来自你维护的数据，<br />不是实时监控。</p>
        <a href="https://github.com/skyzhao1223/toposky" target="_blank" rel="noreferrer" className="wb-repo-link"><GithubOutlined /><span>开源项目</span><span aria-hidden="true">↗</span></a>
        <span className="wb-version">v{packageInfo.version} · 自托管</span>
      </div>
    </aside>
  </>
}
