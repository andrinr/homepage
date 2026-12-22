// Content shared by every design variant.
import backgroundSimulation from '../posts/background-simulation/post.js';

// Projects, bio and timeline come from github.com/andrinr, the YouTube channel, the old homepage and the CV
// (tools/cv/cv.tex); where they disagree the CV counts.
// Posts live in posts/<slug>/post.js. No articles are written unless asked.
// `image` names a picture of the project in assets/work/, 16:10. tools/pictures/make.py cuts them from the
// original files and lists where each comes from. Entries without one show as text.

export const me = {
  name: 'Andrin Rehmann',
  tagline: 'Machine learning, simulations and graphics.',
  place: 'Tufa Labs · Switzerland',
  motto: 'Gradients are all I need.',
  bio: [                                                        // HTML
    'I currently work on large-scale pretraining for LLMs and time series foundation models at Tufa Labs in Zürich. I am particularly interested in synthetic datasets, adaptive context management and narrow reasoning models. I am also part of the team that maintains and automates a cluster of around 400 GPUs.',
    'In a previous life I was into computer graphics, shader and CUDA programming, graph neural networks and low-level automatic differentiation. I got into machine learning through differentiable simulations and physics surrogates. Personal highlights were:',
  ],
  highlights: [                                                 // HTML, listed below the last paragraph
    'a plant growth system in the <a href="https://www.maxon.net/en/cinema-4d" target="_blank" rel="noopener">Cinema 4D</a> team at Maxon',
    'a parallel, GPU-accelerated graph subsampling algorithm at <a href="https://pasteurlabs.ai/" target="_blank" rel="noopener">Pasteur Labs</a>',
    'low-level automatic differentiation for <a href="https://github.com/pasteurlabs/tesseract-jax" target="_blank" rel="noopener">tesseract-jax</a> and contributions to <a href="https://github.com/pasteurlabs/tesseract-core" target="_blank" rel="noopener">tesseract-core</a>, also at Pasteur Labs',
    'GPU kernel optimisation in my <a href="https://github.com/andrinr/gpu-load-balance" target="_blank" rel="noopener">BSc thesis</a>, for N-body codes like <a href="https://arxiv.org/abs/1609.08621" target="_blank" rel="noopener">PKDGRAV3</a> that simulate trillions of particles',
    '<a href="https://arxiv.org/abs/2412.12916" target="_blank" rel="noopener">graph neural ODEs</a> for social networks',
    'multiple interactive real-time art installations, and over 100 videos uploaded to my <a href="https://www.youtube.com/@RedXPoison" target="_blank" rel="noopener">YouTube channel</a>',
  ],
  freeTime: 'In my free time I like road cycling, strength training and calisthenics. I have been training for a one-arm handstand for way too long, with limited success. I also work part-time as a calisthenics group instructor at <a href="https://www.asvz.ch/" target="_blank" rel="noopener">ASVZ</a>.',   // HTML, below the list
  links: [
    { label: 'GitHub', text: 'github.com/andrinr', href: 'https://github.com/andrinr' },
    { label: 'Email', text: 'andrinrehmann@gmail.com', href: 'mailto:andrinrehmann@gmail.com' },
    { label: 'Google Scholar', text: 'scholar.google.com', href: 'https://scholar.google.com/citations?user=-5qF08QAAAAJ&hl=en' },
    { label: 'LinkedIn', text: 'linkedin.com/in/andrin-rehmann', href: 'https://www.linkedin.com/in/andrin-rehmann-824490127/' },
    { label: 'YouTube', text: 'youtube.com', href: 'https://www.youtube.com/channel/UCxa7KdPyq9Omlkfcyr5pVZA' },
  ],
  // cv.pdf is built from tools/cv/cv.tex: `tectonic -o . tools/cv/cv.tex` in the site folder. `file` is the name
  // it is saved under.
  cv: { label: 'Curriculum vitae', meta: 'PDF', href: new URL('../cv.pdf', import.meta.url).href, file: 'andrin-rehmann-cv.pdf' },
};

