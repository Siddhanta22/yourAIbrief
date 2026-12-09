import type { Metadata } from 'next';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = {
  title: 'Cookie Policy · YourAIbrief',
};

export default function CookiesPage() {
  return (
    <PaperPage title="Cookie Policy" meta="Last updated: July 2026">
      <div className="prose-paper">
        <h2>Essential cookies</h2>
        <p>
          YourAIbrief uses a single essential, secure session cookie to keep you signed in
          after you sign in with a code we email you. This cookie is
          required for the dashboard and preferences pages to work, and it's removed when you
          sign out or it expires.
        </p>
        <h2>Preferences</h2>
        <p>
          We store your light/dark theme choice locally in your browser so it's remembered on
          your next visit. This isn't sent to our servers.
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
