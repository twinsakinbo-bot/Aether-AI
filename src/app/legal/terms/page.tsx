import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Terms of Service — Aether',
  description: 'The terms that govern your use of Aether.',
};

const UPDATED = 'September 11, 2026';

export default function TermsPage() {
  return (
    <article className="prose-aether">
      <h1 className="text-2xl font-medium tracking-tight mb-2">Terms of Service</h1>
      <p className="text-xs text-slate-400 dark:text-[#5a5a5a] mb-10">Last updated {UPDATED}</p>

      <div className="space-y-8 text-sm leading-relaxed text-slate-600 dark:text-[#b4b4b4]">
        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">1. Acceptance of terms</h2>
          <p>
            By accessing or using Aether (&quot;the Service&quot;), you agree to be bound by these
            Terms of Service. If you do not agree, do not use the Service. If you use the Service on
            behalf of an organization, you represent that you have authority to bind that organization.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">2. Description of service</h2>
          <p>
            Aether provides an interface to third-party artificial-intelligence models. Outputs are
            generated automatically and may be inaccurate, incomplete, or unsuitable for a particular
            purpose. You are responsible for reviewing and validating any output before relying on it.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">3. Accounts</h2>
          <p>
            You are responsible for maintaining the confidentiality of your account credentials and for
            all activity that occurs under your account. Notify us promptly of any unauthorized use. You
            must be at least 13 years old (or the minimum age in your jurisdiction) to use the Service.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">4. Acceptable use</h2>
          <p className="mb-2">You agree not to use the Service to:</p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>violate any applicable law or regulation;</li>
            <li>infringe the intellectual-property or privacy rights of others;</li>
            <li>generate or distribute malware, spam, or deceptive content;</li>
            <li>attempt to bypass rate limits, quotas, or security controls;</li>
            <li>process data you do not have the right to process.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">5. Plans and billing</h2>
          <p>
            Paid plans renew automatically until cancelled. Fees are non-refundable except where required
            by law. We may change pricing with reasonable notice. You can cancel at any time from the
            billing page; access continues until the end of the current period.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">6. Intellectual property</h2>
          <p>
            You retain ownership of the content you submit. You grant us a limited license to process
            that content solely to operate the Service. We retain all rights in the Service itself,
            including its software, design, and trademarks.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">7. Disclaimer of warranties</h2>
          <p>
            The Service is provided &quot;as is&quot; and &quot;as available&quot; without warranties of any kind,
            express or implied, including merchantability, fitness for a particular purpose, and
            non-infringement. We do not warrant that the Service will be uninterrupted or error-free.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">8. Limitation of liability</h2>
          <p>
            To the maximum extent permitted by law, Aether will not be liable for any indirect,
            incidental, special, consequential, or punitive damages, or any loss of profits or data,
            arising from your use of the Service.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">9. Changes to these terms</h2>
          <p>
            We may update these Terms from time to time. Material changes will be reflected by the
            &quot;Last updated&quot; date above. Continued use after changes take effect constitutes acceptance.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-2">10. Contact</h2>
          <p>
            Questions about these Terms? Contact us at{' '}
            <a href="mailto:legal@aether.app" className="underline hover:text-slate-900 dark:hover:text-[#ededed]">
              legal@aether.app
            </a>.
          </p>
        </section>
      </div>
    </article>
  );
}