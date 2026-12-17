import { NextResponse } from "next/server";

const SESSION_COOKIE = "accredcui_session";

export function proxy(request) {
  if (request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/dashboard", "/accounts/:path*", "/users", "/passwords", "/audit-logs", "/profile", "/change-password", "/cac/:path*", "/courses", "/allocations", "/focal-assignments", "/my-courses", "/folders", "/folders/:path*", "/folder-monitoring", "/assigned-folders", "/reports", "/faculty-performance", "/clo-attainment"],
};
