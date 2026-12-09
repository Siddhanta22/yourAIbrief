import type { Metadata } from 'next';
import { PaperPage } from '@/components/paper/Paper';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy Policy · YourAIbrief',
};

export default function PrivacyPage() {
  return (
    <PaperPage title="Privacy Policy" meta="Last updated: July 2026">
      <div className="prose-paper">
        <h2>Information we collect</h2>
        <p>
          When you subscribe to YourAIbrief, we collect the email address, name, and content
          preferences (topics, delivery frequency, and preferred delivery time) you provide.
          If you sign in with Google, we receive your name, email address, and profile image
          from Google in line with the permissions you grant during sign-in.
        </p>
        <h2>How we use it</h2>
        <p>
          We use this information to send the newsletters you've signed up for, personalize
          content to your selected interests, and operate your account (sign-in, preferences,
          and dashboard). We do not sell your personal information to third parties.
        </p>
        <h2>Third-party services</h2>
        <p>
          We use Resend to deliver emails, Google for optional sign-in, and public news feeds to source
          article content for curation. Each of these providers processes data only as needed
          to perform their respective service for us.
        </p>
        <h2>Your choices</h2>
        <p>
          You can update your preferences at any time from your dashboard, or unsubscribe
          instantly from the link in any email or via our{' '}
          <Link href="/unsubscribe">
            unsubscribe page
          </Link>
          . Unsubscribing stops future newsletters and deactivates your account; you can restart it from your
          dashboard. To delete your data, email{' '}
          <a href="mailto:hello@youraibrief.com">
            hello@youraibrief.com
          </a>{' '}
          and we’ll remove it.
        </p>
        <h2>Contact us</h2>
        <p>
          Questions about this policy or your data? Reach us at{' '}
          <a href="mailto:hello@youraibrief.com">
            hello@youraibrief.com
          </a>
          .
        </p>
      </div>
    </PaperPage>
  );
}
