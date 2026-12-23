// Decision 27: one navigation for the whole app. Desktop (≥1024px): a left sidebar. Phones: a bottom
// tab bar within thumb reach. Tabs only for pages that work today; Binder and Wishlist join when built.
import type { ReactNode } from 'react'
import { Icon, type IconName } from '../components/chat/icons'
import { onLinkClick } from './route'
import '../components/chat/chat.css'
import './nav.css'

export type Tab = 'check' | 'history' | null

const TABS: { id: Exclude<Tab, null>; href: string; label: string; icon: IconName }[] = [
  { id: 'check', href: '/', label: 'New check', icon: 'plus' },
  { id: 'history', href: '/history', label: 'History', icon: 'history' },
]

export function AppShell({ active, children }: { active: Tab; children: ReactNode }) {
  return (
    <div className="dc-app dc-shell">
      {/* F18: keyboard users jump past the navigation */}
      <a className="dc-skip" href="#dc-content">
        Skip to content
      </a>
      <nav className="dc-nav" aria-label="Main">
        <span className="dc-wordmark dc-nav-wordmark">Deal Checker</span>
        <ul className="dc-nav-list">
          {TABS.map((t) => (
            <li key={t.id}>
              <a
                className="dc-nav-item"
                href={t.href}
                aria-current={active === t.id ? 'page' : undefined}
                onClick={(e) => onLinkClick(e, t.href)}
              >
                <Icon name={t.icon} size={20} />
                <span>{t.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div id="dc-content" className="dc-shell-content" tabIndex={-1}>
        {children}
      </div>
    </div>
  )
}
