import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What the Aether gateway records, what it forwards, and what it keeps.',
};

const UPDATED = 'October 22, 2026';

/**
 * The privacy policy.
 *
 * It is written to match what the service does. A request is forwarded to the
 * provider the gateway routes it to, and what we keep is the count and the
 * metadata around that call. The prompt and the response are not stored on our
 * side.
 */

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: '1. Overview',
    body: (
      <>
        <p>
          This Privacy Policy explains what the Aether gateway records, what it
          forwards, and what it keeps. Aether is an API gateway: it forwards
          requests to third-party model providers on behalf of your application
          and meters the tokens those requests consume.
        </p>
      </>
    ),
  },
  {
    title: '2. What we record',
    body: (
      <>
        <ul className="space-y-3">
          <li>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              Account data.
            </span>{' '}
            Your name, your email address, and the identifiers that link your
            account to its keys and its usage records.
          </li>
          <li>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              Metering data.
            </span>{' '}
            The token counts the provider reports for a call, split into prompt
            and completion tokens, along with the number of requests. These
            figures are what the plan allowance is checked against.
          </li>
          <li>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              Request metadata.
            </span>{' '}
            The model id you asked for, the provider that served the call, the
            model that provider ran, the endpoint, the timestamp, the status
            code, the latency, and whether a failover happened. When a request
            fails, the error message from the provider is recorded with it.
          </li>
          <li>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              Technical data.
            </span>{' '}
            Your IP address and basic device information, used for security and
            for rate limiting.
          </li>
          <li>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              API keys.
            </span>{' '}
            A hash of each key, a short display prefix, the label you gave it,
            and the time it was last used. The key itself is shown once, at
            creation, and is not stored.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: '3. What we do not store',
    body: (
      <>
        <p>
          A gateway has no reason to keep the text of a request, so it does not.
          The prompt you send and the response the model returns are passed
          between the provider and your application. We store the token counts
          and the metadata listed above, not the content.
        </p>
        <p>
          That means there is no history of your prompts for you to revisit,
          because there is no history of them at all. The daily totals and the
          request log in the dashboard are built from the metering records.
        </p>
      </>
    ),
  },
  {
    title: '4. Where your content goes',
    body: (
      <>
        <p>
          The content of a request, including the prompt, is transmitted to the
          third-party model provider that the gateway routes it to. That
          provider handles the content under its own terms and privacy policy,
          and we do not control how it does so. The list of providers that are
          live is published in the model catalogue.
        </p>
        <p>
          Authentication and database hosting may be provided by Supabase, and
          payments by Stripe. Each processor handles data under its own terms.
        </p>
      </>
    ),
  },
  {
    title: '5. How the information is used',
    body: (
      <>
        <p>
          We use the information to operate and secure the Service, to route
          requests, to enforce the plan allowance, to bill paid plans, to
          provide support, and to improve reliability. We do not sell your
          personal information.
        </p>
      </>
    ),
  },
  {
    title: '6. Data retention',
    body: (
      <>
        <p>
          Metering and request records are retained for a limited period for
          billing and abuse-prevention purposes, and are then deleted or
          aggregated into totals. Account records are kept while the account
          exists. Closing the account removes the account row, its keys, and
          its usage records.
        </p>
      </>
    ),
  },
  {
    title: '7. Security',
    body: (
      <>
        <p>
          We use industry-standard measures, including encryption in transit and
          access controls, to protect your data. API keys are stored as hashes,
          so a copy of the database does not yield a usable key. No method of
          transmission or storage is completely secure, so we cannot guarantee
          absolute security.
        </p>
      </>
    ),
  },
  {
    title: '8. Your rights',
    body: (
      <>
        <p>
          Depending on where you live, you may have the right to access,
          correct, export, or delete your personal information, and to object
          to certain processing. You can correct your name and email address
          from account settings. For anything else, contact us using the
          details below.
        </p>
      </>
    ),
  },
  {
    title: '9. Children&apos;s privacy',
    body: (
      <>
        <p>
          The Service is not directed to children under 13. We do not knowingly
          collect personal information from children. If you believe a child has
          provided us data, please contact us so we can remove it.
        </p>
      </>
    ),
  },
  {
    title: '10. Changes to this policy',
    body: (
      <>
        <p>
          We may update this policy from time to time. Material changes will be
          reflected by the &quot;Last updated&quot; date above.
        </p>
      </>
    ),
  },
  {
    title: '11. Contact',
    body: (
      <>
        <p>
          For privacy questions or requests, email{' '}
          <a
            href="mailto:privacy@aether.app"
            className="underline transition-opacity hover:opacity-70"
            style={{ color: 'var(--accent)' }}
          >
            privacy@aether.app
          </a>
          .
        </p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <article>
      <header className="mb-12">
        <p
          className="text-[11px] font-mono uppercase tracking-wider mb-3"
          style={{ color: 'var(--accent)' }}
        >
          Legal
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-3">
          Privacy Policy
        </h1>
        <p
          className="text-[12px] font-mono uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          Last updated {UPDATED}
        </p>
      </header>

      <div className="space-y-10">
        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h2 className="font-display text-[17px] font-semibold tracking-tight mb-3">
              {section.title}
            </h2>
            <div
              className="space-y-3 text-[14.5px] leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {section.body}
            </div>
          </section>
        ))}
      </div>
    </article>
  );
}
