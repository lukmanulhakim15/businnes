import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "amanda_session";
const MAX_AGE = 7 * 24 * 60 * 60;

function signature(payload: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET belum dikonfigurasi.");
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function credentialsValid(username: string, password: string) {
  return username === process.env.ADMIN_USERNAME &&
    password === process.env.ADMIN_PASSWORD &&
    Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD);
}

export function createSessionValue() {
  const payload = String(Math.floor(Date.now() / 1000));
  return `${payload}.${signature(payload)}`;
}

export async function hasSession() {
  const jar = await cookies();
  const value = jar.get(COOKIE)?.value;
  if (!value) return false;
  const [payload, supplied] = value.split(".");
  if (!payload || !supplied || !/^\d+$/.test(payload)) return false;
  const age = Math.floor(Date.now() / 1000) - Number(payload);
  if (age < 0 || age > MAX_AGE) return false;
  const expected = signature(payload);
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const sessionCookie = {
  name: COOKIE,
  maxAge: MAX_AGE,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/"
};
