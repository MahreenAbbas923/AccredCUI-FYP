import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const TOKEN_OPTIONS = { algorithm: "HS256", issuer: "accredcui", audience: "accredcui-web" };

export function signSessionToken({ userId, roleCode, tokenVersion }) {
  return jwt.sign({ role: roleCode, ver: tokenVersion }, env.jwtSecret, {
    ...TOKEN_OPTIONS,
    subject: userId,
    expiresIn: `${env.sessionHours}h`,
  });
}

export function verifySessionToken(token) {
  try {
    return jwt.verify(token, env.jwtSecret, { ...TOKEN_OPTIONS, algorithms: [TOKEN_OPTIONS.algorithm] });
  } catch {
    return null;
  }
}
