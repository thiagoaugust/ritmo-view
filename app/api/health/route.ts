import packageJson from "../../../package.json" with { type: "json" };

export function GET() {
  return Response.json({ status: "ok", version: packageJson.version }, {
    headers: { "Cache-Control": "no-store" },
  });
}
