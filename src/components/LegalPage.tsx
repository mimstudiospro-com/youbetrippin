const CONTACT = "hello@mimstudiospro.com";

function Contact() {
  return (
    <p>
      Questions? Email{" "}
      <a href={`mailto:${CONTACT}`} className="break-all font-bold text-accent underline underline-offset-4">
        {CONTACT}
      </a>
      .
    </p>
  );
}

export default function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const privacy = kind === "privacy";
  return (
    <article className="mx-auto min-w-0 max-w-3xl pb-4 pt-12">
      <h1 className="break-words text-[clamp(2rem,7vw,2.25rem)] font-black leading-tight tracking-tight text-ink">
        {privacy ? "Privacy" : "Terms"}
      </h1>
      <p className="mt-2 text-sm text-ink-faint">
        YouBeTrippin by mimstudiospro · Last updated December 10, 2026
      </p>
      <div className="mt-8 space-y-5 leading-relaxed text-ink-soft">
        {privacy ? (
          <>
            <p>
              YouBeTrippin is a small, passcode-gated trip-planning site for an invited group.
              Everyone invited shares one passcode; signing in with an optional account
              (email/password or Google, the same account system as mimstudiospro.com) only
              records your email and trip role (owner, editor, or viewer) so trip owners can
              manage their member lists.
            </p>
            <p>
              The passcode gate is a soft gate, not strong security. It keeps casual visitors
              out, but anyone who knows or guesses the passcode can get in, and anyone signed
              in may be able to view and edit the group&apos;s trip plans. Do not put anything
              here that needs real protection, such as passwords, payment details, or identity
              documents.
            </p>
            <p>
              Trip plans entered by the group are stored in the site&apos;s database
              (Supabase) so invited members can see them. Your browser keeps an unlock flag in
              session storage until the tab closes; the passcode itself is checked against a
              stored hash, not stored in plain text. Place searches are sent to Photon /
              OpenStreetMap to find matching places; imported calendar or email files are
              parsed in your browser and never uploaded. Service providers that host the site and
              database may process technical data, such as IP addresses and request logs, to
              deliver and secure the site.
            </p>
            <p>
              We do not sell personal information. To ask about information stored here, or to
              request its removal, contact us.
            </p>
          </>
        ) : (
          <>
            <p>
              YouBeTrippin is a private trip-planning tool by mimstudiospro for an invited
              group, shared by passcode, with optional accounts for trip roles.
            </p>
            <p>
              Only use the passcode if you were invited, and do not share it beyond the group.
              The gate is a soft gate, not strong security: anyone signed in may be able to
              view and edit trip plans, so do not add passwords, payment details, identity
              documents, or anything else that needs real protection.
            </p>
            <p>
              Trip details are plans, not bookings. Times, prices, and arrangements shown here
              can change and are not guaranteed — confirm bookings and schedules with the
              providers involved. Do not use the site unlawfully or interfere with its
              operation; access may be withdrawn, including by changing the passcode.
            </p>
            <p>
              YouBeTrippin is provided as-is, without warranties. To the extent allowed by
              law, mimstudiospro is not liable for losses arising from reliance on trip plans
              or from the site being unavailable. These terms may be updated; the date above
              will change when they are.
            </p>
          </>
        )}
        <Contact />
      </div>
    </article>
  );
}
