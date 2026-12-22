# andrinrehmann.ch

Personal website: static HTML, CSS and ES modules, no libraries. The background is a dark matter simulation drawn with WebGL2.

The previous website (Svelte) is on the branch [`old-website`](https://github.com/andrinr/homepage/tree/old-website).

## Run

Needs Node 22.7 or newer, nothing to install.

```bash
npm start
```

This builds the site, again after every change, and serves it at <http://127.0.0.1:5231>. `npm run build` writes it to `dist/`, and `npm run check` checks what is there: links, sections, metadata, share pictures.

## Files

| Path | Contents |
| --- | --- |
| `shared/content.js` | All text: bio, work, timeline, links |
| `posts/<slug>/post.js` | One module per article, with its figures beside it |
| `pages/` | Templates of the pages, their metadata, sitemap and feed; run at build time only |
| `app.js`, `designs/`, `shared/` | Scripts in the browser: page changes, cell layout, coloured grounds, plots |
| `field.js`, `particles.js` | The renderer of the simulation, and the worker that unpacks its data |
| `base.css`, `designs/cells.css`, `fonts.css` | Styles |
| `data/` | The simulation export the page loads, in three resolutions (0.26, 1.4 and 8.1 MB) |
| `assets/` | Fonts, icons and the pictures on the work cards |
| `tools/build.mjs`, `serve.mjs`, `check.mjs` | Build, local server, checks |
| `tools/pictures/` | `make.py` cuts the pictures on the cards, `share.mjs` takes the pictures for link previews and makes the icons |
| `tools/aws/` | Publishing |
| `tools/sim/` | Simulation with [JaxPM](https://github.com/DifferentiableUniverseInitiative/JaxPM) and export for the page |
| `tools/posts/` | Figures and numbers of the article on the simulation |
| `tools/bright-version/` | Source of a light version of the design, not in use and not runnable from there |

Not in the repository: the CV (`cv.pdf`), the raw simulation output and the original pictures.

## Publishing

Every push to `main` goes online: [`publish.yml`](.github/workflows/publish.yml) builds and checks the site and uploads it to the branch `prod` of the AWS Amplify app `andrinrehmann.ch` (`us-east-2`). Pull requests are built and checked only.

The workflow signs in to AWS without a stored key, as the role `homepage-publish`. Only `main` of this repository can use the role, and it can only publish to `prod`. `tools/aws/` has its two policies, with `ACCOUNT` for the account number, and the redirects and headers of the app, which also apply to its other branches. Changes to these files have to be made in AWS by hand.

Two repository secrets are needed: `AWS_PUBLISH_ROLE`, the ARN of the role, and `CV_PDF`, the CV in base64. A new CV goes online by replacing the secret and running the workflow again.

## Simulation data

`tools/sim` needs Python with `jaxpm`, `jax_cosmo`, `numpy` and `pillow`. This makes the export the page loads:

```bash
cd tools/sim
python run.py --shape 256 128 128 --seed 5 --cut 2 --out out/v-cut2
python export.py out/v-cut2 --name cut2-256
python matter.py out/v-cut2 --name cut2-256      # adds modelled gas and galaxies
```
