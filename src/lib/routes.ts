/** Hash routes for the app. Pure function of the hash string, so it
 * is unit-testable without a browser. */

export type Route =
  | { view: "home" }
  | { view: "signin" }
  | { view: "trips" }
  | { view: "trip"; slug: string }
  | { view: "trip-new" }
  | { view: "trip-edit"; slug: string }
  | { view: "admin" }
  | { view: "privacy" }
  | { view: "terms" };

const SLUG = "[a-z0-9-]+";

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, "");
  if (path === "" || path === "/") return { view: "home" };
  if (path === "signin") return { view: "signin" };
  if (path === "trips") return { view: "trips" };
  if (path === "trip/new") return { view: "trip-new" };
  let match = path.match(new RegExp(`^trip/(${SLUG})/edit$`));
  if (match) return { view: "trip-edit", slug: match[1] };
  match = path.match(new RegExp(`^trip/(${SLUG})$`));
  if (match) return { view: "trip", slug: match[1] };
  if (path === "admin") return { view: "admin" };
  if (path === "privacy") return { view: "privacy" };
  if (path === "terms") return { view: "terms" };
  return { view: "home" };
}
