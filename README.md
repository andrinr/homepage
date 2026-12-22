# Personal website

Static site without a build step: HTML, CSS and ES modules, no libraries. The background is a dark matter simulation drawn with WebGL2.

The previous website (Svelte) is on the branch [`old-website`](https://github.com/andrinr/homepage/tree/old-website).

## Run

```bash
python3 -m http.server 5231
```

The site is at <http://localhost:5231/variants/e-cosmos/>.

## Files

| Path | Contents |
| --- | --- |
| `shared/content.js` | All text: bio, work, timeline, links |
| `posts/<slug>/post.js` | One module per article, with its figures beside it |
| `variants/e-cosmos/` | The site: `app.js` (routes), `field.js` (renderer), `designs/` (pages and styles) |
| `variants/e-cosmos/data/` | The simulation export the page loads, 7 bytes per particle |
| `variants/a-lattice/` to `d-medium/` | Earlier design sketches |
| `assets/work/` | Pictures on the work cards, cut by `tools/pictures/make.py` |
| `tools/sim/` | Simulation with [JaxPM](https://github.com/DifferentiableUniverseInitiative/JaxPM) and export for the page |
| `tools/posts/` | Figures and numbers of the article on the simulation |
| `tools/bright-version/` | A light version of the design, not in use |

Not in the repository: the CV (`cv.pdf`), the raw simulation output and the original pictures.

## Simulation data

`tools/sim` needs Python with `jaxpm`, `jax_cosmo`, `numpy` and `pillow`. This makes the export the page loads:

```bash
cd tools/sim
python run.py --shape 256 128 128 --seed 5 --cut 2 --out out/v-cut2
python export.py out/v-cut2 --name cut2-256
python matter.py out/v-cut2 --name cut2-256      # adds modelled gas and galaxies
```
