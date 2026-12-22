import { NextRequest, NextResponse } from "next/server";

/**
 * Authenticated proxy for Drive-backed logbook evidence.
 *  - GET  /api/logbook-evidence/files/:fileId  → view a file (read-only)
 *  - POST /api/logbook-evidence/upload         → upload a new evidence file
 * There is intentionally no DELETE/PUT: evidence is append-only.
 */
const apiBase =
  process.env.API_BASE_URL ||
  (process.env.NODE_ENV === "development"
    ? "http://127.0.0.1:3000"
    : "https://strategize-api.frontiertech.org");

type RouteContext = { params: Promise<{ path: string[] }> };

function authorizationFor(request: NextRequest): string | undefined {
  const header = request.headers.get("authorization");
  const cookie = request.cookies.get("accessToken")?.value;
  return header || (cookie ? `Bearer ${cookie}` : undefined);
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  if (path[0] !== "files" || path.length !== 2) {
    return new NextResponse("Not found", { status: 404 });
  }
  const authorization = authorizationFor(request);
  const upstream = await fetch(
    `${apiBase}/logbook-evidence/files/${encodeURIComponent(path[1])}`,
    {
      headers: authorization ? { Authorization: authorization } : undefined,
      cache: "no-store",
    },
  );
  if (!upstream.ok || !upstream.body) {
    return new NextResponse(upstream.status === 404 ? "File not found" : "Unavailable", {
      status: upstream.status,
    });
  }
  const contentType =
    upstream.headers.get("content-type") || "application/octet-stream";

  // Returning JSON avoids download managers (e.g. IDM) intercepting raw
  // `application/pdf` responses in the browser and replacing them with 204.
  if (request.nextUrl.searchParams.get("format") === "base64") {
    const buffer = Buffer.from(await upstream.arrayBuffer());
    return NextResponse.json(
      {
        mimeType: contentType,
        base64: buffer.toString("base64"),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": upstream.headers.get("content-disposition") || "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  if (path.length !== 1 || path[0] !== "upload") {
    return new NextResponse("Not found", { status: 404 });
  }
  const authorization = authorizationFor(request);
  const contentType = request.headers.get("content-type");
  const upstream = await fetch(`${apiBase}/logbook-evidence/upload`, {
    method: "POST",
    headers: {
      ...(authorization ? { Authorization: authorization } : {}),
      ...(contentType ? { "Content-Type": contentType } : {}),
    },
    body: request.body,
    // Node fetch requires `duplex` when streaming a request body.
    ...({ duplex: "half" } as object),
  });
  return new NextResponse(await upstream.text(), {
    status: upstream.status,
    headers: { "Content-Type": "application/json" },
  });
}
