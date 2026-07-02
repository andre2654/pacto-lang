# Launch checklist — posting order, timing, cross-links

> **How to use this file (André):** this is the playbook that ties the other
> files in `marketing/` together. Each asset has its own usage notes in its
> header; this file decides WHAT goes out WHEN and what links to what. Work
> top to bottom. Fill the tracking table at the end as URLs come into
> existence — two other files want those URLs afterwards.

---

## 0. Asset inventory (all written, all in this repo)

| Asset | File | Destination |
|---|---|---|
| Long-form blog post (EN + pt-BR) | `marketing/blog-code-review-is-dead.md` | Your blog (canonical) + dev.to; pt-BR → TabNews |
| Show HN kit (post + first comment + FAQ) | `marketing/show-hn.md` | news.ycombinator.com |
| LinkedIn post (EN + pt-BR, 3 hooks each) | `marketing/linkedin-launch.md` | LinkedIn global + LinkedIn BR |
| Reddit posts (3 subs, 3 angles) | `marketing/reddit.md` | r/programming, r/ExperiencedDevs, r/brdev |
| Landing page | `site/index.html` | GitHub Pages (or any static host) |
| Demo recording script | `marketing/demo.tape` + `RECORDING.md` | README gif + site video |
| Social preview copy/spec | `marketing/social-preview.md` | GitHub repo settings |

---

## 1. Hard gates — do NOT post anything until these are true

- [ ] **`npm publish` of `pacto-lang`.** As of 2026-07-02 the registry returns
      404 for `pacto-lang`. Every single asset's call to action is
      `npx pacto-lang demo` — today that command FAILS for anyone who tries.
      This is the one gate with no workaround. Publishing is your call and
      your credentials; once done, verify from a clean directory on a machine
      (or at least a temp dir) that has never run the repo:
      `cd $(mktemp -d) && npx pacto-lang@latest demo` → exit 0, verdict visible.
      Prep is DONE (2026-07-02): `package.json` now has a `files` allowlist —
      the tarball is 64.8 kB / 30 files (bin, src, examples/order-bot minus
      report artifacts, SPEC-v3; no marketing/, site/, tests/, and no reports
      with machine-local absolute paths). The packed tarball was installed in
      a temp dir and, from the installed copy, `pacto demo` (exit 0, both
      expectations hold), the demo's suggested `pacto replay … 1`, and
      `pacto init` + `pacto verify` of the generated pair all passed.
      Publishing is literally `npm publish` from the repo root.
