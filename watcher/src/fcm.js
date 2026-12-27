// Firebase Cloud Messaging（HTTP v1）で、Kenの端末1台へ知らせを送る。

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = new TextEncoder();

export class Fcm {
  constructor(json, fetcher) {
    this.fetch = fetcher;
    this.auth = null;
    try { this.sa = JSON.parse(json); } catch { this.sa = null; }
  }

  async accessToken(now) {
    if (this.auth && this.auth.until > now + 60) return this.auth.token;
    const { client_email, private_key, token_uri } = this.sa;
    const der = Uint8Array.from(atob(private_key.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const body = [{ alg: "RS256", typ: "JWT" }, { iss: client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: token_uri, iat: now, exp: now + 3600 }]
      .map((x) => b64(enc.encode(JSON.stringify(x)))).join(".");
    const sig = b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(body)));
    const r = await this.fetch(token_uri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${sig}` }).toString(),
    });
    if (!r.ok) throw new Error(`auth ${r.status}`);
    const j = await r.json();
    this.auth = { token: j.access_token, until: now + (j.expires_in || 3600) };
    return this.auth.token;
  }

  // "sent" / "gone"（端末の登録が切れた） / "failed"
  async send(token, data, now) {
    if (!this.sa || !token) return "failed";
    try {
      const r = await this.fetch(`https://fcm.googleapis.com/v1/projects/${this.sa.project_id}/messages:send`, {
        method: "POST",
        headers: { authorization: `Bearer ${await this.accessToken(now)}`, "content-type": "application/json" },
        body: JSON.stringify({ message: { token, data, android: { priority: "HIGH", ttl: "900s" } } }),
      });
      if (r.ok) return "sent";
      if (r.status === 401) this.auth = null;
      const text = await r.text();
      return r.status === 404 || text.includes("UNREGISTERED") ? "gone" : "failed";
    } catch { return "failed"; }
  }
}
