import fs from "node:fs/promises";
import path from "node:path";
import { one, q } from "@/shared/server/db";
import { pool } from "@/shared/server/db";
import { domain, notFound } from "@/shared/server/errors";
import { config, requireIntegration } from "@/shared/server/config";
import type { Scope } from "@/shared/server/authorize";
import { audit } from "@/shared/server/audit";

const MAX = 3 * 1024 * 1024;

/** Remove APPn metadata segments (EXIF/XMP incl. GPS) except JFIF from a JPEG. */
export function stripJpeg(buf: Buffer): Buffer {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw domain("فایل JPEG معتبر نیست");
  const out: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw domain("فایل JPEG معتبر نیست");
    const marker = buf[i + 1];
    if (marker === 0xda) {
      out.push(buf.subarray(i));
      break;
    }
    const len = buf.readUInt16BE(i + 2);
    const seg = buf.subarray(i, i + 2 + len);
    const isApp = marker >= 0xe1 && marker <= 0xef; // keep APP0 (JFIF)
    if (!isApp && marker !== 0xfe) out.push(seg); // drop comments too
    i += 2 + len;
  }
  return Buffer.concat(out);
}

/** Drop textual/EXIF PNG chunks. */
export function stripPng(buf: Buffer): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buf.subarray(0, 8).equals(sig)) throw domain("فایل PNG معتبر نیست");
  const out: Buffer[] = [sig];
  let i = 8;
  while (i < buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.subarray(i + 4, i + 8).toString("latin1");
    const chunk = buf.subarray(i, i + 12 + len);
    if (!["tEXt", "iTXt", "zTXt", "eXIf", "tIME"].includes(type)) out.push(chunk);
    i += 12 + len;
  }
  return Buffer.concat(out);
}

function storageDir() {
  const u = config().STORAGE_URL;
  if (!u.startsWith("local:")) requireIntegration("storage");
  return path.resolve(process.cwd(), u.slice("local:".length));
}

export async function saveMenuImage(scope: Scope, file: File) {
  if (!config().sandbox) requireIntegration("storage");
  if (file.size <= 0 || file.size > MAX) throw domain("حجم تصویر باید کمتر از ۳ مگابایت باشد");
  const raw = Buffer.from(await file.arrayBuffer());
  let mime: string, clean: Buffer;
  if (raw[0] === 0xff && raw[1] === 0xd8) ((mime = "image/jpeg"), (clean = stripJpeg(raw)));
  else if (raw[0] === 0x89 && raw[1] === 0x50) ((mime = "image/png"), (clean = stripPng(raw)));
  else throw domain("فقط تصویر JPEG یا PNG پذیرفته می‌شود");
  const id = crypto.randomUUID();
  const dir = path.join(storageDir(), scope.org, scope.branch);
  await fs.mkdir(dir, { recursive: true });
  const ext = mime === "image/jpeg" ? "jpg" : "png";
  await fs.writeFile(path.join(dir, `${id}.${ext}`), clean);
  await q(
    pool(),
    `INSERT INTO menu_images(org,branch,id,path,mime,bytes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [
      scope.org,
      scope.branch,
      id,
      `${scope.org}/${scope.branch}/${id}.${ext}`,
      mime,
      clean.length,
      scope.member,
    ],
  );
  await audit(pool(), scope, scope.member, "image.uploaded", id, { bytes: clean.length });
  return { id, url: `/api/v1/media/${id}` };
}

export async function readMenuImage(id: string) {
  const r = await one<{ path: string; mime: string }>(
    pool(),
    `SELECT path,mime FROM menu_images WHERE id=$1`,
    [id],
  );
  if (!r) throw notFound("تصویر");
  const file = path.join(storageDir(), r.path);
  return { body: await fs.readFile(file), mime: r.mime };
}
