'use client';

import { useState } from 'react';
import { PaperPage, Callout } from '@/components/paper/Paper';
import { CONTACT_LIMITS } from '@/core/contactLimits';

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

  const label = 'block text-[15px] font-semibold text-ink mb-1.5';

  return (
    <PaperPage
      title="Write to us"
      standfirst="Questions, story tips, or something we got wrong? We read every message and reply to the address you give."
    >
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_16rem] gap-12">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="name" className={label}>Name</label>
            <input type="text" id="name" name="name" value={formData.name} onChange={handleChange} maxLength={CONTACT_LIMITS.name} required autoComplete="name" className="field" />
          </div>
          <div>
            <label htmlFor="email" className={label}>Email</label>
            <input type="email" id="email" name="email" value={formData.email} onChange={handleChange} maxLength={254} required autoComplete="email" className="field" placeholder="you@example.com" />
          </div>
          <div>
            <label htmlFor="subject" className={label}>Subject</label>
            <input type="text" id="subject" name="subject" value={formData.subject} onChange={handleChange} maxLength={CONTACT_LIMITS.subject} required className="field" />
          </div>
          <div>
            <label htmlFor="message" className={label}>Message</label>
            <textarea id="message" name="message" value={formData.message} onChange={handleChange} maxLength={CONTACT_LIMITS.message} minLength={10} required rows={7} className="field font-serif text-lg leading-relaxed" />
          </div>
          {error && (
            <Callout tone="error">
              <p>{error}</p>
              {formData.message && (
                <button type="button" onClick={copyMessage} className="link-ink mt-1 font-semibold">
                  {copied ? 'Copied' : 'Copy my message'}
                </button>
              )}
            </Callout>
          )}
          {sent && (
            <Callout tone="done">Thanks, your message is in. We reply to the address you gave.</Callout>
          )}
          <button type="submit" disabled={isSubmitting} className="btn-red w-full sm:w-auto">
            {isSubmitting ? 'Sending…' : 'Send message'}
          </button>
        </form>

        <aside className="md:border-l md:border-rule md:pl-8 text-[15px] text-ink-2 space-y-6">
          <div>
            <h2 className="font-display font-bold text-lg text-ink">Email</h2>
            <a href="mailto:hello@youraibrief.com" className="link-ink">hello@youraibrief.com</a>
          </div>
          <div>
            <h2 className="font-display font-bold text-lg text-ink">Quick answers</h2>
            <p className="mt-1">
              The brief is free. You pick daily, weekly or monthly and the hour it arrives. Every brief has a one-click
              unsubscribe link.
            </p>
            <a href="/help" className="link-ink inline-block mt-2 font-semibold">More in Help</a>
          </div>
        </aside>
      </div>
    </PaperPage>
  );
}
