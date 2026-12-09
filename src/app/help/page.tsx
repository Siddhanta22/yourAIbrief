import type { Metadata } from 'next';
import Link from 'next/link';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = {
  title: 'Help · YourAIbrief',
};

const FAQS = [
  {
    q: 'How often does it come?',
    a: 'As often as you like: daily, weekly or monthly, at the hour you pick. Change it any time.',
  },
  {
    q: 'Is it free?',
    a: 'Yes. Completely.',
  },
  {
    q: 'How do I change my topics or delivery time?',
    a: 'Tap “Manage preferences” at the bottom of any brief, or sign in and choose “Your brief”. Turn topics up or down, switch sections off, and change how long it runs and when it lands. Every change saves as you make it.',
  },
  {
    q: 'What’s the difference between “I build with it” and “I’m just keeping up”?',
    a: 'Builders get more on new models, tools, research and startups, explained for people who build. Keeping up gets the AI news everyone’s talking about, and what it means for you. Switch any time.',
  },
  {
    q: 'My brief didn’t arrive.',
    a: 'Check spam and Promotions, and add the address your brief comes from to your contacts so it lands where it should. Still nothing? Get in touch below.',
  },
  {
    q: 'How do I sign in?',
    a: 'Enter your email and we’ll send you a 6-digit code. No password to remember.',
  },
  {
    id: 'unsubscribe',
    q: 'Can I unsubscribe anytime?',
    a: 'Yes. Tap “Unsubscribe” at the bottom of any brief and it stops right away. Want a break instead? Sign in, choose “Your brief”, and pause it for two weeks or a month.',
  },
  {
    q: 'How do I change my email or delete my account?',
    a: 'Both live on Your brief. To move your brief to a new address, we send a code to your current one, then one to the new one. To delete everything, choose “Delete my account” at the very bottom and enter the code we email you.',
  },
];

export default function HelpPage() {
  return (
    <PaperPage title="Help" standfirst="Quick answers. Still stuck? Write to us.">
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
