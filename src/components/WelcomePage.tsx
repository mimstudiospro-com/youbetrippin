/**
 * Public welcome page: explains what YouBeTrippin is, then points
 * people at sign-in. No trip details here — those live behind the
 * passcode.
 */
import Reveal from "./Reveal";

export default function WelcomePage() {
  return (
    <div>
      <section className="py-10 text-center sm:py-14">
        <Reveal>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">
            Plan trips together
          </p>
        </Reveal>
        <Reveal delayMs={60}>
          <h1 className="mt-3 break-words text-[clamp(2.75rem,12vw,3.75rem)] font-black leading-none tracking-tight">
            YouBe<span className="text-accent">Trippin</span>
          </h1>
        </Reveal>
        <Reveal delayMs={120}>
          <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-ink-soft">
          One place for your whole group to build a trip — the flights,
          the days, the costs, the places you want to see. No group-chat
            archaeology, no spreadsheet nobody opens.
          </p>
        </Reveal>
        <Reveal delayMs={180}>
        <div className="mx-auto mt-7 grid w-full max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
          <a
            href="#/signin"
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-transparent bg-accent px-6 py-3 text-center text-base font-bold text-white shadow-sm transition-colors hover:bg-accent-deep"
          >
            Sign in with the passcode
          </a>
          <a
            href="#/signin"
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-line bg-panel px-6 py-3 text-center text-base font-bold text-ink transition-colors hover:border-accent"
          >
            See the trips
          </a>
        </div>
        </Reveal>
      </section>

      <section className="grid auto-rows-fr gap-4 sm:grid-cols-3">
        <Reveal className="h-full" delayMs={0}>
        <div className="h-full min-w-0 rounded-2xl border border-line bg-panel p-5 transition-colors hover:border-accent">
          <p className="text-2xl font-black text-accent">1</p>
          <h2 className="mt-2 text-lg font-extrabold">One admin sets the passcode</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            The admin picks a passcode for the group and shares it with
            the people planning the trip. Only they get in.
          </p>
        </div>
        </Reveal>
        <Reveal className="h-full" delayMs={70}>
        <div className="h-full min-w-0 rounded-2xl border border-line bg-panel p-5 transition-colors hover:border-accent">
          <p className="text-2xl font-black text-accent">2</p>
          <h2 className="mt-2 text-lg font-extrabold">Everyone signs in</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            The group signs in with that one passcode — no app to
            install, just the code. Prefer an account? The same
            mimstudiospro.com sign-in (email or Google) works too, and
            it&apos;s optional.
          </p>
        </div>
        </Reveal>
        <Reveal className="h-full" delayMs={140}>
        <div className="h-full min-w-0 rounded-2xl border border-line bg-panel p-5 transition-colors hover:border-accent">
          <p className="text-2xl font-black text-accent">3</p>
          <h2 className="mt-2 text-lg font-extrabold">Everyone builds the trip</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            Flights, days, costs, places, playlists — anyone signed in
            can add a trip and fill in the details, and everyone sees
            the same plan.
          </p>
        </div>
        </Reveal>
      </section>

      <Reveal>
      <section className="mt-8 rounded-2xl border border-line bg-panel-2 p-6">
        <h2 className="text-lg font-extrabold">First up: Fortlandia</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">
          April 22–26, 2027 — five days in Fort Wayne and Detroit with
          Brandon &amp; Melissa O&apos;Larey and Drew &amp; Darcie Kora.
          Speaking assignments, Drew&apos;s hometown, and Brandon&apos;s
          long-desired Detroit. The full plan is inside, behind the
          passcode.
        </p>
        <a
          href="#/signin"
          className="mt-3 inline-flex min-h-10 items-center text-sm font-bold text-accent hover:text-accent-deep"
        >
          Sign in to see Fortlandia →
        </a>
      </section>
      </Reveal>

      <p className="mt-8 text-center text-xs leading-relaxed text-ink-faint">
        The passcode keeps the group private from casual visitors. It is
        not bank-level security — don&apos;t put anything sensitive in a
        trip.
      </p>
    </div>
  );
}
