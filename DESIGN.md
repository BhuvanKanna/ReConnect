# ReConnect design

How the public site (`index.html`, `how.html`, `clinics.html`, `css/site.css`) and the app (`app.html`, `css/app.css`)
should look and feel. Laid out like the DESIGN.md files in the Awesome DESIGN.md collection. Written Dec 2026 with the
redesign; keep it current when the look changes.

## 1. Theme and atmosphere

The patient's week, laid out like a weekly pill organizer: seven compartments, today's lid open, today's list taken out
of it. Bone paper, charcoal type, one sage colour. Calm and plain, for older adults after a stroke and for the therapists
who plan their week. Nothing decorative that a patient could mistake for something to press. The How it works page
(`how.html`) is the one dark place: two scroll stories drawn on a charcoal stage.

## 2. Colour (sage and charcoal, chosen Dec 25 2026)

| Token (site / app) | Light | Dark | Use |
| --- | --- | --- | --- |
| `--ground` / `--bg` | `#f4f2ec` | `#17191c` | Page ground (bone) |
| `--well` / `--sunk` | `#ebe8e0` | `#202327` / `#25282c` | Alternate bands, wells, tracks |
| `--sheet` / `--surface` | `#fbfaf7` | `#1d2024` | Cards and illustrations |
| `--ink` | `#23262b` | `#f4f2ec` | Text, strong rules (charcoal) |
| `--ink-2` / `--muted` | `#44484e` / `#50545a` | `#cfcdc6` / `#b9b7b0` | Secondary text |
| `--rule` / `--line` | `#d5d1c6` | `#3a3e44` | Hairlines |
| `--lid` | `#4c6653` | `#9ab89f` | Sage that carries text: main actions, today, the selected choice (text on it is `--on-lid`) |
| `--sage` | `#6e8b74` | `#7d9c84` | The chosen sage, for large shapes with no text on them; also the logo mark, app icons and favicons (`#9ab89f` in dark mode) |
| `--lid-wash` / `--primary-soft` | `#e1e8e0` | `#243029` | The opening field, soft highlights |
| `--hurt` | `#b8391f` | `#f0704f` | Pain reports only |

`#6e8b74` is 3.3:1 on bone, too low for text, so buttons and labels use the deeper `#4c6653` (5.6:1 with bone text).
The exercise demos (`js/movedemo.js`) are drawn in fixed colours, so their stage stays light in dark mode too.

## 3. Type

**Archivo** (heavy, tight tracking) for headings, buttons and labels; **Atkinson Hyperlegible Next** (Braille Institute,
for low vision) for reading text, body 19px / 1.6, never below 15px. Both self-hosted in `fonts/` (`css/fonts.css`).
**Fredoka** only for words drawn inside the games.
No serif, no uppercase labels, no eyebrow text above headings.

## 4. Components

- Buttons: 48px tall (56px in a hero, 44px in the header), 6px radius, charcoal or sage fill, or a charcoal outline. Press: `scale(0.97)`,
  160ms `cubic-bezier(0.23, 1, 0.32, 1)`. Hover only under `(hover: hover) and (pointer: fine)`.
- Sheet: `--sheet` with a soft shadow ring (no solid border), 14 to 18px radius. Every illustration sits on one and has
  a caption that says it is an illustration.
- Lists of facts: a tick and a hairline above each item. No card grids.
- Header: logo, two tabs (How it works, For clinics; `aria-current="page"` on the open one), Sign in, Try the app.

## 5. Layout

Max width 1180px, 28px gutters (20px on phones). Sections are bands of `--ground` and `--well`; the sign-in band is
ink. Two-column splits collapse under 920px. More space above a heading than below it.

## 6. Depth

Only `--lift` (`0 0 0 1px` ink at 7%, plus a long soft drop). No glow, no gradients, no glass apart from the header.

## 7. Motion

One authored moment: the Demo page, where scrolling plays each exercise's real "Watch how" animation (`js/site.js`
drives `RC.moveDemo.frame`). Everything else is press feedback and colour changes under 200ms. Reduced motion: the
demo shows a still part way into each movement and smooth scrolling is off.

## 8. Do and don't

- Do use the product's own words and pictures (exercise names, the Today list, the rating buttons, the demo art).
- Do say "Illustration" under anything that looks like the app.
- Don't add numbers, quotes, partner or clinic names, or medical claims without Bhuvan's OK.
- Don't use hype words, groups of three for rhythm, or "not X, it's Y" sentences in copy.

## 9. Responsive

Checked at 1440, 1024, 768, 390 and 320px. Under 480px the header's tabs move to a second row. On the Demo page under
900px the stage sticks under the header and the exercise tabs scroll sideways. Touch targets at least 44px.
