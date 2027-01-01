import { NextResponse } from "next/server";
import { createSessionValue, credentialsValid, sessionCookie } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const username = String(body.username ?? "");
    const password = String(body.password ?? "");
    if (!credentialsValid(username, password)) {
      return NextResponse.json({ ok: false, message: "Username atau password salah." }, { status: 401 });
    }
    const response = NextResponse.json({ ok: true });
    response.cookies.set(sessionCookie.name, createSessionValue(), sessionCookie);
    return response;
  } catch {
    return NextResponse.json({ ok: false, message: "Permintaan login tidak valid." }, { status: 400 });
  }
}
