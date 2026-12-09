import type { Metadata } from 'next';
import Link from 'next/link';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = {
  title: 'Help · YourAIbrief',
};

const FAQS = [
  {
    q: 'How often do you send newsletters?',
    a: 'You choose - daily, weekly, or monthly - along with a preferred delivery time, from your dashboard.',
  },
  {
    q: 'Is the newsletter free?',
    a: 'Yes, YourAIbrief is completely free to subscribe to.',
  },
  {
    q: 'How do I change my topics or delivery time?',
    a: 'Use “Manage preferences” at the bottom of any brief, or sign in and choose “Manage your brief”. You can set each topic to More, Normal or Less, switch sections off, and change your level, length and delivery time.',
  },
  {
    q: 'How do I sign in?',
    a: "Enter your email on the sign-in page and we'll email you a 6-digit code. No password needed.",
  },
  {
    id: 'unsubscribe',
    q: 'Can I unsubscribe anytime?',
    a: 'Yes - click “Unsubscribe” at the bottom of any brief. It takes effect immediately. Signed in? Choose “Manage your brief” on your dashboard to pause or leave.',
  },
];

export default function HelpPage() {
  return (
    <PaperPage title="Help" standfirst="Answers to common questions about YourAIbrief.">
      <div className="divide-y divide-rule">
        {FAQS.map((item) => (
          <section key={item.q} id={'id' in item ? item.id : undefined} className="py-6 first:pt-0 scroll-mt-32">
            <h2 className="font-display font-bold text-[22px] leading-snug">{item.q}</h2>
            <p className="font-serif text-lg leading-relaxed text-ink-2 mt-2">{item.a}</p>
          </section>
        ))}
      </div>

      <div className="mt-10 pt-8 border-t border-ink flex flex-wrap items-center gap-x-6 gap-y-4">
        <p className="font-serif text-lg text-ink-2">Still need help?</p>
        <Link href="/contact" className="btn-line">
          Contact us
        </Link>
      </div>
    </PaperPage>
  );
}
