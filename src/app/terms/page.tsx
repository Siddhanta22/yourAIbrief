import type { Metadata } from 'next';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = {
  title: 'Terms of Service · YourAIbrief',
};

export default function TermsPage() {
  return (
    <PaperPage title="Terms of Service" meta="Last updated: December 2026">
      <div className="prose-paper">
        <h2>Using YourAIbrief</h2>
        <p>
          YourAIbrief is a free email brief of AI news, shaped by the topics and settings you choose. By subscribing,
          you agree to get emails as often, and at the time, you pick.
        </p>
        <h2>Your account</h2>
        <p>
          Keep the details you give us accurate and your email account secure, since sign-in codes are sent there. You
          can unsubscribe at any time.
        </p>
        <h2>Content</h2>
        <p>
          The news comes from third-party outlets, and every story links to the original reporting. Some summaries and
          explanations are written with the help of AI from that reporting. We check the setup, not every line, so the
          original article is always the source of truth. We don’t control or vouch for the accuracy of the outlets we
          link to.
        </p>
        <h2>Changes</h2>
        <p>
          We may update these terms as the product evolves. Continued use of YourAIbrief after
          a change means you accept the updated terms.
        </p>
        <h2>Contact us</h2>
        <p>
          Questions about these terms? Reach us at{' '}
          <a href="mailto:hello@youraibrief.com">
            hello@youraibrief.com
          </a>
          .
        </p>
      </div>
    </PaperPage>
  );
}