- [ ] **Blog post published with a canonical URL.** The blog is the long-form
      anchor; HN/Reddit/LinkedIn replies point to it when 280 chars aren't
      enough. Publish on your own blog first, then cross-post to dev.to with
      `canonical_url` set (details in the blog file's header). Record the URL
      in the tracking table below, then make the two follow-up edits listed
      in section 4.
- [ ] **Green at the launch commit.** `npm test` (84/84 as of this writing)
      and `node bin/pacto.js demo` exit 0 on the exact commit people will
      clone. Rerun on launch morning; it costs 30 seconds.
- [ ] **README top-to-bottom read.** You are looking for one thing: any
      leftover placeholder or path that assumes this machine. The repo link
      sweep already happened; trust but verify.

## 2. Strongly recommended, not blocking (all waiting on you)

Launch works without these — the 30-second demo is the real proof — but each
one measurably raises click-through. If they are not done by launch morning,
launch anyway; do not let rendering chores slip a good HN window.

- [ ] **demo.gif in the README** — `brew install vhs && vhs marketing/demo.tape`,
      checklist in `marketing/RECORDING.md`, then the "Embed demo.gif in
      README" item in BACKLOG.md → Later (keep it under ~10 MB).
- [ ] **demo.mp4/.webm on the landing page** — same render, then copy into
      `site/` and uncomment the ready-made `<video>` block in `site/index.html`.
- [ ] **Social preview image** — copy and layout spec in
      `marketing/social-preview.md`, upload at repo Settings → General →
      Social preview. Without it, every share on X/LinkedIn/Slack renders as
      a bare text card. This also unblocks the `og:`/`twitter:` meta tags for
      the site (idea filed in BACKLOG.md).
- [ ] **Landing page live** — `site/index.html` is self-contained; GitHub
      Pages (Settings → Pages → deploy from `/site`) makes it free. If it is
      not up by day 0, the README is the landing page; fine.

---

## 3. The schedule

One community per day, HN first. Reasoning is in each asset's header; this is
just the consolidated order.

**T-3 to T-1 (any weekend works)**
- Publish the blog post (EN, canonical) + dev.to cross-post. This must exist
  before HN so "is there a writeup?" has an answer that isn't "soon".
- Run the hard-gate checks in section 1.

**Day 0 — Tuesday, Wednesday or Thursday**
- **09:00–11:00 US Eastern: Show HN** (`marketing/show-hn.md`). Submit the
  repo URL, post the first comment immediately, stay online for two hours.
  The rules of engagement live in that file's header; the short version is:
  answer fast, paste FAQ replies only when asked, never solicit upvotes.
- **Early afternoon ET: LinkedIn EN** (`marketing/linkedin-launch.md`, one
  hook). The post links the repo, not the HN thread. If the HN thread is
  going well, resist the urge to mention it — cross-linking reads as a
  campaign, and HN notices incoming traffic spikes.

**Day 1 — Brazil-morning friendly**
- **LinkedIn pt-BR** (separate post, not a translation — it's written that way).
- **TabNews: the blog post's pt-BR variant.** Decision, since two assets
  claim TabNews: the long-form blog goes there — TabNews culture rewards
  substance over launch announcements. The pt-BR variant in
  `marketing/show-hn.md` becomes backup copy for smaller BR communities
  (Telegram/WhatsApp dev groups), not a second TabNews post the same week.

**Day 1–2**
- **r/programming** (`marketing/reddit.md` §1): text post, repo in the body,
  blog link only in comments if someone asks for the long version.

**Day 2–3**
- **r/brdev** (`marketing/reddit.md` §3): pt-BR, bar tone, as written.

**Day 3+ (only if the angle still feels fresh)**
- **r/ExperiencedDevs** (`marketing/reddit.md` §2): discussion post, no tool
  in the body, disclosure-first comment ONLY if someone asks. If the HN
  thread already had the same discussion at length, skip this one entirely —
  a stale question in that sub does more harm than silence.

**Any time after day 0**
- Nothing in this plan is a series. If a slot is missed, shift everything
  right; never post two communities on the same day to catch up.

## 4. Cross-link map

The blog is the anchor: everything may point TO it; it points only to the
repo and the demo. Social posts never link each other.

Once the blog URL exists (gate 2), make these two edits:

- [ ] `site/index.html` footer: add a "the full story" link to the blog
      (idea already filed in BACKLOG.md → Ideas).
- [ ] Record the URL in the tracking table below, and use it in HN/Reddit
      comment replies instead of retelling the whole story inline.

Where each link is allowed to live:

| From | Links to repo | Links to blog | Links to other posts |
|---|---|---|---|
| Show HN | submission itself | comments, when asked | never |
| r/programming | post body | comments, when asked | never |
| r/ExperiencedDevs | disclosed comment only | no | never |
| r/brdev | post body | comments, when asked | never |
| LinkedIn (both) | post body | your own first comment | never |
| Blog / TabNews | body (CTA at the end) | — | never |
| Site | header + CTA | footer ("the full story") | — |

## 5. If day 0 flops

An HN post that never leaves the new page (<10 points in 4 hours) is noise,
not a verdict. The plan barely changes:

- The Reddit and LinkedIn schedule proceeds as written — none of those
  audiences saw the HN post.
- One resubmission of the Show HN a week or two later, with a different
  title from the three options, is within HN norms for low-traction posts.
  Once, not twice.
- The blog, the repo, and the demo are permanent assets. The launch is a
  spike on top of them, not the product.

## 6. Tracking table (fill as you go)

| Asset | URL | Date posted |
|---|---|---|
| Blog (canonical, EN) | | |
| dev.to cross-post | | |
| Show HN thread | | |
| LinkedIn EN | | |
| LinkedIn pt-BR | | |
| TabNews (blog pt-BR) | | |
| r/programming | | |
| r/brdev | | |
| r/ExperiencedDevs | | |
