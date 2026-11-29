# Ruvora visual asset manifest

The three selected raster originals define one canonical Ruvora energy-orb family: interlocking champagne-metal ribbons, ribbed smoked amber glass and a layered copper-lit core on obsidian. Reuse these assets and their delivery variants. Do not substitute procedural balls, unrelated AI imagery or generic stock art.

## Provenance

Generation tool: built-in `image_gen__imagegen`. The tool exposed no model selector, so a specific model version, including “GPT Image 2.5”, is **not verified and is not claimed**.

The flagship was generated first. The standalone orb and event composition used the flagship PNG as the reference image. All three generated originals were visually inspected. Full exact prompts and generation provenance are preserved in [docs/ARTWORK-PROVENANCE.md](docs/ARTWORK-PROVENANCE.md).

Canonical PNG masters are committed under `assets/masters`, outside public delivery and app source. The ignored `artwork-output` folder retains the initial working copies but is not the repository source of truth. The PNGs are exact copies of the generated originals. WebP encoding and explicit delivery crops use sharp; no shapes, lighting, colors, or object designs were artistically edited.

## Canonical assets

| Name          | Status and purpose                                                                                | Master                               | Full delivery file                        | Dimensions  | Encoded bytes |
| ------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------- | ----------- | ------------: |
| Flagship      | Canonical campaign composition; desktop homepage hero, storytelling/CTA and share source          | `assets/masters/ruvora-flagship.png` | `public/assets/hero/ruvora-flagship.webp` | 1672 × 941  |        185802 |
| Signature orb | Canonical standalone object; mobile hero, profiles, role dashboards and shared components         | `assets/masters/ruvora-orb.png`      | `public/assets/orbs/ruvora-orb.webp`      | 1254 × 1254 |        302368 |
| Event         | Canonical family composition on an ascending metallic ribbon; event landing/details and discovery | `assets/masters/ruvora-event.png`    | `public/assets/events/ruvora-event.webp`  | 1672 × 941  |        165532 |
| Home share    | Delivery derivative of flagship; homepage Open Graph/social preview                               | Same flagship master                 | `public/assets/share/ruvora-home.webp`    | 1200 × 630  |        107816 |

The same standalone orb supplies creator-economy, Ruvora Link, advertising, participation and dashboard atmospheric needs. These are deliberate reuse contexts, not claims that extra unrelated artworks were generated. Actual placement and browser acceptance are recorded in the final release report.

## Responsive variants

| Family   | File suffix                 | Dimensions | Encoded bytes |
| -------- | --------------------------- | ---------- | ------------: |
| Flagship | `ruvora-flagship-840.webp`  | 840 × 473  |         57416 |
| Flagship | `ruvora-flagship-1280.webp` | 1280 × 720 |        117592 |
| Orb      | `ruvora-orb-640.webp`       | 640 × 640  |         96738 |
| Orb      | `ruvora-orb-960.webp`       | 960 × 960  |        194996 |
| Event    | `ruvora-event-840.webp`     | 840 × 473  |         54008 |
| Event    | `ruvora-event-1280.webp`    | 1280 × 720 |        107420 |

Variants live beside their full delivery files. Use a matching `sizes`/`srcSet` or framework image optimization setup so mobile devices do not fetch unnecessary full-size imagery. These are genuine source dimensions, not 4K output claims; avoid magnifying a small derivative for a large display.

## Composition and crops

- Flagship: large sculpture occupies the right half. Text-safe space is strongest in the upper-left and left-middle. The lower-left satellite begins around 30% of image width, so avoid overlaying body copy there. Use the standalone orb for a tall mobile composition instead of aggressively cropping the flagship.
- Orb: square, fully framed, centered with near-black margin. Preserve the full silhouette where possible. It has an opaque near-black background, **not transparency**.
- Event: primary sculpture occupies center/right, with ascending movement. Text-safe space is strongest at top-left. The ribbon extends into the lower-left; keep long rules outside the artwork.
- Share card: a centered cover crop of the flagship to 1200×630. No text was added; canonical/share metadata supplies titles and descriptions.
- Give informative imagery a meaningful localized description; use empty alt for purely decorative instances. Keep text contrast independent from animated glows.

## Optimization and reproduction

Run `node scripts/optimize-assets.mjs` after installing dependencies. It reads only `assets/masters`, generates full-size quality-92 WebP files, downsizes the responsive variants without upscaling, and makes the explicit 1200×630 cover crop. It reports dimensions and file sizes. The app build consumes the committed delivery files and does not require regeneration.

Encoding strips incidental metadata from delivery files, so this manifest and prompt document preserve provenance. The original masters retain the generated file contents.

Metadata/dimensions were checked after encoding. Local image-view tools encountered the same Windows sandbox helper failure during the encoding pass; final encoded composition and responsive usage must be inspected through the application's browser acceptance pass rather than claimed from metadata alone.

## Pass 02 share cards

