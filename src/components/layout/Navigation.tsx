'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useSession, signOut } from 'next-auth/react';

const LINKS = [
  { name: 'Today', href: '/' },
  { name: 'Past editions', href: '/brief/past' },
  { name: 'About', href: '/about' },
] as const;

// Row 2 on phones tucks away after this much scrolling down.
const TUCK_AFTER_PX = 80;

function useTuckOnScroll() {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y < TUCK_AFTER_PX) setTucked(false);
        else if (y > last + 4) setTucked(true);
        else if (y < last - 4) setTucked(false);
        last = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return tucked;
}

function NightToggle({ className = '' }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const night = mounted && resolvedTheme === 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(night ? 'light' : 'dark')}
      aria-label={night ? 'Switch to the day edition' : 'Switch to the night edition'}
      className={`w-11 h-11 items-center justify-center text-ink hover:text-accent focus-visible:outline-2 focus-visible:outline-accent ${className}`}
    >
      {night ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
    </button>
  );
}

function AccountMenu({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const logout = async () => {
    setOpen(false);
    // Clear the server-side session too; sign out either way.
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await signOut({ redirect: true, callbackUrl: '/' });
  };

  const item = 'block w-full text-left px-4 min-h-11 flex items-center text-ink hover:bg-paper-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent';

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Your account"
        aria-expanded={open}
        className="w-11 h-11 flex items-center justify-center focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="w-9 h-9 rounded-full bg-paper-2 border border-rule text-ink text-sm font-semibold flex items-center justify-center uppercase">
          {email.charAt(0) || '?'}
        </span>
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-64 bg-paper border border-ink shadow-[4px_4px_0_var(--rule)] py-1 z-50">
          <p className="px-4 py-2 text-sm text-muted truncate">{email}</p>
          <Link href="/dashboard" onClick={() => setOpen(false)} className={item}>
            Your brief
          </Link>
          <a href="/api/user/manage" className={item}>
            Manage your brief
          </a>
          <div className="border-t border-rule my-1" />
          <button type="button" onClick={logout} className={item}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Navigation() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const tucked = useTuckOnScroll();
  const email = status === 'authenticated' ? session?.user?.email ?? '' : null;

  const navLink = (href: string, name: string) => {
    const here = pathname === href;
    return (
      <Link
        key={href}
        href={href}
        aria-current={here ? 'page' : undefined}
        onClick={(e) => {
          // Already on the homepage: reload to reset any half-finished sign-up step.
          if (href === '/' && pathname === '/') {
            e.preventDefault();
            window.location.href = '/';
          }
        }}
        className={`h-11 inline-flex items-center focus-visible:outline-2 focus-visible:outline-accent ${
          here ? 'text-ink font-semibold shadow-[inset_0_-2px_0_var(--accent)]' : 'text-muted hover:text-ink'
        }`}
      >
        {name}
      </Link>
    );
  };

  const signInLink = (
    <Link href="/auth/signin" className="h-11 inline-flex items-center text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
      Sign in
    </Link>
  );

  return (
    <header className="sticky top-0 z-50 pointer-events-none font-sans">
      {/* Row 1: nameplate and the one action. On wide screens, everything. */}
      <div
        className={`relative z-10 bg-paper text-ink pointer-events-auto md:border-b-[3px] md:border-ink ${
          tucked ? 'border-b border-rule' : ''
        }`}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center gap-8">
          <Link
            href="/"
            className="font-display font-extrabold text-[26px] md:text-[30px] leading-none tracking-[-0.02em] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            YourAIbrief
          </Link>
          <nav aria-label="Main" className="hidden md:flex items-center gap-6 text-[15px]">
            {LINKS.map((l) => navLink(l.href, l.name))}
          </nav>
          <div className="ml-auto flex items-center gap-2 text-[15px]">
            <NightToggle className="hidden md:flex" />
            {email !== null ? (
              <AccountMenu email={email} />
            ) : (
              <>
                <span className="hidden md:inline-flex mr-2">{signInLink}</span>
                <Link href="/#subscribe" className="btn-red min-h-10 px-4 text-sm md:text-[15px]">
                  Start my brief
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 2, phones only: the links and the moon. Slides under row 1 on scroll down. */}
      <div
        inert={tucked}
        className={`md:hidden bg-paper text-ink border-t border-ink border-b-[3px] pointer-events-auto transition-transform duration-200 ease-out motion-reduce:transition-none ${
          tucked ? '-translate-y-full' : 'translate-y-0'
        }`}
      >
        <nav aria-label="Main" className="px-4 sm:px-6 flex items-center gap-5 text-[15px]">
          {LINKS.map((l) => navLink(l.href, l.name))}
          {email === null && signInLink}
          <NightToggle className="flex ml-auto -mr-2" />
        </nav>
      </div>
    </header>
  );
}
