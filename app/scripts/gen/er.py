"""Generates docs/er-diagram.md (Mermaid) from db/migrations/*.sql. Run: python3 scripts/gen/er.py"""
import os, re, glob
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sql = "\n".join(open(f, encoding="utf8").read() for f in sorted(glob.glob(os.path.join(ROOT, "db/migrations/*.sql"))))
tables = {}
for m in re.finditer(r"CREATE TABLE (\w+) \((.*?)\n\);", sql, re.S):
    name, body = m.group(1), m.group(2)
    cols, fks = [], set()
    for line in body.split("\n"):
        line = line.strip().rstrip(",")
        c = re.match(r"^(\w+) (\w+(?:\[\])?)", line)
        if c and c.group(1).upper() not in ("PRIMARY", "FOREIGN", "UNIQUE", "CHECK", "EXCLUDE", "CONSTRAINT"):
            cols.append((c.group(1), c.group(2).replace("[]", "_arr")))
            r = re.search(r"REFERENCES (\w+)", line)
            if r: fks.add(r.group(1))
        f = re.match(r"FOREIGN KEY\(([^)]*)\) REFERENCES (\w+)", line)
        if f: fks.add(f.group(2))
    tables[name] = (cols, fks)
out = ["# ER diagram", "", f"Generated from `db/migrations` by `scripts/gen/er.py` ({len(tables)} tables). Every tenant table carries `org` and most carry `branch`; composite foreign keys `(org, branch, id)` make cross-tenant references impossible at the database level.", "", "```mermaid", "erDiagram"]
for t, (cols, fks) in tables.items():
    for f in sorted(fks):
        if f != t: out.append(f"  {f} ||--o{{ {t} : has")
for t, (cols, _) in tables.items():
    out.append(f"  {t} {{")
    for c, ty in cols[:14]:
        out.append(f"    {ty} {c}")
    out.append("  }")
out.append("```")
open(os.path.join(ROOT, "docs/er-diagram.md"), "w", encoding="utf8").write("\n".join(out) + "\n")
print("tables", len(tables))
