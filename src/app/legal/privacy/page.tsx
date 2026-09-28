import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy — Aether',
  description: 'How Aether collects, uses, and protects your data.',
};

const UPDATED = 'September 11, 2026';

export default function PrivacyPage() {
  return (
    <article className="prose-aether">
      <h1 className="text-2xl font-medium tracking-tight mb-2">Privacy Policy</h1>
      <p className="text-xs text-slate-400 dark:text-[#5a5a5a] mb-10">Last updated {UPDATED}</p>

      <div className="space-y-8 text-sm leading-relaxed text-slate-600 dark:text-[#b4b4b4]">
        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">1. Overview</h2>
          <p>
            This Privacy Policy explains how Aether collects, uses, and shares information when you use
            the Service. We aim to collect as little as possible and to be transparent about what we do
            with it.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">2. Information we collect</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li><strong className="text-slate-900 dark:text-[#ededed]">Account data:</strong> name, email address, and authentication identifiers.</li>
            <li><strong className="text-slate-900 dark:text-[#ededed]">Usage data:</strong> messages sent, tokens processed, and approximate latency, used for quotas and diagnostics.</li>
            <li><strong className="text-slate-900 dark:text-[#ededed]">Content:</strong> the prompts, files, and messages you submit, stored so you can revisit your conversations.</li>
            <li><strong className="text-slate-900 dark:text-[#ededed]">Technical data:</strong> IP address and basic device information for security and rate limiting.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">3. How we use information</h2>
          <p>
            We use your information to operate and secure the Service, generate responses, enforce plan
            limits, provide support, and improve reliability. We do not sell your personal information.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">4. Third-party processors</h2>
          <p>
            To generate responses, your prompts are transmitted to third-party model providers
            (for example, Groq, Cerebras, and OpenRouter). Authentication and database hosting may be
            provided by Supabase, and payments by Stripe. Each processor handles data under its own terms.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">5. Data retention</h2>
          <p>
            We retain conversations until you delete them or close your account. Usage logs are retained
            for a limited period for billing and abuse-prevention purposes.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">6. Security</h2>
          <p>
            We use industry-standard measures, including encryption in transit and access controls, to
            protect your data. No method of transmission or storage is completely secure, so we cannot
            guarantee absolute security.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">7. Your rights</h2>
          <p>
            Depending on where you live, you may have the right to access, correct, export, or delete
            your personal information, and to object to certain processing. You can manage most of this
            from your account settings, or contact us using the details below.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">8. Children&apos;s privacy</h2>
          <p>
            The Service is not directed to children under 13. We do not knowingly collect personal
            information from children. If you believe a child has provided us data, please contact us so
            we can remove it.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">9. Changes to this policy</h2>
          <p>
            We may update this policy from time to time. Material changes will be reflected by the
            &quot;Last updated&quot; date above.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">10. Contact</h2>
          <p>
            For privacy questions or requests, email{' '}
            <a href="mailto:privacy@aether.app" className="underline hover:text-slate-900 dark:hover:text-[#ededed]">
              privacy@aether.app
            </a>.
          </p>
        </section>
      </div>
    </article>
  );
}