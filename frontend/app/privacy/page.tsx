import { signupPolicies } from "@/lib/signupPolicies";
import type { Metadata } from "next";
import { PolicyShell } from "@/components/legal/PolicyShell";

export const metadata: Metadata = {
  title: "Privacy Policy — Corridor One X",
  description:
    "How Corridor One X collects, uses, stores, and protects your personal data under India's DPDP Act and UAE's PDPL.",
};

export default function PrivacyPage() {
  return (
    <PolicyShell
      title="Privacy Policy"
      updated={signupPolicies.date}
      subtitle="How Corridor One X collects, uses, stores, and protects your personal data under India's DPDP Act and UAE's PDPL."
      contact="privacy@cor1x.com"
      media="portDay"
    >
      <p className="text-fg">
        This policy explains what data Corridor One X (&quot;<b>Cor1x</b>,&quot;
        &quot;<b>we</b>,&quot; &quot;<b>us</b>&quot;) collects when you use our
        website and dashboard, why we collect it, and what rights you have over
        it. It applies whether you are in India (governed by the Digital
        Personal Data Protection Act, 2023) or the UAE (governed by Federal
        Decree-Law No. 45 of 2021).
      </p>

      <Section title="1. What we collect and why">
        <ul>
          <Li>
            <b>Signup.</b> We collect your name, work email, company name
            and country. We verify your email by code and record the date
            and version of the policies you accept.
          </Li>
          <Li>
            <b>Verification.</b> We check your address, contact details,
            business IDs and documents against your country&apos;s requirements.
          </Li>
          <Li>
            <b>Trading.</b> We publish product details and photos. We use
            certificates, quotes, messages, contracts and shipping records
            to manage trades and claims.
          </Li>
          <Li>
            <b>Payments.</b> We use bank details to verify payments and
            payouts, and credit records to maintain your wallet.
          </Li>
        </ul>
      </Section>

      <Section title="2. What we don&apos;t collect">
        <p>
          We don&apos;t collect health data, biometric data (other than the
          number-only Aadhaar), children&apos;s data, or precise geolocation.
          We don&apos;t use trackers or third-party analytics that identify
          you personally. We don&apos;t sell your data.
        </p>
      </Section>

      <Section title="3. How long we keep it">
        <p>
          Account data lives as long as your account does. If you delete your
          account (see §6), we immediately mask your profile fields and free
          your phone number for reuse. Business, product, and payout records
          may be retained for up to 7 years to comply with Indian tax law
          (Section 44AA of the Income Tax Act) — a soft-deleted account is
          invisible to admins by default and only surfaced for audit.
        </p>
      </Section>

      <Section title="4. Who we share with">
        <ul>
          <Li>
            <b>Visitors</b> see listings, photos, seller codes, states
            and verification status.
          </Li>
          <Li>
            <b>Traders</b> see company codes instead of names or contact
            details. Verified businesses can sign in to see prices and
            download approved certificates.
          </Li>
          <Li>
            <b>Authorised staff</b> may review messages and identities for
            trade, compliance and claims. We log identity access.
          </Li>
          <Li>
            <b>Providers</b> receive data needed for email, business checks
            and payments.
          </Li>
        </ul>
        <p>
          We disclose data to authorities as required by law.
          We do not share it with advertisers or data brokers.
        </p>
      </Section>

      <Section title="5. Where your data lives">
        <p>
          Our backend runs in Singapore (Railway&apos;s <code>sin</code>{" "}
          region, on AWS <code>ap-southeast-1</code>). Data at rest is
          encrypted by the underlying storage provider (AWS EBS with
          KMS-managed keys). Data in transit uses TLS 1.2 or higher. India
          hosting is on our Phase 2 roadmap; DPDP Act §16 permits transfer
          to any country not on the Central Government&apos;s restricted
          list, and Singapore is not restricted as of this policy&apos;s
          effective date.
        </p>
      </Section>

      <Section title="6. Your rights">
        <ul>
          <Li>
            <b>Access</b> — see everything we have on you via your dashboard
            (Profile → all four tabs).
          </Li>
          <Li>
            <b>Correction</b> — edit any field from the same screen; changes
            take effect immediately.
          </Li>
          <Li>
            <b>Erasure</b> — Dashboard → Settings → Delete account. Your
            profile fields are wiped within seconds, your phone number is
            freed for reuse, and your session ends. Business and product
            records may be retained for tax compliance (see §3).
          </Li>
          <Li>
            <b>Grievance</b> — email{" "}
            <a
              href="mailto:privacy@cor1x.com"
              className="rounded-sm text-accent underline underline-offset-4"
            >
              privacy@cor1x.com
            </a>
            . Our Grievance Officer will respond within 30 days as required by
            DPDP.
          </Li>
        </ul>
      </Section>

      <Section title="7. Breach notification">
        <p>
          If we detect a personal-data breach affecting your account, we will
          notify you and the Data Protection Board of India (or the UAE Data
          Office where applicable) within 72 hours, per §8 of DPDP.
        </p>
      </Section>

      <Section title="8. Changes to this policy">
        <p>
          The effective date is at the top. If we change something material,
          we&apos;ll notify signed-in users on their next dashboard load and
          record which version of the policy you consented to (see the
          <code> consent_version </code>
          field on your profile).
        </p>
      </Section>
    </PolicyShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pt-2">
      <h2 className="t-title3 text-fg">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <li className="ml-5 list-disc pl-1 marker:text-fg-3">
      <div>{children}</div>
    </li>
  );
}
