import { clerkMiddleware } from "@clerk/nextjs/server";
import { type NextFetchEvent, type NextRequest, NextResponse } from "next/server";

import { isClerkConfigured } from "@/lib/clerk-config";

const handleClerk = clerkMiddleware(async (auth, request) => {
  if (
    request.nextUrl.pathname === "/onboarding" &&
    (request.method === "GET" || request.method === "HEAD") &&
    !(await auth()).userId
  ) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
});

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  return isClerkConfigured() ? handleClerk(request, event) : NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/onboarding/:path*",
    "/workspace/:path*",
    "/sign-in/:path*",
    "/sign-up/:path*",
    "/__clerk/:path*",
  ],
};
