'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Activity, ArrowRight, Mail, Radio } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';

/**
 * The contact page.
 *
 * The form still opens the visitor's mail client with the message filled in,
 * which keeps the page working without a server endpoint. The channels are
 * about running a gateway: a provider outage, a key that stopped working, a
 * bill that looks wrong.
 */

const CHANNELS = [
  {
    label: 'Support',
    email: 'support@aether.app',
    what: 'Keys that stopped working, requests that fail, usage that looks wrong.',
  },
  {
    label: 'General',
    email: 'hello@aether.app',
    what: 'Questions about the gateway, partnerships, and anything else.',
  },
  {
    label: 'Privacy',
    email: 'privacy@aether.app',
    what: 'Questions about what we record and what we forward.',
  },
  {
    label: 'Legal',
    email: 'legal@aether.app',
    what: 'The terms of service and the privacy policy.',
  },
];

export default function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(`Aether gateway inquiry from ${name || 'a visitor'}`);
    const body = encodeURIComponent(`${message}\n\n${name || 'A visitor'}\n${email}`);
    window.location.href = `mailto:support@aether.app?subject=${subject}&body=${body}`;
    setSent(true);
  };

  const inputClass =
    'w-full rounded-xl px-3.5 py-2.5 text-sm transition-colors';

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-color)',
    color: 'var(--text-primary)',
  };

  return (
    <GatewayShell>
      <div className="py-14 sm:py-20">
        <header className="max-w-2xl mb-12">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Contact
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-4">
            Tell us what broke
          </h1>
          <p
            className="text-sm sm:text-base leading-relaxed max-w-[58ch]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Send the details below and the message opens in your mail client. If
            a key is failing, include the request id from the response header and
            the time you sent it. That is usually enough to find the request.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14">
          {/* ------------------------------------------------------ form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="name"
                className="block text-[11px] font-mono uppercase tracking-wider mb-2"
                style={{ color: 'var(--text-muted)' }}
              >
                Name
              </label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                style={inputStyle}
              />
            </div>
            <div>
              <label
                htmlFor="email"
                className="block text-[11px] font-mono uppercase tracking-wider mb-2"
                style={{ color: 'var(--text-muted)' }}
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                style={inputStyle}
              />
            </div>
            <div>
              <label
                htmlFor="message"
                className="block text-[11px] font-mono uppercase tracking-wider mb-2"
                style={{ color: 'var(--text-muted)' }}
              >
                Message
              </label>
              <textarea
                id="message"
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={6}
                className={`${inputClass} resize-none`}
                style={inputStyle}
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-contrast)',
                boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
              }}
            >
              Send message
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            {sent && (
              <p className="text-xs" role="status" style={{ color: 'var(--text-muted)' }}>
                Your mail client should be opening now.
              </p>
            )}
          </form>

          {/* --------------------------------------------------- channels */}
          <div className="space-y-8">
            <section>
              <h2
                className="text-[11px] font-mono uppercase tracking-wider mb-4"
                style={{ color: 'var(--text-muted)' }}
              >
                Direct channels
              </h2>
              <ul className="space-y-3">
                {CHANNELS.map((channel) => (
                  <li
                    key={channel.email}
                    className="aether-card p-4 flex items-start gap-3"
                  >
                    <Mail
                      className="w-4 h-4 mt-0.5 shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-1">
                        <span className="text-[13px] font-medium">{channel.label}</span>
                        <a
                          href={`mailto:${channel.email}`}
                          className="font-mono text-[12.5px] hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          {channel.email}
                        </a>
                      </div>
                      <p
                        className="text-[12.5px] leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {channel.what}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section
              className="rounded-2xl border p-5"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-surface)',
              }}
            >
              <div className="flex items-center gap-2.5 mb-3">
                <Radio
                  className="w-4 h-4"
                  style={{ color: 'var(--accent)' }}
                  aria-hidden="true"
                />
                <h2 className="font-display text-[15px] font-semibold">
                  Checking the status yourself
                </h2>
              </div>
              <p
                className="text-[13.5px] leading-relaxed mb-4"
                style={{ color: 'var(--text-secondary)' }}
              >
                Backends are added, disabled, and reprioritised by an operator,
                so the list of live providers changes over time. Two pages show
                the current state.
              </p>
              <ul className="space-y-2.5">
                <li className="flex items-start gap-2.5">
                  <Activity
                    className="w-3.5 h-3.5 mt-1 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                  <span
                    className="text-[13px] leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    The{' '}
                    <Link href="/models" style={{ color: 'var(--accent)' }}>
                      model catalogue
                    </Link>{' '}
                    lists every backend that is live right now.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Activity
                    className="w-3.5 h-3.5 mt-1 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                  <span
                    className="text-[13px] leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    The{' '}
                    <Link href="/dashboard/usage" style={{ color: 'var(--accent)' }}>
                      usage page
                    </Link>{' '}
                    in your dashboard shows every recent request with its latency,
                    status, and the model that answered it.
                  </span>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </div>
    </GatewayShell>
  );
}
