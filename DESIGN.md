# ReConnect design

How the public site (`index.html`, `demo.html`, `clinics.html`, `css/site.css`) and the app (`app.html`, `css/app.css`)
should look and feel. Laid out like the DESIGN.md files in the Awesome DESIGN.md collection. Written Dec 2026 with the
redesign; keep it current when the look changes.

## 1. Theme and atmosphere

A home exercise program sheet from a therapy clinic: cool grey-green clinic paper (close to the app's ground before the redesign), dark blue-green ink, line drawings of the
movement, tick boxes. Calm and plain, for older adults after a stroke and for the therapists who plan their week.
Nothing decorative that a patient could mistake for something to press.

## 2. Colour

| Token (site / app) | Light | Dark | Use |
| --- | --- | --- | --- |
| `--paper` / `--bg` | `#eef2f0` | `#0f1a1c` | Page ground |
| `--paper-2` / `--sunk` | `#e1e8e5` | `#142225` | Alternate bands, wells, tracks |
| `--sheet` / `--surface` | `#ffffff` | `#172729` | Cards and illustrations ("the printed sheet") |
| `--ink` | `#10242a` | `#ecf1ef` | Text, strong rules |
| `--ink-2` / `--muted` | `#455659` | `#b6c5c3` | Secondary text (4.5:1 or better on paper) |
| `--rule` / `--line` | `#cbd6d2` | `#2d4042` | Hairlines |
| `--teal` / `--primary` | `#0f766e` | `#3cc7b5` | Actions, "done" ticks; the brand colour of the logo |
| `--pen` | `#e2661c` | `#f08a45` | The therapist's pen: the orange ring on the moving joint in every demo, "next", pain flags, progress through a demo. Graphics only; text in this hue uses `--pen-ink` |

The exercise demos (`js/movedemo.js`) are drawn in fixed colours, so their stage stays light paper in dark mode too.
Game colours in `css/app.css` (`--accent`, sky, hill) are unchanged.

## 3. Type

One family: **Atkinson Hyperlegible Next** (Braille Institute, for low vision), self-hosted in `fonts/` (`css/fonts.css`).
Headings 800 with tight tracking (h1 up to 78px, -0.032em), body 19px / 1.6, never below 15px. **Atkinson Hyperlegible
Mono** 500 only for counts and amounts ("2 of 4 done", "10 reps"). **Fredoka** only for words drawn inside the games.
No serif, no uppercase labels, no eyebrow text above headings.

## 4. Components

- Buttons: 48px tall (56px in a hero, 44px in the header), 10px radius, teal fill or ink outline. Press: `scale(0.97)`,
  160ms `cubic-bezier(0.23, 1, 0.32, 1)`. Hover only under `(hover: hover) and (pointer: fine)`.
- Sheet: `--sheet` with a soft shadow ring (no solid border), 14 to 18px radius. Every illustration sits on one and has
  a caption that says it is an illustration.
- Lists of facts: a teal tick and a hairline above each item. No card grids.
- Header: logo, two tabs (Demo, For clinics; `aria-current="page"` on the open one), Sign in, Try the app.

## 5. Layout

Max width 1180px, 28px gutters (20px on phones). Sections are bands of `--paper` and `--paper-2`; the sign-in band is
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
