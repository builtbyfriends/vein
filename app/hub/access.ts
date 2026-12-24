// Signing in with Cloudflare Access. Cloudflare signs who each request is from, and the hub only believes that signature.
import type { AccessConfig } from "./config";

/** Cloudflare changes its keys now and then. A made-up key id must not make the hub ask it over and over. */
const ASK_AGAIN_MS = 60_000;
/** How far this computer's clock may be off. */
const LEEWAY_S = 30;

interface Claims {
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  nbf?: unknown;
  email?: unknown;
}

const bytes = (part: string) => Uint8Array.fromBase64(part, { alphabet: "base64url" });
const parsed = (part: string) => JSON.parse(new TextDecoder().decode(bytes(part)));

export class Access {
  private keys = new Map<string, CryptoKey>();
  private askedAt = -Infinity;
  private asking: Promise<void> | undefined;

  constructor(
    private readonly config: AccessConfig,
    /** The hub's own address, as browsers see it. */
    private readonly origin: string,
  ) {}

  /** Someone at a window. */
  person(request: Request): Promise<boolean> {
    return this.allows(request, this.config.audience);
  }

  /** A tool that someone connected to /mcp. It has its own audience, so that its token never opens a window. */
  tool(request: Request): Promise<boolean> {
    return this.config.toolsAudience ? this.allows(request, this.config.toolsAudience) : Promise.resolve(false);
  }

  private async allows(request: Request, audience: string): Promise<boolean> {
    const token = request.headers.get("cf-access-jwt-assertion");
    if (!token) return false;
    // Browsers send Cloudflare's cookie along with what other websites ask for too.
    const from = request.headers.get("origin");
    if (from !== null && from !== this.origin) return false;
    const claims = await this.claims(token);
    if (!claims) return false;
    const now = Date.now() / 1000;
    const { iss, aud, exp, nbf, email } = claims;
    return (
      iss === this.config.team &&
      (Array.isArray(aud) ? aud.includes(audience) : aud === audience) &&
      typeof exp === "number" && exp > now - LEEWAY_S &&
      (nbf === undefined || (typeof nbf === "number" && nbf < now + LEEWAY_S)) &&
      typeof email === "string" && this.config.emails.includes(email.toLowerCase())
    );
  }

  /** What the token says, or undefined if Cloudflare didn't sign it. */
  private async claims(token: string): Promise<Claims | undefined> {
    try {
      const [head = "", body = "", signature = "", ...more] = token.split(".");
      const { alg, kid } = parsed(head);
      if (more.length > 0 || alg !== "RS256" || typeof kid !== "string") return undefined;
      const key = await this.key(kid);
      if (!key || !(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes(signature), new TextEncoder().encode(`${head}.${body}`)))) return undefined;
      return parsed(body);
    } catch {
      return undefined;
    }
  }

  private async key(id: string): Promise<CryptoKey | undefined> {
    if (!this.keys.has(id)) {
      if (!this.asking && performance.now() - this.askedAt >= ASK_AGAIN_MS) this.asking = this.ask().finally(() => (this.asking = undefined));
      await this.asking;
    }
    return this.keys.get(id);
  }

  private async ask(): Promise<void> {
    try {
      const response = await fetch(`${this.config.team}/cdn-cgi/access/certs`, { redirect: "error", signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { keys } = (await response.json()) as { keys: { kid: string; kty: string; n: string; e: string }[] };
      const read = keys.map(async (key) => [key.kid, await crypto.subtle.importKey("jwk", key, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"])] as const);
      this.keys = new Map(await Promise.all(read));
      this.askedAt = performance.now();
    } catch (error) {
      // Not counted as asked, because nobody can sign in until this works.
      console.error(`Can't get Cloudflare's keys, so nobody can sign in with it: ${error instanceof Error ? error.message : error}`);
    }
  }
}
