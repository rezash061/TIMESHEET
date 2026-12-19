import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import YAML from "yaml";
import SwaggerParser from "@apidevtools/swagger-parser";
import { appRoutes, buildContract } from "../../scripts/gen/openapi";

const root = path.resolve(import.meta.dirname, "../..");
const contractPath = path.join(root, "contracts/openapi.yaml");
const refPath = path.join(root, "../reference/spec/openapi.yaml");
const METHODS = ["get", "post", "put", "patch", "delete"];
const ops = (doc: { paths: Record<string, Record<string, unknown>> }) =>
  Object.entries(doc.paths).flatMap(([p, v]) =>
    Object.keys(v)
      .filter((m) => METHODS.includes(m))
      .map((m) => `${m.toUpperCase()} ${p}`),
  );

describe("OpenAPI contract", () => {
  it("reference baseline is a valid OpenAPI 3.1 document with 69 operations", async () => {
    const api = await SwaggerParser.validate(refPath);
    expect(ops(api as never)).toHaveLength(69);
  });

  it("app contract validates", async () => {
    await expect(SwaggerParser.validate(contractPath)).resolves.toBeTruthy();
  });

  it("app contract is up to date with the route tree (run scripts/gen/openapi.ts)", () => {
    const onDisk = YAML.parse(readFileSync(contractPath, "utf8"));
    expect(onDisk).toEqual(JSON.parse(JSON.stringify(buildContract())));
  });

  it("every baseline operation is implemented with the frozen definition", () => {
    const ref = YAML.parse(readFileSync(refPath, "utf8"));
    const app = YAML.parse(readFileSync(contractPath, "utf8"));
    const implemented = new Set(appRoutes().map((r) => `${r.method} ${r.path}`));
    for (const op of ops(ref)) {
      expect(implemented, op).toContain(op);
      const [m, p] = op.split(" ");
      expect(app.paths[p][m.toLowerCase()], op).toEqual(ref.paths[p][m.toLowerCase()]);
    }
  });

  it("every documented operation has a route handler and vice versa", () => {
    const app = YAML.parse(readFileSync(contractPath, "utf8"));
    const documented = ops(app).sort();
    const implemented = appRoutes()
      .map((r) => `${r.method} ${r.path}`)
      .sort();
    expect(documented).toEqual(implemented);
  });

  it("mutating operations require an Idempotency-Key", () => {
    const app = YAML.parse(readFileSync(contractPath, "utf8"));
    const missing: string[] = [];
    for (const [p, v] of Object.entries<Record<string, { parameters?: { name: string }[] }>>(app.paths))
      for (const [m, op] of Object.entries(v)) {
        if (!["post", "put", "patch", "delete"].includes(m)) continue;
        // Baseline exemptions: provider callbacks dedupe by provider reference; a table visit only
        // (re)issues the guest cookie and is naturally repeatable.
        if (p.startsWith("/payments/") || p === "/public/{slug}/visit") continue;
        if (!op.parameters?.some((x) => x.name === "Idempotency-Key")) missing.push(`${m} ${p}`);
      }
    expect(missing).toEqual([]);
  });
});
