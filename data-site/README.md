# ebtnearby-files

The data site of [EBTNearby](https://ebtnearby.com): **https://data.ebtnearby.com/** (GitHub Pages, behind
Cloudflare). It serves the files the pages fetch or link but that are too big to live in the ebtnearby.com Pages
site (1 GB limit):

| Path | What |
| --- | --- |
| `/og/<page path>.png` | Share cards (`og:image`), 1200x630, one per page |
| `/<set>/data/...` | Store JSON per county, `places.json`, `counties.json`, ZIP shards |
| `/<set>/nf/...` | Indexes of the smart 404 page |
| `/release.txt` | The `files-*` release this deploy serves |
| `/versions.txt` | The data sets kept (the newest 3) |

Nothing is committed here but this README, the workflow, `CNAME`, `.nojekyll`, `robots.txt` and `.gitignore`. The
files come from the `files-*` releases of the public repo `ebtnearby/ebtnearby`, whose update workflow publishes a
release, sends this repo a `files-release` repository_dispatch and waits for `release.txt` before it deploys the
pages. By hand: `gh workflow run deploy.yml -R ebtnearby/ebtnearby-files [-f tag=files-...]`.

The pages fetch these files across origins: GitHub Pages sends `Access-Control-Allow-Origin: *`. Any other host
must do the same. Everything about it is in ebtnearby/ebtnearby's CLAUDE.md, section "Data site".

Not affiliated with USDA or any state agency.
