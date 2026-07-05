import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const isPublicRoute = createRouteMatcher(["/", "/sign-in(.*)", "/sign-up(.*)"]);
const isApiRoute = createRouteMatcher(["/api(.*)", "/trpc(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isPublicRoute(req)) return;

  const { userId } = await auth();
  if (userId) return;

  // API routes: return a JSON-friendly 401 (handled by each route too).
  if (isApiRoute(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Pages: send unauthenticated visitors to our Clerk sign-in page
  // (auth.protect() would 404 here without an explicitly resolvable sign-in URL).
  const signInUrl = new URL("/sign-in", req.url);
  return NextResponse.redirect(signInUrl);
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files
    "/((?!_next|.*\\..*).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
