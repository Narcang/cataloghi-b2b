'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import {
  ChevronDown,
  Menu,
  X,
  BookOpen,
  Phone,
  MapPin,
  LogIn,
  LogOut,
  LayoutDashboard,
  Download,
  UserPlus,
  Users,
  Map,
  Mail,
  Gauge,
  type LucideIcon,
} from 'lucide-react'
import { createClient } from '@/utils/supabase/client'
import { User } from '@supabase/supabase-js'
import { PORTALE_TILES_PER_RUOLO } from '@/lib/catalogCategories'
import LocaleSwitcher from '@/components/LocaleSwitcher'
import { tHeader } from '@/lib/i18n'
import { useAppLocale } from '@/lib/useAppLocale'

type BeforeInstallPrompt = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type ProfiloRuolo = 'admin' | 'manager' | 'agenzia' | 'agente' | 'back_office' | 'rivenditore' | 'distributore' | 'studio' | 'studio_associato' | 'partner_dipendente' | 'free' | 'fornitore'

type MenuItem = {
  label: string
  href: string
  icon: LucideIcon
}

function menuItemsBase(labels: ReturnType<typeof tHeader>): MenuItem[] {
  return [
    {
      label: labels.contatti,
      href: '/dashboard#contatti',
      icon: Phone,
    },
    {
      label: labels.doveSiamo,
      href: '/dove-siamo',
      icon: MapPin,
    },
    {
      label: labels.registrazione,
      href: '/registrazione',
      icon: UserPlus,
    },
  ]
}

function catalogMenuItemForRole(
  ruolo: string | null,
  loggedIn: boolean,
  labels: ReturnType<typeof tHeader>,
): MenuItem {
  if (!loggedIn) {
    return { label: labels.cataloghi, href: '/', icon: BookOpen }
  }
  const hasPortale = Boolean(ruolo && (PORTALE_TILES_PER_RUOLO[ruolo]?.length ?? 0) > 0)
  return {
    label: labels.dashboard,
    href: hasPortale ? '/portale' : '/dashboard',
    icon: LayoutDashboard,
  }
}

