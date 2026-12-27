import { signupPolicies } from "@/lib/signupPolicies";
import type { Metadata } from "next";
import { PolicyShell } from "@/components/legal/PolicyShell";

export const metadata: Metadata = {
  robots: { index: false },
  title: "Terms of Service — Corridor One X",
  description:
    "The agreement between you and Corridor One X when you use our marketplace.",
};

export default function TermsPage() {
  return (
    <PolicyShell
      title="Terms of Service"
      updated="27 December 2026 · Draft"
      subtitle="The agreement between you and Corridor One X when you use our marketplace."
      contact="legal@cor1x.com"
      media="warehouse"
    >
      <p className="text-fg">
        This revision is for review only. When you register, you accept
        the {" "}
        <a href={signupPolicies.terms} className="underline">
          {signupPolicies.date} Terms of Service
        </a>.
      </p>

      <Section title="1. What Cor1x is">
        <p>
          Corridor One X (Cor1x) operates a managed marketplace for
          agricultural commodities. We verify businesses, match requests
          for quotations with suppliers and manage negotiations.
        </p>
        <p>
          Cor1x buys from the seller under a purchase contract and sells
          to the buyer under a separate sales contract. Your contract with
          Cor1x governs your rights and obligations, including payment,
          delivery and claims.
        </p>
      </Section>

      <Section title="2. Your account">
        <ul>
          <Li>
            You must be at least 18 years old and legally able to enter into
            binding commercial agreements in your jurisdiction.
          </Li>
          <Li>
            One account per mobile number. Sharing accounts or misrepresenting
            identity is grounds for immediate termination.
          </Li>
          <Li>
            You&apos;re responsible for the accuracy of the information you
            put on your profile and product listings. Uploading a fake GSTIN,
            forged bank details, or altered documents will result in
            permanent rejection and possible legal action.
          </Li>
        </ul>
      </Section>

      <Section title="3. The verified badge">
        <p>
          An admin issues the Verified badge only after your Primary,
          Business, and Bank profile sections are complete and reviewed. We
          reserve the right to revoke it for cause — for example, if a
          document is later found to be altered, if a counterparty reports
          fraud, or if your identifiers appear on official sanction lists.
        </p>
      </Section>

      <Section title="4. Public listings and identity">
        <p>
          Anyone can view published listings, including specifications,
          quantity, origin, packaging, photos and the seller&apos;s company
          code, state and verification status. Listing prices are visible
          only to the owner and signed-in verified businesses.
        </p>
        <p>
          Certificate types may be public. Verified businesses can sign in
          to download files approved by our staff. We log these downloads.
        </p>
        <p>
          Keep names, logos and contact details out of public listings.
          Photos or product details may still identify your business.
        </p>
      </Section>

      <Section title="5. Trading and messages">
        <p>
          We use company codes throughout a trade. Verification, buying
          credits and unlocking offers do not reveal the other trader&apos;s
          personal or business name, email, phone number or full address.
          Each party receives its own trade documents.
        </p>
        <p>
          Keep negotiations on Cor1x. We screen messages before relaying
          them and may block them or hold them for staff review. Our
          Privacy Policy explains when staff can access identity details.
        </p>
      </Section>

      <Section title="6. Fees and credits">
        <p>
          Opening a matched request or unlocking an offer may cost credits.
          We apply any free allowance first. Unlocking an offer shows its
          commercial terms without committing you to a trade.
        </p>
        <p>
          Where available, verified businesses can buy plans or top-ups at
          the prices shown in the Credit Wallet. We add credits after payment
          confirmation. Plan credits are used first and expire when the plan
          ends. Top-up credits do not expire.
        </p>
      </Section>

      <Section title="7. Prohibited use">
        <ul>
          <Li>Do not scrape, automatically collect or resell Cor1x data.</Li>
          <Li>List only goods you own and can legally supply.</Li>
          <Li>Do not harass, threaten or spam others.</Li>
          <Li>
            Do not seek or share protected names or contact details
            without permission, even in links, photos or files.
          </Li>
          <Li>
            Do not bypass message screening, verification or security
            checks, or trade outside Cor1x with parties we introduce.
          </Li>
        </ul>
        <p>
          We may block messages, restrict trading, or suspend or close
          accounts for violations.
        </p>
      </Section>

      <Section title="8. Limitation of liability">
        <p>
          Cor1x provides the platform &quot;as is.&quot; We are not liable
          for indirect, consequential, or punitive damages arising from your
          use of the service, including but not limited to disputes with
          counterparties, spoilage of goods in transit, currency
          fluctuations, or third-party service outages (MSG91, Masters India,
          Razorpay, etc.). Our maximum aggregate liability in any twelve-
          month period is capped at ₹10,000 or the amount you paid Cor1x in
          that period, whichever is greater.
        </p>
      </Section>

      <Section title="9. Governing law">
        <p>
          These Terms are governed by the laws of India. Disputes will be
          heard in the courts of Chennai, Tamil Nadu, unless mandatory
          consumer-protection law in your jurisdiction gives you a different
          venue.
        </p>
      </Section>

      <Section title="10. Contact">
        <p>
          Reach us at{" "}
          <a
            href="mailto:legal@cor1x.com"
            className="rounded-sm text-accent underline underline-offset-4"
          >
            legal@cor1x.com
          </a>{" "}
          for anything Terms-related. Privacy matters are best sent to{" "}
          <a
            href="mailto:privacy@cor1x.com"
            className="rounded-sm text-accent underline underline-offset-4"
          >
            privacy@cor1x.com
          </a>
          .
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