No new AI artwork was generated. `public/assets/share/ruvora-orb-card.png` is a 600×600 PNG delivery derivative of the same canonical orb, created for Next ImageResponse compatibility. `/share-card/profile/[handle]`, `/share-card/event/[slug]` and `/share-card/milestone/[handle]` render 1200×630 cards using bounded escaped public text and EN/FR dictionaries. Milestone cards require actual XP of at least 100. Draft/private/unavailable records produce 404. Cards preserve the canonical warm-metal/amber/obsidian family and carry a development label for demo records.

The derivative has no new model provenance; format conversion is not generation. Reproduction is included in `scripts/optimize-assets.mjs`. Browser QA and exact screenshots are referenced by RELEASE_REPORT.md.

## Pass 06 multi-format social promotion cards

No new AI artwork was generated. `/share-card/[kind]/[slug]` reuses the exact canonical `public/assets/share/ruvora-orb-card.png` derivative alongside local zero-dependency ISO/IEC 18004 vector QR codes (`src/lib/qr.ts`) to render downloadable PNG social cards across three native aspect ratios:

- `?format=story` (`1080×1920`, 9:16 Instagram Story / Reels / TikTok / Snapchat)
- `?format=square` (`1080×1080`, 1:1 Feed Post)
- `?format=banner` (`1200×630`, default Open Graph / X / LinkedIn)

Supported kinds include `profile`, `milestone`, `event`, `promo` (campaign + personal promo code + partner disclosure + QR to `/go/[slug]`), and `referral` (direct referral invitation + honest disclaimer + QR to `/go/[slug]`). Passing `?download=1` adds `Content-Disposition: attachment`.

## Pass 07 PWA icon derivatives

No new AI artwork was generated. `scripts/optimize-assets.mjs` derives three installable PWA icon PNGs directly from the canonical `assets/masters/ruvora-orb.png` master via Sharp (`fit: "cover"`, `position: "centre"`, PNG compression level 9), served through `src/app/manifest.ts` and `src/app/layout.tsx`:

| Purpose           | File                                     | Dimensions | Encoded bytes |
| ----------------- | ---------------------------------------- | ---------- | ------------: |
| Standard PWA icon | `public/assets/pwa/icon-192.png`         | 192 × 192  |         70147 |
| Maskable PWA icon | `public/assets/pwa/icon-512.png`         | 512 × 512  |        497507 |
| Apple Touch icon  | `public/assets/pwa/apple-touch-icon.png` | 180 × 180  |         61814 |

## Pass 08 dynamic campaign OG & creator milestone share cards

No new AI artwork was generated. `/share-card/campaign/[id]` renders dynamic `1200×630` Open Graph / Twitter Cards (plus `?format=story` and `?format=square`) for public `/offers/[id]` sheets using `public/assets/share/ruvora-orb-card.png` and an ISO/IEC 18004 QR code pointing to `/offers/[id]`. `/share-card/milestone/[handle]` now supports any active creator (`xp >= 0`) with Level, XP, weekly consistency streak, and QR code pointing to `/@[handle]`.

## Pass 09 multi-offer pack OG cards & 3-slide 4:5 carousel PNG kits

No new AI artwork was generated. All new dynamic PNG derivatives reuse the canonical `public/assets/share/ruvora-orb-card.png` master and local ISO/IEC 18004 QR encoder (`src/lib/qr.ts`):

- `/share-card/collection/[handle]?collection=[slug]` (`1200×630` banner OG card, plus `?format=story` `1080×1920` and `?format=square` `1080×1080`) with QR code pointing to `/c/[handle]/[slug]`.
- `/share-card/carousel/[handle]?campaign=[id]&slide=1|2|3&format=portrait|story` introducing the `portrait` `4:5` (`1080×1350`) Instagram/TikTok carousel aspect ratio (Slide 1 Hook, Slide 2 Key Points from the advertiser's Creative Pack, Slide 3 Promo Code + CTA + QR to `/go/[slug]` + mandatory partner disclosure).

## Pass 10 conditional HTTP ETag caching & lazy Studio rendering

No new AI artwork was generated. `/share-card/[kind]/[slug]` (`src/server/share-card.tsx` & `src/app/share-card/[kind]/[slug]/route.ts`) computes a deterministic SHA-256 weak `ETag` (`W/"sc-..."`) from the resolved card data prior to PNG rasterization and immediately short-circuits matching `If-None-Match` requests with `304 Not Modified` (plus `Vary: Accept-Encoding`). Combined with the 4-tab lazy rendering in `/app/promote`, inactive PNG cards are never fetched until their tab is opened.

## Pass 11 event creator QR cards & 1-click Media Kit ZIP archive

No new AI artwork was generated. `/share-card/event/[slug]` now accepts an optional `?creator=<handle>` parameter across `story` (`1080×1920`), `square` (`1080×1080`), and `banner` (`1200×630`) formats, reusing the canonical `public/assets/share/ruvora-orb-card.png` derivative alongside a local ISO/IEC 18004 QR code pointing to the creator's signed `/go/[slug]` event entry (preserving deterministic weak `ETag` `304` caching). `/api/promote/media-kit-zip` bundles the dynamically rendered `9:16` Story PNG, 3 `4:5` Carousel PNG slides, deterministic EN/FR scripts (`.txt`), and Campaign Brief PDF 1.4 using a zero-dependency PKZIP STORE builder (`src/lib/zip.ts`).