// month: of a paper, when it was published; of a project, the one with the most commits
export const projects = [
  { slug: 'cadjoint', title: 'cadjoint', year: 2026, month: 9, kind: 'Software',
    blurb: 'Differentiable implicit CAD in the browser. Edit by GUI or code, solve constraints, render with WebGPU raymarching, optimise shapes end to end.',
    tags: ['CAD', 'WebGPU', 'autodiff'], href: 'https://andrinr.github.io/cadjoint/', image: 'cadjoint.jpg' },
  { slug: 'mosaic', title: 'Mosaic', year: 2026, month: 6, kind: 'Benchmark', also: ['Research'],
    blurb: 'A benchmark suite for differentiable physics solvers. NeurIPS 2026.',
    tags: ['physics', 'autodiff'], href: 'https://docs.pasteurlabs.ai/projects/mosaic/stable', image: 'mosaic.jpg' },
  { slug: 'chimera', title: 'Chimera', year: 2026, month: 12, kind: 'Game',
    blurb: 'A printable strategy game with modular creatures, a field guide and a playable browser edition.',
    tags: ['game', 'print'], href: 'https://andrinr.github.io/chimera/', image: 'chimera.jpg' },
  { slug: 'pilzradar', title: 'Pilzradar', year: 2026, month: 9, kind: 'Web',
    blurb: 'Mushroom habitat maps for Switzerland from forest, terrain and weather data.',
    tags: ['maps', 'geodata'], href: 'https://www.pilzradar.ch/', image: 'pilzradar.jpg' },
  { slug: 'rocket-fins', title: 'Rocket fin optimisation', year: 2025, month: 11, kind: 'Showcase',
    blurb: 'Gradients through Ansys SpaceClaim, a mesh converter and PyMAPDL, composed with Tesseract, to optimise the grid fins of a rocket. The design that came out of it is 24% stiffer than a regular grid at the same mass.',
    tags: ['Tesseract', 'Ansys', 'autodiff'], href: 'https://github.com/pasteurlabs/tesseract-core/tree/main/demo/_showcase/ansys-shapeopt', image: 'rocket-fins.jpg' },
  { slug: 'shapeopt', title: 'Surrogate-based shape optimisation', year: 2025, month: 11, kind: 'Paper',
    blurb: 'A differentiable pipeline for shape optimisation built on a surrogate solver. DiffSys workshop, EurIPS 2025.',
    tags: ['paper', 'optimisation'], href: 'https://openreview.net/forum?id=TZ3VkOQINw', image: 'shapeopt.jpg' },
  { slug: 'pipeline-ad', title: 'Pipeline-level differentiable programming', year: 2025, month: 7, kind: 'Paper',
    blurb: 'Automatic differentiation through whole pipelines of simulators with Tesseract, shown on a parametric shape optimisation. Python in Science Conference 2025.',
    tags: ['paper', 'Tesseract', 'autodiff'], href: 'https://doi.org/10.25080/kvfm5762', image: 'pipeline-ad.jpg' },
  { slug: 'evo', title: 'evo', year: 2025, month: 12, kind: 'Software',
    blurb: 'Evolutionary neural network training in Rust.',
    tags: ['Rust', 'evolution'], href: 'https://github.com/andrinr/evo', image: 'evo.jpg' },
  { slug: 'cosmax', title: 'cosmax', year: 2024, month: 11, kind: 'Software',
    blurb: 'Fast, differentiable analysis and optimisation tools for cosmology on structured and unstructured data, in JAX.',
    tags: ['JAX', 'cosmology'], href: 'https://andrinr.github.io/cosmax/', image: 'cosmax.jpg' },
  { slug: 'ic-prediction', title: 'IC prediction', year: 2024, month: 9, kind: 'Research',
    blurb: 'Predicting dark matter initial conditions with JAX and Equinox. MSc thesis.',
    tags: ['cosmology', 'ML'], href: 'https://github.com/andrinr/IC-prediction', image: 'ic-prediction.jpg' },
  { slug: 'gsn', title: 'Graph Spring Neural ODEs', year: 2025, month: 5, kind: 'Paper',
    blurb: 'Link sign prediction on signed graphs with a spring-based neural ODE. Machine Learning (Springer Nature), 2025.',
    tags: ['paper', 'graphs'], href: 'https://arxiv.org/abs/2412.12916', image: 'gsn.jpg' },
  { slug: 'webgpu-noodles', title: 'WebGPU noodles', year: 2023, month: 10, kind: 'Graphics',
    blurb: 'GPU ODE solver with 3D extrusion and rendering in WebGPU.',
    tags: ['WebGPU', 'compute'], href: 'https://github.com/andrinr/webgpu-noodles', image: 'webgpu-noodles.jpg' },
  { slug: 'pbdl', title: 'Differentiable physics', year: 2023, month: 5, kind: 'Research',
    blurb: 'Notebooks on differentiable ODE and PDE solvers in JAX, used to optimise initial states: a Verlet integrator, the thrust vector control of a rocket, the Burgers and wave equations.',
    tags: ['JAX', 'autodiff'], href: 'https://github.com/andrinr/pbdl', image: 'pbdl.jpg' },
  { slug: 'gpu-load-balance', title: 'GPU load balancing', year: 2022, month: 8, kind: 'HPC',
    blurb: 'Orthogonal recursive bisection on the GPU for load balancing in large N-body simulations. CUDA and C++. BSc thesis.',
    tags: ['CUDA', 'N-body'], href: 'https://github.com/andrinr/gpu-load-balance', image: 'gpu-load-balance.jpg' },
  { slug: 'frequency-particles', title: 'Frequency particles', year: 2020, month: 9, kind: 'Visuals',
    blurb: 'Audio-frequency-driven GPU particle system in TouchDesigner.',
    tags: ['audio', 'particles'], href: 'https://github.com/andrinr/frequency-gpu-particles', image: 'frequency-particles.jpg' },
  { slug: 'lets-be-evil', title: 'Let’s Be Evil', year: 2016, month: 8, kind: 'Film',
    blurb: 'Concept artist on the science fiction horror film by Martin Owen.',
    tags: ['film'], href: 'https://www.imdb.com/title/tt3655682/', image: 'lets-be-evil.jpg' },
  { slug: 'kelly-clarkson', title: 'Kelly Clarkson Summer Tour', year: 2015, month: 7, kind: 'Visuals',
    blurb: 'Stage visuals for the summer tour of 2015. The video shows a selection.',
    tags: ['stage', 'video'], href: 'https://www.youtube.com/watch?v=2mTZRifMlRo', image: 'kelly-clarkson.jpg' },
  { slug: 'vice', title: 'VICE on Particle Audio React', year: 2014, month: 10, kind: 'Press',
    blurb: 'Article by Becky Chung about my visualisation of “The Re-Up” by Tipper with 480,000 particles.',
    tags: ['press'], href: 'https://www.vice.com/en/article/480000-particles-compose-this-undulating-audio-visualization/', image: 'vice.jpg' },
];

