/**
 * Spotify embeds for the playlist's suggested openers.
 *
 * Each track ID was verified Dec 2, 2026 against the official Spotify
 * embed page for that track (open.spotify.com/embed/track/<id>), so the
 * embeds play the exact song Hiram named — no IDs are guessed.
 *
 * The keys are the track strings exactly as they appear in the trip
 * seed (src/lib/seed.ts); the seed stays the source of truth for the
 * playlist, and this map only adds the Spotify handle for a track
 * Hiram already listed. Tracks without an entry here render as plain
 * text, never as a broken embed.
 *
 * Note: Spotify's full title for the Sufjan track is "Oh Detroit, Lift
 * Up Your Weary Head! (Rebuild! Restore! Reconsider!)" — Hiram's seed
 * shortens it to "Detroit, Lift Up Your Weary Head!"; the embed below
 * plays that same recording.
 */

export const SPOTIFY_TRACK_IDS: Readonly<Record<string, string>> = {
  "Detroit, Lift Up Your Weary Head! (Sufjan Stevens)":
    "43ZSSBSW2Y3QcStk1fv2fl",
  "The Tracks of My Tears (The Miracles)": "03uYIIUyvxk5kiCSltOTcZ",
  "Going to a Town (Rufus Wainwright)": "4XTGDKcerI21v4k1Au2H1L",
};

/** The Spotify track ID for a seed track string, or undefined. */
export function spotifyTrackId(track: string): string | undefined {
  return SPOTIFY_TRACK_IDS[track];
}

/** Official Spotify embed URL for a track ID. */
export function spotifyEmbedUrl(trackId: string): string {
  return `https://open.spotify.com/embed/track/${trackId}`;
}
