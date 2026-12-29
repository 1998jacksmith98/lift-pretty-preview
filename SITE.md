# Personal trainer preview template

Reusable Halfpenny Digital website for personal trainers offering in-person PT, online coaching and hybrid training. The included content and photos are from Coached by Sof. For a new client, change only the content pack and `content.json`.

Requires Node.js 20 or later. `sharp` is the only dependency. `ffmpeg` is optional.

## First run

```bash
npm install
npm run build
npm start
```

Open http://localhost:4173. The build writes the deployable site to `public/`.

## Swap in a new client

1. **Create a separate private repository for the client.** Don't push a new client's site to this template repo.

   ```bash
   gh repo clone 1998jacksmith98/pt-preview-template client-name-preview
   cd client-name-preview
   gh repo create 1998jacksmith98/client-name-preview --private
   git remote set-url origin https://github.com/1998jacksmith98/client-name-preview.git
   git remote -v
   ```

2. **Replace the previous pack.** Remove the old client's `photos/`, `videos/` and `BRIEF.md`, then copy in the new pack. Removing the old folders keeps the previous client's photos out of the new repository.

   ```bash
   rm -rf photos videos BRIEF.md
   cp -R /path/to/new-pack/photos ./photos
   cp /path/to/new-pack/BRIEF.md ./BRIEF.md
   mkdir -p videos
   # Only if the new pack contains videos:
   cp -R /path/to/new-pack/videos/. ./videos/
   ```

3. **Edit `content.json`.** Start from the generic starter content so none of Sof's personal story remains:

   ```bash
   cp examples/new-client-content.json content.json
   ```

   Replace the example identity with the details in `BRIEF.md`: trading name, wordmark, names, Instagram, location, story, credentials and specialisms. The starter already has `"images": "auto"` and `"kit": null`. Change the colours and hero headline to give each trainer their own look. Use only real photos and facts supplied for that client. If adding reviews later, show first names only.

4. **Build.**

   ```bash
   npm install
   npm run build
   npm start
   ```

5. **Check the result.** Open http://localhost:4173 at mobile (390×844) and desktop (1440×900) sizes. Check photo crops, text, menu, Instagram links and the preview form. Search `content.json` and `public/index.html` for the example name or any previous client's name. The enquiry form only shows a success message on the page; it doesn't send anything.

6. **Push to the client's GitHub repo and create a Vercel project.**

   ```bash
   git remote -v
   git add -A
   git commit -m "Build client preview"
   git push -u origin main
   ```

   In Vercel, use the `pbp3` team: **Add New → Project**, import the client's GitHub repository, and deploy. Keep the root directory as the repository root. `vercel.json` sets the build command to `npm run build` and the output directory to `public`, so no dashboard settings are needed. Commit the new pack, because Vercel builds directly from `photos/` and `videos/`. Check that the intended link opens without a Vercel login before sharing it.

   Optionally set `meta.url` to the deployed URL and rebuild to add the canonical URL.

## Photo pack naming

Use about 25 strong, real photos. Prefer portrait orientation.

| File | Use |
| --- | --- |
| `photos/hero-01.jpg` | Main hero. Portrait, solo. |
| `photos/hero-02…`, `hero-03…`, `hero-04…` | Optional additional photos from the same shoot. |
| `photos/owner-NN-*.jpg` | Portraits and selfies. `owner-01` should ideally be a strong portrait with the face visible, for the story. |
| `photos/action-NN-*.jpg` | Running, outdoor and moving shots. |
| `photos/training-NN-*.jpg` | Gym sessions, equipment and POV shots. |
| `photos/extras/` | Weak shots. Never selected automatically, but can be referenced manually. |

Examples: `hero-01.jpg`, `hero-02-outdoor.jpg`, `owner-01-portrait.jpg`. JPG, JPEG, PNG, WebP, AVIF and TIFF are supported. The description after the number is optional. Files are sorted numerically. Unrecognised filenames are ignored by auto mapping and reported during the build.

Put optional clips in `videos/`. MP4 is preferred; MOV, M4V and WebM are also accepted.

## Automatic image mapping

Set this in `content.json`:

```json
"images": "auto"
```

Slots are filled in this order, each taking the lowest-numbered unused photo from the preferred categories:

| Slot | Preferred category, then fallbacks |
| --- | --- |
| `hero` | `hero` → `owner` → `action` → `training` (normally `hero-01`) |
| `storyPortrait` | `owner` → `action` → `training` → `hero` (normally `owner-01`) |
| `services.inPerson` | `training` → `action` → `owner` |
| `online` | `action` → `owner` → `training` |
| `services.online` | `owner` → `training` → `action` |
| `services.hybrid` | `action` → `training` → `owner` |
| `storySecond` | Remaining `owner` → `action` → `training`; hidden if none remain |
| `gallery` | Up to 10: remaining hero photos (`hero-02`, `hero-03`, …), then cycling through `action`, `owner`, `training` |
| `results` | Up to 4, cycling through remaining `training`, `action`, `owner` |
| `videoPoster` | A frame from the video; if ffmpeg is missing, the hero photo |

