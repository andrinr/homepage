# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow"]
# ///
"""The pictures on the Work cards: assets/work/<slug>.avif, 16:10, and a smaller one,
<slug>-600.avif, cut from the files in originals/<slug>/.

    uv run tools/pictures/make.py [slug ...]        every picture if no slug is given

Where the originals come from:
    cadjoint             docs/assets/screens/model-desk.png   github.com/andrinr/cadjoint
    chimera              docs/art/glaze/mini-valley.png       github.com/andrinr/chimera
    cosmax               data/power.png                       github.com/andrinr/cosmax
    evo                  image-2.png                          github.com/andrinr/evo
    frequency-particles  prev.PNG                             github.com/andrinr/frequency-gpu-particles
    gpu-load-balance     documentation/andrin_rehmann_bsc_thesis.pdf (figures 5 and 7)
                                                              github.com/andrinr/gpu-load-balance
    gsn                  forward.png (figure 1)               arxiv.org/abs/2412.12916
    ic-prediction        docs/img/eval_stats.jpg              github.com/andrinr/IC-prediction
    kelly-clarkson       maxres2.jpg                          i.ytimg.com/vi/2mTZRifMlRo, a still of the video
    lets-be-evil         maxresdefault.jpg                    i.ytimg.com/vi/UqlRkt8HpxM, the cover of a trailer: the film's poster art
    mosaic               poster.jpg                           the NeurIPS poster
    pbdl                 img/trajectories_attractors.png      github.com/andrinr/pbdl
    pilzradar            docs/media/showcase.png              the Pilzradar repository
    pipeline-ad          rho_optim.webp                       proceedings.scipy.org/articles/kvfm5762, the parametric optimisation
    rocket-fins          docs/static/blog/rocket-fins-grid-surface.jpeg, rocket-fins-manual-design.jpeg
                                                              github.com/pasteurlabs/tesseract-core
    shapeopt             img/optimization_designs.png         github.com/andrinr/shapeopt-eurips-2025
                         (img/illustration.png, the pipeline diagram, lies beside it unused: its labels
                         cannot be read at the size of a card)
    vice                 maxres2.jpg                          i.ytimg.com/vi/xXjjoy7bJuE, a still of the video the article is about
    webgpu-noodles       image.png                            github.com/andrinr/webgpu-noodles
"""
import subprocess
import sys
import tempfile
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'assets' / 'work'
SIZE = (1600, 1000)          # what a picture put together here is drawn at
WIDTHS = [(1200, '{}.avif'), (600, '{}-600.avif')]          # the files written; smaller sources keep their own size
WHITE = (255, 255, 255)


def load(slug, file):
    return Image.open(HERE / 'originals' / slug / file)


def page(slug, file, number, dpi=300):
    """One page of a PDF as a picture. Needs pdftoppm (Poppler)."""
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['pdftoppm', '-r', str(dpi), '-f', str(number), '-l', str(number), '-png', '-singlefile',
                        str(HERE / 'originals' / slug / file), f'{tmp}/page'], check=True)
        return Image.open(f'{tmp}/page.png').convert('RGB')


