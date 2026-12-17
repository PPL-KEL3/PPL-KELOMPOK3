'use client'

import { useEffect, useState, type ComponentType, type SVGProps } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/components/auth/AuthProvider'
import { useToast } from '@/components/ui/ToastProvider'
import { LokaLogo } from '@/components/ui/LokaLogo'
import { BriefcaseIcon, CalendarIcon, HeartIcon, LayoutDashboardIcon, LogOutIcon, StarIcon } from '@/components/ui/AuthIcons'

type NavIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>

const CUSTOMER_NAV_ITEMS: Array<{
  label: string
  href: string
  icon: NavIcon
  match: 'exact' | 'prefix'
}> = [
  { label: 'Dashboard', href: '/customer/dashboard', icon: LayoutDashboardIcon, match: 'exact' },
  { label: 'Pesanan Saya', href: '/customer/dashboard#bookings', icon: CalendarIcon, match: 'exact' },
  { label: 'Rencana Berulang', href: '/customer/recurring-plans', icon: CalendarIcon, match: 'prefix' },
  { label: 'Permintaan Terbuka', href: '/customer/open-requests', icon: BriefcaseIcon, match: 'prefix' },
  { label: 'Cari Jasa', href: '/customer/services', icon: BriefcaseIcon, match: 'prefix' },
  { label: 'Pencarian Tersimpan', href: '/customer/saved-searches', icon: BriefcaseIcon, match: 'prefix' },
  { label: 'Favorit Saya', href: '/customer/favorites', icon: HeartIcon, match: 'prefix' },
  { label: 'Ulasan Saya', href: '/customer/reviews', icon: StarIcon, match: 'prefix' },
]

function isActive(pathname: string, hash: string, href: string, match: 'exact' | 'prefix') {
  const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const [cleanHref, anchor] = href.split('#')
  if (anchor) return cleanPath === cleanHref && hash === `#${anchor}`
  if (cleanHref === '/customer/dashboard' && hash === '#bookings') return false
  if (match === 'exact') return cleanPath === cleanHref
  return cleanPath === cleanHref || cleanPath.startsWith(`${cleanHref}/`)
}

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function CustomerSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const toast = useToast()
  const [loggingOut, setLoggingOut] = useState(false)
  const [hash, setHash] = useState('')

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash)
    syncHash()
    window.addEventListener('hashchange', syncHash)
    window.addEventListener('popstate', syncHash)
    return () => {
      window.removeEventListener('hashchange', syncHash)
      window.removeEventListener('popstate', syncHash)
    }
  }, [pathname])

  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await logout()
      router.replace('/login')
      router.refresh()
    } catch {
      toast.error('Tidak dapat mengakhiri sesi. Silakan coba lagi.')
      setLoggingOut(false)
    }
  }

  if (!user) return null

  return (
    <aside className="prov-sidebar" aria-label="Navigasi customer">
      <div className="prov-sidebar__top">
        <div className="prov-sidebar__logo"><LokaLogo /></div>
        <nav className="prov-nav" aria-label="Menu customer">
          <p className="prov-nav__section">Pelanggan</p>
          {CUSTOMER_NAV_ITEMS.map((item) => {
            const active = isActive(pathname, hash, item.href, item.match)
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`prov-nav__item${active ? ' prov-nav__item--active' : ''}`}
                aria-current={active ? 'page' : undefined}
                // Next.js hash navigation can use pushState without hashchange.
                onNavigate={() => setHash(new URL(item.href, window.location.href).hash)}
                onClick={onNavigate}
              >
                <Icon size={18} />
                <span className="prov-nav__label">{item.label}</span>
              </Link>
            )
          })}
        </nav>
      </div>

      <div className="prov-account">
        <div className="prov-account__user">
          <span className="dash-avatar" aria-hidden="true">{initials(user.fullName)}</span>
          <span className="prov-account__copy">
            <strong>{user.fullName}</strong>
            <small>Customer</small>
          </span>
        </div>
        <button type="button" className="prov-logout" onClick={() => void handleLogout()} disabled={loggingOut}>
          {loggingOut ? <span className="auth-spinner" aria-hidden="true" /> : <LogOutIcon size={14} />}
          <span>{loggingOut ? 'Keluar…' : 'Keluar'}</span>
        </button>
      </div>
    </aside>
  )
}
