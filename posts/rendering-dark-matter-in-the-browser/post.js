// The simulation behind the page: how it was run, how it is drawn and how it runs in a browser.
// The slab pictures, the plots (figures.json) and the numbers about the run come from
// tools/posts/background_simulation.py; run it again when the run changes and copy the numbers it prints. The count
// of force evaluations was taken with a counter in the ODE function of tools/sim/run.py.
// The four pictures render-*.jpg are the same 650 x 650 px of the landing screen at 1280 x 640 CSS px and two device
// pixels per CSS px, camera held still, averaged over 192 frames: F.sheet off · on, both with F.volume, glow, dots and
// outline off · volume on · everything on. The frame times are medians of __step(1) followed by readPixels.
const slug = 'rendering-dark-matter-in-the-browser', at = (file) => `/posts/${slug}/${file}`;
const plot = (name) => `<line-plot src="${at('figures.json')}" name="${name}"></line-plot>`;
const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
const shot = (file, label, alt, width, height) => `<div><img src="${at(file)}" alt="${alt}" width="${width}" height="${height}" loading="lazy"><span>${label}</span></div>`;

export default {
  slug,
  title: 'Rendering dark matter in the browser',
  date: '2026-12-22',
  minutes: 11,
  summary: 'The background of this site is a simulation of 4.2 million dark matter particles. It ran once on a laptop and is drawn live in the browser with WebGL2.',
  image: at('card.jpg'),
  also: ['Web & graphics'],
  body: `
<p>The bright knots in the picture are places where dark matter has collected under its own gravity. The strands between them form the cosmic web, and galaxies form along it. The positions of the matter come from the simulation. The colours and the light are added when it is drawn.</p>
<p>The simulated box measures 256 × 128 × 128 Mpc/h. One Mpc/h, the usual unit of length in cosmology, is 4.8 million light years, so the long side of the box is 1.2 billion light years. Lengths are comoving, which means that the expansion of the universe is divided out. Each of the 4,194,304 particles stands for 1.3 × 10¹¹ solar masses. The dark matter around the Milky Way, about 10¹² solar masses, would be only eight particles. The simulation therefore shows the web, but not single galaxies.</p>
<p>Time is measured by the scale factor <i>a</i>, the size of the universe relative to today. The animation on the front page starts at <i>a</i> = 0.5, when all large distances were half as long as now. That was 7.9 billion years ago. The animation reaches today, <i>a</i> = 1, after about four seconds.</p>

<h2>Simulation</h2>
<h3>Equations</h3>
<p>Dark matter makes up about 84% of the matter in the universe. It neither emits nor absorbs light, and on these scales it moves under gravity alone. The simulation follows particles that sample its density. Their comoving positions <i>x</i> and momenta <i>p</i> obey</p>
<p class="eq">dx/da = p / (a³ E)
dp/da = −(3/2) Ωₘ ∇φ / (a² E)
∇²φ = δ</p>
<p>The first line moves the particles. The second accelerates them down the gradient of the gravitational potential <i>φ</i>. The third gives the potential from the density contrast <i>δ</i>, which is the density divided by its mean, minus one. <i>E</i>(<i>a</i>) is the expansion rate relative to today. The cosmology is that of ${link('https://arxiv.org/abs/1502.01589', 'Planck 2015')}, with Ωₘ = 0.3075.</p>

<h3>Initial density</h3>
<p>In the early universe matter was spread almost evenly, with small random fluctuations. They are well described by a Gaussian random field, and linear theory gives its power spectrum. The run draws one such field on a mesh with cells of 1 Mpc/h and places one particle on every cell. Second-order Lagrangian perturbation theory then moves the particles to their positions at <i>a</i> = 0.05, about 200 million years after the Big Bang. From there the equations are integrated numerically.</p>
<p>For this page the initial density is also smoothed with a Gaussian of 2 Mpc/h. Without the smoothing, the filaments break up into many small knots. With it, there are fewer knots and the filaments between them are continuous, which makes the web easier to see.</p>
<figure class="pair">
  ${shot('sharp.jpg', 'not smoothed', 'Density of a region at scale factor 1 without the smoothing: many small knots strung along the filaments.', 1280, 640)}
  ${shot('smooth.jpg', 'smoothed, 2 Mpc/h', 'The same region with the smoothing: fewer knots, joined by continuous filaments.', 1280, 640)}
  <figcaption>The same region at <i>a</i> = 1 in two runs with the same random numbers. It is 128 × 64 Mpc/h wide and 8 Mpc/h thick.</figcaption>
</figure>
<p>The smoothing is a choice for the picture and not part of standard cold dark matter. Warm dark matter would also remove small structures, but only much smaller ones. Observations of the ${link('https://arxiv.org/abs/1306.2314', 'Lyman-α forest')} require its particles to be heavier than 3.3 keV. The cut-off then lies at lengths about 60 times shorter than the one used here.</p>

<h3>Forces on a mesh</h3>
<p>The forces take most of the computing time. The box has 9 × 10¹² pairs of particles, which is too many to sum over at every step. The particle-mesh method avoids the pairs. It computes the gravitational field on a grid, because the equation for the potential becomes a division in Fourier space:</p>
<ol>
<li>Spread the mass of every particle over the eight nearest mesh cells. This gives <i>δ</i>.</li>
<li>Take the Fourier transform. Dividing by −<i>k</i>² gives the potential, and multiplying that by −i<i>k</i> gives the force.</li>
<li>Transform the three components of the force back.</li>
<li>Read the force at every particle from the same eight cells.</li>
</ol>
<pre><code>def force(disp):                       # displacement from the lattice
    delta_k = fft3d(cic_paint_dx(disp))
    phi_k = -delta_k / k2              # k2 = |k|^2, the mean is left out
    return [cic_read_dx(ifft3d(-grad[i] * phi_k), disp)
            for i in range(3)]         # grad[i] is close to 1j * k[i]</code></pre>
<p>The cost now grows roughly in proportion to the number of particles, and no longer with its square. The price is resolution. The mesh cells are as large as the spacing of the particles, so the force is too weak below about 2 Mpc/h. The inside of the knots is not resolved.</p>
<p>The run uses ${link('https://github.com/DifferentiableUniverseInitiative/JaxPM', 'JaxPM')}, a particle-mesh code written in JAX. An adaptive solver needs 158 force evaluations to get from <i>a</i> = 0.05 to today. This takes less than a minute on the CPU of an Apple M5 Max.</p>
<figure class="pair">
  ${shot('early.jpg', '<i>a</i> = 0.33', 'Density of a slab of the box at scale factor 0.33: a faint web of filaments.', 1280, 640)}
  ${shot('today.jpg', '<i>a</i> = 1', 'The same slab at scale factor 1: emptier voids, smooth filaments and bright knots where they meet.', 1280, 640)}
  <figcaption>Column density of a slab through the centre of the box, 256 × 128 Mpc/h wide and 8 Mpc/h thick, on a logarithmic scale.</figcaption>
</figure>

<h3>Comparison with linear theory</h3>
<p>Linear theory offers a test of the run. While the density contrast is small, all its waves (its Fourier modes) grow by the same factor <i>D</i>(<i>a</i>). The longest waves in the box are still in this regime today, so their growth in the run should follow <i>D</i>.</p>
<figure>
  ${plot('growth')}
  <figcaption>Growth factor of the Planck 2015 cosmology, and the growth of the modes below <i>k</i> = 0.1 h/Mpc in the run.</figcaption>
</figure>
<p>The run agrees with the prediction to about 2%. Both are set to 1 today, and the points at earlier times lie slightly above the curve. The longest waves of the run have therefore grown a little less since then than linear theory predicts.</p>
<p>The power spectrum <i>P</i>(<i>k</i>) shows at which lengths linear theory stops to hold. It is the variance of the density contrast per mode at wavenumber <i>k</i>. A wavenumber of 0.1 h/Mpc is a wavelength of 63 Mpc/h, and larger wavenumbers are shorter waves.</p>
<figure>
  ${plot('spectrum')}
  <figcaption>Matter power spectrum of the run at four scale factors, and the smoothed linear spectrum it starts from.</figcaption>
</figure>
<p>Up to <i>k</i> = 0.2 h/Mpc the spectrum at <i>a</i> = 1 stays within a third of linear theory. Part of the difference is chance, because the three lowest bins hold only 12 to 18 modes each. At higher <i>k</i> the smoothing has removed most of the initial power, and the collapse of structures puts some of it back. At <i>k</i> = 0.6 h/Mpc the run has 8.7 times the power of linear theory.</p>

<h3>Density</h3>
<p>Gravity empties most of the volume and collects the matter in a small part of it. From <i>a</i> = 0.33 to today, the share of the volume below the mean density grows from 61% to 72%. The share of the mass in regions above five times the mean grows from 0.2% to 15%.</p>
<figure>
  ${plot('density')}
  <figcaption>Distribution of the density over the volume, smoothed with a Gaussian of 2 Mpc/h.</figcaption>
</figure>
<div class="wide">
<table>
  <thead><tr><th>Scale factor</th><th>Growth factor</th><th>rms displacement</th><th>Volume below the mean</th><th>Mass above 5 × the mean</th></tr></thead>
  <tbody>
    <tr><td>0.33</td><td>0.415</td><td>3.6 Mpc/h</td><td>61%</td><td>0.2%</td></tr>
    <tr><td>0.50</td><td>0.609</td><td>5.3 Mpc/h</td><td>66%</td><td>2.9%</td></tr>
    <tr><td>0.75</td><td>0.840</td><td>7.4 Mpc/h</td><td>70%</td><td>9.5%</td></tr>
    <tr><td>1.00</td><td>1.000</td><td>8.9 Mpc/h</td><td>72%</td><td>15%</td></tr>
  </tbody>
</table>
</div>

<h2>Rendering</h2>
<p>The camera stands inside the box, which repeats periodically in every direction. It sees the matter between 96 and 224 Mpc/h ahead. This range is as deep as the box, so no particle appears twice. Each pixel shows the column density, which is the amount of matter along its line of sight, on a logarithmic scale.</p>
<figure class="pair quad">
  ${shot('render-particles.jpg', '1 · particles', 'A region of the screen drawn with one disc per particle: grainy filaments and knots.', 650, 650)}
  ${shot('render-sheet.jpg', '2 · interpolated', 'The same region drawn from interpolated tracers: smooth filaments with thin folds.', 650, 650)}
  ${shot('render-slices.jpg', '3 · depth slices', 'The same region put together from depth slices: darker voids, blue filaments and orange knots.', 650, 650)}
  ${shot('render-full.jpg', '4 · light', 'The same region with glow and single points in the bright knots.', 650, 650)}
  <figcaption>The same region of the screen after each step of the renderer. Steps 2 to 4 are averaged over 192 frames.</figcaption>
</figure>

<h3>From particles to a continuous field</h3>
<p>The simplest picture draws one small disc per particle and adds them up. Even with four million particles it is grainy, and the voids still show the lattice on which the particles started.</p>
<p>The same lattice makes it possible to remove the grain. Particles that were neighbours at the start have moved apart or past each other, but the matter between them was only stretched and folded, not torn. The displacement is therefore a continuous function of the starting position, and it can be interpolated between the particles. ${link('https://arxiv.org/abs/1111.3944', 'Abel, Hahn and Kaehler')} use the particles as the corners of a mesh to compute densities, and ${link('https://arxiv.org/abs/1208.3206', 'Kaehler, Hahn and Abel')} render dark matter with it. This page uses a simpler form. It stores the displacements in a 3D texture on the starting lattice, and the GPU interpolates them.</p>
<p>Every frame draws 2.1 million tracers that start between the lattice sites. Their starting positions change from frame to frame, and the page averages the frames of the last 0.8 seconds. At 120 frames per second, a view at rest is the sum of 96 frames, or 200 million tracers.</p>
<p>A moving camera would smear this average. The page therefore first shifts the average to where its matter appears in the new view, and then adds the new frame. Temporal anti-aliasing in games works in the same way. The shift is not exact, so the average is shortened while the camera moves, down to 0.16 seconds. The remaining error shows as slight motion blur. With an even shorter average the grain comes back and flickers, which is more distracting than the blur.</p>

<h3>Depth</h3>
<p>A column density contains no depth. A filament in front of a knot adds to the knot, and the sum looks like one brighter object. The page therefore collects the matter in eight slices along the line of sight. They are spaced so that each would hold the same share of the light in a uniform box. The picture is put together from the farthest slice to the nearest. Each slice takes away up to half of the light behind it and adds its own. Far slices are drawn darker and bluer than near ones.</p>
<p>The average over frames is also kept for each slice. When the camera moves, each slice is shifted for its own depth. Moving filaments stay sharper this way than with one shift for the whole picture.</p>

<h3>Colour</h3>
<p>The colour scale runs from near black through petrol and orange to cream. The column density alone would give the wrong colour in places, because a thin sheet seen edge-on can have the same column as a knot. Every tracer therefore also carries the density at its own position. The mean of these densities decides which colours a slice can take, and the column decides how bright it is.</p>

<h3>Light</h3>
<p>The bright knots emit a glow. It is blurred at up to eight widths, each twice the previous one, and laid over the picture. The matter around a knot is lit by it as well. Particles in regions above 16 times the mean density, 15% of all particles, are drawn once more as sharp points. They bring back some fine detail in the knots.</p>

<h2>In the browser</h2>
<h3>File</h3>
<p>The page loads only two states of the run, at <i>a</i> = 0.5 and <i>a</i> = 1. Between them every particle moves on a straight line, with the growth factor as the clock. A third state of the run, at <i>a</i> = 0.75, shows how far off this is. The rms error is 0.33 Mpc/h, on paths of 3.6 Mpc/h. Most of it comes from the knots, where the matter does not move in straight lines. It is 0.92 Mpc/h where the density is above 10 times the mean, and 0.04 Mpc/h where it is below the mean.</p>
<p>Each particle takes 7 bytes:</p>
<ul>
<li>3 bytes for the displacement in each of the two states, as 8-bit integers scaled by the largest displacement of that state.</li>
<li>1 byte for the logarithm of the density around the particle at <i>a</i> = 1.</li>
</ul>
<p>Together this is 29 MB, a quarter of the size with 32-bit floats. The rounding moves a particle by 0.10 Mpc/h (rms) at <i>a</i> = 1, a tenth of a mesh cell. This is less than the error of the straight lines.</p>
<p>Compression makes the file smaller again. Particles that started next to each other have moved almost alike. The file therefore stores the differences between neighbours on the starting lattice, taken along each of the three axes in turn. Most of them are close to zero, and gzip reduces the file to 8.1 MB. Without the differences it would be 14 MB. The browser adds the differences up again in a background thread.</p>

<h3>Loading</h3>
<p>There are also two coarser versions of the lattice. A site of these holds the mean of the 8 or 64 particles around it. The page loads one version after the other and replaces what it shows each time. The largest file waits until the rest of the page has loaded. With the data saver on, only the first one is loaded.</p>
<div class="wide">
<table>
  <thead><tr><th>Lattice</th><th>File</th><th>Loaded on</th></tr></thead>
  <tbody>
    <tr><td>64 × 32 × 32</td><td>0.26 MB</td><td>all devices</td></tr>
    <tr><td>128 × 64 × 64</td><td>1.4 MB</td><td>all devices</td></tr>
    <tr><td>256 × 128 × 128</td><td>8.1 MB</td><td>larger screens</td></tr>
  </tbody>
</table>
</div>
<p>The displacements of the tracers are interpolated between the sites, so the coarse lattices already give a smooth picture. Each finer one adds small knots and thin filaments. With the second one, half of all particles are less than 0.21 Mpc/h from their place in the full run at <i>a</i> = 1, and 99% are less than 1.1 Mpc/h from it.</p>
<p>The sharp points in the knots are single particles of the run. They are drawn in a shuffled order, so that any first part of them is an even sample of the whole box and a slow device can draw fewer. The starting position of a particle follows from its index through a hash, which the vertex shader computes:</p>
<pre><code>uint site(uint i) {            // 22 bits: 2^22 particles
  uint m = (1u << 22) - 1u;
  uint h = (i * 0x9E3779B1u) & m;
  h ^= h >> 12;
  h = (h * 0x85EBCA6Bu) & m;
  h ^= h >> 10;
  return (h * 0xC2B2AE35u) & m;
}</code></pre>
<p>Each step of the hash can be undone, so every lattice site occurs exactly once.</p>
<p>The average over frames needs textures with half-float values as a target. Devices without them draw one disc per particle, with the same depth slices, colours and glow.</p>

<h3>Work on the GPU</h3>
<p>WebGL2 runs on nearly all current devices, but it has no compute shaders. The page does the same work with vertex and fragment shaders:</p>
<ul>
<li>The vertex shader computes the position of every tracer from the two states and the growth factor. After loading, the CPU sends only a few numbers per frame.</li>
<li>Additive blending into half-float textures sums the matter in each pixel and slice.</li>
<li>A fragment shader moves the matter around the pointer. It writes a 3D texture one layer at a time.</li>
</ul>

<h3>Frame time</h3>
<p>A display with 120 Hz leaves 8.3 ms per frame. On an Apple M5 Max at 2880 × 1800 pixels the complete picture takes 5.4 ms. The interpolated tracers need less than a third of the time of one disc per particle, which leaves room for the slices and the colour.</p>
<div class="wide">
<table>
  <thead><tr><th>Drawn</th><th>Time per frame</th></tr></thead>
  <tbody>
    <tr><td>One disc for each of the 4.2 million particles</td><td>5.6 ms</td></tr>
    <tr><td>2.1 million interpolated tracers, averaged over frames</td><td>1.7 ms</td></tr>
    <tr><td>… and eight depth slices</td><td>4.0 ms</td></tr>
    <tr><td>… and colour by density</td><td>5.2 ms</td></tr>
    <tr><td>… and glow and points: the complete picture</td><td>5.4 ms</td></tr>
  </tbody>
</table>
</div>
<p>Slower devices draw fewer points. The page measures the last 90 frames. If more than 30% of them took over 1.5 times the interval of the display, it draws 15% fewer points. Once almost all frames are on time, it raises the number again. The textures that collect the matter are limited to 4.4 million pixels and enlarged on bigger screens.</p>
<p>The field is only drawn while it is on screen. While you read this text, no frames are drawn. If the system asks for reduced motion, the box stays at <i>a</i> = 1 and the camera stands still.</p>

<h2>Pointer</h2>
<p>The mouse pointer, or a finger on a touch screen, carries a mass that sits inside the box, on the line of sight. At a distance <i>r</i> from it, matter is accelerated towards it by</p>
<p class="eq">g = G M r / (r² + ε²)^(3/2)</p>
<p>The softening length <i>ε</i> of 5 Mpc/h keeps the pull finite close to the mass. The pull fades out at distances around 30 Mpc/h. Part of it acts sideways, so that the matter spirals in. Friction then brings the matter to rest, and it stays there after the pointer has moved on. While it moves it is drawn in warmer colours.</p>
<p>This is not a full gravity calculation, because the moved matter does not attract other matter. The page only adds a second displacement to that of the run, stored on a grid of 128 × 64 × 64 cells.</p>

<h2>Limits</h2>
<p>The simulation has dark matter only. Gas, stars and galaxies are missing. Structures below about 2 Mpc/h are missing because of the smoothing and the mesh, and waves longer than 256 Mpc/h do not fit into the box.</p>
<p>Some of what the page shows is not in the run. The colours, the glow and the blue tint of far matter are choices and not observed light. Six slow waves move the matter by another 2 Mpc/h (rms), so that the picture does not stand still.</p>
`,
};
