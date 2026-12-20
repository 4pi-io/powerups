# 4Pi power-ups

A power-up adds a feature to a site you use in [4Pi](https://4pi.io): a capture tool, a
better view of a page, a shortcut. It is a small `.zip` that a person adds from a pane's
power-up area. Before it installs, they see a review card that says what it does, which
apps it works on and what it may keep. They switch it on per pane, and off again at any
time.

## Power-ups you can add now

| Power-up | What it does |
|---|---|
| [**X-ray**](powerups/xray) | See into any page and capture it in reading order: one item, a whole post, the whole page or a video frame. Captures wait for Keep, then go to P1 and the Media Library. |

In 4Pi, open a slot's power-ups and choose **Browse** to add one. Each is checked on the
same review card as a file you add yourself, and runs only where you switch it on.

## What a power-up can and can't do

- Its **panel** (the controls in the pane's power-up area) is checked markup and CSS.
  No script runs there.
- Its **script** (`page.js`) runs only inside the panes it's switched on in, with that
  website's own rights and nothing more. It gets no new commands into 4Pi.
- It never runs on a sign-in page.
- What it **captures** waits in a list until the person keeps it. Only the kinds it
  declared on its card (`text`, `image`, `video`) are kept; anything else is dropped.
- Kept captures appear in 4Pi's history (P1) and Media Library under its own name, and
  the person can delete everything a power-up kept from Settings.

## The package

A `.zip` of at most 5 MB, with only these files at its root:

| File | Required | Limit | What it is |
|---|---|---|---|
| `POWERUP.md` | yes | 32 KB | The card: frontmatter (below), then Markdown for its page |
| `panel.html` | yes | 64 KB | The panel's markup |
| `panel.css` | yes | 64 KB | The panel's styles |
| `page.js` | yes | 1 MB | The script that runs in the website |
| `logo.svg` | yes | 64 KB | Its logo: one square SVG, shown as an image (nothing in it runs) |
| `cursor.html` | no | 64 KB | Markup for the magic cursor |

Any other file, a folder, a file over its limit or a file that isn't UTF-8 stops the
install.

### `POWERUP.md`

```markdown
---
format: 1
id: hello-capture
name: Hello capture
version: 1.0.0
author: Your Name
description: Captures the page's title and selected text, for you to keep.
worksOn: ["*"]
stores: ["text"]
---
What it does, in Markdown (8,000 characters at most). This is its page on the card.
```

| Field | Rule |
|---|---|
| `format` | `1` |
| `id` | 1 to 40 characters of `a-z`, `0-9` and `-` |
| `name` | up to 40 characters |
| `version` | up to 20 characters |
| `author` | up to 60 characters |
| `description` | one or two sentences, up to 400 characters |
| `worksOn` | 1 to 50 app ids, or `["*"]` for every site (the card tells the person) |
| `stores` | any of `text`, `image`, `video`; empty if it keeps nothing |

Every field is required and unknown fields stop the install. Text fields may not be
empty or hold control characters. A power-up that names its apps stays on the site of
the pane it was switched on in. [`schema/powerup-card.schema.json`](schema/powerup-card.schema.json)
is a JSON Schema for the frontmatter, for editors that check YAML.

### `panel.html` and `cursor.html`

Plain markup from a fixed list, shown in its own shadow root:

- **Tags:** `div span p b i em strong small ul ol li h1 h2 h3 h4 button label input
  select option hr br section header footer table thead tbody tr td th svg use template`
- **Attributes:** `class title role type value min max step placeholder checked disabled
  selected alt tabindex href`, any `aria-*`, and the `data-*` hooks below. Every value
  is quoted and holds no `<` or `>`.
- `input` types: `text search number range checkbox radio button`.
- `href` only on `<use>`, naming one of 4Pi's icons (`#icon-...`).
- No scripts, event attributes, images, links or styles in the markup.
- A `<template>` must be a `data-row`.

| Hook | What it does |
|---|---|
| `data-control="name"` | A press (or a changed input or select) sends `name` and its value to your script |
| `data-value="v"` | The value a `data-control` button sends; it shows as pressed while your state's `name` equals `v` |
| `data-bind="key"` | Shows your state's `key` as text, or as the value of an input or select |
| `data-list="captures"` and `<template data-row="captures">` | Lists captures waiting to be kept, one row each |
| `data-field="title"` | Inside a row: `title`, `text`, `meta`, `files` or `note` |
| `data-tooltip="text"` | A tooltip |
| `data-platform="keep"` | A 4Pi button: `keep` or `discard` (in a row, for that capture) and `keep-all` or `discard-all` |

`count` is always set to the number of captures waiting.

### `panel.css`

Ordinary CSS for the panel, which loads and runs nothing. It may not contain `url(`,
`attr(`, `image-set(`, `src(`, `@import`, `@font-face`, `@namespace`, `expression`,
`javascript:`, `behavior`, `-moz-binding`, a backslash, `<`, `:host`, `::part` or
`::slotted`, anywhere, in any case.

### `logo.svg`

One `<svg>` element with a square `viewBox` (such as `0 0 24 24`) that only draws:

- **Tags:** `svg g path rect circle ellipse line polyline polygon title defs
  linearGradient radialGradient stop`
- **Attributes:** `xmlns viewBox width height fill fill-opacity fill-rule clip-rule
  stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-opacity
  opacity d x y x1 y1 x2 y2 cx cy r rx ry fx fy points transform id offset stop-color
  stop-opacity gradientUnits gradientTransform`
- Values may not hold `:`, `&` or a backslash. A paint may name a gradient in the same
  file, `url(#id)`, and nothing else.

### `page.js`

Your script runs in the website, wrapped so it gets one object, `__4pi_powerup`:

| Call | What it does |
|---|---|
| `setState({ key: "value" })` | Updates the panel's `data-bind` fields. Up to 32 keys (each up to 64 characters), string values up to 2,048 characters |
| `send("capture", capture)` | Adds a capture to the waiting list (shape below) |
| `onControl((name, value) => {})` | Called when the person uses a `data-control` |
| `onStop(() => {})` | Called when it's switched off: remove what you added |
| `signal` | An `AbortSignal` that fires when it's switched off: pass it to listeners and fetches |
| `overlay()` | A full-page shadow root above the site for your own UI (it ignores the pointer unless you change that) |
| `holdCursor(true \| false)` | Keep 4Pi's magic cursor away while you need the pointer |

A capture:

```js
{
  title: "Page title",          // up to 2,048 characters
  text: "What was captured",    // up to 256 KB
  url: location.href,           // up to 2,048 characters
  meta: { site: "example" },    // up to 8 entries: names up to 40 characters, values up to 2,048
  media: [                      // up to 40, kinds "image" or "video"
    { kind: "image", url: "https://..." },       // fetched by 4Pi, public https only, no cookies, up to 32 MB
    { kind: "image", dataUrl: "data:image/png;base64,...", note: "optional" }  // up to 16 MB
  ]
}
```

A capture needs text or media. The same capture sent twice is kept once. Each pane holds
up to 500 captures waiting, and takes up to 1,000 events in 10 seconds; more are dropped.

## Try the example

[`examples/hello-capture`](examples/hello-capture) captures the page's title and the
text you've selected. Zip the folder's files (not the folder) and add the `.zip` in a
pane's power-up area. Or check and zip it in one step, with the same rules 4Pi uses:

```sh
python3 -m pip install pyyaml
python3 scripts/check_powerup.py examples/hello-capture hello-capture.zip
```

To start your own, use the [power-up template](https://github.com/4pi-io/powerup-template).

## Publish yours

1. Fork this repo and add a folder `powerups/<your-id>/` with your power-up's files. The
   folder name must be the card's `id`.
2. Check it: `python3 scripts/check_powerup.py powerups/<your-id>`.
3. Open a pull request. The build checks it, and we read the code before it's merged.
4. Once merged, it's listed in 4Pi's Browse. To update it, raise `version` in a new pull
   request.

4Pi installs only the zip built here, never a link you supply, and checks its size and
sha256 against this site's list. Questions: [tom@4pi.io](mailto:tom@4pi.io?subject=4Pi%20power-up).

## Licence

Every power-up in this repo, the example and the scripts are under the
[Apache License 2.0](LICENSE-APACHE). By opening a pull request you license what you
submit under it (section 5 of the licence), so no power-up carries a licence of its own.
The guide and schema are under [CC BY 4.0](LICENSE). 4Pi itself is not open source.
