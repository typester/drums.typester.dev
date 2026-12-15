import { signJwt } from "@clerk/backend/jwt";
import { describe, expect, it } from "vitest";
import { verifyClerkUser } from "./auth";

async function keyPair() {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const spki = new Uint8Array((await crypto.subtle.exportKey("spki", pair.publicKey)) as ArrayBuffer);
  const lines = btoa(String.fromCharCode(...spki)).match(/.{1,64}/g) ?? [];
  const pem = ["-----BEGIN PUBLIC KEY-----", ...lines, "-----END PUBLIC KEY-----"].join("\n");
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  return { pem, jwk };
}

const ORIGIN = "https://drums.typester.dev";
// The header category that marks a Clerk session token; @clerk/backend refuses other categories.
const SESSION = "cl_B7d4PD111AAA";
const M2M = "cl_B7d4PD333AAA";

function request(token?: string) {
  return new Request(`${ORIGIN}/api/me`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
}

describe("the Clerk session token", () => {
  it("names the user only when signed with the instance's key, made for this origin and still valid", async () => {
    const instance = await keyPair();
    const stranger = await keyPair();
    const env = { CLERK_JWT_KEY: instance.pem } as unknown as Env;
    const now = Math.floor(Date.now() / 1000);
    const claims = { sub: "user_1", azp: ORIGIN, iss: "https://example.clerk.accounts.dev", iat: now, nbf: now - 5, exp: now + 60 };
    const sign = (c: Record<string, unknown>, key = instance.jwk, cat = SESSION) =>
      signJwt(c, key, { algorithm: "RS256", header: { cat } });

    expect(await verifyClerkUser(request(await sign(claims)), env)).toEqual({ id: "user_1" });
    expect(await verifyClerkUser(request(), env)).toBeNull();
    expect(await verifyClerkUser(request("not-a-token"), env)).toBeNull();
    expect(await verifyClerkUser(request(await sign(claims, stranger.jwk)), env)).toBeNull();
    expect(await verifyClerkUser(request(await sign(claims, instance.jwk, M2M)), env)).toBeNull();
    expect(await verifyClerkUser(request(await sign({ ...claims, azp: "https://elsewhere.example" })), env)).toBeNull();
    expect(await verifyClerkUser(request(await sign({ ...claims, iat: now - 600, nbf: now - 600, exp: now - 120 })), env)).toBeNull();
  });
});
