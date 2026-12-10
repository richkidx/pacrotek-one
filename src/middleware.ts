import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/forgot-password", "/reset-password", "/api/auth/login", "/api/auth/forgot", "/api/auth/reset", "/api/health", "/manifest.webmanifest", "/icon.svg", "/logo.svg", "/sw.js", "/offline.html"];

/** Edge gate: cheap cookie presence check + security headers. Real session validation happens server-side. */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/")) || /^\/api\/documents\/[^/]+\/download$/.test(pathname);
  const hasCookie = req.cookies.has("p1_session");
  let res: NextResponse;
  if (!isPublic && !hasCookie) {
    res = pathname.startsWith("/api/")
      ? NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "Please sign in" } }, { status: 401 })
      : NextResponse.redirect(new URL("/login", req.url));
  } else {
    res = NextResponse.next();
  }
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
  if (process.env.NODE_ENV === "production") res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
