/**
 * youbetrippin-ai-suggest — OPTIONAL AI trip suggestions (scaffold).
 *
 * Honest state: this function does nothing useful until it is
 * deployed AND an OPENAI_API_KEY secret is set. Without the secret it
 * returns HTTP 501 — it never fakes AI output. The app UI does not
 * call it yet; the in-app "Smart suggestions" are rule-based
 * (src/lib/suggestions.ts).
 *
 * Deploy (from the repo root, linked to the MAIN mimstudiospro
 * project freqksgnswajwhfbubec):
 *   supabase functions deploy youbetrippin-ai-suggest
 *   supabase secrets set OPENAI_API_KEY=sk-...        # owner's key
 *   supabase secrets set OPENAI_MODEL=gpt-4o-mini     # optional
 * SUPABASE_URL and SUPABASE_ANON_KEY are injected automatically.
 *
 * Contract:
 *   POST { "tripSummary": string }   (<= 8000 chars, plain text)
 *   Authorization: Bearer <signed-in user's access token>  (required)
 *   200 { "suggestions": string[] }
 *   401 when unauthenticated, 501 when OPENAI_API_KEY is unset,
 *   400 on a bad body, 502 when the model call fails.
 */

// Deno runtime (Supabase Edge Functions). No imports needed: fetch +
// Deno.env only, so there is nothing to vendor.
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response>): void;
};

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

/** Verify the caller's Supabase access token against the Auth API. */
async function requireUser(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return false;
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return false;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: auth, apikey: anonKey },
    });
    return res.ok;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }
  if (!(await requireUser(req))) {
    return json({ error: "Sign in with an account first." }, 401);
  }

  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) {
    return json(
      {
        error:
          "AI suggestions are not configured yet (OPENAI_API_KEY secret is not set). " +
          "The in-app Smart suggestions are rule-based and keep working.",
      },
      501,
    );
  }

  let tripSummary = "";
  try {
    const body = (await req.json()) as { tripSummary?: unknown };
    if (typeof body.tripSummary === "string") tripSummary = body.tripSummary;
  } catch {
    return json({ error: "Body must be JSON: { \"tripSummary\": string }." }, 400);
  }
  tripSummary = tripSummary.trim().slice(0, 8000);
  if (!tripSummary) {
    return json({ error: "tripSummary is required." }, 400);
  }

  const model = Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini";
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        messages: [
          {
            role: "system",
            content:
              "You suggest trip-planning improvements. Reply with a JSON array of " +
              "at most 8 short suggestion strings, each actionable and specific to " +
              "the trip. No markdown, JSON array only.",
          },
          { role: "user", content: tripSummary },
        ],
      }),
    });
    if (!res.ok) {
      return json({ error: `Model call failed (HTTP ${res.status}).` }, 502);
    }
    const payload = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = payload.choices?.[0]?.message?.content ?? "[]";
    let suggestions: string[] = [];
    try {
      const parsed: unknown = JSON.parse(content);
      if (Array.isArray(parsed)) {
        suggestions = parsed.filter(
          (s): s is string => typeof s === "string" && s.trim().length > 0,
        );
      }
    } catch {
      suggestions = content
        .split("\n")
        .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
        .filter(Boolean);
    }
    return json({ suggestions: suggestions.slice(0, 8) }, 200);
  } catch {
    return json({ error: "Model call failed." }, 502);
  }
});
