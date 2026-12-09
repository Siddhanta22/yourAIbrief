import type { Metadata } from 'next';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = {
  title: 'Terms of Service · YourAIbrief',
};

export default function TermsPage() {
  return (
    <PaperPage title="Terms of Service" meta="Last updated: July 2026">
      <div className="prose-paper">
        <h2>Using YourAIbrief</h2>
        <p>
          YourAIbrief is a free newsletter service that curates AI-related news based on the
          topics you select. By subscribing, you agree to receive periodic emails at the
          frequency and time you choose during sign-up.
        </p>
        <h2>Your account</h2>
        <p>
          You're responsible for the accuracy of the information you provide and for keeping
          access to your email account secure, since sign-in codes are sent there. You may
          cancel your subscription at any time.
        </p>
        <h2>Content</h2>
        <p>
          Newsletter content is curated from third-party news sources. We do our best to
          surface relevant, high-quality articles, but we don't control or vouch for the
          accuracy of external content we link to.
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
