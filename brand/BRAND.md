# Riftspec Brand Guidelines

Visual identity standards for Riftspec web, product, and documentation assets.

## Color Palette

| Token | Name | Hex | Usage | WCAG 2.1 AA Notes |
| :--- | :--- | :--- | :--- | :--- |
| `--rs-slate` | Deep Slate Charcoal | `#1E242B` | Primary dark background, light-mode logo & text | `14.44:1` vs `#F4F6F8`; `8.69:1` vs `#00D2FF` |
| `--rs-surface-dark` | Interface Charcoal | `#14181D` | Deep UI surfaces, mobile splash backgrounds | `16.45:1` vs `#F4F6F8`; `9.90:1` vs `#00D2FF` |
| `--rs-cyan` | Electric Cyan | `#00D2FF` | Diagonal rift accent, dark-mode links/focus, primary CTA fill (`#1E242B` text) | `8.69:1` on `#1E242B`; `9.90:1` on `#14181D` |
| `--rs-cyan-light` | Deep Rift Cyan *(Light-Mode UI)* | `#006E8A` | Light-mode links, focus rings, icons, badges on `#F4F6F8` / `#FFFFFF` | `5.39:1` on `#F4F6F8`; `5.84:1` on `#FFFFFF` (`#00D2FF` on `#F4F6F8` is `1.66:1` — reserve `#00D2FF` in light mode for filled `#1E242B`-text CTAs or the logo mark) |
| `--rs-offwhite` | Crisp Off-White | `#F4F6F8` | Light-mode background, dark-mode primary text | `14.44:1` vs `#1E242B` |

## Typography

Use a clean geometric sans-serif with even stroke weights and no decorative notches:

- **Primary / Wordmark:** `Inter`, `Plus Jakarta Sans`, or `Space Grotesk`
- **Wordmark Styling:** All-caps (`RIFTSPEC`), SemiBold (`600`), slight positive tracking (`0.08em`)
- **UI Body:** Regular (`400`) and Medium (`500`)

## Logo Assets & Usage

All vector masters live in this directory (`brand/`):

| File | Variant | Default Usage | Minimum Size |
| :--- | :--- | :--- | :--- |
| [logo-horizontal-light.svg](logo-horizontal-light.svg) | Light wordmark (`#F4F6F8` + `#00D2FF`) for dark backgrounds | Desktop navigation headers (`64–72px` tall), dark banners | `96px` width |
| [logo-horizontal-dark.svg](logo-horizontal-dark.svg) | Dark wordmark (`#1E242B` + `#00D2FF`) for light backgrounds | Light-mode desktop headers, print/light banners | `96px` width |
| [logo-stacked-light.svg](logo-stacked-light.svg) | Stacked light lockup for dark backgrounds | Square/vertical dark splash screens, slide covers, social banners | `88px` width |
| [logo-stacked-dark.svg](logo-stacked-dark.svg) | Stacked dark lockup for light backgrounds | Square/vertical light splash screens, packaging, slide covers | `88px` width |
| [icon-light.svg](icon-light.svg) | Standalone light mark (`#F4F6F8` + `#00D2FF`) | Dark favicons, mobile headers, app icons, social avatars | `16px` height |
| [icon-dark.svg](icon-dark.svg) | Standalone dark mark (`#1E242B` + `#00D2FF`) | Light favicons, light mobile headers, light social avatars | `16px` height |

- **Clear Space:** Maintain empty padding around the mark equal to at least the width of one parallelogram bar.

## UI Styling Rules

- **Corners:** Keep buttons, cards, and borders sharp (`0px`–`2px` radius) when applying strict brand styling.
- **Dividers:** Use flat `1px` borders instead of drop shadows.
- **Primary CTA:** `#00D2FF` fill with `#1E242B` text (`8.69:1` contrast in both themes).
- **Sticky Header:** Solid `#1E242B` (or semi-transparent with `backdrop-filter: blur(8px)`) and a `1px` subtle bottom border.

## Do's & Don'ts

- **Do** use the `#00D2FF` accent sparingly to preserve the minimalist technical feel.
- **Do** ensure high contrast between the wordmark and background (`#F4F6F8` on `#1E242B`, or `#1E242B` on `#F4F6F8`).
- **Do** use `--rs-cyan-light` (`#006E8A`) for light-mode text links, icons, and focus indicators on `#F4F6F8` or `#FFFFFF`.
- **Don't** add drop shadows, gradients, or outlines to the rift icon or wordmark.
- **Don't** distort, rotate, or change the angle of the diagonal rift gap.
