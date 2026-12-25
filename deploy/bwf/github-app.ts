#!/usr/bin/env bun
/**
 * Zero-dependency Build With Friends GitHub App (`buildwf`, ID 6035693) helper for Vein.
 * Reads credentials directly from 1Password's locally mounted Environment file (`$VEIN_ENV_FILE`,
 * `$HOME/Projects/bwf/env`, or `<vein>/deploy/runtime/env`) without writing any secrets to git.
 *
 * Subcommands:
 *   discover                            Print JSON array of all non-archived repos across buildwf installations
 *   token <owner/repo>                  Mint short-lived installation token (optional gh CLI fallback when VEIN_GH_CLI_FALLBACK=1)
 *   verify-webhook <sig-hdr> <file>     Verify GitHub X-Hub-Signature-256 HMAC-SHA256 against GITHUB_WEBHOOK_SECRET
 *   verify-user-token <bearer> [repo]   Verify caller Bearer token via GitHub API (or VEIN_API_TOKEN) for private repos
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const VEIN_DIR = process.env.VEIN_DIR ?? resolve(import.meta.dir, "../..");
const DEFAULT_ENV_CANDIDATES = [
  process.env.VEIN_ENV_FILE,
  join(homedir(), "Projects/bwf/env"),
  join(VEIN_DIR, "deploy/runtime/env"),
].filter((p): p is string => Boolean(p));
const ENV_FILE = DEFAULT_ENV_CANDIDATES.find((p) => existsSync(p)) ?? DEFAULT_ENV_CANDIDATES[0]!;
const API = "https://api.github.com";

function loadEnvFile(path: string): Record<string, string> {
  const env: Record<string, string> = {};
  if (!existsSync(path)) return env;
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(lines[i]!);
    if (!m) continue;
    const key = m[1]!;
    let val = m[2]!;
    if (val.startsWith('"') && !val.endsWith('"')) {
      const buf = [val.slice(1)];
      while (++i < lines.length) {
        if (lines[i]!.endsWith('"')) {
          buf.push(lines[i]!.slice(0, -1));
          break;
        }
        buf.push(lines[i]!);
      }
      val = buf.join("\n");
    } else if (val.startsWith("-----BEGIN ") && !val.includes("-----END ")) {
      const buf = [val];
      while (++i < lines.length) {
        buf.push(lines[i]!);
        if (lines[i]!.includes("-----END ")) break;
      }
      val = buf.join("\n");
    } else if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val.replace(/\\n/g, "\n");
  }
  return env;
}

function getSecret(fileEnv: Record<string, string>, name: string): string {
  return process.env[name] || fileEnv[name] || "";
}

function base64Url(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  return Buffer.from(bytes).toString("base64url");
}

function derLength(length: number): number[] {
  if (length < 0x80) return [length];
  if (length < 0x100) return [0x81, length];
  return [0x82, length >> 8, length & 0xff];
}

function pkcs8FromPkcs1(pkcs1: Uint8Array): Uint8Array {
  const version = [0x02, 0x01, 0x00];
  const rsaEncryption = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octets = [0x04, ...derLength(pkcs1.length)];
  const bodyLength = version.length + rsaEncryption.length + octets.length + pkcs1.length;
  return new Uint8Array([0x30, ...derLength(bodyLength), ...version, ...rsaEncryption, ...octets, ...pkcs1]);
}

async function mintAppJwt(appId: string, pem: string): Promise<string> {
  const cleanPem = pem.includes("BEGIN") ? pem : Buffer.from(pem, "base64").toString("utf8");
  const der = Uint8Array.from(
    atob(cleanPem.replace(/-----(?:BEGIN|END) [A-Z ]+-----/gu, "").replace(/\s+/gu, "")),
    (c) => c.charCodeAt(0),
  );
  const key = await crypto.subtle.importKey(
    "pkcs8",
    cleanPem.includes("BEGIN RSA PRIVATE KEY") ? pkcs8FromPkcs1(der) : der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64Url(
    JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }),
  )}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64Url(new Uint8Array(sig))}`;
}

async function ghFetch(path: string, auth: string, method = "GET") {
  return fetch(`${API}${path}`, {
    method,
    headers: {
      accept: "application/vnd.github+json",
      authorization: auth,
      "user-agent": "vein-github-app",
      "x-github-api-version": "2022-11-28",
    },
  });
}

function safeEq(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

const fileEnv = loadEnvFile(ENV_FILE);
const cmd = process.argv[2] ?? "";

if (cmd === "discover") {
  const appId = getSecret(fileEnv, "GITHUB_APP_ID");
  const pem = getSecret(fileEnv, "GITHUB_APP_PRIVATE_KEY");
  if (!appId || !pem) {
    console.error("Missing GITHUB_APP_ID or GITHUB_APP_PRIVATE_KEY in 1Password env");
    process.exit(1);
  }
  const jwt = await mintAppJwt(appId, pem);
  const instRes = await ghFetch("/app/installations?per_page=100", `Bearer ${jwt}`);
  if (!instRes.ok) process.exit(1);
  const insts = (await instRes.json()) as Array<{ id: number; account?: { login?: string } }>;
  const repos: Array<{
    full_name: string;
    private: boolean;
    default_branch: string;
    installation_id: number;
    clone_url: string;
  }> = [];

  for (const inst of insts) {
    const tokRes = await ghFetch(`/app/installations/${inst.id}/access_tokens`, `Bearer ${jwt}`, "POST");
    if (!tokRes.ok) continue;
    const { token } = (await tokRes.json()) as { token: string };
    for (let page = 1; ; page++) {
      const rRes = await ghFetch(`/installation/repositories?per_page=100&page=${page}`, `token ${token}`);
      if (!rRes.ok) break;
      const data = (await rRes.json()) as {
        repositories?: Array<{ full_name: string; private: boolean; archived?: boolean; default_branch?: string; clone_url?: string }>;
      };
      const batch = data.repositories ?? [];
      for (const r of batch) {
        if (r.archived) continue;
        repos.push({
          full_name: r.full_name,
          private: Boolean(r.private),
          default_branch: r.default_branch || "main",
          installation_id: inst.id,
          clone_url: r.clone_url || `https://github.com/${r.full_name}.git`,
        });
      }
      if (batch.length < 100) break;
    }
  }
  console.log(JSON.stringify(repos));
  process.exit(0);
}

if (cmd === "token") {
  const fullName = process.argv[3] ?? "";
  if (!fullName) process.exit(2);
  const appId = getSecret(fileEnv, "GITHUB_APP_ID");
  const pem = getSecret(fileEnv, "GITHUB_APP_PRIVATE_KEY");
  if (appId && pem) {
    try {
      const jwt = await mintAppJwt(appId, pem);
      const instRes = await ghFetch(`/repos/${fullName}/installation`, `Bearer ${jwt}`);
      if (instRes.ok) {
        const inst = (await instRes.json()) as { id: number };
        const tokRes = await ghFetch(`/app/installations/${inst.id}/access_tokens`, `Bearer ${jwt}`, "POST");
        if (tokRes.ok) {
          const { token } = (await tokRes.json()) as { token: string };
          process.stdout.write(token);
          process.exit(0);
        }
      }
    } catch {
      // Fall through to optional gh CLI fallback
    }
  }
  if (process.env.VEIN_GH_CLI_FALLBACK === "1") {
    const gh = Bun.spawnSync(["gh", "auth", "token"]);
    if (gh.exitCode === 0) {
      const tok = gh.stdout.toString().trim();
      if (tok) {
        process.stdout.write(tok);
        process.exit(0);
      }
    }
  }
  process.exit(1);
}

if (cmd === "verify-webhook") {
  const sigHeader = process.argv[3] ?? "";
  const bodyFile = process.argv[4] ?? "";
  const secret = getSecret(fileEnv, "GITHUB_WEBHOOK_SECRET") || getSecret(fileEnv, "GITHUB_APP_WEBHOOK_SECRET");
  if (!sigHeader || !bodyFile || !secret || !existsSync(bodyFile)) process.exit(1);
  const body = readFileSync(bodyFile);
  const expected = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  process.exit(safeEq(sigHeader, expected) ? 0 : 1);
}

if (cmd === "verify-user-token") {
  const bearer = (process.argv[3] ?? "").trim();
  const repo = (process.argv[4] ?? "").trim();
  if (!bearer) process.exit(1);

  const staticTok = getSecret(fileEnv, "VEIN_API_TOKEN");
  if (staticTok && safeEq(bearer, staticTok)) process.exit(0);

  if (repo) {
    const res = await ghFetch(`/repos/${repo}`, `Bearer ${bearer}`);
    process.exit(res.status === 200 ? 0 : 1);
  }

  // Verify caller is an authenticated GitHub user belonging to allowed orgs or users
  const userRes = await ghFetch("/user", `Bearer ${bearer}`);
  if (userRes.status !== 200) process.exit(1);
  const user = (await userRes.json()) as { login?: string };
  const login = (user.login ?? "").toLowerCase();
  const allowedUsers = (process.env.VEIN_ALLOWED_GITHUB_USERS ?? "nvsd")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (login && allowedUsers.includes(login)) process.exit(0);

  const allowedOrgs = (process.env.VEIN_ALLOWED_GITHUB_ORGS ?? "builtbyfriends")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const org of allowedOrgs) {
    const mem = await ghFetch(`/user/memberships/orgs/${org}`, `Bearer ${bearer}`);
    if (mem.status === 200) {
      const mData = (await mem.json()) as { state?: string };
      if (mData.state === "active") process.exit(0);
    }
  }
  process.exit(1);
}

console.error("usage: github-app.ts <discover|token|verify-webhook|verify-user-token> ...");
process.exit(2);
