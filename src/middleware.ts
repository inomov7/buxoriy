import { NextRequest, NextResponse } from "next/server";
// Middleware bazaga ulanmaydi — faqat imzo; tugatilgan sessiyani sahifa/API tekshiradi
import { verifyToken } from "@/lib/jwt";
import { APP_NOT_CONNECTED_CODE, APP_NOT_CONNECTED_TEXT, isAppOnlyApi } from "@/lib/app-status";

const PUBLIC_PATHS = ["/login", "/api/v1/auth/login", "/student", "/privacy", "/delete-account", "/verify/", "/signup", "/c/", "/setup", "/api/v1/setup"];

const ROLE_PATHS: Record<string, string> = {
  CREATOR: "/creator",
  OWNER: "/owner",
  CALL_CENTER: "/call-center",
  TEACHER: "/teacher",
};

/**
 * So‘rov yo‘li va metodi server kodiga uzatiladi — rollar/ruxsatlar shu bo‘yicha tekshiriladi
 * (src/lib/permissions.ts). Mijoz yuborgan bir xil sarlavhalar har doim ustidan yoziladi.
 */
function forward(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-crm-path", request.nextUrl.pathname);
  headers.set("x-crm-method", request.method);
  return NextResponse.next({ request: { headers } });
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow public paths
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    // If logged in and trying to access login page, redirect to dashboard
    const token = request.cookies.get("auth-token")?.value;
    if (token && pathname === "/login") {
      const payload = await verifyToken(token);
      if (payload) {
        const redirectPath = ROLE_PATHS[payload.role] || "/login";
        return NextResponse.redirect(new URL(redirectPath, request.url));
      }
    }
    return NextResponse.next();
  }

  // Universal CORS preflight for API routes
  if (request.method === "OPTIONS" && pathname.startsWith("/api/")) {
    return new NextResponse(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key, Accept",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  // Mobil ilova ulanmagan — ilovaga bog‘liq API'lar ishlamaydi (src/lib/app-status.ts)
  if (isAppOnlyApi(pathname)) {
    return NextResponse.json(
      { error: APP_NOT_CONNECTED_TEXT, code: APP_NOT_CONNECTED_CODE },
      { status: 503, headers: { "Access-Control-Allow-Origin": "*" } }
    );
  }

  // Allow API routes with CORS headers (they handle their own auth)
  if (pathname.startsWith("/api/")) {
    const response = forward(request);
    response.headers.set("Access-Control-Allow-Origin", "*");
    response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key, Accept");
    return response;
  }

  // Allow static files and Next.js internals
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  // Check auth token
  const token = request.cookies.get("auth-token")?.value;

  if (!token) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const payload = await verifyToken(token);

  if (!payload) {
    // Invalid token, redirect to login
    const response = NextResponse.redirect(new URL("/login", request.url));
    response.cookies.delete("auth-token");
    return response;
  }

  // Role-based access control
  const allowedPath = ROLE_PATHS[payload.role];

  if (!allowedPath) {
    if (pathname.startsWith("/owner") || pathname.startsWith("/call-center") || pathname.startsWith("/teacher") || pathname.startsWith("/creator")) {
      return NextResponse.redirect(new URL("/login?error=unauthorized_role", request.url));
    }
  } else if (!pathname.startsWith(allowedPath)) {
    // User trying to access unauthorized path
    return NextResponse.redirect(new URL(allowedPath, request.url));
  }

  // Root path redirect
  if (pathname === "/") {
    return NextResponse.redirect(new URL(allowedPath || "/login", request.url));
  }

  return forward(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - taqdimot fayli yuklash — katta videolar middleware'ning 10 MB tana chegarasidan o'tmaydi;
     *   route o'zi avtorizatsiyani tekshiradi
     */
    "/((?!_next/static|_next/image|favicon.ico|api/v1/live/presentation/upload).*)",
  ],
};