All remaining `hero` photos are reserved for the start of the gallery. The gallery is filled before the results, while reserving up to four unused non-hero photos (or half of them, if fewer) for results. If a small pack runs out of distinct photos, the main slots may reuse a photo. `photos/extras/` is never used automatically. Automatic alt text is generic and based on the trainer's name and photo category.

Preview the automatic selection without building:

```bash
npm run map
```

### Manual mapping and overrides

The default `content.json` maps every slot explicitly to reproduce Sof's site. A slot can be:

- a filename relative to `photos/`, such as `"hero-01.jpg"`;
- an object with optional alt text and cropping:

  ```json
  { "file": "owner-01-portrait.jpg", "alt": "Alex smiling outdoors", "position": "center 20%" }
  ```

- `"auto"` to use that slot's automatic choice;
- `null` (or `[]` for a list) to hide it.

`images.gallery` and `images.results` are lists. Result images can also have a `"label"`. Photos in extras can be used manually, for example `"extras/extra-photo.jpg"`.

To use automatic mapping with a few overrides:

```json
"images": {
  "auto": true,
  "storySecond": null,
  "videoPoster": { "file": "training-01-squat.jpg", "alt": "Training in the gym" }
}
```

## Content reference

All site copy is in `content.json`.

| Field | Purpose |
| --- | --- |
| `tradingName`, `firstName`, `fullName` | Trainer and business identity |
| `wordmark.first`, `wordmark.middle`, `wordmark.last` | Three wordmark parts, e.g. `Coached` / `by` / `Sof`. Any part can be `null`. |
| `instagram` | `handle` and `url`; URL can be `null` to derive it from the handle. Set the whole object to `null` to hide Instagram links. |
| `location` | `area` and `region` |
| `faviconInitials` | Favicon letters; `null` derives them from the wordmark |
| `colours` | Hex values: `accent`, `accentLight`, `dark`, `offWhite` |
| `meta` | `title`, `description`, `url`, and optional Open Graph and Twitter titles and descriptions |
| `hero` | `eyebrow`, `headline`, `subline`, `primaryCta`, `secondaryCta` |
| `story` | Heading, `paragraphs`, `credentials` chips, `specialisms` chips |
| `train` | Heading, intro, `points`, and `video` |
| `services.items` | `inPerson`, `online`, `hybrid`; each has intro-strip copy, card copy, optional tag, call to action and form option |
| `online` | Heading, intro, `benefits` (what you get), `steps`, `audience` (who it's for) |
| `gallery`, `results` | Section headings and copy; images are under `images` |
| `kit` | Optional kit/affiliate line: `title`, `text`, `url`, `linkLabel`. Set `kit` to `null` to hide it. Without a custom URL, the link goes to Instagram. |
| `faq.items` | List of `question` and `answer` |
| `contact` | Enquiry section and preview-form copy |
| `navigation`, `mobileCta` | Fixed header, overlay menu and bottom mobile buttons |
| `images` | `hero`, `storyPortrait`, `storySecond`, `services.inPerson`, `services.online`, `services.hybrid`, `online`, `gallery`, `results`, `videoPoster` |

Headlines use `{ "text": "Plain text", "accent": "italic accent." }`. The accent can be `null`.

Any text value can contain these tokens, which are replaced at build time:

`[[firstName]]`, `[[fullName]]`, `[[tradingName]]`, `[[area]]`, `[[region]]`, `[[location]]`, `[[locationDisplay]]`, `[[instagram]]`, `[[instagramUrl]]`.

Setting a section to `null` or emptying the list it depends on hides that section, along with navigation links to it.

### Video

```json
"video": { "file": "auto", "alt": "[[firstName]] training", "posterTime": 0 }
```

- `file`: a filename in `videos/`, or `"auto"` for the first video. Set `train.video` to `null` to disable the video.
- `posterTime`: seconds into the video for an extracted poster. Sof's original poster is at 8 seconds.
- `images.videoPoster`: a mapped photo takes priority over extracting a video frame. Use `null` or `"auto"` to extract a frame. If there is no video but a poster photo is mapped, the photo is shown.

If ffmpeg is installed, the build compresses the video to a muted H.264 MP4. If it is missing, the build prints a warning and copies the original video unchanged. Vercel's build environment may not include ffmpeg; in that case the original video is deployed, so use a reasonably small MP4.

## Files

- `content.json` — all client content, colours and image mapping
- `examples/new-client-content.json` — generic starting content for a new client
- `src/index.template.html` — page template
- `src/styles.css`, `src/main.js`, `src/fonts/` — styles, interactions and self-hosted fonts
- `scripts/build.mjs` — renders HTML and generates responsive WebP images, video, poster, Open Graph image, favicon and Apple touch icon
- `public/` — generated output; do not edit

Keep the fixed top navigation and fixed mobile bottom bar.
