import Link from 'next/link';
import { GatewayShell } from '@/components/site/GatewayShell';

export const metadata = {
  title: 'Security · Aether',
  description: 'How Aether handles your keys, your requests and your data.',
};

const ITEMS = [
  {
    q: 'How are API keys stored?',
    a: 'A key is shown once, when you create it. We keep only a hash, so not even we can read it back. Revoke a key from the dashboard and it stops working on the next request.',
  },
  {
    q: 'Do you keep my prompts?',
    a: 'Usage records hold token counts, latency, status and the model that answered. Request and response bodies are not stored for API traffic.',
  },
  {
    q: 'How is traffic protected?',
    a: 'Everything is served over TLS. Each key is rate-limited on its own, and requests are checked against your plan before they reach a backend.',
  },
  {
    q: 'How do I sign in?',
    a: 'With GitHub, an email and password, or a one-time magic link. Sessions are handled by Supabase Auth.',
  },
  {
    q: 'Found a problem?',
    a: 'Tell us through the contact page. We read every report and reply to the person who sent it.',
  },
];

export default function SecurityPage() {
  return (
    <GatewayShell width="narrow">
      <section className="pt-20 sm:pt-28 pb-14">
        <p className="cine-eyebrow mb-6">Security</p>
        <h1 className="cine-title text-5xl sm:text-6xl">
          Your keys stay <span className="cine-serif">yours.</span>
        </h1>
      </section>

      <div className="cine-rule" />

      <dl>
        {ITEMS.map((item) => (
          <div key={item.q} className="reveal py-10 border-b" style={{ borderColor: 'var(--border-color)' }}>
            <dt className="font-display text-xl font-medium tracking-[-0.015em] mb-3">{item.q}</dt>
            <dd className="text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {item.a}
            </dd>
          </div>
        ))}
      </dl>

      <div className="py-20 flex gap-3">
        <Link href="/contact" className="btn btn-primary">Report an issue</Link>
        <Link href="/legal/privacy" className="btn btn-ghost">Privacy policy</Link>
      </div>
    </GatewayShell>
  );
}
