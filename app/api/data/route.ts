import { NextResponse } from "next/server";
import { hasSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

function config() {
  const url = process.env.GAS_URL;
  const token = process.env.GAS_API_TOKEN;
  if (!url || !token) throw new Error("GAS_URL dan GAS_API_TOKEN harus diisi.");
  return { url, token };
}

export async function GET(request: Request) {
  if (!(await hasSession())) return NextResponse.json({ ok: false, message: "Sesi berakhir. Silakan login kembali." }, { status: 401 });
  try {
    const { url, token } = config();
    const incoming = new URL(request.url);
    const action = incoming.searchParams.get("action") || "dashboard";
    const type = incoming.searchParams.get("type") || "";
    const target = new URL(url);
    target.searchParams.set("action", action);
    target.searchParams.set("token", token);
    if (type) target.searchParams.set("type", type);
    const upstream = await fetch(target.toString(), { cache: "no-store", redirect: "follow" });
    const data = await upstream.json();
    return NextResponse.json(data, { status: upstream.ok ? 200 : 502 });
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Gagal mengambil data." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await hasSession())) return NextResponse.json({ ok: false, message: "Sesi berakhir. Silakan login kembali." }, { status: 401 });
  try {
    const { url, token } = config();
    const body = await request.json();
    const upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...body, token }),
      cache: "no-store",
      redirect: "follow"
    });
    const data = await upstream.json();
    return NextResponse.json(data, { status: upstream.ok ? 200 : 502 });
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Gagal menyimpan data." }, { status: 500 });
  }
}
