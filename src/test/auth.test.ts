import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getAccountUser,
  oauthRedirectUrl,
  signInWithGoogle,
  signInWithPassword,
  signUpWithPassword,
  toAccountUser,
} from "../lib/auth";

/** Minimal fake of the Supabase auth surface lib/auth.ts touches. */
function fakeClient(auth: Record<string, unknown>): SupabaseClient {
  return { auth } as unknown as SupabaseClient;
}

describe("optional account auth (main-site Supabase project)", () => {
  it("normalizes users and tolerates null", () => {
    expect(toAccountUser(null)).toBeNull();
    expect(
      toAccountUser({ id: "u1", email: "Hiram@Example.com" } as never),
    ).toEqual({ id: "u1", email: "hiram@example.com" });
  });

  it("builds the OAuth/email redirect from the site root, no hash", () => {
    expect(
      oauthRedirectUrl({
        origin: "https://youbetrippin.mimstudiospro.com",
        pathname: "/",
      }),
    ).toBe("https://youbetrippin.mimstudiospro.com/");
  });

  it("signs in with email/password, lowercasing the email", async () => {
    const signIn = vi.fn(async () => ({
      data: { user: { id: "u1", email: "hiram@example.com" } },
      error: null,
    }));
    const user = await signInWithPassword(
      "  Hiram@Example.com ",
      "secret-pw",
      fakeClient({ signInWithPassword: signIn }),
    );
    expect(signIn).toHaveBeenCalledWith({
      email: "hiram@example.com",
      password: "secret-pw",
    });
    expect(user).toEqual({ id: "u1", email: "hiram@example.com" });
  });

  it("surfaces sign-in errors instead of pretending", async () => {
    const client = fakeClient({
      signInWithPassword: async () => ({
        data: { user: null },
        error: { message: "Invalid login credentials" },
      }),
    });
    await expect(
      signInWithPassword("a@b.com", "wrong", client),
    ).rejects.toThrow("Invalid login credentials");
  });

  it("reports when sign-up needs email confirmation (no session yet)", async () => {
    const signUp = vi.fn(
      async (_args: { options: { emailRedirectTo?: string } }) => ({
        data: { user: { id: "u2", email: "a@b.com" }, session: null },
        error: null,
      }),
    );
    const result = await signUpWithPassword(
      "a@b.com",
      "secret-pw",
      fakeClient({ signUp }),
    );
    expect(result.needsEmailConfirmation).toBe(true);
    expect(signUp.mock.calls[0][0].options.emailRedirectTo).toBe(
      oauthRedirectUrl(),
    );
  });

  it("starts Google OAuth with a root redirectTo", async () => {
    const signInWithOAuth = vi.fn(async () => ({ error: null }));
    await signInWithGoogle(fakeClient({ signInWithOAuth }));
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: oauthRedirectUrl() },
    });
  });

  it("degrades to signed-out when unconfigured or erroring — passcode unaffected", async () => {
    await expect(getAccountUser(null)).resolves.toBeNull();
    const broken = fakeClient({
      getSession: async () => {
        throw new Error("network down");
      },
    });
    await expect(getAccountUser(broken)).resolves.toBeNull();
    await expect(signInWithPassword("a@b.com", "pw", null)).rejects.toThrow(
      "not connected",
    );
  });
});
