# Aloft color

Light is the default. The page is a low-glare periwinkle, type is dark navy, and the one strong color is a deeper periwinkle used for primary actions. A dark variant swaps the same tokens when `prefers-color-scheme` is dark. Nothing here is loaded from a network: Newsreader and Figtree ship as woff2 from the repo's font packages.

## What the research actually supports

Blue, in Western lab tasks, is associated with calm and with approach rather than avoidance. Mehta and Zhu (Science, 2009) found blue helped a creative task relative to red, and red helped a detail task. Elliot and Maier's color-in-context review (Annual Review of Psychology, 2014) is the careful version of that claim: effects are small, task-specific, and not a general "blue makes you focus." Replications have been mixed. Periwinkle is a blue-violet in that family. It is a reasonable, low-arousal choice for a game you play to think. It is not evidence that scores will improve.

Saturated red is a poor color for the chrome of a thinking game. Elliot, Maier, Moller, Friedman, and Meinhardt (Journal of Experimental Psychology: General, 2007) linked red, shown before an achievement task, to avoidance motivation and worse performance. Red also reads as alarm. That does not mean red always causes anxiety. The same authors treat the meaning as contextual (danger, dominance, or excitement). The practical implication is narrow: do not paint the app red, and do not use a saturated red as the only sign that an answer was wrong.

The stronger evidence is about luminance, not hue. Dark text on a light ground improves acuity for reading compared with the reverse (Buchner, Mayr, and Brandt, 2009; Piepenbrock, Mayr, and Buchner, 2013), especially for smaller type. Pure white increases glare. A cool off-white with a real contrast ratio is the part of "easier on the eyes" that holds up. WCAG 2.2 AA is the bar used here: 4.5:1 for normal text, 3:1 for large text and meaningful graphics. Text tokens were checked against both the page and the card.

What is weak: named emotions for specific pastels, claims that periwinkle itself reduces eye strain, and any promise that a palette changes how well someone plays. Preference for dark mode in a dim room is real even when proofreading studies favor light text, which is why the dark variant exists and why it is not the default. Hue is also a bad sole signal. Common red-green deficiencies, and WCAG 1.4.1, both say so.

## Palette

| Role | Light | Dark | Notes |
| --- | --- | --- | --- |
| Page `--bg` | `#f3f5fb` | `#151924` | Periwinkle mist, not pure white. |
| Card `--bg-2` | `#fbfcfe` | `#1e2433` | Lifted with `--shadow`. |
| Inset `--bg-sunken` | `#e6eaf6` | `#121622` | Stat tiles, icon plates. |
| Text `--ink` | `#1a2233` | `#eef1fa` | About 14:1 on the page. |
| Secondary `--ink-soft` | `#3a4660` | `#c9d0e4` | Above 8:1 on the page. |
| Meta `--ink-faint` | `#4e5c78` | `#9aa6c4` | Still above 4.5:1. Faint does not mean failing. |
| Action `--accent` | `#4540b8` | `#c5cbff` | Primary buttons, links, focus. White or near-black `--accent-ink` on the fill, both above 7:1. The same color is readable as text on `--bg`. |
| Second `--accent-2` | `#5c3d9e` | `#d4b8ff` | Charts and highlights. A violet step away from the action color, also AA as text. |
| Correct `--good` | `#0c6b5c` | `#7ddec8` | Teal. |
| Incorrect `--bad` | `#8f3d2a` | `#f0b089` | Burnt terracotta, not alarm red. Darker than correct in the light theme. |

On the stats list, and when Parity shows a result, the feedback is a word plus a check or a cross, with a soft wash behind it. The hue is a third cue. Set and Zetamac already say the result in text or in a live region; their highlights use the same `--good` and `--bad`.

Set keeps three symbol colors. Red `#c4272f` and purple `#6436b0` stay. Green moves from `#157a40` to `#0a6e6a`, a bluer green. Under a deuteranopia matrix the old red and green are very close; the bluer green separates them more, and each color stays above 4.5:1 on the cream card paper `#f4efe4`. Shape and the optional color marks still carry the distinction. The Set component still writes the old hex into the SVG. `src/index.css` remaps those exact paints onto the tokens so this palette applies without editing that folder.

`--amber`, `--amber-2`, and `--amber-ink` alias the accent tokens. A few Set and Zetamac rules still bake in the old amber rgba (a focus glow, a selected tint, a hover border). Shared CSS covers the ones that would fail contrast or shout gold on the light page. New rules should use the tokens, including `color-mix(in srgb, var(--accent) …, transparent)` instead of a fixed amber.

## Motion

Cards, the wordmark, stats panels, and the update banner ease in over about half a second. Hover lifts a card by a few pixels. `prefers-reduced-motion: reduce` disables animation and transitions.
