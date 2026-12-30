import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getAccountUser,
  oauthRedirectUrl,
  onPasswordRecovery,
  passwordSignInErrorMessage,
  requestPasswordReset,
  signInWithGoogle,
  signInWithPassword,
  signUpWithPassword,
  toAccountUser,
  updatePassword,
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

  it("turns invalid-credentials into Google/forgot-password guidance", async () => {
    // The shared account may be Google-only (no password ever set):
    // the bare Supabase error sends people in circles.
    const client = fakeClient({
      signInWithPassword: async () => ({
        data: { user: null },
        error: { message: "Invalid login credentials" },
      }),
    });
    await expect(
      signInWithPassword("a@b.com", "wrong", client),
    ).rejects.toThrow(/Continue with Google/);
    await expect(
      signInWithPassword("a@b.com", "wrong", client),
    ).rejects.toThrow(/Forgot password/);
    expect(passwordSignInErrorMessage("Email not confirmed")).toBe(
      "Email not confirmed",
    );
  });

  it("requests a password reset returning to this site's root", async () => {
    const reset = vi.fn(async () => ({ data: {}, error: null }));
    await requestPasswordReset(
      "  Hiram@Example.com ",
      fakeClient({ resetPasswordForEmail: reset }),
    );
    expect(reset).toHaveBeenCalledWith("hiram@example.com", {
      redirectTo: oauthRedirectUrl(),
    });
    const failing = fakeClient({
      resetPasswordForEmail: async () => ({
        data: {},
        error: { message: "rate limited" },
      }),
    });
    await expect(requestPasswordReset("a@b.com", failing)).rejects.toThrow(
      "rate limited",
    );
    await expect(requestPasswordReset("a@b.com", null)).rejects.toThrow(
      "not connected",
    );
  });

  it("sets a new password on the recovery session and surfaces errors", async () => {
    const updateUser = vi.fn(async () => ({ data: {}, error: null }));
    await updatePassword("new-secret", fakeClient({ updateUser }));
    expect(updateUser).toHaveBeenCalledWith({ password: "new-secret" });
    const failing = fakeClient({
      updateUser: async () => ({
        data: {},
        error: { message: "Password should be at least 6 characters" },
      }),
    });
    await expect(updatePassword("short", failing)).rejects.toThrow(
      "at least 6",
    );
  });

  it("only fires the recovery callback on PASSWORD_RECOVERY", () => {
    let handler: ((event: string) => void) | undefined;
    const unsubscribe = vi.fn();
    const client = fakeClient({
      onAuthStateChange: (cb: (event: string) => void) => {
        handler = cb;
        return { data: { subscription: { unsubscribe } } };
      },
    });
    const callback = vi.fn();
    const off = onPasswordRecovery(callback, client);
    handler?.("SIGNED_IN");
    expect(callback).not.toHaveBeenCalled();
    handler?.("PASSWORD_RECOVERY");
    expect(callback).toHaveBeenCalledTimes(1);
    off();
    expect(unsubscribe).toHaveBeenCalled();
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
