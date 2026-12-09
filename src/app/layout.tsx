import type { Metadata, Viewport } from 'next';
import { Fraunces, Inter, Newsreader } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers/Providers';
import { Navigation } from '@/components/layout/Navigation';
import { Footer } from '@/components/layout/Footer';
import { Toaster } from 'react-hot-toast';
import { siteUrl } from '@/lib/siteUrl';
// Ensure styled-jsx is included in the server bundle on Vercel
// (removed) explicit styled-jsx import; not needed and breaks server build

const inter = Inter({ subsets: ['latin'] });
// Newspaper look: Fraunces for headlines, Newsreader for reading (tokens in globals.css).
const fraunces = Fraunces({ subsets: ['latin'], axes: ['opsz'], variable: '--font-fraunces', display: 'swap' });
const newsreader = Newsreader({ subsets: ['latin'], axes: ['opsz'], style: ['normal', 'italic'], variable: '--font-newsreader', display: 'swap' });

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export const metadata: Metadata = {
  title: 'YourAIbrief - Your Daily AI Intelligence',
  description: 'Stay ahead with curated AI news, breakthroughs, and insights delivered to your inbox daily. Personalized content for researchers, developers, and AI enthusiasts.',
  keywords: 'AI, artificial intelligence, machine learning, newsletter, tech news, AI research, deep learning',
  authors: [{ name: 'YourAIbrief Team' }],
  creator: 'YourAIbrief Platform',
  publisher: 'YourAIbrief',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  metadataBase: new URL(siteUrl()),
  openGraph: {
    title: 'YourAIbrief - Your Daily AI Intelligence',
    description: 'Stay ahead with curated AI news, breakthroughs, and insights delivered to your inbox daily.',
    url: '/',
    siteName: 'YourAIbrief',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'YourAIbrief - Your Daily AI Intelligence',
    description: 'Stay ahead with curated AI news, breakthroughs, and insights delivered to your inbox daily.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`h-full ${fraunces.variable} ${newsreader.variable}`} suppressHydrationWarning>
      <body className={`${inter.className} min-h-full antialiased`}>
        <Providers>
          <Navigation />
          {children}
          <Footer />
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 4000,
              style: {
                background: 'var(--toast-bg)',
                color: 'var(--toast-color)',
                border: '1px solid var(--toast-border)',
              },
              success: {
                iconTheme: {
                  primary: '#10b981',
                  secondary: '#ffffff',
                },
              },
              error: {
                iconTheme: {
                  primary: '#ef4444',
                  secondary: '#ffffff',
                },
              },
            }}
          />
        </Providers>
      </body>
    </html>
  );
} 