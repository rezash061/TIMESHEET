/**
 * Builds contracts/openapi.yaml for the app.
 * Baseline operations are copied verbatim from ../reference/spec/openapi.yaml (the frozen contract);
 * operations that exist only in the app are added with `x-sarv-extension: true` and generic schemas.
 * Run: npx tsx scripts/gen/openapi.ts
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import YAML from "yaml";

const root = path.resolve(import.meta.dirname, "../..");
const ref = YAML.parse(readFileSync(path.join(root, "../reference/spec/openapi.yaml"), "utf8"));
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

export function appRoutes(): { path: string; method: string }[] {
  const base = path.join(root, "src/app/api/v1");
  const out: { path: string; method: string }[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === "route.ts") {
        const src = readFileSync(full, "utf8");
        const rel = path.relative(base, dir).split(path.sep).join("/");
        const p = "/" + rel.replace(/\[([^\]]+)\]/g, "{$1}");
        for (const m of METHODS)
          if (new RegExp(`export (const|async function|function) ${m}\\b`).test(src))
            out.push({ path: p, method: m });
      }
    }
  };
  walk(base);
  return out.sort((a, b) => (a.path + a.method).localeCompare(b.path + b.method));
}

function genericOp(p: string, method: string) {
  const params: unknown[] = [...p.matchAll(/\{(\w+)\}/g)].map((m) => ({
    name: m[1],
    in: "path",
    required: true,
    schema: m[1] === "slug" || m[1] === "provider" ? { type: "string" } : { type: "string", format: "uuid" },
  }));
  const mutating = method !== "GET";
  if (mutating)
    params.push({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: { type: "string", format: "uuid" },
    });
  const guest = p.startsWith("/guest") || p.startsWith("/media");
  const op: Record<string, unknown> = {
    tags: [p.includes("/me/") ? "E" : p.startsWith("/branches") ? "M" : "S"],
    operationId: `${method.toLowerCase()}_${p
      .replace(/[{}]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "")}`,
    "x-sarv-extension": true,
    parameters: params,
    security: guest ? [{ guest: [] }, {}] : [{ session: [] }],
    responses: {
      [method === "DELETE" ? "204" : "200"]:
        method === "DELETE"
          ? { description: "Deleted" }
          : p.endsWith(".csv")
            ? { description: "CSV", content: { "text/csv": { schema: { type: "string" } } } }
            : p.startsWith("/media")
              ? {
                  description: "Image",
                  content: { "image/*": { schema: { type: "string", format: "binary" } } },
                }
              : {
                  description: "Resource",
                  content: { "application/json": { schema: { $ref: "#/components/schemas/Resource" } } },
                },
      default: {
        description: "Error",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      },
    },
  };
  if (mutating && method !== "DELETE")
    op.requestBody = {
      required: false,
      content: p.endsWith("/menu-images")
        ? {
            "multipart/form-data": {
              schema: { type: "object", properties: { file: { type: "string", format: "binary" } } },
            },
          }
        : { "application/json": { schema: { type: "object" } } },
    };
  return op;
}

export function buildContract() {
  const doc = structuredClone(ref);
  doc.info = {
    title: "Sarv Cafe OS",
    version: "1.0.0",
    description:
      "Baseline operations are frozen from reference/spec/openapi.yaml; x-sarv-extension marks app additions.",
  };
  doc.components.securitySchemes = {
    session: { type: "apiKey", in: "cookie", name: "sarv_sid" },
    guest: { type: "apiKey", in: "cookie", name: "sarv_guest" },
  };
  for (const r of appRoutes()) {
    const m = r.method.toLowerCase();
    doc.paths[r.path] ??= {};
    if (!doc.paths[r.path][m]) doc.paths[r.path][m] = genericOp(r.path, r.method);
  }
  doc.paths = Object.fromEntries(Object.entries(doc.paths).sort(([a], [b]) => a.localeCompare(b)));
  return doc;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  mkdirSync(path.join(root, "contracts"), { recursive: true });
  writeFileSync(path.join(root, "contracts/openapi.yaml"), YAML.stringify(buildContract(), { lineWidth: 0 }));
  console.log("wrote contracts/openapi.yaml");
}
