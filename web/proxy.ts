import { NextResponse, type NextRequest } from "next/server";

// There is no login, so only answer requests addressed to this machine. This stops
// another website from reaching the dashboard through a hostname pointed at 127.0.0.1.
// A Vercel copy only ever shows sample data (see lib/env.ts), so it is left open.
export function proxy(request: NextRequest) {
  if (process.env.VERCEL) return NextResponse.next();
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (host === "localhost" || host === "127.0.0.1") return NextResponse.next();
  return new NextResponse("Forbidden", { status: 403 });
}
