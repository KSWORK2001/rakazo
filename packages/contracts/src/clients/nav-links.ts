import * as z from "zod";

/**
 * Operator-configured menu links (RAKAZO_NAV_LINKS) that open a same-origin page inside the app.
 * The operator's reverse proxy serves the path; Rakazo only frames it.
 */

/** App-owned paths a link must not frame. */
const RESERVED_PREFIXES = ["/app", "/api", "/rpc", "/novnc", "/health"];

const BASE = "http://rakazo.invalid";

/**
 * The ways a proxy may route the path: as written (lower-cased), and percent-decoded and
 * resolved again, so `/API`, `/%61pi`, `/x/..%2fapi` and `/api/%2f..` each count as `/api`.
 * Undefined when the encoding is malformed or decodes to a protocol-relative or backslash path.
 */
function routedPathnames(pathname: string): string[] | undefined {
  try {
    // Re-encode ordinary spaces so valid `%20` segments stay path data while other whitespace remains rejected.
    const decodedRaw = decodeURIComponent(pathname).toLowerCase().replaceAll(" ", "%20");
    if (!decodedRaw.startsWith("/") || decodedRaw.startsWith("//") || /[\\\s]/.test(decodedRaw)) {
      return undefined;
    }
    // Keep decoded `?` and `#` inside the path too, so `/%23/..%2fapi/me` cannot hide dot segments
    // behind a fragment or query delimiter, and collapse repeated slashes before dot resolution
    // so `/a/%2f..%2fapi/me` matches proxies that merge slashes first.
    const decodedPath = decodedRaw.replaceAll("?", "%3f").replaceAll("#", "%23");
    const candidates = [
      decodedRaw,
      decodedPath,
      decodedRaw.replace(/\/{2,}/g, "/"),
      decodedPath.replace(/\/{2,}/g, "/"),
    ];
    const resolved: string[] = [pathname.toLowerCase()];
    for (const candidate of candidates) {
      const url = new URL(candidate, BASE);
      if (url.origin !== BASE) return undefined;
      resolved.push(url.pathname, url.pathname.replace(/\/{2,}/g, "/"));
    }
    return resolved;
  } catch {
    return undefined;
  }
}

function isSameOriginPath(path: string) {
  if (!path.startsWith("/") || path.startsWith("//") || /[\\\s]/.test(path)) return false;
  const url = new URL(path, BASE);
  if (url.origin !== BASE) return false;
  const pathnames = routedPathnames(url.pathname);
  if (pathnames === undefined) return false;
  return !pathnames.some((pathname) =>
    RESERVED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)),
  );
}

export const NavLinkSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  label: z.string().trim().min(1).max(40),
  path: z.string().max(400).refine(isSameOriginPath),
  /** Lets the page use its own origin, and so the signed-in user's access to Rakazo. */
  trusted: z.boolean().default(false),
});
export type NavLink = z.infer<typeof NavLinkSchema>;

const NavLinksSchema = z
  .array(NavLinkSchema.strict())
  .max(10)
  .refine((links) => new Set(links.map((link) => link.id)).size === links.length);

export function parseNavLinks(value: string | undefined): NavLink[] {
  if (!value?.trim()) return [];
  let json: unknown;
  try {
    json = JSON.parse(value);
  } catch {
    throw new Error("RAKAZO_NAV_LINKS must be a JSON array");
  }
  const parsed = NavLinksSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `Invalid RAKAZO_NAV_LINKS: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`).join("; ")}`,
    );
  }
  return parsed.data;
}

/** Without allow-same-origin the page gets an opaque origin and cannot reach the app or its session. */
export function navLinkSandbox(link: Pick<NavLink, "trusted">): string {
  const base = "allow-scripts allow-forms allow-popups allow-downloads";
  return link.trusted ? `${base} allow-same-origin` : base;
}