export default function Header() {
  const locale = useAppLocale()
  const labels = tHeader(locale)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [profiloRuolo, setProfiloRuolo] = useState<string | null>(null)
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPrompt | null>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const accountMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Gestione click esterno
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setDropdownOpen(false)
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    
    // Gestione stato autenticazione
    const supabase = createClient()

    async function syncProfiloRuolo(sessionUser: User | null) {
      if (!sessionUser) {
        setProfiloRuolo(null)
        return
      }
      const { data } = await supabase.from('profili').select('ruolo').eq('id', sessionUser.id).maybeSingle()
      setProfiloRuolo(data?.ruolo ?? null)
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      const sessionUser = session?.user ?? null
      setUser(sessionUser)
      void syncProfiloRuolo(sessionUser)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user ?? null
      setUser(sessionUser)
      void syncProfiloRuolo(sessionUser)
    })

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as BeforeInstallPrompt)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      subscription.unsubscribe()
    }
  }, [])

  const handleInstallApp = async () => {
    if (installPrompt) {
      await installPrompt.prompt()
      await installPrompt.userChoice
      setInstallPrompt(null)
      setDropdownOpen(false)
      setMobileOpen(false)
      return
    }

    const ua = window.navigator.userAgent
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document)

    if (isIOS) {
      window.alert(labels.installIos)
    } else {
      window.alert(labels.installOther)
    }
    setDropdownOpen(false)
    setMobileOpen(false)
  }

  const catalogMenuItem = catalogMenuItemForRole(profiloRuolo, Boolean(user), labels)
  const visibleBaseItems = user
    ? menuItemsBase(labels).filter((item) => item.href !== '/registrazione')
    : menuItemsBase(labels)
  const soloStrutturaEInviti =
    profiloRuolo === 'agente' || profiloRuolo === 'distributore' || profiloRuolo === 'rivenditore'
  const menuItems: MenuItem[] = [catalogMenuItem, ...visibleBaseItems].filter(
    (item) => !soloStrutturaEInviti || item.href !== '/dashboard#contatti',
  )
  const gestioneUtentiHref =
    profiloRuolo === 'admin' || profiloRuolo === 'manager'
      ? '/dashboard/gestione-utenti'
      : '/dashboard'

  return (
    <header className="ladiva-header">
      <div className="ladiva-header-inner">
        {/* Logo */}
        <Link href="/" className="ladiva-logo">
          <Image src="/logo.png" alt="Ladiva Ceramica" width={140} height={50} style={{ objectFit: 'contain', filter: 'brightness(0)' }} />
        </Link>

        <div className="ladiva-header-actions">
          {/* Desktop Nav */}
          <nav className="ladiva-nav-desktop">
            <div className="ladiva-dropdown" ref={dropdownRef}>
              <div className="ladiva-account-trigger-row">
                <span className="ladiva-split-trigger-label ladiva-account-link-static">
                  {labels.menu}
                </span>
                <button
                  type="button"
                  className="ladiva-account-chevron-btn"
                  onClick={() => {
                    setDropdownOpen(!dropdownOpen)
                    setAccountMenuOpen(false)
                  }}
                  aria-expanded={dropdownOpen}
                  aria-haspopup="menu"
                  aria-label={labels.menu}
                >
                  <ChevronDown size={16} className={`ladiva-chevron ${dropdownOpen ? 'open' : ''}`} />
                </button>
              </div>

              {dropdownOpen && (
                <div className="ladiva-dropdown-menu">
                  {menuItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="ladiva-dropdown-item"
                      onClick={() => setDropdownOpen(false)}
                    >
                      <item.icon size={16} />
                      {item.label}
                    </Link>
                  ))}
                  <button
                    type="button"
                    className="ladiva-dropdown-item w-full text-left"
                    onClick={handleInstallApp}
                  >
                    <Download size={16} />
                    {labels.installa}
                  </button>
                </div>
              )}
            </div>
          </nav>

          <LocaleSwitcher />

          <div className="ladiva-header-auth">
            {user ? (
              <div className="ladiva-account-menu" ref={accountMenuRef}>
                <div className="ladiva-account-trigger-row">
                  <span className="ladiva-account-link-main ladiva-account-link-static" title={labels.areaRiservata}>
                    <LayoutDashboard size={16} aria-hidden />
                    <span className="ladiva-account-link-label ladiva-account-link-label--full">{labels.areaRiservata}</span>
                    <span className="ladiva-account-link-label ladiva-account-link-label--short">{labels.areaRiservataBreve}</span>
                  </span>
                  <button
                    type="button"
                    className="ladiva-account-chevron-btn"
                    onClick={() => {
                      setAccountMenuOpen(!accountMenuOpen)
                      setDropdownOpen(false)
                    }}
                    aria-expanded={accountMenuOpen}
                    aria-haspopup="menu"
                    aria-controls="ladiva-account-menu-panel"
                    aria-label={labels.areaRiservata}
                  >
                    <ChevronDown size={16} className={`ladiva-chevron ${accountMenuOpen ? 'open' : ''}`} />
                  </button>
                </div>
                {accountMenuOpen ? (
                  <div
                    id="ladiva-account-menu-panel"
                    className="ladiva-dropdown-menu ladiva-account-dropdown-panel"
                    role="menu"
                  >
                    <Link
                      href={gestioneUtentiHref}
                      prefetch={false}
                      className="ladiva-dropdown-item"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                    >
                      <Users size={16} aria-hidden />
                      {labels.gestioneUtenti}
                    </Link>
                    {profiloRuolo === 'admin' && (
                      <Link
                        href="/dashboard/gestione-cataloghi"
                        className="ladiva-dropdown-item"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        <BookOpen size={16} aria-hidden />
                        {labels.gestioneCataloghi}
                      </Link>
                    )}
                    {profiloRuolo === 'admin' || profiloRuolo === 'manager' ? (
                      <Link
                        href="/dashboard/mappa"
                        prefetch={false}
                        className="ladiva-dropdown-item"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        <Map size={16} aria-hidden />
                        {labels.mappa}
                      </Link>
                    ) : null}
                    {profiloRuolo === 'admin' || profiloRuolo === 'manager' ? (
                      <Link
                        href="/dashboard/mailing-list"
                        prefetch={false}
                        className="ladiva-dropdown-item"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        <Mail size={16} aria-hidden />
                        {labels.mailingList}
                      </Link>
                    ) : null}
                    {profiloRuolo === 'admin' || profiloRuolo === 'manager' ? (
                      <Link
                        href="/dashboard/mailing-list#cruscotto"
                        prefetch={false}
                        className="ladiva-dropdown-item"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        <Gauge size={16} aria-hidden />
                        {labels.cruscotto}
                      </Link>
                    ) : null}
                    <form action="/auth/signout" method="post" className="m-0 block w-full p-0">
                      <button type="submit" className="ladiva-dropdown-item w-full text-left text-[#060d41]" role="menuitem">
                        <LogOut size={16} aria-hidden />
                        {labels.esci}
                      </button>
                    </form>
                  </div>
                ) : null}
              </div>
            ) : (
              <Link href="/login" className="ladiva-header-auth-link ladiva-header-auth-link--primary">
                <LogIn size={16} aria-hidden />
                {labels.accedi}
              </Link>
            )}
          </div>

          {/* Mobile Hamburger */}
          <button
            className="ladiva-hamburger"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="ladiva-mobile-menu">
          {menuItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="ladiva-mobile-item"
              onClick={() => setMobileOpen(false)}
            >
              <item.icon size={18} />
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            className="ladiva-mobile-item w-full text-left"
            onClick={handleInstallApp}
          >
            <Download size={18} />
            {labels.installa}
          </button>
        </div>
      )}
    </header>
  )
}
