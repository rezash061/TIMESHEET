import { NextResponse, type NextRequest } from "next/server";

/** Forwards the requested path to Server Components so login redirects can return the user to the same page. */
export function proxy(req: NextRequest) {
  const h = new Headers(req.headers);
  h.set("x-pathname", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.next({ request: { headers: h } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|icons|fonts|sw.js|manifest.webmanifest|favicon.ico).*)"],
};