def frame(im, ground, grow=1.0):
    """The picture centred on a 16:10 ground that is `grow` times larger than it needs to be."""
    w, h = im.size
    H = round(max(h, w / 1.6) * grow)
    out = Image.new('RGB', (round(H * 1.6), H), ground)
    out.paste(im, ((out.width - w) // 2, (H - h) // 2))
    return out


def trim(im, ground=WHITE, tolerance=14):
    """The picture without the border that has the colour of the ground."""
    far = ImageChops.difference(im, Image.new('RGB', im.size, ground)).convert('L').point(lambda v: 255 * (v > tolerance))
    return im.crop(far.getbbox())


def cadjoint():
    return load('cadjoint', 'model-desk.png').convert('RGB').crop((0, 0, 1400, 875))        # without the tab row at the bottom


def chimera():
    """The render has no background: it stands on the pale blue of the game's own page."""
    im = load('chimera', 'mini-valley.png').convert('RGBA')
    ground = Image.new('RGBA', im.size, (238, 244, 251, 255))
    ground.alpha_composite(im)
    return frame(ground.convert('RGB').crop(im.getchannel('A').getbbox()), (238, 244, 251), 1.14)


def cosmax():
    return frame(load('cosmax', 'power.png').convert('RGB'), WHITE)


def evo():
    return load('evo', 'image-2.png').convert('RGB').crop((12, 0, 2527, 1572))


def frequency_particles():
    """The viewport of the TouchDesigner window, centred on the particles and continued in its own grey."""
    view = load('frequency-particles', 'prev.PNG').convert('RGB').crop((71, 30, 652, 445))
    out = Image.new('RGB', (672, 420), (51, 51, 51))
    out.paste(view, (91, 5))
    return out


def gpu_load_balance():
    """Figures 5 and 7 of the thesis: the cells around seven particles after one bisection and after two."""
    panels = [page('gpu-load-balance', 'andrin_rehmann_bsc_thesis.pdf', number).crop((895, top - 3, 1709, top + 674))
              for number, top in ((15, 801), (16, 611))]                          # the plot frames, without their tick labels
    gap = 90
    row = Image.new('RGB', (2 * panels[0].width + gap, panels[0].height), WHITE)
    for i, panel in enumerate(panels):
        row.paste(panel, (i * (panel.width + gap), 0))
    return frame(row, WHITE, 1.1)


def gsn():
    return frame(load('gsn', 'forward.png').convert('RGB'), WHITE)


def ic_prediction():
    """The three maps of the figure as strips: simulation today, predicted initial state, true initial state."""
    im = load('ic-prediction', 'eval_stats.jpg').convert('RGB')
    strip, gap, top, bottom = 772, 18, 81, 1551
    out = Image.new('RGB', (3 * strip + 2 * gap, bottom - top), WHITE)
    for i, centre in enumerate((750, 2250, 3750)):
        out.paste(im.crop((centre - strip // 2, top, centre + strip // 2, bottom)), (i * (strip + gap), 0))
    return out


def kelly_clarkson():
    """The heart, without the black bars above and below the video."""
    return load('kelly-clarkson', 'maxres2.jpg').convert('RGB').crop((148, 62, 1089, 650))


def lets_be_evil():
    """The glasses, without the rounded corners of the cover. The film grain is smoothed: at the size of a card it flickers."""
    return load('lets-be-evil', 'maxresdefault.jpg').convert('RGB').crop((92, 16, 1192, 704)).filter(ImageFilter.GaussianBlur(1.6)).resize((880, 550), Image.LANCZOS)


def mosaic():
    """The four task graphics at the top right of the poster, two by two: thermal, structural, 2D flow, 3D flow."""
    poster = load('mosaic', 'poster.jpg').convert('RGB')
    thermal = trim(poster.crop((1715, 352, 2330, 704)), tolerance=3).point(lambda v: min(255, round(v * 255 / 236)))   # its pale panel lifted to white
    parts = [thermal, *(trim(poster.crop(box)) for box in ((2335, 352, 2800, 704), (2860, 352, 3490, 704), (3495, 352, 4160, 704)))]
    out = Image.new('RGB', SIZE, WHITE)
    for i, (part, (w, h)) in enumerate(zip(parts, ((760, 440), (700, 400), (690, 400), (700, 400)))):
        k = min(w / part.width, h / part.height)
        part = part.resize((round(part.width * k), round(part.height * k)), Image.LANCZOS)
        out.paste(part, ((i % 2) * 800 + (800 - part.width) // 2, (i // 2) * 500 + (500 - part.height) // 2))
    return out


def pbdl():
    im = load('pbdl', 'trajectories_attractors.png').convert('RGBA')
    ground = Image.new('RGBA', im.size, WHITE + (255,))
    ground.alpha_composite(im)
    return frame(ground.convert('RGB'), WHITE)


def pilzradar():
    return load('pilzradar', 'showcase.png').convert('RGB').crop((4, 0, 1364, 850))


def pipeline_ad():
    """The last frame of the animation: the density of the structure the optimisation arrives at."""
    im = load('pipeline-ad', 'rho_optim.webp')
    im.seek(im.n_frames - 1)
    return im.convert('RGB').crop((100, 0, 532, 270)).resize((1296, 810), Image.BICUBIC)


def rocket_fins():
    """The regular grid the optimisation starts from, and the design that came out of it."""
    before, after = (trim(load('rocket-fins', f'rocket-fins-{name}.jpeg').convert('RGB')) for name in ('grid-surface', 'manual-design'))
    gap = 28
    pair = Image.new('RGB', (before.width + gap + after.width, max(before.height, after.height)), WHITE)
    pair.paste(before, (0, (pair.height - before.height) // 2))
    pair.paste(after, (before.width + gap, (pair.height - after.height) // 2))
    return frame(pair, WHITE, 1.08)


def shapeopt():
    """Flow speed around the shape at iterations 1 and 14 of the optimisation, in three slices."""
    return frame(load('shapeopt', 'optimization_designs.png').convert('RGB'), WHITE, 1.06)


def vice():
    """The strands at the upper right of the still, beside its dark middle."""
    return load('vice', 'maxres2.jpg').convert('RGB').crop((600, 20, 1272, 440))


def webgpu_noodles():
    return load('webgpu-noodles', 'image.png').convert('RGB').crop((0, 270, 2194, 1641))


PICTURES = {f.__name__.replace('_', '-'): f for f in (cadjoint, chimera, cosmax, evo, frequency_particles, gpu_load_balance, gsn, ic_prediction, kelly_clarkson, lets_be_evil, mosaic, pbdl, pilzradar, pipeline_ad, rocket_fins, shapeopt, vice, webgpu_noodles)}

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for slug in sys.argv[1:] or PICTURES:
        im = PICTURES[slug]()
        assert abs(im.width / im.height - 1.6) < 0.01, (slug, im.size)
        for width, name in WIDTHS:
            small = im if im.width <= width else im.resize((width, round(width / 1.6)), Image.LANCZOS)
            small.save(OUT / name.format(slug), quality=62, speed=2)
            print(f'{name.format(slug):28} {small.width} x {small.height}  {(OUT / name.format(slug)).stat().st_size // 1024} KB')
