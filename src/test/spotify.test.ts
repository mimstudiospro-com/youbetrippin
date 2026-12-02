import { describe, expect, it } from "vitest";
import { FORTLANDIA_DETAILS } from "../lib/seed";
import { spotifyEmbedUrl, spotifyTrackId } from "../lib/spotify";

/**
 * The three suggested openers map to real, verified Spotify track IDs
 * (checked against each track's official Spotify embed page, Dec 2,
 * 2026). If Hiram adds a track to the playlist, add its verified ID
 * to src/lib/spotify.ts and extend this test.
 */
describe("Spotify playlist embeds", () => {
  it("maps each of Hiram's three suggested openers to a real Spotify track", () => {
    expect(
      spotifyTrackId("Detroit, Lift Up Your Weary Head! (Sufjan Stevens)"),
    ).toBe("43ZSSBSW2Y3QcStk1fv2fl");
    expect(spotifyTrackId("The Tracks of My Tears (The Miracles)")).toBe(
      "03uYIIUyvxk5kiCSltOTcZ",
    );
    expect(spotifyTrackId("Going to a Town (Rufus Wainwright)")).toBe(
      "4XTGDKcerI21v4k1Au2H1L",
    );
  });

  it("gives every seed playlist track a well-formed Spotify embed URL", () => {
    const tracks = FORTLANDIA_DETAILS.playlist?.tracks ?? [];
    expect(tracks).toHaveLength(3);
    for (const track of tracks) {
      const id = spotifyTrackId(track);
      expect(id).toMatch(/^[A-Za-z0-9]{22}$/);
      expect(spotifyEmbedUrl(id as string)).toBe(
        `https://open.spotify.com/embed/track/${id}`,
      );
    }
  });

  it("returns undefined for a track with no Spotify match", () => {
    expect(spotifyTrackId("Some unreleased demo (Nobody)")).toBeUndefined();
  });
});
