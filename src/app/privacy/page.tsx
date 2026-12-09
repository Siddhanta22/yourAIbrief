import type { Metadata } from 'next';
import { PaperPage } from '@/components/paper/Paper';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy Policy · YourAIbrief',
};

export default function PrivacyPage() {
  return (
    <PaperPage title="Privacy Policy" meta="Last updated: December 2026">
      <div className="prose-paper">
        <h2>Information we collect</h2>
        <p>
          When you subscribe, we keep your email address, your name if you give it, and your settings: your topics,
          level, length, and how often and when your brief arrives.
        </p>
        <p>
          We also note when you open a brief, which stories you click, and your 👍/👎 votes and quiz answers. If you
          write to us through the contact form, we keep your message so we can reply.
        </p>
        <h2>How we use it</h2>
        <p>
          To send the briefs you signed up for, shape each one to what you read and vote on, run your account (sign-in
          and settings), and keep the service free of abuse. We don’t sell your personal information, and we don’t
          use it for ads.
        </p>
        <h2>Services we use</h2>
        <p>
          A few providers handle data for us, only as needed to do their job: Resend delivers our emails, Supabase
          stores your account, Vercel runs the website, and Upstash limits repeated requests (it sees IP addresses for
          that). News comes from public feeds and links back to the original reporting.
        </p>
        <h2>Your choices</h2>
        <p>
          Change your settings any time on <Link href="/preferences">Your brief</Link>, reached from “Manage
          preferences” in any brief or from your account once signed in. Unsubscribe instantly from the link in any
          brief or on our <Link href="/unsubscribe">unsubscribe page</Link>; that stops your briefs and switches your
          account off, and you can start again whenever you like. To erase your account and everything we hold about
          you, choose “Delete my account” at the bottom of Your brief: we email you a code to confirm it’s you, and
          once you enter it everything is deleted straight away. You can also email{' '}
          <a href="mailto:hello@youraibrief.com">hello@youraibrief.com</a> and we’ll do it for you.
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
