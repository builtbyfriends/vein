// Stands in for Cloudflare Access: publishes its keys, and signs who a request is from.
export async function startCloudflare() {
  const make = async (kid: string) => ({
    kid,
    pair: await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]),
  });
  let current = await make("first");
  let asked = 0;
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      if (new URL(request.url).pathname !== "/cdn-cgi/access/certs") return new Response("", { status: 404 });
      asked++;
      const { kid, pair } = current;
      return Response.json({ keys: [{ ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid, alg: "RS256", use: "sig" }] });
    },
  });
  const team = server.url.origin;
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).toBase64({ alphabet: "base64url", omitPadding: true });
  return {
    team,
    asked: () => asked,
    /** What Cloudflare adds to a request. `claims` replace the usual ones, and `head` parts of the header. */
    async sign(claims: Record<string, unknown> = {}, head: Record<string, unknown> = {}): Promise<string> {
      const now = Math.floor(Date.now() / 1000);
      const said = { type: "app", iss: team, aud: ["app"], email: "zack@example.com", iat: now, nbf: now, exp: now + 60, ...claims };
      const signed = `${encode({ alg: "RS256", kid: current.kid, typ: "JWT", ...head })}.${encode(said)}`;
      const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", current.pair.privateKey, new TextEncoder().encode(signed));
      return `${signed}.${new Uint8Array(signature).toBase64({ alphabet: "base64url", omitPadding: true })}`;
    },
    /** Signs with a key that isn't published. */
    async impostor(): Promise<string> {
      const real = current;
      current = { ...(await make(real.kid)) };
      try {
        return await this.sign();
      } finally {
        current = real;
      }
    },
    stop: () => server.stop(true),
  };
}
