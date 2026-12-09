import Link from 'next/link';

const LINKS = [
  { name: 'Today', href: '/' },
  { name: 'About', href: '/about' },
  { name: 'Help', href: '/help' },
  { name: 'Contact', href: '/contact' },
  { name: 'Unsubscribe', href: '/help#unsubscribe' },
];

const LEGAL = [
  { name: 'Terms', href: '/terms' },
  { name: 'Privacy', href: '/privacy' },
  { name: 'Cookies', href: '/cookies' },
];

const link = 'hover:text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export function Footer() {
  return (
    <footer className="bg-paper text-ink border-t-[3px] border-ink">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <p className="font-display font-extrabold text-2xl tracking-[-0.02em]">YourAIbrief</p>
        <p className="font-serif italic text-lg text-ink-2 mt-1">The AI news worth knowing, before your coffee cools.</p>

        <nav aria-label="Footer" className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-muted">
          {LINKS.map((l) => (
            <Link key={l.name} href={l.href} className={link}>
              {l.name}
            </Link>
          ))}
          <a href="mailto:hello@youraibrief.com" className={link}>
            hello@youraibrief.com
          </a>
        </nav>

        <div className="mt-6 pt-4 border-t border-rule flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
          <span>© {new Date().getFullYear()} YourAIbrief</span>
          {LEGAL.map((l) => (
            <Link key={l.name} href={l.href} className={link}>
              {l.name}
            </Link>
          ))}
        </div>
      </div>
    </footer>
  );
}
