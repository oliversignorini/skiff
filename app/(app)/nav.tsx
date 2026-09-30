'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LINKS = [
  { href: '/notes', label: 'Notes' },
  { href: '/settings', label: 'Settings' },
]

/** Mobile-first: a bottom tab bar on small screens, inline links in the
 * header from `md` up. Same links, one component, two placements. */
export function AppNav({ variant }: { variant: 'top' | 'bottom' }) {
  const pathname = usePathname()
  const links = LINKS.map((link) => {
    const active = pathname === link.href || pathname.startsWith(`${link.href}/`)
    return (
      <Link
        key={link.href}
        href={link.href}
        aria-current={active ? 'page' : undefined}
        className={
          variant === 'bottom'
            ? `flex-1 py-4 text-center text-sm font-medium ${active ? 'text-primary' : 'text-muted-foreground'}`
            : `text-sm font-medium ${active ? 'text-primary' : 'text-muted-foreground'}`
        }
      >
        {link.label}
      </Link>
    )
  })

  if (variant === 'bottom') {
    return (
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-10 flex border-t bg-background md:hidden"
      >
        {links}
      </nav>
    )
  }
  return (
    <nav aria-label="Primary" className="hidden items-center gap-4 md:flex">
      {links}
    </nav>
  )
}
