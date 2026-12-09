import type { Metadata } from 'next';

// The page itself runs in the browser, so its title lives here.
export const metadata: Metadata = { title: 'Your dashboard · YourAIbrief', robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
