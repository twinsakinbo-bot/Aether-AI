'use client';

import React, { useState } from 'react';
import { CompanyShell } from '@/components/site/CompanyShell';

const CHANNELS = [
  { label: 'General', email: 'hello@aether.app' },
  { label: 'Support', email: 'support@aether.app' },
  { label: 'Privacy', email: 'privacy@aether.app' },
  { label: 'Legal', email: 'legal@aether.app' },
];

export default function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(`Aether inquiry from ${name || 'a visitor'}`);
    const body = encodeURIComponent(`${message}\n\n— ${name} (${email})`);
    window.location.href = `mailto:hello@aether.app?subject=${subject}&body=${body}`;
    setSent(true);
  };

  return (
    <CompanyShell>
      <h1 className="text-2xl font-medium tracking-tight mb-4">Contact</h1>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-[#b4b4b4] mb-10">
        We would love to hear from you. Send a message below or reach a team directly.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="name" className="block text-xs font-medium text-slate-600 dark:text-[#b4b4b4] mb-1.5">
              Name
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
            />
          </div>
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-slate-600 dark:text-[#b4b4b4] mb-1.5">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
            />
          </div>
          <div>
            <label htmlFor="message" className="block text-xs font-medium text-slate-600 dark:text-[#b4b4b4] mb-1.5">
              Message
            </label>
            <textarea
              id="message"
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25 resize-none"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-sm font-medium hover:opacity-90 transition-opacity"
          >
            Send message
          </button>
          {sent && (
            <p className="text-xs text-emerald-500" role="status">
              Opening your email client…
            </p>
          )}
        </form>

        <div>
          <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400 mb-4">
            Direct channels
          </h2>
          <ul className="space-y-3">
            {CHANNELS.map((c) => (
              <li
                key={c.email}
                className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] text-sm"
              >
                <span className="text-slate-600 dark:text-[#b4b4b4]">{c.label}</span>
                <a href={`mailto:${c.email}`} className="text-slate-900 dark:text-[#ededed] hover:underline">
                  {c.email}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </CompanyShell>
  );
}