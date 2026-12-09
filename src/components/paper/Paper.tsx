import type { ReactNode } from 'react';

// The newspaper look's page frame. Every PR3a page is one of two shapes:
// a reading page (headline, standfirst, rule, then text) or a short notice
// (one small column for a single job, like signing in or unsubscribing).

export function PaperPage({
  title,
  standfirst,
  meta,
  children,
}: {
  title: ReactNode;
  standfirst?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="bg-paper text-ink min-h-[70vh]">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 pt-12 sm:pt-16 pb-20">
        <header className="pb-8 border-b border-ink">
          <h1 className="font-display font-bold text-[40px] sm:text-[52px] leading-[1.04] tracking-[-0.02em] text-balance [overflow-wrap:break-word]">
            {title}
          </h1>
          {standfirst && <p className="font-serif text-xl sm:text-[22px] leading-normal text-ink-2 mt-4 max-w-2xl">{standfirst}</p>}
          {meta && <p className="text-sm text-muted mt-4">{meta}</p>}
        </header>
        <div className="pt-10">{children}</div>
      </div>
    </main>
  );
}

export function PaperNotice({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <main className="bg-paper text-ink min-h-[70vh] px-5 py-14 sm:py-20">
      <div className={`${wide ? 'max-w-xl' : 'max-w-md'} mx-auto border-t-[3px] border-ink pt-8`}>{children}</div>
    </main>
  );
}

export function NoticeTitle({ children }: { children: ReactNode }) {
  return <h1 className="font-display font-bold text-[34px] leading-[1.08] tracking-[-0.015em] text-balance">{children}</h1>;
}

export function NoticeText({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`font-serif text-lg leading-relaxed text-ink-2 mt-3 ${className}`}>{children}</p>;
}

// Errors and confirmations, in words first; colour is only a second signal.
export function Callout({ tone, children, role }: { tone: 'error' | 'done'; children: ReactNode; role?: 'alert' | 'status' }) {
  const bar = tone === 'error' ? 'border-accent' : 'border-good';
  return (
    <div role={role ?? (tone === 'error' ? 'alert' : 'status')} className={`border-l-4 ${bar} bg-paper-2 px-4 py-3 text-[15px] text-ink`}>
      {children}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-muted text-sm">
      <span aria-hidden="true" className="w-4 h-4 border-2 border-rule border-t-ink rounded-full animate-spin motion-reduce:animate-none" />
      {label}
    </span>
  );
}
