import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service – Strategize",
  description: "Terms for using the Strategize performance management platform.",
};

const CONTACT = "mekuriya@icapitalafrica.org";

export default function TermsOfServicePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-slate-800 dark:text-slate-200">
      <h1 className="text-3xl font-semibold">Terms of Service</h1>
      <p className="mt-2 text-sm text-slate-500">Last updated: December 20, 2026</p>

      <p className="mt-6">
        Strategize is an internal platform of i-Capital Africa for managing
        strategy and employee performance. By signing in you agree to these
        terms.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Authorized use</h2>
      <p className="mt-2">
        Access is limited to i-Capital Africa employees and authorized
        personnel. Keep your credentials private and use the platform only for
        company performance management.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Accuracy of records and evidence</h2>
      <p className="mt-2">
        You are responsible for the accuracy of the logbook entries and
        evidence you submit. Upload only files that relate to the KPI you are
        reporting. Evidence files cannot be removed or edited once a logbook
        entry is submitted, so check each file before you submit.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Confidential information</h2>
      <p className="mt-2">
        Information in Strategize is company-confidential. Do not share it with
        people who are not entitled to see it.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Changes and contact</h2>
      <p className="mt-2">
        We may update these terms and the platform. Questions can be sent to{" "}
        <a className="text-blue-600 underline" href={`mailto:${CONTACT}`}>
          {CONTACT}
        </a>
        . See also our{" "}
        <a className="text-blue-600 underline" href="/privacy">
          Privacy Policy
        </a>
        .
      </p>
    </main>
  );
}
