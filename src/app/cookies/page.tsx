import type { Metadata } from 'next';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = {
  title: 'Cookie Policy · YourAIbrief',
};

export default function CookiesPage() {
  return (
    <PaperPage title="Cookie Policy" meta="Last updated: December 2026">
      <div className="prose-paper">
        <h2>Essential cookies</h2>
        <p>
          One secure session cookie keeps you signed in after you enter the code we email you. Your settings pages need
          it, and it’s removed when you sign out or it expires.
        </p>
        <h2>Saved in your browser</h2>
        <p>
          Your browser remembers a few choices so they stick on your next visit: night mode, Keeping up or Builders,
          Skim, Read or Dive, and whether you closed the sign-up bar on your phone. They stay on your device and are
          never sent to us.
        </p>
        <h2>No tracking or ad cookies</h2>
        <p>
          We don't use advertising or cross-site tracking cookies. We don't share cookie data
          with ad networks.
        </p>
        <h2>Contact us</h2>
        <p>
          Questions about our cookie use? Reach us at{' '}
          <a href="mailto:hello@youraibrief.com">
            hello@youraibrief.com
          </a>
          .
        </p>
      </div>
    </PaperPage>
  );
}
