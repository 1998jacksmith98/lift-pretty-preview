import fs from "node:fs";
import path from "node:path";

export const IMAGE_EXT = /\.(jpe?g|png|webp|avif|tiff?)$/i;

export function discover(root) {
  const dir = path.join(root, "photos");
  const groups = { hero: [], owner: [], action: [], training: [] };
  const ignored = [];
  if (!fs.existsSync(dir)) return { groups, ignored };
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !IMAGE_EXT.test(entry.name)) continue;
    const m = entry.name.match(/^(hero|owner|action|training)-(\d+)(?:[-_.].*)?$/i);
    if (m) groups[m[1].toLowerCase()].push({ file: entry.name, n: Number(m[2]) });
    else ignored.push(entry.name);
  }
  for (const key of Object.keys(groups)) {
    groups[key].sort((a, b) => a.n - b.n || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    groups[key] = groups[key].map((x) => x.file);
  }
  return { groups, ignored };
}

export function autoImages(root) {
  const { groups } = discover(root);
  const used = new Set();
  const all = ["hero", "owner", "action", "training"];

  const take = (cats, reuse = true) => {
    for (const c of cats) {
      const f = groups[c].find((x) => !used.has(x));
      if (f) { used.add(f); return f; }
    }
    if (!reuse) return null;
    for (const c of [...cats, ...all]) if (groups[c].length) return groups[c][0];
    return null;
  };

  const hero = take(["hero", "owner", "action", "training"]);
  const storyPortrait = take(["owner", "action", "training", "hero"]);

  // Save the rest of the hero shoot for the beginning of the gallery.
  const galleryHeroes = groups.hero.filter((f) => !used.has(f));
  galleryHeroes.forEach((f) => used.add(f));

  const inPerson = take(["training", "action", "owner"]);
  const online = take(["action", "owner", "training"]);
  const serviceOnline = take(["owner", "training", "action"]);
  const hybrid = take(["action", "training", "owner"]);
  const storySecond = take(["owner", "action", "training"], false);

  const rotate = (order, limit) => {
    const out = [];
    while (out.length < limit) {
      let added = false;
      for (const c of order) {
        if (out.length >= limit) break;
        const f = take([c], false);
        if (f) { out.push(f); added = true; }
      }
      if (!added) break;
    }
    return out;
  };

  const other = ["action", "training", "owner"];
  const remaining = other.reduce((n, c) => n + groups[c].filter((f) => !used.has(f)).length, 0);
  const resultCount = Math.min(4, Math.floor(remaining / 2));
  const galleryLimit = Math.min(10, galleryHeroes.length + remaining - resultCount);
  const gallery = galleryHeroes.slice(0, galleryLimit);
  gallery.push(...rotate(["action", "owner", "training"], galleryLimit - gallery.length));

  const labels = { training: "training", action: "movement", owner: "consistency", hero: "consistency" };
  const results = rotate(["training", "action", "owner"], resultCount).map((file) => ({
    file,
    label: labels[file.split("-")[0].toLowerCase()],
  }));

  return {
    hero,
    storyPortrait,
    storySecond,
    services: { inPerson, online: serviceOnline, hybrid },
    online,
    gallery,
    results,
    videoPoster: "auto",
  };
}

export function resolveImages(root, input) {
  if (input == null) return {};
  if (input === "auto") return autoImages(root);
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new Error('content.json "images" must be an object, "auto", or null.');
  }

  let cached;
  const auto = () => (cached ??= autoImages(root));
  const full = input.auto === true;
  const allowed = new Set(["auto", "hero", "storyPortrait", "storySecond", "services", "online", "gallery", "results", "videoPoster"]);
  for (const k of Object.keys(input)) {
    if (!allowed.has(k)) throw new Error("Unknown image slot: images." + k);
  }

  const pick = (v, fallback) => v === "auto" || (v === undefined && full) ? fallback() : (v ?? null);
  const out = {};
  for (const k of ["hero", "storyPortrait", "storySecond", "online", "gallery", "results", "videoPoster"]) {
    out[k] = pick(input[k], () => auto()[k]);
  }
  out.services = {};
  const services = input.services === "auto" ? auto().services : (input.services ?? {});
  for (const k of Object.keys(services)) {
    if (!["inPerson", "online", "hybrid"].includes(k)) throw new Error("Unknown image slot: images.services." + k);
  }
  for (const k of ["inPerson", "online", "hybrid"]) {
    out.services[k] = pick(services[k], () => auto().services[k]);
  }
  return out;
}