// Posts: { slug, title, date: 'YYYY-MM-DD', minutes, summary, body, image, note }. `body` is HTML, `image` the
// address of the picture on the card, `note` a word shown beside the date.
export const posts = [backgroundSimulation];

// from, to: months where the CV gives them, else years. Without `to` it goes on.
export const timeline = [
  { date: 'now', from: '2026-06', place: 'Tufa Labs', text: 'Research engineer, LLM pretraining and GPU clusters', href: 'https://github.com/tufalabs' },
  { date: '2024–2026', from: '2024-10', to: '2026-06', place: 'Pasteur Labs', text: 'Research engineer, physics surrogates and shape optimisation', href: 'https://pasteurlabs.ai/' },
  { date: '2023–2024', from: '2023-12', to: '2024-08', place: 'University of Zürich', text: 'Research internship, complex networks and GNNs', href: 'https://dm3l.uzh.ch/bovet' },
  { date: '2022–2024', from: '2022', to: '2024', place: 'University of Zürich', text: 'MSc Computational Science', href: 'https://www.uzh.ch/' },
  { date: '2022', from: '2022-01', to: '2022-06', place: 'University of Zürich', text: 'Teaching assistant, database systems', href: 'https://www.ifi.uzh.ch/en/dbtg.html' },
  { date: '2021', from: '2021-06', to: '2021-09', place: 'Maxon', text: 'Summer intern, Cinema 4D simulation team', href: 'https://www.maxon.net/en/' },
  { date: '2020–2022', from: '2020', to: '2022', place: 'jkweb', text: 'Full-stack web developer', href: 'https://jkweb.ch/en/' },
  { date: '2018–2022', from: '2018', to: '2022', place: 'University of Zürich', text: 'BSc Informatics with Natural Sciences', href: 'https://www.uzh.ch/' },
  { date: '2018–2020', from: '2018', to: '2020', place: 'FrameFactory', text: 'Full-stack web developer', href: 'https://www.framefactory.ch/' },
  { date: '2016', from: '2016', to: '2016', place: 'Artificial Rome', text: 'Intern: motion design, web development, creative direction', href: 'http://www.artificialrome.com/' },
  { date: '2012–2018', from: '2012', to: '2018', place: 'Freelance', text: 'Motion graphics' },
];

// Sample post body (HTML). Only variants A to D still show it, under every post; variant E shows a post's own body.
export const postBody = `
<p>A particle code needs the density on a grid. Cloud-in-cell assignment spreads each particle over the four nearest cells with bilinear weights, so a particle that moves by a fraction of a cell changes the grid smoothly.</p>
<p>On a GPU many particles write to the same cell in the same pass. A compute shader needs atomics for that. A render pipeline already has the operation: additive blending.</p>
<h2>Deposit</h2>
<pre><code>// vertex: one point per particle
gl_Position  = vec4(x / res * 2.0 - 1.0, 0.0, 1.0);
gl_PointSize = 2.0;

// fragment: bilinear weight of this pixel
vec2 d = abs(gl_PointCoord - 0.5) * 2.0;
o = vec4((1.0 - d.x) * (1.0 - d.y));</code></pre>
<p>A 2 px sprite covers the four pixel centres around the particle, and the four weights sum to one. The target is a half-float texture with blending set to one plus one. An 8-bit target saturates after a few particles.</p>
<h2>Displacement</h2>
<p>The particles start on a lattice at positions <i>q</i> and move on straight lines:</p>
<p class="eq">x(q, D) = q + D ψ(q),  ψ = −∇φ</p>
<p>φ is a random potential and <i>D</i> is the growth factor. Structure appears where the map from <i>q</i> to <i>x</i> folds: sheets first, then filaments, then nodes.</p>
<h2>Frame</h2>
<ul>
<li>Clear the density target.</li>
<li>Draw the lattice as points: displace in the vertex shader, deposit by blending.</li>
<li>One fullscreen pass: tone-map the density.</li>
</ul>
<p>The background of this page runs these three steps every frame.</p>
`;
