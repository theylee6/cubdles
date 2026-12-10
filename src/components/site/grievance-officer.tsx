import { publicEnv } from "@/lib/env";

/**
 * Grievance Officer under India's IT Rules 2021, rule 3(2)(a): name, contact and how complaints are handled.
 * Renders only once the owner has set NEXT_PUBLIC_GRIEVANCE_OFFICER_NAME; never placeholder details.
 */
export function GrievanceOfficer({ className }: { className?: string }) {
  const name = publicEnv.NEXT_PUBLIC_GRIEVANCE_OFFICER_NAME;
  if (!name) return null;
  const email =
    publicEnv.NEXT_PUBLIC_GRIEVANCE_OFFICER_EMAIL ??
    publicEnv.NEXT_PUBLIC_SUPPORT_EMAIL;
  const address = publicEnv.NEXT_PUBLIC_BUSINESS_ADDRESS;
  return (
    <address
      className={`not-italic text-sm leading-relaxed text-mocha ${className ?? ""}`}
    >
      <span className="font-semibold text-cocoa">Grievance Officer</span>
      <br />
      {name}
      {email ? (
        <>
          <br />
          <a
            className="text-clay underline underline-offset-4"
            href={`mailto:${email}`}
          >
            {email}
          </a>
        </>
      ) : null}
      {address ? (
        <>
          <br />
          {address}
        </>
      ) : null}
      <br />
      We acknowledge complaints within 24 hours and resolve them within 15 days.
    </address>
  );
}
