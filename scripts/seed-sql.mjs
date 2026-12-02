/**
 * Generate the Fortlandia seed INSERT for supabase/schema.sql from
 * the same source the app uses (src/lib/seed.ts), so the SQL seed and
 * the app's seed can never drift apart.
 *
 * Usage:
 *   node scripts/seed-sql.mjs > /tmp/fortlandia-seed.sql
 * then paste the output into supabase/schema.sql at the
 * FORTLANDIA_SEED marker.
 *
 * The passcode hash and admins rows are NOT generated here — they
 * live in schema.sql directly (the hash is a fixed SHA-256 hex
 * string, never the plain passcode).
 */
import { FORTLANDIA_DETAILS, FORTLANDIA_INPUT, FORTLANDIA_SLUG } from "../src/lib/seed.ts";

function sqlEscape(value) {
  return value.replaceAll("'", "''");
}

const json = JSON.stringify(FORTLANDIA_DETAILS);
const travelers = sqlEscape(FORTLANDIA_INPUT.travelers);

console.log(
  [
    `insert into public.youbetrippin_trips (slug, name, start_date, end_date, travelers, status, details)`,
    `values ('${FORTLANDIA_SLUG}', 'Fortlandia', '${FORTLANDIA_INPUT.start_date}', '${FORTLANDIA_INPUT.end_date}', '${travelers}', '${FORTLANDIA_INPUT.status}', '${sqlEscape(json)}'::jsonb)`,
    `on conflict (slug) do nothing;`,
  ].join("\n"),
);
