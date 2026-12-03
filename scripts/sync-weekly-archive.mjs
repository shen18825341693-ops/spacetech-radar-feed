import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { WEEK_ID, buildArchive, buildIndex } from "./weekly-archive-core.mjs";

const data = new URL("../public/data/", import.meta.url);
const dir = new URL("weekly/", data);
const now = new Date();
const read = async (url) => JSON.parse(await readFile(url, "utf8"));
const write = async (url, value) => {
  await writeFile(new URL(url.href + ".tmp"), JSON.stringify(value, null, 2) + "\n");
  await rename(new URL(url.href + ".tmp"), url);
};

await mkdir(dir, { recursive: true });
const stored = {};
for (const name of await readdir(dir)) {
  const id = name.replace(/\.json$/, "");
  if (WEEK_ID.test(id)) stored[id] = await read(new URL(name, dir));
}
const recent = await read(new URL("recent-launches.json", data)).catch(() => null);
const news = await read(new URL("official-news.json", data)).catch(() => null);
const changed = buildArchive(recent, news, stored, now);
for (const [id, file] of Object.entries(changed)) await write(new URL(id + ".json", dir), file);
await write(new URL("index.json", dir), buildIndex({ ...stored, ...changed }, now));
console.log(`weekly archive: ${Object.keys(changed).join(", ") || "nothing new"}`);
