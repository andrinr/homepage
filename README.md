# Personal website

Static site without a build step: HTML, CSS and ES modules, no libraries. The background is a dark matter simulation drawn with WebGL2.

The previous website (Svelte) is on the branch [`old-website`](https://github.com/andrinr/homepage/tree/old-website).

## Run

```bash
python3 -m http.server 5231
```

The site is at <http://localhost:5231>.

## Files

| Path | Contents |
| --- | --- |
| `shared/content.js` | All text: bio, work, timeline, links |
| `posts/<slug>/post.js` | One module per article, with its figures beside it |
| `index.html`, `app.js`, `base.css` | Entry page, routes, colours and base styles |
| `designs/` | Pages, their styles and the cell layout |
| `field.js` | The renderer of the simulation |
| `data/` | The simulation export the page loads, 7 bytes per particle |
| `assets/work/` | Pictures on the work cards, cut by `tools/pictures/make.py` |
| `tools/sim/` | Simulation with [JaxPM](https://github.com/DifferentiableUniverseInitiative/JaxPM) and export for the page |
| `tools/posts/` | Figures and numbers of the article on the simulation |
| `tools/bright-version/` | Source of a light version of the design, not in use and not runnable from there |

Not in the repository: the CV (`cv.pdf`), the raw simulation output and the original pictures.

## Simulation data

`tools/sim` needs Python with `jaxpm`, `jax_cosmo`, `numpy` and `pillow`. This makes the export the page loads:

```bash
cd tools/sim
python run.py --shape 256 128 128 --seed 5 --cut 2 --out out/v-cut2
python export.py out/v-cut2 --name cut2-256
python matter.py out/v-cut2 --name cut2-256      # adds modelled gas and galaxies
```
