import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { makeZip } from "@/lib/zip";

// Downloads the "Nextoris Ball" browser extension as a zip, built from the
// extension/ folder at request time so it always matches this server.
// Unzips to a "nextoris-ball" folder, ready for chrome://extensions → Load unpacked.

const ROOT = path.join(process.cwd(), "extension");
const SKIP = new Set(["scripts"]); // build tooling, not part of the extension

async function collect(dir: string, rel = ""): Promise<{ name: string; data: Buffer }[]> {
  const out: { name: string; data: Buffer }[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith(".")) continue;
    const abs = path.join(dir, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await collect(abs, r)));
    else out.push({ name: `nextoris-ball/${r}`, data: await readFile(abs) });
  }
  return out;
}

export async function GET() {
  await connection(); // always build at request time, never prerender
  const zip = makeZip(await collect(ROOT));
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="nextoris-ball.zip"',
      "Cache-Control": "no-store",
    },
  });
}
