'use client';

import { useState } from 'react';
import { Mail, MessageSquare, Send, Copy, CheckCircle } from 'lucide-react';
import { CONTACT_LIMITS } from '@/lib/contactLimits';

export default function ContactPage() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    setCopied(false);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success) {
        setSent(true);
        setFormData({ name: '', email: '', subject: '', message: '' });
      } else {
        // The form keeps what they wrote, so nothing is lost.
        setError(data.message || 'Your message didn’t go through. Please copy it and try again.');
      }
    } catch {
      setError('We couldn’t reach the server. Check your connection, then try again. Your message is still here.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(`${formData.subject}\n\n${formData.message}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setSent(false);
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  return (
    <main className="min-h-screen dark:bg-neutral-900">
      {/* Hero Section */}
      <section className="py-20 bg-gradient-to-br from-blue-50 to-purple-50 dark:from-neutral-900 dark:to-neutral-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-4xl md:text-6xl font-bold text-gray-900 dark:text-neutral-100 mb-6">
            Get in Touch
          </h1>
          <p className="text-xl text-gray-600 dark:text-neutral-400 mb-8 max-w-3xl mx-auto">
            Have questions about our AI newsletter? Want to suggest content or collaborate?
            We'd love to hear from you.
          </p>
        </div>
      </section>

      {/* Contact Form Section */}
      <section className="py-20 bg-white dark:bg-neutral-900">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
            {/* Contact Form */}
            <div>
              <h2 className="text-3xl font-bold text-gray-900 dark:text-neutral-100 mb-6">Send us a message</h2>
              <form onSubmit={handleSubmit} className="space-y-6">
                <div>
                  <label htmlFor="name" className="block text-sm font-medium text-gray-700 dark:text-neutral-300 mb-2">
                    Name
                  </label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    maxLength={CONTACT_LIMITS.name}
                    required
                    className="w-full px-4 py-3 border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-gray-900 dark:text-neutral-100 placeholder-gray-400 dark:placeholder-neutral-500 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Your name"
                  />
                </div>
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-gray-700 dark:text-neutral-300 mb-2">
                    Email
                  </label>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    maxLength={254}
                    required
                    className="w-full px-4 py-3 border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-gray-900 dark:text-neutral-100 placeholder-gray-400 dark:placeholder-neutral-500 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="your@email.com"
                  />
                </div>
                <div>
                  <label htmlFor="subject" className="block text-sm font-medium text-gray-700 dark:text-neutral-300 mb-2">
                    Subject
                  </label>
                  <input
                    type="text"
                    id="subject"
                    name="subject"
                    value={formData.subject}
                    onChange={handleChange}
                    maxLength={CONTACT_LIMITS.subject}
                    required
                    className="w-full px-4 py-3 border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-gray-900 dark:text-neutral-100 placeholder-gray-400 dark:placeholder-neutral-500 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="What's this about?"
                  />
                </div>
                <div>
                  <label htmlFor="message" className="block text-sm font-medium text-gray-700 dark:text-neutral-300 mb-2">
                    Message
                  </label>
                  <textarea
                    id="message"
                    name="message"
                    value={formData.message}
                    onChange={handleChange}
                    maxLength={CONTACT_LIMITS.message}
                    minLength={10}
                    required
                    rows={6}
                    className="w-full px-4 py-3 border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-gray-900 dark:text-neutral-100 placeholder-gray-400 dark:placeholder-neutral-500 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Tell us what's on your mind..."
                  />
                </div>
                {error && (
                  <div role="alert" className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300">
                    <p>{error}</p>
                    {formData.message && (
                      <button type="button" onClick={copyMessage} className="mt-2 inline-flex items-center gap-1.5 font-medium underline">
                        <Copy className="w-4 h-4" aria-hidden="true" />
                        {copied ? 'Copied' : 'Copy my message'}
                      </button>
                    )}
                  </div>
                )}
                {sent && (
                  <div role="status" className="rounded-lg border border-green-200 dark:border-green-900 bg-green-50 dark:bg-green-950/40 p-4 text-sm text-green-800 dark:text-green-300 flex gap-2">
                    <CheckCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <p>Thanks! Your message is in. We read every message and reply to the address you gave.</p>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="w-5 h-5 mr-2" />
                      Send Message
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Contact Info */}
            <div>
              <h2 className="text-3xl font-bold text-gray-900 dark:text-neutral-100 mb-6">Contact Information</h2>
              <div className="space-y-6">
                <div className="flex items-start">
                  <Mail className="w-6 h-6 text-blue-600 dark:text-primary-400 mr-4 mt-1" />
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-neutral-100 mb-2">Email</h3>
                    <p className="text-gray-600 dark:text-neutral-400">hello@youraibrief.com</p>
                    <p className="text-sm text-gray-500 dark:text-neutral-500">We read every message</p>
                  </div>
                </div>
                <div className="flex items-start">
                  <MessageSquare className="w-6 h-6 text-blue-600 dark:text-primary-400 mr-4 mt-1" />
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-neutral-100 mb-2">Feedback</h3>
                    <p className="text-gray-600 dark:text-neutral-400">We love hearing from our readers</p>
                    <p className="text-sm text-gray-500 dark:text-neutral-500">Share your thoughts on our content</p>
                  </div>
                </div>
              </div>

              <div className="mt-8 bg-gray-50 dark:bg-neutral-800 rounded-lg p-6">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-neutral-100 mb-4">Frequently Asked Questions</h3>
                <div className="space-y-4">
                  <div>
                    <h4 className="font-medium text-gray-900 dark:text-neutral-100">How often do you send newsletters?</h4>
                    <p className="text-sm text-gray-600 dark:text-neutral-400">Daily, weekly or monthly: you pick the day and the hour when you sign up, and can change them any time.</p>
                  </div>
                  <div>
                    <h4 className="font-medium text-gray-900 dark:text-neutral-100">Is the newsletter free?</h4>
                    <p className="text-sm text-gray-600 dark:text-neutral-400">Yes, it’s free.</p>
                  </div>
                  <div>
                    <h4 className="font-medium text-gray-900 dark:text-neutral-100">Can I unsubscribe anytime?</h4>
                    <p className="text-sm text-gray-600 dark:text-neutral-400">Yes. Every brief has an unsubscribe link at the bottom, and it takes one click.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

    </main>
  );
}