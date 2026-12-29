import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
import { autoImages, discover, resolveImages, IMAGE_EXT } from "./auto-images.mjs";
import { render, escapeHtml as esc, present } from "./template.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public");
const cache = path.join(root, ".build-cache");
const abs = (...p) => path.join(root, ...p);
const read = (p) => fs.readFileSync(abs(p), "utf8");
const arr = (v) => Array.isArray(v) ? v : [];

function write(rel, data) {
  const dest = path.join(out, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, data);
}

function safePath(folder, file) {
  if (typeof file !== "string" || !file.trim()) throw new Error("Expected a filename in " + folder + "/");
  let clean = file.replaceAll("\\", "/").replace(/^\.\//, "");
  if (clean.startsWith(folder + "/")) clean = clean.slice(folder.length + 1);
  const base = fs.realpathSync(abs(folder));
  const target = path.resolve(base, clean);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    throw new Error("File not found: " + folder + "/" + clean);
  }
  const real = fs.realpathSync(target);
  if (!real.startsWith(base + path.sep)) throw new Error("File is outside " + folder + "/: " + file);
  return { real, clean: path.relative(base, real).split(path.sep).join("/") };
}

// ---------- Colours ----------
function rgb(hex) {
  if (typeof hex !== "string" || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) {
    throw new Error("Invalid colour: " + hex + ". Use a hex colour such as #CD8B7F.");
  }
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
const hex = (a) => "#" + a.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => {
  const x = rgb(a), y = rgb(b);
  return hex(x.map((v, i) => v + (y[i] - v) * t));
};

function theme(c) {
  const colours = {
    accent: c?.accent ?? "#CD8B7F",
    accentLight: c?.accentLight ?? c?.accent ?? "#D6ABA0",
    dark: c?.dark ?? "#1F1F20",
    offWhite: c?.offWhite ?? "#E6E3EB",
  };
  for (const v of Object.values(colours)) rgb(v);
  const { accent, accentLight, dark, offWhite } = colours;
  const original =
    [accent, accentLight, dark, offWhite].map((v) => hex(rgb(v))).join() ===
    "#cd8b7f,#d6aba0,#1f1f20,#e6e3eb";

  // Preserve the original secondary palette for the original colours.
  const p = {
    ink: dark,
    dusty: accent,
    blush: accentLight,
    off: offWhite,
    charcoal: original ? "#2a2829" : mix(dark, offWhite, 0.055),
    warm: original ? "#726b65" : mix(dark, offWhite, 0.38),
    brown: original ? "#54362f" : mix(accent, dark, 0.52),
    cream: original ? "#f4f0ef" : mix(offWhite, "#ffffff", 0.55),
    white: original ? "#faf8f7" : mix(offWhite, "#ffffff", 0.8),
    "page-top": original ? "#f7f3f2" : mix(offWhite, "#ffffff", 0.68),
    "page-bottom": original ? "#efeae7" : mix(offWhite, "#ffffff", 0.34),
  };
  const lines = Object.entries(p).map(([k, v]) => "  --theme-" + k + ": " + v + ";");
  for (const k of ["ink", "charcoal", "dusty", "blush", "off", "white", "cream"]) {
    lines.push("  --" + k + "-rgb: " + rgb(p[k]).join(", ") + ";");
  }
  lines.push(
    "  --accent: " + accent + ";",
    "  --accent-light: " + accentLight + ";",
    "  --dark: " + dark + ";",
    "  --off-white: " + offWhite + ";"
  );
  return { colours, css: ":root {\n" + lines.join("\n") + "\n}\n\n" };
}

// ---------- Content ----------
function safeUrl(url) {
  if (!present(url)) return null;
  const u = String(url).trim();
  if (/^#[\w-]+$/.test(u) || /^https?:\/\//i.test(u) || /^mailto:[^\s]+$/i.test(u)) return u;
  throw new Error("Unsupported link: " + u + ". Use an #anchor, https:// URL or mailto: link.");
}

function expand(content) {
  const handle = String(content.instagram?.handle ?? "").replace(/^@/, "");
  const loc = typeof content.location === "string"
    ? { area: content.location, region: null }
    : (content.location ?? {});
  const fullLocation = [loc.area, loc.region].filter(present).join(", ");
  const displayLocation = [loc.area, loc.region].filter(present).join(" · ");
  const instagram = present(content.instagram) && (handle || content.instagram.url)
    ? {
        handle,
        at: handle ? "@" + handle : "Instagram",
        url: safeUrl(content.instagram.url || ("https://www.instagram.com/" + encodeURIComponent(handle) + "/")),
      }
    : null;
  const tokens = {
    firstName: content.firstName,
    fullName: content.fullName || content.firstName,
    tradingName: content.tradingName,
    area: loc.area,
    region: loc.region,
    location: fullLocation,
    locationDisplay: displayLocation,
    instagram: instagram?.at,
    instagramUrl: instagram?.url,
  };
  const walk = (v) => {
    if (typeof v === "string") {
      return v.replace(/\[\[(\w+)\]\]/g, (_, k) => {
        if (!(k in tokens)) throw new Error("Unknown content token: [[" + k + "]]");
        return tokens[k] ?? "";
      });
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  const c = walk(content);
  c.firstName ||= c.fullName || c.tradingName || "";
  c.fullName ||= c.firstName;
  c.tradingName ||= c.fullName;
  c.location = { area: loc.area || null, region: loc.region || null, display: displayLocation || null, full: fullLocation || null };
  c.instagram = instagram;
  return c;
}

function headline(h) {
  if (!present(h)) return null;
  if (typeof h === "string") return esc(h);
  const text = esc(h.text);
  const accent = h.accent ? "<em>" + esc(h.accent) + "</em>" : "";
  return [text, accent].filter(Boolean).join(" ") + esc(h.after || "") || null;
}

// ---------- Media ----------
const imageCache = new Map();
let client;

function normaliseImage(value) {
  if (!present(value)) return null;
  const v = typeof value === "string" ? { file: value } : value;
  if (!present(v.file)) return null;
  return v;
}

function defaultAlt(file) {
  const category = path.basename(file).split("-")[0].toLowerCase();
  const descriptions = {
    hero: "Personal trainer ",
    owner: "Portrait of personal trainer ",
    action: "Outdoor and active training with ",
    training: "Training session with ",
  };
  return descriptions[category] ? descriptions[category] + client.firstName : client.tradingName;
}

async function makeWebp(source, name) {
  if (imageCache.has(name)) return imageCache.get(name);
  const metadata = await sharp(source).metadata();
  const rotated = [5, 6, 7, 8].includes(metadata.orientation);
  const sw = rotated ? metadata.height : metadata.width;
  const sh = rotated ? metadata.width : metadata.height;
  const height = Math.round(1080 * sh / sw);
  for (const width of [640, 1080]) {
    const dest = path.join(out, "assets/img/" + name + "-" + width + ".webp");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    await sharp(source).rotate().resize({ width }).webp({ quality: 80, effort: 4 }).toFile(dest);
  }
  const asset = {
    small: "./assets/img/" + name + "-640.webp",
    large: "./assets/img/" + name + "-1080.webp",
    width: 1080,
    height,
  };
  imageCache.set(name, asset);
  return asset;
}

async function image(value) {
  const v = normaliseImage(value);
  if (!v) return null;
  const { real, clean } = safePath("photos", v.file);
  if (!IMAGE_EXT.test(real)) throw new Error("Unsupported image format: photos/" + clean);
  const slug = clean.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "photo";
  const hash = crypto.createHash("sha1").update(clean).digest("hex").slice(0, 8);
  const asset = await makeWebp(real, slug + "-" + hash);
  let style = "";
  if (v.position) {
    if (!/^[\w\s.%+-]+$/.test(v.position)) throw new Error("Invalid image position: " + v.position);
    style = ' style="object-position: ' + v.position + '"';
  }
  return { ...asset, source: real, alt: v.alt ?? defaultAlt(clean), label: v.label || null, style };
}

function picture(im, sizes = "100vw", eager = false) {
  if (!im) return null;
  return '<picture><source type="image/webp" srcset="' + im.small + ' 640w, ' + im.large + ' 1080w" sizes="' +
    esc(sizes) + '" /><img src="' + im.large + '" alt="' + esc(im.alt) + '" width="' + im.width +
    '" height="' + im.height + '"' + im.style +
    (eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"') + " /></picture>";
}

const VIDEO_EXT = /\.(mp4|m4v|mov|webm)$/i;

function run(cmd, args) {
  return spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
}

async function media(train, posterValue) {
  if (!present(train)) return null;
  let video = null;
  const spec = train.video;
  let filename = typeof spec === "string" ? spec : spec?.file;
  if (filename === "auto") {
    const dir = abs("videos");
    filename = fs.existsSync(dir)
      ? fs.readdirSync(dir).filter((f) => VIDEO_EXT.test(f) && fs.statSync(path.join(dir, f)).isFile())
          .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))[0] ?? null
      : null;
  }
  const ffmpeg = run("ffmpeg", ["-version"]).status === 0;
  let source = null;
  if (filename) {
    source = safePath("videos", filename).real;
    const ext = path.extname(source).toLowerCase();
    if (!VIDEO_EXT.test(ext)) throw new Error("Unsupported video format: " + filename);
    const targetExt = ffmpeg ? ".mp4" : ext;
    const rel = "assets/video/training" + targetExt;
    const dest = path.join(out, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });

    if (ffmpeg) {
      fs.mkdirSync(cache, { recursive: true });
      const hash = crypto.createHash("sha256").update(fs.readFileSync(source)).update("video-v1").digest("hex");
      const cached = path.join(cache, hash + ".mp4");
      if (!fs.existsSync(cached)) {
        console.log("Compressing video with ffmpeg...");
        const temp = cached + ".tmp.mp4";
        const r = run("ffmpeg", [
          "-y", "-loglevel", "error", "-i", source,
          "-map", "0:v:0", "-an",
          "-vf", "scale='min(720,iw)':-2",
          "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "27",
          "-pix_fmt", "yuv420p", "-movflags", "+faststart", temp,
        ]);
        if (r.status !== 0) throw new Error("ffmpeg could not compress the video:\n" + (r.stderr || r.error));
        fs.renameSync(temp, cached);
      }
      fs.copyFileSync(cached, dest);
    } else {
      console.warn("WARNING: ffmpeg not found — skipping video compression. Copying the original video instead.");
      fs.copyFileSync(source, dest);
      if (ext === ".mov") console.warn("WARNING: MOV files may not play in all browsers. Use MP4 or install ffmpeg.");
    }
    video = {
      src: "./" + rel,
      type: targetExt === ".webm" ? "video/webm" : "video/mp4",
      alt: (typeof spec === "object" && spec?.alt) || (client.firstName + " training"),
    };
  }

  let poster = null;
  if (present(posterValue) && posterValue !== "auto") {
    poster = await image(posterValue);
  } else if (source) {
    if (ffmpeg) {
      fs.mkdirSync(cache, { recursive: true });
      let time = typeof spec === "object" ? Number(spec?.posterTime ?? 0) : 0;
      if (!Number.isFinite(time) || time < 0) throw new Error("train.video.posterTime must be a non-negative number.");
      const frame = path.join(cache, "poster-frame.png");
      fs.rmSync(frame, { force: true });
      const r = run("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(time), "-i", source, "-frames:v", "1", frame]);
      if (r.status !== 0 || !fs.existsSync(frame)) {
        throw new Error("Could not extract a video poster at " + time + "s. Set images.videoPoster or change train.video.posterTime.\n" + (r.stderr || ""));
      }
      poster = await makeWebp(frame, "video-poster");
      fs.rmSync(frame, { force: true });
    } else {
      console.warn("WARNING: ffmpeg not found — skipping video frame extraction; using the hero photo as the video poster if available.");
      poster = currentImages.hero;
    }
    if (poster) poster = { ...poster, alt: video?.alt || client.tradingName, style: poster.style || "" };
   }
  return { video, poster };
}

let currentImages = {};

async function cropTop(source, width, height) {
  const input = await sharp(source).rotate().toBuffer({ resolveWithObject: true });
  const sw = input.info.width, sh = input.info.height;
  const scale = Math.max(width / sw, height / sh);
  const rw = Math.max(width, Math.round(sw * scale));
  const rh = Math.max(height, Math.round(sh * scale));
  const resized = await sharp(input.data).resize(rw, rh, { fit: "fill" }).toBuffer();
  // Start slightly below the top on portrait photos to keep the face in frame.
  return sharp(resized).extract({ left: Math.floor((rw - width) / 2), top: 0, width, height });
}

async function socialImages(hero, colours, initials, name) {
  const letters = String(initials || "");
  const size = [...letters].length >= 3 ? 21 : [...letters].length === 2 ? 28 : 36;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="' + esc(name) + '">\n' +
    '  <rect width="64" height="64" rx="14" fill="' + esc(colours.dark) + '"/>\n' +
    '  <text x="32" y="42" text-anchor="middle" font-family="Georgia, \'Times New Roman\', serif" font-style="italic" font-size="' +
    size + '" fill="' + esc(colours.accent) + '">' + esc(letters) + "</text>\n</svg>\n";
  write("favicon.svg", svg);

  if (hero) {
    const og = await cropTop(hero.source, 1200, 630);
    const overlay = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="' + colours.dark + '" fill-opacity=".12"/></svg>');
    await og.composite([{ input: overlay }]).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(out, "assets/img/og-hero.jpg"));
    const apple = await cropTop(hero.source, 180, 180);
    await apple.flatten({ background: colours.dark }).png().toFile(path.join(out, "assets/img/apple-touch.png"));
  } else {
    fs.mkdirSync(path.join(out, "assets/img"), { recursive: true });
    await sharp(Buffer.from(svg)).resize(1200, 630, { fit: "contain", background: colours.dark }).flatten({ background: colours.dark })
      .jpeg({ quality: 84 }).toFile(path.join(out, "assets/img/og-hero.jpg"));
    await sharp(Buffer.from(svg)).resize(180, 180).flatten({ background: colours.dark }).png()
      .toFile(path.join(out, "assets/img/apple-touch.png"));
  }
}

// ---------- Build ----------
function defaultSection(c, key) {
  return c[key] ?? {};
}

async function build() {
  const content = JSON.parse(read("content.json"));
  if (process.argv.includes("--print-auto")) {
    console.log(JSON.stringify(autoImages(root), null, 2));
    return;
  }
  const c = client = expand(content);
  const colours = theme(c.colours);
  const mapping = resolveImages(root, c.images);

  // Only clear output previously created by this builder.
  if (fs.existsSync(out)) {
    const marker = path.join(out, ".pt-template-build");
    if (!fs.existsSync(marker) && fs.readdirSync(out).length) {
      throw new Error("Refusing to clear public/: it contains files not created by this build. Move them first.");
    }
    fs.rmSync(out, { recursive: true, force: true });
  }
  fs.mkdirSync(out, { recursive: true });
  write(".pt-template-build", "Generated by scripts/build.mjs\n");

  const img = {};
  for (const k of ["hero", "storyPortrait", "storySecond", "online"]) img[k] = await image(mapping[k]);
  currentImages = img;

  const svc = mapping.services || {};
  const serviceImages = {};
  for (const k of ["inPerson", "online", "hybrid"]) {
    if (c.services && c.services.items?.[k]) serviceImages[k] = await image(svc[k]);
  }
  const gallery = [];
  if (present(c.gallery)) for (const v of arr(mapping.gallery)) {
    const im = await image(v);
    if (im) gallery.push({ picture: picture(im, "280px") });
  }
  const results = [];
  if (present(c.results)) for (const v of arr(mapping.results)) {
    const im = await image(v);
    if (im) results.push({ picture: null, label: im.label, im });
  }
  results.forEach((r, i) => {
    r.picture = picture(r.im, i === 0 ? "(max-width: 699px) 92vw, 50vw" : "(max-width: 699px) 45vw, 22vw");
  });
  const trainMedia = present(c.train) ? await media(c.train, mapping.videoPoster) : null;

  const s = {
    story: defaultSection(c, "story"),
    train: defaultSection(c, "train"),
    services: defaultSection(c, "services"),
    online: defaultSection(c, "online"),
    gallery: defaultSection(c, "gallery"),
    results: defaultSection(c, "results"),
    faq: defaultSection(c, "faq"),
  };

  const show = {};
  show.story = present(c.story) && [s.story.paragraphs, s.story.credentials, s.story.specialisms].some(present);
  show.train = present(c.train) && (present(trainMedia?.video) || present(trainMedia?.poster) || present(s.train.points));
  const serviceKeys = ["inPerson", "online", "hybrid"].filter((k) => present(c.services) && present(s.services.items?.[k]));
  show.services = serviceKeys.length > 0;
  show.intro = serviceKeys.some((k) => present(s.services.items[k].introTitle) || present(s.services.items[k].introText));
  show.online = present(c.online) && [s.online.benefits, s.online.steps, s.online.audience].some(present);
  show.gallery = present(c.gallery) && gallery.length > 0;
  show.results = present(c.results) && results.length > 0;
  show.kit = present(c.kit) && (typeof c.kit === "string" || present(c.kit.title) || present(c.kit.text));
  show.faq = present(c.faq) && present(s.faq.items);
  show.enquire = true;

  const link = (url, fallback = "#enquire") => {
    const u = safeUrl(url) || fallback;
    if (u.startsWith("#")) {
      const id = u.slice(1);
      if (id in show && !show[id]) return fallback;
    }
    return u;
  };
  const nav = (list) => arr(list)
    .filter((n) => present(n) && (!String(n.href || "").startsWith("#") || show[n.href.slice(1)] !== false))
    .map((n) => ({ label: n.label, href: link(n.href) }));

  const raw = {};
  const hero = c.hero || {};
  raw.heroHeadline = headline(hero.headline);
  for (const k of Object.keys(s)) raw[k + "Headline"] = headline(s[k].headline);
  const contact = c.contact || {};
  raw.contactHeadline = headline(contact.headline);

  raw.hero = picture(img.hero, "100vw", true);
  raw.storyPortrait = picture(img.storyPortrait, "(max-width: 899px) 92vw, 420px");
  raw.storySecond = picture(img.storySecond, "(max-width: 899px) 92vw, 280px");
  raw.online = picture(img.online, "(max-width: 899px) 92vw, 420px");
  raw.poster = picture(trainMedia?.poster, "(max-width: 899px) 92vw, 420px");

  const wm = c.wordmark || {};
  const wordmark = [wm.first, wm.middle, wm.last].some(present)
    ? { first: wm.first || null, middle: wm.middle || null, last: wm.last || null }
    : { first: null, middle: null, last: c.tradingName };

  raw.wordmark = ["first", "middle", "last"]
    .filter((k) => present(wordmark[k]))
    .map((k) => '<span class="wordmark__' + k + '">' + esc(wordmark[k]) + "</span>").join("\n        ");
  raw.instagramIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>';

  const formValues = { inPerson: "in-person", online: "online", hybrid: "hybrid" };
  const services = serviceKeys.map((k) => {
    const item = s.services.items[k];
    const href = link(item.ctaHref);
    return {
      ...item,
      value: formValues[k],
      picture: picture(serviceImages[k], "(max-width: 899px) 92vw, 33vw"),
      href,
      buttonClass: item.featured ? "btn--blush" : "btn--light",
      formOption: item.formOption || item.title,
    };
  });

  const meta = c.meta || {};
  const siteUrl = meta.url ? safeUrl(meta.url) : null;
  if (siteUrl && !/^https?:\/\//i.test(siteUrl)) throw new Error("meta.url must be an absolute http(s) URL or null.");
  const og = "./assets/img/og-hero.jpg";
  const m = {
    title: meta.title || c.tradingName,
    description: meta.description || hero.subline || null,
    url: siteUrl,
    ogTitle: meta.ogTitle || meta.title || c.tradingName,
    ogDescription: meta.ogDescription || meta.description || hero.subline || null,
    twitterTitle: meta.twitterTitle || c.tradingName,
    twitterDescription: meta.twitterDescription || meta.description || hero.subline || null,
    image: og,
  };

  const kit = typeof c.kit === "string" ? { title: null, text: c.kit } : { ...(c.kit || {}) };
  kit.url = safeUrl(kit.url);
  kit.custom = present(kit.url);
  if (!kit.custom && c.instagram) {
    kit.linkUrl = c.instagram.url;
    kit.linkLabel = c.instagram.at;
  } else {
    kit.linkUrl = kit.url;
    kit.linkLabel = kit.linkLabel || "View kit";
  }

  const storyImageCount = Number(!!img.storyPortrait) + Number(!!img.storySecond);
  const onlineLeft = present(s.online.benefits) || present(s.online.steps);

  const view = {
    c,
    s,
    hero,
    contact,
    m,
    img,
    raw,
    show,
    kit,
    colours: colours.colours,
    nav: { desktop: nav(c.navigation?.desktop), mobile: nav(c.navigation?.mobile) },
    mobileCta: arr(c.mobileCta).filter(present).map((n) => ({ label: n.label, href: link(n.href) })),
    services,
    intro: services.filter((x) => present(x.introTitle) || present(x.introText)),
    serviceClass: services.length < 3 ? " services__grid--" + services.length : "",
    gallery,
    results,
    video: trainMedia?.video || null,
    poster: trainMedia?.poster || null,
    trainSingle: !(trainMedia?.video || trainMedia?.poster),
    storyImageCount: storyImageCount || false,
    storySingle: storyImageCount === 1,
    onlineLeft,
    links: {
      online: show.online ? "#online" : "#services",
      secondary: show.online ? "#online" : (show.services ? "#services" : "#enquire"),
    },
  };
  // If a section is hidden, don't require every nested content field to exist.
  const html = render(read("src/index.template.html"), withDefaults(view));
  write("index.html", html);
  write("css/styles.css", colours.css + read("src/styles.css"));
  fs.mkdirSync(path.join(out, "js"), { recursive: true });
  fs.copyFileSync(abs("src/main.js"), path.join(out, "js/main.js"));
  fs.cpSync(abs("src/fonts"), path.join(out, "assets/fonts"), { recursive: true });

  const initials = c.faviconInitials ?? (c.wordmark?.first && c.wordmark?.last
    ? [...c.wordmark.first][0] + [...c.wordmark.last][0]
    : [...c.tradingName][0] || "");
  await socialImages(img.hero, colours.colours, initials, c.tradingName);

  const leftovers = [];
  if ((c.images === "auto") || c.images?.auto) {
    leftovers.push(...discover(root).ignored);
  }
  if (leftovers.length) console.warn("Auto mapping ignored unrecognised photos: " + leftovers.join(", "));
  console.log("Built public/ for " + c.tradingName + " (" + imageCache.size + " unique images).");
}

// Allow optional fields to be omitted from content.json.
function withDefaults(value) {
  if (!value || typeof value !== "object") return value;
  const wrapped = Array.isArray(value) ? value : new Proxy(value, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver);
      if (typeof prop === "symbol") return v;
      if (v === undefined) return prop === "toJSON" || prop === "then" ? undefined : empty;
      return withDefaults(v);
    },
  });
  if (Array.isArray(value)) return value.map(withDefaults);
  return wrapped;
}
const empty = new Proxy(Object.create(null), {
  get(target, prop) {
    if (typeof prop === "symbol" || prop === "toJSON" || prop === "then") return undefined;
    return empty;
  },
});


build().catch((err) => {
  console.error("Build failed: " + err.message);
  process.exitCode = 1;
});

