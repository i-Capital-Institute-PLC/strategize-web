import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy – Strategize",
  description: "How Strategize handles employee performance data and evidence files.",
};

const CONTACT = "mekuriya@icapitalafrica.org";

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-slate-800 dark:text-slate-200">
      <h1 className="text-3xl font-semibold">Privacy Policy</h1>
      <p className="mt-2 text-sm text-slate-500">Last updated: December 20, 2026</p>

      <p className="mt-6">
        Strategize is the performance management platform of i-Capital Africa
        (&quot;we&quot;, &quot;us&quot;). It is used by our employees to plan
        strategy, record KPI results in a logbook, and attach supporting
        evidence. This policy explains what data the platform handles.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Information we handle</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>Employee account details: name, work email, role and organizational unit.</li>
        <li>Performance information: KPIs, targets, logbook entries, approvals and comments.</li>
        <li>
          Evidence files that employees upload to support a logbook entry (for
          example PDF, Word and image files), together with the file name,
          size, type and who uploaded it and when.
        </li>
      </ul>

      <h2 className="mt-8 text-xl font-semibold">Google Drive storage</h2>
      <p className="mt-2">
        Evidence files are stored in i-Capital Africa&apos;s corporate Google
        Drive, in a dedicated &quot;Strategize&quot; folder organized by
        business unit, employee and KPI. The platform connects to Google Drive
        through a company-owned Google account, with that account&apos;s
        permission, solely to create folders and to upload and read the
        evidence files employees submit. It does not read, change or delete any
        other content in Google Drive. Use of information received from Google
        APIs adheres to the{" "}
        <a
          className="text-blue-600 underline"
          href="https://developers.google.com/terms/api-services-user-data-policy"
        >
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>

      <h2 className="mt-8 text-xl font-semibold">How we use information</h2>
      <p className="mt-2">
        We use this information only to operate the platform: calculating KPI
        results, routing logbook entries for review and approval, keeping an
        auditable evidence history, and notifying the people involved. We do not
        sell personal information or use it for advertising.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Who can see evidence</h2>
      <p className="mt-2">
        Evidence files are visible to the employee who uploaded them, the
        designated evidence approver, the reviewers in the entry&apos;s approval
        chain, and platform administrators. Once a logbook entry is submitted,
        its evidence files are locked: they can be viewed but not edited or
        removed through the platform.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Retention and security</h2>
      <p className="mt-2">
        Evidence is kept as part of the performance record for as long as the
        company needs it for performance management, audit and legal purposes.
        Access to the platform requires authentication, access to Drive
        credentials is restricted to the platform&apos;s servers, and data is
        transferred over encrypted connections.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Your choices and contact</h2>
      <p className="mt-2">
        Employees can ask about or request correction of their information by
        contacting us at{" "}
        <a className="text-blue-600 underline" href={`mailto:${CONTACT}`}>
          {CONTACT}
        </a>
        . We may update this policy; the date above shows the latest version.
      </p>
    </main>
  );
}
