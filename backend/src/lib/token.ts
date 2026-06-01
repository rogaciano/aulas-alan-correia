import crypto from "node:crypto";

export function createBearerToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashBearerToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

