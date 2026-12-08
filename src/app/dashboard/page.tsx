'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { User, Clock, Settings, CalendarDays, Send, ChevronRight } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import type { ReaderSummary } from '@/lib/readerSummary';

interface PastIssue {
  id: string;
  title: string;
  summary: string | null;
  publishedAt: string;
  articleCount: number;
}

type SessionUserWithId = {
  id?: string;
  email?: string | null;
  name?: string | null;
};

interface UserData {
  email: string;
  name: string;
  isActive: boolean;
  emailConfirmed: boolean;
  brief: ReaderSummary;
  stats: {
    newslettersReceived: number;
    memberSince: string;
    lastDelivery: string | null;
  };
}

function formatDate(value: string | null): string {
  if (!value) return 'Not yet sent';
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatIssueDate(value: string): string {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function DashboardPage() {
  const router = useRouter();
  const { data: session, status, update } = useSession();
  const [user, setUser] = useState<UserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [pastIssues, setPastIssues] = useState<PastIssue[]>([]);
  const [loadError, setLoadError] = useState('');
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState('');

  // One click, same settings: signing in already proved the address.
  const restart = async () => {
    setRestarting(true);
    setRestartError('');
    try {
      const res = await fetch('/api/user/restart', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || 'That didn’t work. Please try again.');
      setUser((u) => (u ? { ...u, isActive: true } : u));
      await update(); // the homepage now knows they're a reader again
    } catch (error) {
      setRestartError(error instanceof Error ? error.message : 'That didn’t work. Please try again.');
    } finally {
      setRestarting(false);
    }
  };

  useEffect(() => {
    // Wait for session to load
    if (status === 'loading') {
      return;
    }

    // Redirect if not authenticated or session/user is missing
    if (status !== 'authenticated' || !session?.user) {
      router.push('/');
      setLoading(false);
      return;
    }

    // At this point, we know session and session.user are defined
    const sessionUser = session.user as SessionUserWithId;

    const fetchUserData = async () => {
      try {
        const response = await fetch('/api/user/preferences');
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) {
          setLoadError(data.message || `We couldn't load your account (error ${response.status}).`);
          return;
        }
        setUser({
          email: sessionUser.email ?? '',
          name: data.name ?? '',
          isActive: data.isActive ?? true,
          emailConfirmed: data.emailConfirmed ?? false,
          brief: data.brief,
          stats: {
            newslettersReceived: data.stats?.newslettersReceived ?? 0,
            memberSince: data.stats?.memberSince ?? new Date().toISOString(),
            lastDelivery: data.stats?.lastDelivery ?? null,
          },
        });
      } catch (error) {
        console.error('Error fetching user data:', error);
        setLoadError("We couldn't load your account. Check your connection and try again.");
      } finally {
        setLoading(false);
      }
    };

    const fetchHistory = async () => {
      try {
        const response = await fetch('/api/newsletter/history');
        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            setPastIssues(data.newsletters ?? []);
          }
        }
      } catch (error) {
        console.error('Error fetching newsletter history:', error);
      }
    };

    fetchUserData();
    fetchHistory();
  }, [status, session, router]);


  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 dark:from-neutral-900 dark:to-neutral-800 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 dark:border-primary-400"></div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md text-center space-y-4">
          <p className="text-gray-900 dark:text-neutral-100 font-medium">{loadError}</p>
          <button onClick={() => window.location.reload()} className="btn-primary">
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return null; // Will redirect
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 dark:from-neutral-900 dark:to-neutral-800">
      {/* Header */}
      <header className="bg-white dark:bg-neutral-900 shadow-sm border-b dark:border-neutral-700">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-center items-center h-16">
            <div className="flex items-center">
              <Logo className="w-8 h-8 mr-3" />
              <h1 className="text-xl font-bold text-gray-900 dark:text-neutral-100">YourAIbrief Dashboard</h1>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Welcome Section */}
        <div className="bg-white dark:bg-neutral-800 rounded-lg shadow-sm p-6 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-neutral-100 mb-2">
            Welcome back, {user.name || user.email?.split('@')[0] || 'User'}! 👋
          </h2>
          <p className="text-gray-600 dark:text-neutral-400">
            Here's your AI intelligence summary and preferences.
          </p>
        </div>

        {!user.isActive && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-6 mb-8">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-neutral-100 mb-1">Your brief is stopped</h3>
            <p className="text-gray-700 dark:text-neutral-300 mb-4">
              You unsubscribed, so we’re not sending anything. Restart it and it picks up with the same settings: {user.brief.schedule}.
            </p>
            <button onClick={restart} disabled={restarting} className="btn-primary disabled:opacity-50">
              {restarting ? 'Restarting…' : 'Restart my brief'}
            </button>
            {restartError && (
              <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
                {restartError}
              </p>
            )}
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white dark:bg-neutral-800 rounded-lg shadow-sm p-6">
            <div className="flex items-center">
              <Send className="w-8 h-8 text-blue-600 dark:text-primary-400 mr-3" />
              <div>
                <p className="text-sm font-medium text-gray-600 dark:text-neutral-400">Newsletters Received</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-neutral-100">{user.stats.newslettersReceived}</p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-800 rounded-lg shadow-sm p-6">
            <div className="flex items-center">
              <CalendarDays className="w-8 h-8 text-green-600 dark:text-green-400 mr-3" />
              <div>
                <p className="text-sm font-medium text-gray-600 dark:text-neutral-400">Member Since</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-neutral-100">{formatDate(user.stats.memberSince)}</p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-800 rounded-lg shadow-sm p-6">
            <div className="flex items-center">
              <Clock className="w-8 h-8 text-purple-600 dark:text-secondary-400 mr-3" />
              <div>
                <p className="text-sm font-medium text-gray-600 dark:text-neutral-400">Last Delivery</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-neutral-100">{formatDate(user.stats.lastDelivery)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* User Info */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-neutral-800 rounded-lg shadow-sm p-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-neutral-100 mb-4 flex items-center">
              <User className="w-5 h-5 mr-2" />
              Account Information
            </h3>
            <div className="space-y-3">
              <div>
                <label className="text-sm font-medium text-gray-600 dark:text-neutral-400">Email</label>
                <p className="text-gray-900 dark:text-neutral-100">{user.email}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600 dark:text-neutral-400">Name</label>
                <p className="text-gray-900 dark:text-neutral-100">{user.name || 'Not provided'}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600 dark:text-neutral-400">Status</label>
                <p className={`text-sm ${!user.isActive ? 'text-red-600 dark:text-red-400' : user.emailConfirmed ? 'text-green-600 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {!user.isActive ? 'Unsubscribed' : user.emailConfirmed ? 'Active' : 'Waiting for you to confirm your email'}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-800 rounded-lg shadow-sm p-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-neutral-100 mb-4 flex items-center">
              <Settings className="w-5 h-5 mr-2" />
              Your brief
            </h3>
            <dl className="space-y-3">
              {(
                [
                  ['Level', user.brief.level],
                  ['More of', user.brief.more.join(', ') || 'Nothing turned up'],
                  ['Less of', user.brief.less.join(', ') || 'Nothing turned down'],
                  ['Length', user.brief.length],
                  ['Delivery', user.brief.schedule],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm font-medium text-gray-600 dark:text-neutral-400">{label}</dt>
                  <dd className="text-gray-900 dark:text-neutral-100">{value}</dd>
                </div>
              ))}
            </dl>
            {user.isActive && (
              <a href="/api/user/manage" className="btn-primary inline-block mt-5">
                Manage your brief →
              </a>
            )}
          </div>
        </div>

        {/* Past Issues */}
        {pastIssues.length > 0 && (
          <div className="bg-white dark:bg-neutral-800 rounded-lg shadow-sm p-6 mt-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-neutral-100 mb-4 flex items-center">
              <Send className="w-5 h-5 mr-2" />
              Past Issues
            </h3>
            <div className="divide-y divide-gray-100 dark:divide-neutral-700">
              {pastIssues.map((issue) => (
                <button
                  key={issue.id}
                  onClick={() => router.push(`/newsletter/${issue.id}`)}
                  className="w-full flex items-center justify-between py-3 text-left hover:bg-gray-50 dark:hover:bg-neutral-700/50 rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-neutral-100">{issue.title}</p>
                    <p className="text-xs text-gray-500 dark:text-neutral-500">
                      {formatIssueDate(issue.publishedAt)} • {issue.articleCount} articles
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400" />
                </button>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
