# Gigly: three visual directions (mockups)

These are mockups only. The app is unchanged. Each file is one self-contained HTML page with inline CSS. The only outside requests are Google Fonts and the YouTube thumbnails. Every page shows the same Tonight view with five real shows from `public/data/miami/events.json` and `artists.json`, for Sat Dec 12 2026 with the clock frozen at 7:20 PM.

Open [`index.html`](index.html) locally to see the three side by side in phone frames, each with its rationale.

| A · Ocean Drive (Art Deco daylight) | B · Flyer (gig poster / zine) **Recommended** | C · Listings (minimal editorial) |
|---|---|---|
| ![Ocean Drive at 375px](deco-375.png) | ![Flyer at 375px](flyer-375.png) | ![Listings at 375px](listings-375.png) |
| [page](deco.html) · [full length](deco-375-full.png) · [desktop](deco-desktop.png) | [page](flyer.html) · [full length](flyer-375-full.png) · [desktop](flyer-desktop.png) | [page](listings.html) · [full length](listings-375-full.png) · [desktop](listings-desktop.png) |
| Cream, flamingo pink, pool teal. Sunburst header, arched thumbnails, Limelight wordmark. **Appeals to** visitors and anyone who wants "Miami" on sight. **Strength:** strong sense of place, and a light theme that reads in the sun. **Risk:** can look like a hotel brochure, and it says little about small venues. | Black ink on halftone paper with one fluorescent yellow. Anton caps, taped cards, riso-duotone thumbnails, and the source on a "tear-off" strip. **Appeals to** local fans, bands and small-venue bookers. **Strength:** it says "local scene" without a word, and it has the best outdoor contrast. **Risk:** the tilt and the duotone can feel gimmicky or hide the thumbnail. | A weekly paper's concert column. Big time column, serif acts, hairline rules, a small square video. **Appeals to** planners and press. **Strength:** the calmest and most scannable. **Risk:** the least memorable in a demo, it undersells the video hook, and it needs new card markup. |

All three keep a visible source link on every card, and every button and tab is at least 44px tall. Text colors are 4.5:1 or better against their backgrounds.

## Recommendation: Flyer

It tells the Main Street story (small venues and local acts, the flyer on the telephone pole, now with a play button), it is the most readable in sunlight, and it is a pure re-skin. The mockup uses the exact markup from `src/card.ts` and `src/main.ts`, so adopting it means changes to `src/style.css` plus fonts:

- **CSS variables and background:** dark indigo becomes paper, ink and yellow, with `color-scheme: light` and a halftone dot background. *Small.*
- **Type:** Anton for display, Space Mono for times and sources, Archivo for body. Drop the gradient wordmark. Add a font link in `index.html`, or self-host in `public/fonts` so the offline PWA keeps its fonts. *Small.*
- **About 40 rules re-skinned:** cards, group labels, buttons, badges, tags, dock, the provenance strip and the media duotone. The mockup CSS lifts almost directly, because the selectors already match. *2–3 hours.*
- **Not mocked, still to restyle:** the filter sheet and chips, the offline notice, the iOS install toast, the loading screen and the playing-video state. *Small to medium.*
- **Light-theme knock-ons owned by other streams:** `theme-color` and the first-paint background in `index.html`, the manifest colors and the app icons.
- **`card.ts`:** no changes.

When adopting it, tone two things down: keep the card tilt to ±0.5° (or drop it on desktop), and show the yellow duotone only until a thumbnail is hovered or tapped.

Ocean Drive would cost about the same (also CSS only). Listings is structural: a new entry layout in `card.ts` plus a new stylesheet, about a day with testing.
