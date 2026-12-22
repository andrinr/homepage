// The page background: a periodic dark matter N-body box, drawn from a camera inside it.
//
//   startField(canvas, S, { data, limit }) -> resolves once the first particles are on screen
//
// S is shared with the page and read every frame:
//   S.place     { p: [x, y, z] as fractions of the box, yaw, pitch }   where this page looks from
//   S.targetA() scale factor the page wants to show
//   S.rate      how fast the shown scale factor follows it, per second
//   S.speed     optional limit on the change of the shown scale factor per second
//   S.ptr       pointer position as fractions of the window
//   S.dim       brightness of the field outside the [data-field] elements, 0..1. At 0 with no such element on
//               screen nothing is drawn
//   S.pull      [x, y, strength]: the pointer's mass, at window fractions x, y, with strength 0..1. null: none
//   S.a0        scale factor the box starts from when the page opens
// and written: S.a (scale factor shown) and S.cam, the camera of the frame, for pages that place their own
// elements in the box: { eye, base, heading, r, u, f, tanV, back }. eye is not wrapped into the box; base is the
// page's place without the scroll travel; r, u, f are the axes of the view; tanV is the tangent of half the
// vertical field of view.
import { initGL, program, target, sizeCanvas, FULLSCREEN_VS } from '../../shared/gl.js';

// Tunables. window.__F exposes them for live adjustment from the console.
export const F = {
  // Lengths are in Mpc/h.
  fov: 0.95,            // largest tangent of half the diagonal field of view; the box may ask for less
  near: [16, 34],       // the depth window starts at the first value; particles fade in up to the second
  back: 80,             // the camera stands this far behind its place and sees the same slab of the box from there: the
                        // depth window, the plane in focus and the reference depth of the frame average move back with it
  fog: 0.5,             // e-folding depth of the fog, as a fraction of the window
  // Depth cues. The deposit also sums each particle's flux times its depth in the window (0 at its start, 1 at
  // its end), so every pixel knows the mean depth of the matter in it, weighted as it is seen. `span` are the
  // mean depths taken as near and as far; pixels with little matter count as halfway. shift: the colour of near
  // matter moves towards `warm`, that of far matter towards `cool` (factors on red, green, blue; 0: off).
  // pale: far matter loses this share of its saturation, near matter gains a quarter of it.
  // Both at 0: the depth is not recorded, and the picture and its cost are what they were.
  depth: { shift: 0, pale: 0, span: [0.26, 0.62], warm: [1.1, 1.05, 0.84], cool: [0.88, 0.9, 1.2] },
  // Volume (the default; ?look=levels turns it off): the box drawn in depth instead of as one column. The deposit also splits each
  // particle's flux over eight slices of the depth window, each holding an equal share of the light of a
  // uniform box. The picture is put together from the far slice to the near one: a slice has its own column,
  // so its own tone and colour; it takes away part of the light behind it and adds its own. Thin matter in
  // front of a core stays blue and the core shows through it; with one column the two add up to one tone.
  // There are no steps between the colours (F.outline is off). gain: exposure of one slice. absorb: the share
  // of the light behind it that a slice at full tone takes away. far: factors on red, green and blue of the
  // farthest slice; the nearest keeps its colour. even: CSS px over which the parts of the slices are averaged
  // in thin matter. The tone of the whole column is the one with its grain taken out (F.outline.radius).
  // The average over frames is kept per slice, and each slice is carried along at its own depth when the camera
  // moves. The parallax left inside a slice is a sixth of that inside the whole window, so a moving view blurs
  // that much less over the frames it keeps. spread: the share of a slice's depth range that counts for that
  // parallax; most of its light lies near its middle.
  // lit: light of the cores on the matter around them. The glow knows the slice it came from; the matter of a
  // slice scatters it, in the palette's amber: the first value is the gain, and it falls off over the second
  // (in slices) with the distance in depth. 0: the glow is a halo only.
  // dense: colour by the matter's own density in space, not only by how much of it lies along the line of sight
  // (?dense=0 turns it off). Each particle has a density tone: 0 at the log2 density over the mean span[0], 1 at
  // span[1], a place on the colour scale. The deposit also sums that tone with the flux, for each pair of slices,
  // and the picture knows the mean tone of the matter in a slice. The column still says how bright a slice is.
  // Its colour stays within a band around the density tone: at most `up` above it, so thin matter that piles up
  // along the line of sight (a sheet seen edge-on, a filament seen end-on) does not turn warm, and at most `down`
  // below it, so a dense filament or knot is warm from every side, at the brightness its column gives it (to the
  // power `dim`; 0: as bright as the warmer colour is). Two limits keep the rest of the picture as it is:
  // cool: up to this tone (0.27, the end of the blues) the column alone decides, the blue web is not dimmed.
  // lift: up to this tone (0.47, red) density alone warms a slice. Orange and paler need the column as well: a
  //   far knot drawn orange at low brightness, under the blue of the depth tint (far), is a khaki smudge.
  // The light a column gives off (F.glow) is held to the same upper limit. share: how far the colour moves into
  // the band; 0: off. ?dense=soft is a wider band (less red), ?dense=strict none and no limits (the colour is the
  // density tone alone). A wider span cools the cores: at [0, 10] they are orange, not white.
  volume: { on: 1, gain: 1.2, absorb: 0.5, far: [0.55, 0.75, 0.95], even: 3, spread: 0.7, lit: [6, 1.8],
    dense: { share: 1, span: [0, 8], up: 0.1, down: 0.1, dim: 1, lift: 0.47, cool: 0.27 } },
  // Points: the particles of the dense cores, drawn sharp over the smooth picture (pass 2b). cut: log2 of the
  // local density over the mean where the points start and where they are at full light. share: the part of
  // the particles drawn that can become points, 0 for none. size: a point at depth `at` Mpc/h, the smallest and
  // the largest, in CSS px. gain: the light of one point.
  dots: { cut: [4, 6], share: 1, size: [1.8, 1.1, 3.2], at: 60, gain: 0.9 },
  h: [0.36, 0.025, 0.55], // kernel radius in mean particle spacings: at mean density, smallest, largest
  sharp: 0.5,           // the radius shrinks as density^-sharp. 1/3 would follow the particle spacing; more keeps
                        // the thin regions smooth and draws filaments and halo cores crisp. Devices that draw
                        // fewer than 4 M particles move back towards 1/3, or the picture breaks into dots
  gamma: 0.4,           // brightness of a particle ~ density^gamma: dense regions carry the picture
  maxSprite: 96,        // px in the density target
  gain: 1.5, range: 8.5, // tone map: I = log2(1 + value / mean * gain) / range
  steep: 1.12,          // contrast of the tone around the tone of the mean density; 1: the log map as it is
  // Epoch. warm: growth factors D between which the warm colours move in. contrast: extra contrast around the
  // mean while the box is smooth, times (1 - D)^2. smooth: the kernels are wider by this factor times (1 - D)^2,
  // because the early box is smooth and its particles still sit close to their lattice.
  // reveal: growth factors between which the picture fades from an even field into the distribution. Before
  // the first, the box is uniform to within the sampling noise, and drawing its contrast would show that noise;
  // the even field is drawn at `dawn` times the brightness of the mean.
  epoch: { warm: [0.3, 0.92], contrast: 2.2, smooth: 2.6, reveal: [0.1, 0.46], dawn: 0.45 },
  patience: 15,         // seconds after which the download stops and the page keeps what has arrived
  // Sheet. The particles started on a lattice, so where the matter between two lattice neighbours went is known
  // as well: it lies between them, on the dark matter sheet. Every frame draws a grid of tracers with `share`
  // of the particle count, each frame moved by a different fraction of a grid cell, with displacements
  // interpolated between the lattice sites, and the frames are averaged. The picture converges to many times
  // the tracers drawn, so the kernels can shrink and filaments resolve into threads.
  // The average follows the camera: each frame the picture so far is moved to where matter at `depth` Mpc/h is
  // seen now, before the new frame goes in. Turning the view is followed exactly. A moving camera leaves a
  // parallax that grows with the distance from that depth, and growth and pulls move the matter itself; the
  // average is cut short so that these blur by at most `smear` target px, but never below `shutter` seconds,
  // which reads as motion blur. `shutter` is as long as `ref`: with fewer frames the single sprites show, as
  // grain that is new in every frame, and that is far more visible than the blur. window: the most seconds averaged, reached only when the view rests, so the
  // picture keeps resolving for a moment after it stops. Around the pointer's mass: F.pull.blur.
  // Kernels shrink by the cube root of the frames averaged. Below `ref` seconds of frames they, and the
  // smallest sprite, widen by the power `thin` of the shortfall instead: a short average of narrow sprites
  // flickers, and in motion a softer picture reads as motion blur while flicker reads as noise.
  // jitter: random offset of each tracer, in grid cells, new every frame.
  // weigh: growth factors between which brightness and kernel size start to follow the density byte. That byte
  // is the density at a = 1, and early on it would light up the patches that collapse later, with sharp edges;
  // before, tracers are equal and the picture is the plain column density.
  // Before the first saved scale factor there is no data, and a straight line from the lattice to that state
  // would shrink every patch that has collapsed by then as a sharp-edged block. Instead the displacement
  // averaged over `coarse` lattice cells (the large-scale flow) grows linearly with D, and the rest grows as
  // D^collapse: small scales collapse late and fast.
  sheet: { on: true, share: 0.5, window: 0.8, ref: 0.16, smear: 4, shutter: 0.16, depth: 64, thin: 0.67, jitter: 0.5,
    weigh: [0.3, 0.6], coarse: 8, collapse: 3 },
  // Depth of field: the camera has an aperture of this radius (Mpc/h; 0: a pinhole) and is focused at `focus`
  // Mpc/h. Each frame looks from another point of the aperture, so the average blurs what is off the focal
  // plane; `fill` widens the sprites by that share of the blur circle to hide the separate views. It needs the
  // frame average of the sheet: the aperture closes while that average is short.
  // The focus is the depth of the letters in the home view (see tools/sim/shape.py), which sets them apart from
  // the matter in front and behind.
  dof: { aperture: 0.4, focus: 72, fill: 0.5 },
  // Contours: areas with an edge instead of a cloud of sprites. Only with the sheet: one sprite per particle is
  // too grainy, and its grain would become blotches.
  // radius: each pixel takes the mean tone of the quietest of the four quarters around it, this many target px
  // wide (0: off). Inside an area that removes the grain; at an edge the quarter that lies on one side wins, so
  // the edge stays a line and is not blurred. keen: how strictly the quietest quarter wins.
  // hard: the share of each change of colour along the density scale that happens in steps, at thresholds of
  // the tone; the rest stays a gradient, which shades the area (0: gradients only; 1: flat areas). fine: the
  // number of thresholds per change of colour, evenly spaced over that colour's span: the levels around a
  // bright spot. Around thin matter one colour spans the whole web, so the thresholds there are set apart:
  // web[0] of them per span, web[1] in all, counted down from where the first warm colour starts, with a
  // share of their own, web[2]: there are few particles there and little detail to keep. Below the lowest
  // the voids keep their gradient. While the view moves both shares are smaller.
  // edge: width of an edge in canvas px. soft: the least tone an edge is spread over; on a plateau the tone is
  // all noise, and a sharper edge would draw it. even: CSS px over which the tone that the edges follow is
  // averaged, around the thinnest matter, which carries the most noise, and in the cores.
  outline: { radius: 3, keen: 3, hard: 0.9, fine: 5, web: [3, 5, 1], edge: 1.4, soft: 0.006, even: [4, 1.5] },
  // The field itself is drawn sharp; light is laid on top of it. Glow: light from the dense cores, spread with a
  // long tail. Emission starts at tone cut[0], is full from cut[1], equals the colour at tone `ref` and doubles
  // `stops` times per unit of tone above it, so a massive core throws far more light than a small one. The light
  // is spread over a pyramid of blurs, each twice as wide as the last and `falloff` times as strong (1: the
  // intensity falls as 1 / r^2); the narrow ones are tinted `near`, the wide ones `far`. It is laid over the
  // picture so that it cannot wash a core out. Flare: an anamorphic streak, a thin horizontal line through
  // every core brighter than its cut; `length` is its e-folding length as a share of the window width. Both
  // are decoration, not data; a gain of 0 removes them.
  // The flare is off (gain 0). A gain of 1.5 with these values gives clearly visible teal lines.
  glow: { cut: [0.42, 0.7], ref: 0.8, stops: 8, gain: 6, falloff: 1, near: [1, 0.86, 0.74], far: [1, 0.36, 0.26] },
  flare: { cut: [0.62, 0.92], gain: 0, length: 0.1 },
  // Paper: the field on a light page (--f-paper in the page's styles). Light cannot be added to white, so the matter
  // is drawn as a material on a sheet, from the far slice to the near one, and distance fades into the sheet: each
  // slice in front lays `haze` of it over what is behind. The material, from --f-paper:
  //   ink     grey to black with the amount of matter, the dense cores in an opaque orange pigment
  //   dye     one orange dye in water: every colour is an amount of it (Beer-Lambert), pale where the matter is thin
  //   relief  a white body lit from the upper left, the cores orange
  // In place of the glow: bleed, the pigment of the cores soaks into the sheet around them, with `edge` as its
  // threshold (stops of the glow's light: none, full). In place of the light on the matter: shadow, dense matter
  // throws one on the sheet, `cast` CSS px to the lower right, blurred by `blur` CSS px near and far.
  // In place of the bright points: grain, the same particles as dark grains of pigment. Each from 0 (off) to 1.
  paper: { haze: 0.11, bleed: 1, edge: [-6.5, -2], shadow: 1, cast: [16, 22], blur: [7, 22], grain: 1 },
  // Ordinary matter, shown in black and white inside lens elements. The run has dark matter only; the rest is
  // modelled by tools/sim/matter.py. Gas: a share of the particles, moved out of the dense regions, deposited by
  // mass with wide kernels (radius in mean gas-particle spacings: at mean density, smallest, largest) into a
  // target `res` times as fine as the dark matter's. Galaxies: points; size in CSS px (smallest, largest, an L*
  // galaxy at depth `at` Mpc/h, on a window 1000 px high; smaller windows scale it down and draw only the
  // brightest), brightness ~ L^gamma, appearing between the two scale factors in `born`.
  gas: { h: [0.7, 0.3, 1.1], res: 0.4, maxSprite: 80, gain: 1.0, range: 4.6 },
  galaxies: { size: [1.1, 4.2, 2.2], at: 60, gamma: 0.45, gain: 0.9, born: [0.12, 0.7] },
  // Drift: the box does not hold still. Six long waves of displacement pass through it, each moving the matter
  // along its own direction as a density wave does, the longest furthest, with phases that turn at their own
  // slow rates; nothing is left behind and the picture never repeats exactly. size: rms displacement, Mpc/h
  // (the run's own is 8.9 at a = 1). rate: factor on the turning rates, which are 0.05 to 0.09 rad/s. 0: none.
  drift: { size: 2, rate: 1 },
  // Pointer: a point mass in front of the camera pulls the matter around it, and what it moves stays moved.
  // Lengths in Mpc/h, times in seconds. gm: G M of the mass; soft: softening; reach: beyond it the pull is cut
  // off smoothly; depth: where the mass sits on the pointer's line of sight, as a share of the depth window;
  // cell: of the grid the pull is integrated on.
  // rise, fall: the pull does not switch on and off. Its strength follows the pointer's (S.pull) through two
  //   filters with these times: it sets in softly and lets go slowly, with no kink at either end, and while it
  //   lets go the mass stays where the pointer was last.
  // drag, coast: what moves keeps moving and slows down on its own. drag: the time in which slow matter loses
  //   its speed to 1/e. Above the speed coast / drag the braking grows with the speed: a hard pull does not
  //   fling the matter away, and the slow end of the motion is long.
  // blur: around the mass the frame average (F.sheet) is only as long as the fastest matter there takes to
  //   move this far. What still moves is drawn moving, with the same blur at every speed, until it is slow
  //   enough for the whole average.
  //   near: for that, the speed of the matter is estimated, not read back from the grid: the share of the
  //   strongest pull of the mass that the fastest matter feels on its way in (fitted to the grid's speeds).
  // Measured after a pull at one place (hover 1.5 s / pressed 1 s), fastest matter: speed halved after 0.75 /
  //   0.65 s and at a tenth after 2.2 / 1.9 s; path after letting go 11 / 17 Mpc/h. Before: 0.38 s, 1.3 s and
  //   6 / 11 Mpc/h. A longer fade moves the matter further: fall 0.35 with coast 22 gave 1.2 s, 2.9 s and
  //   18 / 30 Mpc/h.
  // spin: the mass also turns the matter about the line of sight, with this share of its pull sideways. The
  //   matter comes in on a spiral, and a press winds it into a whirl that is left as a ring (0: a plain pull;
  //   0.7: a tight whirl; 1.5: flung out into a wide ring). This part is not gravity. ?spin=0.
  // heat: matter that moves is drawn warmer, by this much of the density tone (F.volume.dense) per Mpc/h per
  //   second, and cools as it comes to rest (0: off). ?heat=0.
  // ?pull=before: as it was until 2026-12-22 (on and off at once, drag 0.55, no braking by speed, no spin,
  //   no heat).
  pull: { cell: 2, gm: 4200, soft: 5, reach: 30, drag: 1.1, coast: 12, depth: 0.3, rise: 0.08, fall: 0.15, blur: 1.2, near: 0.7, spin: 0.7, heat: 0.05 },
  sway: [5, 2.5, 4],    // the camera idles on a slow closed path of this half-size, so a page keeps its view
  scroll: 16,           // forward per window height scrolled (Mpc/h)
  look: [0.42, 0.22],   // pointer: yaw and pitch range (rad)
  pivot: 72,            // the pointer turns the view about the point this far ahead of the place (the plane in focus):
                        // matter in front of it and matter behind it move opposite ways on screen
  peek: [3.4, 2.2],     // pointer: sideways camera shift
  flight: 1.7,          // seconds for the flight between two pages
};

// Shared by the three vertex shaders: lattice site, pointer pull, periodic image in front of the camera, depth fade.
const PLACE = `
uniform ivec3 uShape;
uniform vec3 uCell, uBox, uCam;      // lattice spacing, box and camera position, Mpc/h
uniform mat3 uView;           // world -> view; rows are right, up, forward
uniform vec2 uSlope;          // forward.xy / forward.z
uniform vec2 uW;              // keyframe weights times the int8 scales (lattice spacings)
uniform vec2 uProj;
uniform vec2 uLens;            // this frame's point on the aperture over the focal distance: shifts the image so the focal plane holds still
uniform vec4 uDepth;          // window start, end of the fade-in, window end, fog e-fold
uniform int uSwap;            // 1: the box's x and y axes trade places (portrait windows)
uniform highp sampler3D uPull; // displacement left by the pointer's pulls, Mpc/h, over the periodic box
uniform vec4 uPullOn;         // xyz: 1 / lattice spacing (box axes), w: 1 once anything has been pulled
uniform highp sampler3D uPullV; // the velocity the pulls have given the matter, Mpc/h per second
uniform float uHeat;          // density tone added per Mpc/h per second (F.pull.heat)
float hot = 0.0;              // set by place(): that tone for this particle
uniform float uDrift[7];      // slow waves through the box (F.drift): rms displacement in Mpc/h, 0 for none; then the phase of each wave
const vec3 WAVES[6] = vec3[6](vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, 1.0), vec3(1.0, 1.0, 0.0), vec3(1.0, 0.0, -1.0), vec3(0.0, 1.0, 1.0));   // periods per box axis
vec3 hash3(uint n) {
  uint x = n * 747796405u + 2891336453u;
  uvec3 v = uvec3(x, x * 16807u + 12345u, x * 48271u + 6789u);
  v = (v ^ (v >> 16)) * 2246822519u; v = (v ^ (v >> 13)) * 3266489917u; v ^= v >> 16;
  return vec3(v) / 4294967295.0;
}
uniform highp sampler3D uPsiLow; // first keyframe averaged over a few cells, in lattice order (z fastest)
uniform float uLow;           // its weight before the first keyframe, times the int8 scale; 0 from then on
vec3 flow(vec3 q) { return uLow != 0.0 ? uLow * texture(uPsiLow, q.zyx / vec3(uShape.zyx)).xyz : vec3(0.0); }
vec3 drift(vec3 x) {          // x and the result in lattice spacings
  vec3 s = 6.2831853 * x / vec3(uShape), sum = vec3(0.0);
  float power = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 k = WAVES[i] * uPullOn.xyz / vec3(uShape);                     // the wave vector, up to a factor: periods per Mpc/h
    float a = 1.0 / length(k);                                           // the displacement of a density wave goes as 1 / k
    sum += a * normalize(k) * sin(dot(WAVES[i], s) + uDrift[1 + i]);
    power += 0.5 * a * a;
  }
  return sum * (uDrift[0] * inversesqrt(power)) * uPullOn.xyz;
}
vec3 lattice(int i) { return vec3(float(i / (uShape.z * uShape.y)), float((i / uShape.z) % uShape.y), float(i % uShape.z)) + 0.5; }
// x in lattice spacings -> view space. Returns the depth fade; 0 means not drawn. The window is cut along the
// box's z axis and seen along the view's: the fade at its near end follows whichever of the two is smaller.
float place(vec3 x, out vec3 v) {
  if (uPullOn.w > 0.5) {
    vec3 at = x / vec3(uShape);
    if (uHeat > 0.0) hot = uHeat * length(texture(uPullV, at).xyz);
    x += texture(uPull, at).xyz * uPullOn.xyz;
  }
  if (uDrift[0] > 0.0) x += drift(x);
  if (uSwap == 1) x = x.yxz;
  vec3 d = x * uCell - uCam;
  d.z = uDepth.x + mod(d.z - uDepth.x, uBox.z);                         // the image inside the depth window
  d.xy -= uBox.xy * floor((d.xy - d.z * uSlope) / uBox.xy + 0.5);       // ... nearest to the view axis at that depth
  v = uView * d;
  if (v.z < uDepth.x) return 0.0;
  return smoothstep(uDepth.x, uDepth.y, min(v.z, d.z)) * (1.0 - smoothstep(mix(uDepth.x, uDepth.z, 0.72), uDepth.z, d.z)) * exp(-(v.z - uDepth.x) / uDepth.w);
}
float depthOf(vec3 v) { return clamp((v.z - uDepth.x) / (uDepth.z - uDepth.x), 0.0, 1.0); }   // 0 at the start of the window, 1 at its end`;
// The particle file: displacement at the two saved scale factors around the current one, density, and the
// lattice site from gl_VertexID through the export's shuffle.
const SITE = `
uniform uvec4 uPerm;          // bits and three odd multipliers of the shuffle; bits = 0: lattice order
uniform float uJitter;        // lattice spacings: hides the initial lattice at early times, zero at a = 1
uniform vec4 uRho;            // log2 density = (x + aRho * y) * z; brightness ~ density^w
uniform vec3 uPoint;          // focal length in target px, largest sprite px, flux
uniform vec4 uKernel;         // kernel radius: at mean density, smallest, largest; it shrinks as density^-w
uint site(uint i) {
  if (uPerm.x == 0u) return i;
  uint m = (1u << uPerm.x) - 1u;
  uint h = (i * uPerm.y) & m;
  h ^= h >> (uPerm.x / 2u + 1u);
  h = (h * uPerm.z) & m;
  h ^= h >> (uPerm.x / 2u - 1u);
  return (h * uPerm.w) & m;
}`;
const PARTICLE = `
layout(location = 0) in vec3 aD0;
layout(location = 1) in vec3 aD1;
layout(location = 2) in float aRho;   // local density at a = 1, log2 over the mean, mapped to 0..1
${SITE}
vec3 particle(vec3 q) {
  vec3 x = q + uW.x * aD0 + uW.y * aD1 + flow(q);
  x += (hash3(uint(gl_VertexID)) - 0.5) * (uW.x + uW.y) / 127.0;      // dither the int8 quantisation
  return x + (hash3(uint(gl_VertexID) ^ 0x9E3779B9u) - 0.5) * uJitter;
}`;

// Pass 1, dark matter. One point per particle: position = site + displacement, projected with perspective and
// deposited by additive blending. Flux falls as 1/z^2, so the sum is a column density.
const DEPOSIT_VS = `#version 300 es
precision highp float;
precision highp int;
${PLACE}
${PARTICLE}
uniform vec2 uWarm;       // the log2 density over the mean at density tone 0, tones per unit of it
out float vAmp;
out float vRound;
out float vDepth;
out float vWarm;          // the particle's density tone (F.volume.dense), 0..1
void main() {
  vec3 v;
  float fade = place(particle(lattice(int(site(uint(gl_VertexID))))), v);
  vDepth = depthOf(v);
  vWarm = 0.0;
  if (fade <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vAmp = 0.0; vRound = 0.0; return; }
  gl_Position = vec4(uProj * (v.xy / v.z + uLens), 0.0, 1.0);
  float lg = (uRho.x + aRho * uRho.y) * uRho.z;                        // the density contrast grows with the box
  vWarm = clamp((lg - uWarm.x) * uWarm.y + hot, 0.0, 1.0);
  float h = clamp(uKernel.x * exp2(-lg * uKernel.w), uKernel.y, uKernel.z);
  float size = clamp(2.0 * h * uPoint.x / v.z, 2.0, uPoint.y);
  gl_PointSize = size;
  vAmp = uPoint.z * exp2(lg * uRho.w) * fade * 4.0 / (v.z * v.z * size * size);
  vRound = smoothstep(3.0, 6.0, size);
}`;
// Pass 1, dark matter, from the sheet (at rest). The same deposit, but the points are tracers on a grid of
// their own: displacement and density are read from 3D textures in lattice order, interpolated. Each frame the
// grid sits elsewhere (uShift, plus a random part), and the frames are averaged (COPY).
const SHEET_VS = `#version 300 es
precision highp float;
precision highp int;
${PLACE}
uniform highp sampler3D uPsi0, uPsi1, uDens;
uniform ivec3 uTracers;       // tracers per axis
uniform vec3 uShift;          // this frame's offset of the grid, in its own cells
uniform vec4 uSeed;           // frame number, random offset per tracer (grid cells), sprite px per unit of |1/z - 1/focus|, 1/focus
uniform float uFloor;         // smallest sprite, px
uniform float uStep;          // one int8 step of the displacement, lattice spacings
uniform vec4 uRho;
uniform vec3 uPoint;
uniform vec4 uKernel;
uniform vec2 uWarm;       // the log2 density over the mean at density tone 0, tones per unit of it
out float vAmp;
out float vRound;
out float vDepth;
out float vWarm;          // the particle's density tone (F.volume.dense), 0..1
void main() {
  int i = gl_VertexID;
  vec3 t = vec3(float(i / (uTracers.z * uTracers.y)), float((i / uTracers.z) % uTracers.y), float(i % uTracers.z));
  vec3 q = (t + 0.5 + uShift + (hash3(uint(i) ^ (uint(uSeed.x) * 0x85EBCA6Bu)) - 0.5) * uSeed.y) * vec3(uShape) / vec3(uTracers);
  vec3 tq = q.zyx / vec3(uShape.zyx), v;
  // Positions are stored to one int8 step; without this the cores, where thousands of tracers meet, show that grid.
  vec3 fine = (hash3(uint(i) * 0x9E3779B9u + uint(uSeed.x)) - 0.5) * uStep;
  float fade = place(q + uW.x * texture(uPsi0, tq).xyz + uW.y * texture(uPsi1, tq).xyz + flow(q) + fine, v);
  vDepth = depthOf(v);
  vWarm = 0.0;
  if (fade <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vAmp = 0.0; vRound = 0.0; return; }
  gl_Position = vec4(uProj * (v.xy / v.z + uLens), 0.0, 1.0);
  float lg = (uRho.x + texture(uDens, tq).r * uRho.y) * uRho.z;
  vWarm = clamp((lg - uWarm.x) * uWarm.y + hot, 0.0, 1.0);
  float h = clamp(uKernel.x * exp2(-lg * uKernel.w), uKernel.y, uKernel.z);
  float size = clamp(length(vec2(2.0 * h * uPoint.x / v.z, uSeed.z * abs(1.0 / v.z - uSeed.w))), uFloor, uPoint.y);
  gl_PointSize = size;
  vAmp = uPoint.z * exp2(lg * uRho.w) * fade * 4.0 / (v.z * v.z * size * size);
  vRound = smoothstep(3.0, 6.0, size);
}`;
// The average over frames. uOld holds the average so far (r), the frames in it (g) and, with F.depth on, the
// average of the column times its depth (b). It is read where the matter at the reference depth was seen in the
// last frame, with a bicubic filter, since a bilinear one would blur a little more every frame.
const AVERAGE_FS = `#version 300 es
precision highp float;
uniform sampler2D uNow, uOld;
uniform mat3 uBack;           // this frame's view ray (x/z, y/z, 1) -> the last frame's
uniform vec4 uRay;            // xy: ray -> clip space, zw: the inverse
uniform vec3 uMost;           // most frames to average; 1 if the last frame can be used; most frames where the pointer pulls
uniform vec4 uHold;           // where the pointer pulls: centre (target px), radius inside which matter moves fast, radius outside which it rests
out vec4 o;
vec2 past(vec2 uv, vec2 size) {
  vec2 p = uv * size, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) / size, t3 = (c + 2.0) / size, t12 = (c + w2 / w12) / size;
  vec2 mid = texture(uOld, t12).rb;
  vec2 a = texture(uOld, vec2(t12.x, t0.y)).rb * w12.x * w0.y + texture(uOld, vec2(t0.x, t12.y)).rb * w0.x * w12.y + mid * w12.x * w12.y
    + texture(uOld, vec2(t3.x, t12.y)).rb * w3.x * w12.y + texture(uOld, vec2(t12.x, t3.y)).rb * w12.x * w3.y;
  float w = w12.x * (w0.y + w12.y + w3.y) + (w0.x + w3.x) * w12.y;
  return clamp(a / w, 0.6 * mid, 1.6 * mid);                       // the filter's negative lobes must not ring around a bright core
}
void main() {
  vec2 size = vec2(textureSize(uNow, 0));
  vec2 now = texelFetch(uNow, ivec2(gl_FragCoord.xy), 0).rg, old = vec2(0.0);
  float n = 0.0;
  vec3 b = uBack * vec3((gl_FragCoord.xy / size * 2.0 - 1.0) * uRay.zw, 1.0);
  vec2 uv = b.xy / b.z * uRay.xy * 0.5 + 0.5;
  if (uMost.y > 0.5 && b.z > 0.0 && uv == clamp(uv, vec2(0.0), vec2(1.0))) { old = past(uv, size); n = texture(uOld, uv).g; }
  float most = uMost.z < uMost.x ? mix(uMost.z, uMost.x, smoothstep(uHold.z, uHold.w, distance(gl_FragCoord.xy, uHold.xy))) : uMost.x;
  n = min(n + 1.0, most);
  old += (now - old) / n;
  o = vec4(old.x, n, old.y, 1.0);
}`;

// Pass 1, gas. The first particles of the file (a share Omega_b / Omega_m, a uniform sample) count as gas and
// are moved by the gas displacement field of matter.py, read at the particle's position at a = 1. They are
// deposited by mass with wide kernels into a coarser target: gas is smooth.
const GAS_VS = `#version 300 es
precision highp float;
precision highp int;
${PLACE}
${PARTICLE}
layout(location = 3) in vec3 aDL;     // displacement at the last scale factor
uniform highp sampler3D uPush; // gas displacement, in units of its largest component
uniform vec4 uPushOn;         // xyz: that component in lattice spacings, times the growth so far. w: int8 scale of aDL
out float vAmp;
out float vRound;
out float vDepth;
out float vWarm;          // not used for the gas
void main() {
  vec3 q = lattice(int(site(uint(gl_VertexID)))), v;
  vec3 x = particle(q) + texture(uPush, (q + uPushOn.w * aDL) / vec3(uShape)).xyz * uPushOn.xyz;
  float fade = place(x, v);
  vDepth = depthOf(v);
  vWarm = 0.0;
  if (fade <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vAmp = 0.0; vRound = 1.0; return; }
  gl_Position = vec4(uProj * (v.xy / v.z + uLens), 0.0, 1.0);
  float lg = (uRho.x + aRho * uRho.y) * uRho.z;
  float h = clamp(uKernel.x * exp2(-lg * uKernel.w), uKernel.y, uKernel.z);
  float size = clamp(2.0 * h * uPoint.x / v.z, 2.0, uPoint.y);
  gl_PointSize = size;
  vAmp = uPoint.z * fade * 4.0 / (v.z * v.z * size * size);
  vRound = smoothstep(3.0, 6.0, size);
}`;
const DEPOSIT_FS = `#version 300 es
precision highp float;
uniform float uSlice;         // 0: one column. Else the e-fold of the fog over the depth window, and the flux also goes to depth slices (F.volume)
in float vAmp;
in float vRound;
in float vDepth;
in float vWarm;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oFar;      // only a target for depth slices keeps it
layout(location = 2) out vec4 oWarm;     // ... and this one only with F.volume.dense
void main() {
  vec2 c = (gl_PointCoord - 0.5) * 2.0;
  vec2 t = max(vec2(0.0), 1.0 - abs(c));
  float k = max(0.0, 1.0 - dot(c, c));
  // 2 px sprites: cloud-in-cell weights. Larger ones: a round kernel with the same integral.
  float a = vAmp * mix(t.x * t.y, k * k * 0.95493, vRound);
  oFar = vec4(0.0);
  oWarm = vec4(0.0);
  if (uSlice > 0.0) {
    // Eight slices with equal shares of the light of a uniform box: evenly spaced in the light the fog lets
    // through. Written: the column and its part in the three nearest slices, then in the next four. The part in
    // the farthest is what is left of the column. Then the density tone times the flux, for each pair of slices.
    float s = clamp((1.0 - exp(-vDepth / uSlice)) / (1.0 - exp(-1.0 / uSlice)) * 8.0 - 0.5, 0.0, 7.0);
    vec4 near = max(vec4(0.0), 1.0 - abs(s - vec4(0.0, 1.0, 2.0, 3.0))), far = max(vec4(0.0), 1.0 - abs(s - vec4(4.0, 5.0, 6.0, 7.0)));
    o = vec4(a, a * near.xyz);
    oFar = a * vec4(near.w, far.xyz);
    oWarm = a * vWarm * vec4(near.x + near.y, near.z + near.w, far.x + far.y, far.z + far.w);
    return;
  }
  o = vec4(a, a * vDepth, 0.0, 0.0);                                    // the second channel only exists with F.depth on
}`;
// The column's parts in the eight depth slices (F.volume), nearest first, for the shaders that read them. The
// average keeps them as they are, four to a texture. The deposit holds them as DEPOSIT_FS writes them.
const SLICED = `
void unpack(vec4 a, vec4 b, bool deposit, out float part[8]) {
  if (deposit) part = float[8](a.g, a.b, a.a, b.r, b.g, b.b, b.a, max(0.0, a.r - a.g - a.b - a.a - b.r - b.g - b.b - b.a));
  else part = float[8](a.r, a.g, a.b, a.a, b.r, b.g, b.b, b.a);
}
// The mean density tone (F.volume.dense) of the matter in each pair of slices, nearest first. The average keeps
// the mean itself. The deposit holds the tone summed with the flux: divided here by the flux of the pair.
vec4 tones(vec4 warm, float part[8], bool deposit) {
  if (!deposit) return warm;
  return clamp(warm / max(vec4(part[0] + part[1], part[2] + part[3], part[4] + part[5], part[6] + part[7]), 1e-20), 0.0, 1.0);
}`;
// The average over frames with depth slices (F.volume): AVERAGE, but kept for each of the eight slices and
// carried along at that slice's own depth. The column is their sum.
const THICK_FS = `#version 300 es
precision highp float;
uniform sampler2D uNow, uNowFar;            // this frame's deposit, as DEPOSIT_FS writes it
uniform sampler2D uOld;                     // the average so far: the column (r) with its frames (g)
uniform sampler2D uOldSlices, uOldFar;      // ... and the eight slices, four to a texture
uniform sampler2D uNowWarm, uOldWarm;       // the density tone (F.volume.dense): this frame's sums for each pair of slices, the mean of each pair so far
uniform float uWarmOn;
uniform mat3 uBack;           // this frame's view ray -> the last frame's, for matter at the reference depth: where the frame count is read
uniform mat3 uBacks[8];       // ... and at the depth of each slice
uniform vec4 uRay;
uniform vec3 uMost;
uniform vec4 uHold;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oSlices;
layout(location = 2) out vec4 oFar;
layout(location = 3) out vec4 oWarm;
vec4 past(sampler2D old, vec2 uv, vec2 size) {                           // bicubic, as in AVERAGE
  vec2 p = uv * size, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) / size, t3 = (c + 2.0) / size, t12 = (c + w2 / w12) / size;
  vec4 mid = texture(old, t12);
  vec4 a = texture(old, vec2(t12.x, t0.y)) * w12.x * w0.y + texture(old, vec2(t0.x, t12.y)) * w0.x * w12.y + mid * w12.x * w12.y
    + texture(old, vec2(t3.x, t12.y)) * w3.x * w12.y + texture(old, vec2(t12.x, t3.y)) * w12.x * w3.y;
  float w = w12.x * (w0.y + w12.y + w3.y) + (w0.x + w3.x) * w12.y;
  return clamp(a / w, 0.6 * mid, 1.6 * mid);
}
void main() {
  vec2 size = vec2(textureSize(uNow, 0));
  vec4 d = texelFetch(uNow, ivec2(gl_FragCoord.xy), 0), e = texelFetch(uNowFar, ivec2(gl_FragCoord.xy), 0);
  vec4 now = vec4(d.gba, e.r), nowFar = vec4(e.gba, max(0.0, d.r - d.g - d.b - d.a - e.r - e.g - e.b - e.a));
  vec4 old = now, oldFar = nowFar;
  // The density tone is a mean, weighted with the flux. Being a ratio it is carried along with a plain read, at
  // the depth of the nearer slice of its pair; without a past it is this frame's.
  vec4 warm = uWarmOn > 0.5 ? texelFetch(uNowWarm, ivec2(gl_FragCoord.xy), 0) : vec4(0.0);
  vec4 pair = vec4(now.x + now.y, now.z + now.w, nowFar.x + nowFar.y, nowFar.z + nowFar.w), mean = warm / max(pair, 1e-20);
  vec3 ray = vec3((gl_FragCoord.xy / size * 2.0 - 1.0) * uRay.zw, 1.0), b = uBack * ray;
  vec2 uv = b.xy / b.z * uRay.xy * 0.5 + 0.5;
  float n = 0.0;
  if (uMost.y > 0.5 && b.z > 0.0 && uv == clamp(uv, vec2(0.0), vec2(1.0))) n = texture(uOld, uv).g;
  if (n > 0.0) for (int i = 0; i < 8; i++) {
    vec3 bi = uBacks[i] * ray;
    vec2 ui = bi.xy / bi.z * uRay.xy * 0.5 + 0.5;
    if (bi.z <= 0.0 || ui != clamp(ui, vec2(0.0), vec2(1.0))) continue;
    if (i < 4) old[i] = past(uOldSlices, ui, size)[i]; else oldFar[i - 4] = past(uOldFar, ui, size)[i - 4];
    if (uWarmOn > 0.5 && i % 2 == 0) mean[i / 2] = texture(uOldWarm, ui)[i / 2];
  }
  float most = uMost.z < uMost.x ? mix(uMost.z, uMost.x, smoothstep(uHold.z, uHold.w, distance(gl_FragCoord.xy, uHold.xy))) : uMost.x;
  n = min(n + 1.0, most);
  oSlices = old + (now - old) / n;
  oFar = oldFar + (nowFar - oldFar) / n;
  o = vec4(dot(oSlices + oFar, vec4(1.0)), n, 0.0, 1.0);
  vec4 had = vec4(old.x + old.y, old.z + old.w, oldFar.x + oldFar.y, oldFar.z + oldFar.w) * (1.0 - 1.0 / n);   // the flux of each pair so far, as it counts in the new average
  oWarm = clamp((had * mean + warm / n) / max(had + pair / n, 1e-20), 0.0, 1.0);
}`;

// The signed distance to the lens elements, shared by the two shaders that draw inside them.
const LENS = `
uniform vec4 uRect[8];
uniform vec3 uEdge[8];        // falloff width, corner radius, 1 for a lens
uniform int uRects;
uniform vec2 uCanvas;
uniform float uDpr;
float rounded(vec2 px, int i) {
  vec2 mid = 0.5 * (uRect[i].xy + uRect[i].zw), half_ = 0.5 * (uRect[i].zw - uRect[i].xy);
  float rad = min(uEdge[i].y, min(half_.x, half_.y));
  vec2 e = abs(px - mid) - half_ + rad;
  return length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - rad;
}`;

// Column density to tone to colour, shared by the picture and the light on top of it. Both follow the epoch.
// Tone: a log map, with the contrast around the mean raised while the box is still smooth, so the seeds of the
// structure can be seen before they collapse. Colour: ground, petrol, then early on a teal highlight and nothing
// warmer; rust, red, orange, amber and cream move in from the top of the scale as the structure grows. At a = 1
// orange holds over a band of its own. The colours are the page's palette (PALETTE, read from base.css).
const RAMP = `
uniform vec3 uRamp[10];       // ground, deep petrol, petrol, teal, rust, red, orange, amber, cream, white
uniform vec3 uVoid;           // the ground of the picture where the field shows in full: darker than the page's ground
float gField = 0.0;           // set by the shader that draws the picture: how far the field shows at this pixel, 0..1
uniform float uGain, uRange, uScale, uFade;
uniform vec3 uEpoch;          // warmth 0..1, contrast around the mean, tone of the mean
float tone(float column) {
  float I = log2(1.0 + column * uScale * uGain) / uRange;
  return clamp(uEpoch.z + (I - uEpoch.z) * uEpoch.y, 0.0, 1.0) * uFade;
}
uniform float uHard;          // share of each change of colour that happens at once, at an edge (F.outline)
float gStep = 0.0, gEdge = 0.0;   // set by a shader that draws those edges: the tone they follow, and the tone across one edge
vec2 span(int k) {            // the stretch of the tone scale over which colour k + 1 moves in
  float w = uEpoch.x;
  if (k == 0) return vec2(0.14, mix(0.50, 0.27, w));
  if (k == 1) return vec2(mix(0.62, 0.27, w), mix(0.78, 0.39, w));
  if (k == 2) return vec2(mix(0.78, 0.39, w), mix(0.86, 0.47, w));
  if (k == 3) return vec2(mix(0.86, 0.47, w), mix(0.91, 0.57, w));
  if (k == 4) return vec2(mix(0.93, 0.69, w), mix(0.96, 0.83, w));
  if (k == 5) return vec2(mix(0.96, 0.83, w), mix(0.98, 0.92, w));
  return vec2(mix(0.98, 0.92, w), 1.00);
}
uniform float uFine;          // thresholds per change of colour
float band(int k, float t) {
  vec2 s = span(k);
  float soft = smoothstep(s.x, s.y, t);
  if (gEdge <= 0.0 || uHard <= 0.0) return soft;
  float gap = (s.y - s.x) / uFine, q = 0.0;                               // evenly spaced over the span, each one a step
  for (float i = 0.0; i < uFine; i += 1.0) q += clamp(0.5 + (gStep - (s.x + (i + 0.5) * gap)) / gEdge, 0.0, 1.0);
  q /= uFine;
  return mix(soft, q * q * (3.0 - 2.0 * q), uHard);
}
uniform vec3 uWeb;            // around thin matter: steps per colour span, steps in all, share of the colour that changes at a step (F.outline)
float web(float t) {          // the tone around thin matter, in steps: evenly spaced, counted down from the top of the first span
  if (gEdge <= 0.0 || uWeb.z <= 0.0 || uWeb.x <= 0.0) return t;
  vec2 s = span(0);
  float gap = (s.y - s.x) / uWeb.x, q = t;                                 // below the lowest step: no steps, down to the ground
  for (float i = uWeb.y - 1.0; i >= 0.0; i -= 1.0) {
    float at = s.y - (i + 0.5) * gap;
    q = mix(q, at + 0.5 * gap, clamp(0.5 + (gStep - at) / gEdge, 0.0, 1.0));
  }
  return mix(t, q, uWeb.z);
}
vec3 ramp(float t) {
  vec2 lo = span(0);
  float thin = web(t);
  vec3 c = mix(mix(uRamp[0], uVoid, gField), uRamp[1], smoothstep(0.00, 0.14, thin));
  c = mix(c, mix(uRamp[3], uRamp[2], uEpoch.x), smoothstep(lo.x, lo.y, thin));
  c = mix(c, uRamp[4], band(1, t));
  c = mix(c, uRamp[5], band(2, t));
  c = mix(c, uRamp[6], band(3, t));
  c = mix(c, uRamp[7], band(4, t));
  c = mix(c, uRamp[8], band(5, t));
  return mix(c, uRamp[9], band(6, t));
}`;
// The custom properties of the page that hold those colours, as --c-<name>, in the order of uRamp. uVoid is --c-void.
const PALETTE = ['ground', 'deep', 'petrol', 'teal', 'rust', 'red', 'orange', 'amber', 'cream', 'white'];

// Light on top of the picture. BRIGHT is what the field emits, at a quarter of the resolution. DOWN halves it
// again and again; UP walks back from the coarsest level, at each one adding that level's own light to the
// widened light of the coarser ones. CORES keeps what is bright enough to flare, coarse along x and fine along
// y, and STREAK smears it along x only: a line as thin as the core is bright.
const BRIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D uDen, uSlices, uSlicesFar, uTones;
uniform vec2 uOver, uSize, uTap;
uniform vec2 uDense;          // F.volume.dense: its share (0: off), and how far above its matter's density tone a column may emit
uniform vec4 uCut;            // tone where emission starts, where it is full, tone that emits its colour, stops per unit of tone
uniform float uSliced;        // depth slices (F.volume) in uSlices and uSlicesFar. 0: none, 1: from the average, 2: the deposit itself
out vec4 o;                   // the light; a: its red times the number of the slice it comes from (0: the nearest)
${RAMP}
${SLICED}
void main() {
  vec2 tc = 0.5 + (gl_FragCoord.xy / uSize - 0.5) * uOver;
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    vec2 off = vec2(float(k & 1) * 2.0 - 1.0, float(k >> 1) * 2.0 - 1.0) * uTap;
    float I = tone(texture(uDen, tc + off).r), z = 0.0;
    if (uSliced > 0.0) {
      float part[8], all = 0.0;
      unpack(texture(uSlices, tc + off), texture(uSlicesFar, tc + off), uSliced > 1.5, part);
      for (int i = 0; i < 8; i++) { all += part[i]; z += float(i) * part[i]; }
      z /= max(all, 1e-20);
      if (uDense.x > 0.0) {                                                // thin matter piled up along the line of sight gives off no light
        vec4 q = tones(texture(uTones, tc + off), part, uSliced > 1.5);
        float mean = (q.x * (part[0] + part[1]) + q.y * (part[2] + part[3]) + q.z * (part[4] + part[5]) + q.w * (part[6] + part[7])) / max(all, 1e-20);
        I = mix(I, min(I, mean + uDense.y), uDense.x * uEpoch.x);
      }
    }
    vec3 e = ramp(I) * smoothstep(uCut.x, uCut.y, I) * exp2((I - uCut.z) * uCut.w);
    sum += vec4(e, e.r * z);
  }
  o = sum * 0.25;
}`;
const DOWN_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSize, uStep;    // one texel of the source
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;                                     // four taps, each the mean of 2 x 2 texels
  o = 0.25 * (texture(uSrc, uv - uStep) + texture(uSrc, uv + uStep * vec2(1.0, -1.0))
            + texture(uSrc, uv + uStep * vec2(-1.0, 1.0)) + texture(uSrc, uv + uStep));
}`;
const UP_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc, uOwn;
uniform vec2 uSize, uStep;    // half a texel of the coarser level
uniform vec4 uTint;           // weight and colour of this level's own light, 1 if there is a coarser level
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec4 wide = 0.25 * (texture(uSrc, uv - uStep) + texture(uSrc, uv + uStep * vec2(1.0, -1.0))
                    + texture(uSrc, uv + uStep * vec2(-1.0, 1.0)) + texture(uSrc, uv + uStep));
  vec4 own = texture(uOwn, uv);
  o = vec4(wide.rgb * uTint.w + own.rgb * uTint.rgb, wide.a * uTint.w + own.a * uTint.r);   // a goes with the red (BRIGHT)
}`;
const CORES_FS = `#version 300 es
precision highp float;
uniform sampler2D uDen;
uniform vec2 uOver, uSize, uTap;
uniform vec2 uCut;
out vec4 o;
${RAMP}
void main() {
  vec2 tc = 0.5 + (gl_FragCoord.xy / uSize - 0.5) * uOver;
  float sum = 0.0;
  for (int k = 0; k < 4; k++) {
    float c = smoothstep(uCut.x, uCut.y, tone(texture(uDen, tc + vec2((float(k) * 2.0 - 3.0) * uTap.x, 0.0)).r));
    sum += c * c;                                                        // squared: the line stays thin on wide cores
  }
  o = vec4(sum * 0.25);
}`;
const STREAK_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSize;
uniform vec2 uStreak;         // e-folding length in px of this target, gain
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float s = texture(uSrc, uv).r;
  for (int k = 1; k <= 30; k++) {                                        // each tap reads two texels: no gaps
    float r = 2.0 * float(k) - 0.5;
    s += exp(-r / uStreak.x) * (texture(uSrc, uv + vec2(r / uSize.x, 0.0)).r + texture(uSrc, uv - vec2(r / uSize.x, 0.0)).r);
  }
  s *= uStreak.y;
  o = vec4(mix(vec3(0.075, 0.631, 0.596), vec3(0.93, 0.97, 0.95), clamp(s - 0.35, 0.0, 1.0)) * s, 1.0);   // teal, white where strong
}`;

// Pass 2. Density to colour. Full strength inside the [data-field] elements, dimmed elsewhere.
// data-field="soft,radius" sets the width of the falloff around the element and its corner radius, in CSS px.
// data-field="0,radius,1" makes the element a lens: the same view, in register with its surroundings, showing
// ordinary matter in black and white. This pass draws its gas; pass 3 adds the galaxies.
// The tone of the field with its grain taken out, kept as a picture of its own so that pass 2 can read the
// tone around a pixel, and from that how far the pixel is from a contour. See F.outline.
const CALM_FS = `#version 300 es
precision highp float;
uniform sampler2D uDen;
uniform vec2 uSize;
uniform vec2 uOutline;        // radius in target px (0: the tone as it is), how strictly the quietest quarter wins
out vec4 o;
${RAMP}
void main() {
  vec2 tc = gl_FragCoord.xy / uSize, r = uOutline.x / uSize;
  float I = tone(texture(uDen, tc).r), sum = 0.0, total = 0.0;
  if (uOutline.x <= 0.0) { o = vec4(I); return; }
  for (int k = 0; k < 4; k++) {
    vec2 s = vec2(k % 2 == 0 ? r.x : -r.x, k < 2 ? r.y : -r.y);
    float a = tone(texture(uDen, tc + s * vec2(0.3, 0.3)).r), b = tone(texture(uDen, tc + s * vec2(0.95, 0.3)).r);
    float c = tone(texture(uDen, tc + s * vec2(0.3, 0.95)).r), d = tone(texture(uDen, tc + s * vec2(0.95, 0.95)).r);
    float m = 0.2 * (a + b + c + d + I), v = max(0.0, 0.2 * (a * a + b * b + c * c + d * d + I * I) - m * m);
    float w = pow(1e-5 + v, -uOutline.y);
    sum += m * w; total += w;
  }
  o = vec4(sum / total);
}`;

const SHOW_FS = `#version 300 es
precision highp float;
uniform sampler2D uDen, uGas, uGlow, uFlare, uCalm;
uniform vec2 uOver, uOverGas;
uniform vec2 uLight;          // gains of the glow and the flare
uniform vec2 uLit;            // light of the cores on the matter of a depth slice: gain, reach in depth (slices)
uniform float uCalmOn;        // 1: the tone is read from uCalm
uniform vec2 uEven;           // octaves of averaging of the tone that the edges follow, around the thinnest matter and in the cores
uniform vec2 uSteps;          // an edge between two colours: its width in target px, and the least tone it is spread over
${LENS}
uniform float uDim;
uniform vec3 uGasTone;        // 1 / mean, gain, range
uniform vec4 uCue;            // depth cues (F.depth): shift, pale, the mean depths taken as near and as far
uniform vec4 uCuePick;        // the channel of uDen that holds the column times its depth
uniform vec3 uWarm, uCool;
uniform sampler2D uSlices, uSlicesFar;   // the depth slices of the column (F.volume): from the average, or the deposit itself
uniform sampler2D uTones;     // the density tone of the matter in each pair of slices (F.volume.dense), from the same
uniform vec4 uDense;          // its share (0: off), how far above and below that tone the column may take a slice's colour, the power of the dimming
uniform vec2 uLift;           // the tone up to which the density tone alone warms a slice, the tone up to which the column alone decides
uniform vec4 uVolume;         // exposure of one slice (0: one column, no slices), absorption, 1 if the slices are read from the deposit, texels the parts are averaged over in thin matter
uniform vec3 uFar;            // colour factors of the farthest slice
out vec4 o;
${RAMP}
${SLICED}
// The picture from depth slices, far to near: each takes away part of the light behind it and adds its own.
// I: the tone of the whole column, from uCalm (its grain taken out) where that is on. The column's parts in the
// slices are ratios of sums over a few texels, wider where the matter is thin: thin matter is haze, not grain.
float untone(float t) {       // the column that has this tone
  float I = uEpoch.z + (t / max(uFade, 1e-4) - uEpoch.z) / uEpoch.y;
  return (exp2(max(I, 0.0) * uRange) - 1.0) / (uScale * uGain);
}
// t: the tone of each slice's column, u: the tone it takes its colour from.
void matter(vec2 tc, float m, float I, out float t[8], out float u[8]) {
  vec2 e = mix(uVolume.w, 1.0, smoothstep(0.12, 0.5, I)) / vec2(textureSize(uSlices, 0));
  vec4 near = vec4(0.0), far = vec4(0.0), warm = vec4(0.0);
  float all = 0.0, sum = 0.0, part[8];
  for (int k = 0; k < 5; k++) {
    vec2 at = tc + (k == 0 ? vec2(0.0) : vec2(k < 3 ? e.x : -e.x, k % 2 == 1 ? e.y : -e.y));
    near += texture(uSlices, at);
    far += texture(uSlicesFar, at);
    if (uDense.x > 0.0) warm += texture(uTones, at);
    all += texture(uDen, at).r;
  }
  unpack(near, far, uVolume.z > 0.5, part);
  vec4 dens = tones(uVolume.z > 0.5 ? warm : 0.2 * warm, part, uVolume.z > 0.5);
  for (int i = 0; i < 8; i++) sum += part[i];
  float column = (uCalmOn > 0.0 ? untone(I) : 0.2 * all) / max(sum, 1e-20);
  for (int i = 0; i < 8; i++) {
    t[i] = u[i] = tone(column * part[i] * uVolume.x) * m;
    if (uDense.x > 0.0) {                                                // the colour stays near the tone of the matter's own density
      float q = dens[i / 2] * m;
      u[i] = mix(t[i], clamp(t[i], min(q - uDense.z, max(t[i], uLift.x)), max(q + uDense.y, uLift.y)), uDense.x * uEpoch.x);
    }
  }
}
// glow: the light of the cores here, and in a its red times the number of the slice it comes from. The matter of
// a slice near that depth scatters it: the structure around a core is lit by it, not only overlaid with a halo.
vec3 volume(vec2 tc, float m, float I, vec4 glow) {
  float ts[8], us[8];
  matter(tc, m, I, ts, us);
  vec3 ground = ramp(0.0), c = ground;
  float from = glow.a / max(glow.r, 1e-6);
  for (int i = 7; i >= 0; i--) {
    float t = ts[i], u = us[i];
    vec3 light = max(ramp(t) - ground, 0.0);
    if (uDense.x > 0.0) {
      vec3 own = max(ramp(u) - ground, 0.0);
      const vec3 Y = vec3(0.2126, 0.7152, 0.0722);                       // warmer for its density, but no brighter than its column makes it
      if (u > t) own *= pow(clamp(dot(light, Y) / max(dot(own, Y), 1e-4), 1e-6, 1.0), uDense.w);
      light = own;
    }
    light *= mix(vec3(1.0), uFar, float(i) / 7.0);
    if (uLit.x > 0.0) {
      float d = (float(i) - from) / uLit.y;
      light += (1.0 - exp(-glow.rgb * uRamp[7] * (uLit.x * exp(-d * d)))) * smoothstep(0.0, 0.3, t);
    }
    c = ground + (c - ground) * (1.0 - uVolume.y * smoothstep(0.08, 0.6, t));
    c += light * (1.0 - c);                                              // light fills what is dark, never clips what is bright
  }
  return c;
}
// The field on a light page (F.paper).
uniform int uPaper;           // 0: a dark page. 1: ink, 2: dye, 3: relief
uniform vec3 uInks[4];        // the sheet, the ink, the pigment, the pigment where it is densest
uniform vec3 uSoak;           // the bleed: its strength, the stops of light where it starts and where it is full
uniform vec4 uCast;           // the shadow: its offset in tc, octaves of blur near and far
uniform vec2 uVeil;           // strength of the shadow, share of the sheet that each slice lays over what is behind it
float even(vec2 at, float lod) { return uCalmOn > 0.0 ? textureLod(uCalm, at, lod).r : tone(texture(uDen, at).r); }
float speck(vec2 p) {         // smooth noise, for the fibres of the sheet
  vec2 i = floor(p), f = p - i; f *= f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
vec3 paper(vec2 tc, vec2 px, float m, float I, vec4 glow) {
  vec3 sheet = uInks[0], c = sheet;
  float ts[8], us[8];
  if (uVolume.x > 0.0) matter(tc, m, I, ts, us);
  else for (int i = 0; i < 8; i++) ts[i] = us[i] = i == 3 ? I * m : 0.0;
  if (uVeil.x > 0.0) {
    float near = even(tc - uCast.xy, uCast.z), far = even(tc - 2.4 * uCast.xy, uCast.w);
    c *= 1.0 - uVeil.x * m * vec3(1.0, 0.98, 0.94) * (0.22 * smoothstep(0.10, 0.50, near) + 0.26 * smoothstep(0.08, 0.42, far));
  }
  if (uSoak.x > 0.0) {
    float fibre = speck(px / vec2(5.0, 2.2)) + 0.6 * speck(px / 1.3) - 0.8;
    float wet = smoothstep(uSoak.y, uSoak.z, log2(glow.r + 1e-5) + 0.7 * fibre);
    c *= mix(vec3(1.0), uInks[2] / sheet, uSoak.x * m * wet * 0.6);
  }
  vec2 a = span(1), b = span(3);
  if (uPaper == 2) {
    vec3 K = -log(uInks[2] / sheet);                                     // one unit of the dye has the colour of the pigment on this sheet
    for (int i = 7; i >= 0; i--) {
      c = mix(c, sheet, uVeil.y);
      float t = mix(ts[i], min(ts[i], us[i]), 0.6);
      c *= exp(-K * 0.42 * (exp2(3.4 * t) - 1.0) * smoothstep(0.0, 0.10, t));
    }
    return c;
  }
  float lit = 1.0;
  if (uPaper == 3) {                                                     // the slope of the tone as the slope of a surface
    vec2 e = 1.5 / vec2(textureSize(uCalm, 0));
    vec2 g = vec2(even(tc + vec2(e.x, 0.0), 0.6) - even(tc - vec2(e.x, 0.0), 0.6), even(tc + vec2(0.0, e.y), 0.6) - even(tc - vec2(0.0, e.y), 0.6));
    vec2 w = vec2(even(tc + vec2(3.0 * e.x, 0.0), 2.2) - even(tc - vec2(3.0 * e.x, 0.0), 2.2), even(tc + vec2(0.0, 3.0 * e.y), 2.2) - even(tc - vec2(0.0, 3.0 * e.y), 2.2));
    vec3 n = normalize(vec3(-(5.0 * g + 4.0 * w), 1.0));
    lit = clamp(0.30 + 0.86 * dot(n, normalize(vec3(-0.55, 0.62, 0.72))), 0.0, 1.15);
  }
  for (int i = 7; i >= 0; i--) {
    c = mix(c, sheet, uVeil.y);
    float t = ts[i], hot = smoothstep(a.x + 0.35 * (a.y - a.x), mix(b.x, b.y, 0.35), us[i]) * smoothstep(0.10, 0.30, t);
    vec3 pigment = mix(uInks[2], uInks[3], smoothstep(0.62, 1.0, t));
    if (uPaper == 1) {
      float body = smoothstep(0.03, 0.46, t);
      c = mix(c, uInks[1], 0.92 * body * (1.0 - hot));
      c = mix(c, pigment, hot * smoothstep(0.10, 0.42, t));
    } else {
      vec3 body = mix(vec3(1.0), pigment, hot) * mix(vec3(0.34, 0.35, 0.39), vec3(1.0), min(lit, 1.0)) + 0.35 * max(lit - 1.0, 0.0);
      c = mix(c, body, smoothstep(0.05, 0.22, t));
    }
  }
  return c;
}
// -1: the matter in this pixel is near, 1: far. The ratio of two sums over a few texels, so that the grain of
// the column does not show in it; where there is little matter the answer is 0.
float depth(vec2 tc) {
  vec2 e = 1.7 / vec2(textureSize(uDen, 0));
  vec4 sum = texture(uDen, tc) + texture(uDen, tc + e) + texture(uDen, tc - e) + texture(uDen, tc + vec2(e.x, -e.y)) + texture(uDen, tc + vec2(-e.x, e.y));
  float thin = 0.2 / uScale, mid = 0.5 * (uCue.z + uCue.w);
  return clamp(((dot(sum, uCuePick) + thin * mid) / (sum.r + thin) - mid) / (0.5 * (uCue.w - uCue.z)), -1.0, 1.0);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uDpr;
  float m = uDim, lens = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uRects) break;
    float dist = rounded(px, i);
    if (uEdge[i].z > 0.0) lens = max(lens, clamp(0.5 - dist * uDpr, 0.0, 1.0));
    else m = max(m, mix(1.0, uDim, smoothstep(0.0, max(uEdge[i].x, 1.0), dist)));
  }
  vec2 uv = gl_FragCoord.xy / uCanvas;
  vec2 tc = 0.5 + (uv - 0.5) * uOver;
  float I = uCalmOn > 0.0 ? texture(uCalm, tc).r : tone(texture(uDen, tc).r);
  float t = I * m;
  if (uCalmOn > 0.0 && (uHard > 0.0 || uWeb.z > 0.0)) {
    // The tone that the edges follow. The thinner the matter, the more noise is left in its tone: there it is
    // the tone averaged over a wider patch (a coarser level of uCalm), in the cores nearly the tone as it is.
    vec2 lo = span(0), hi = span(2);
    float lod = mix(uEven.x, uEven.y, smoothstep(0.5 * (lo.x + lo.y), 0.5 * (hi.x + hi.y), t)), far = 0.75 * exp2(lod);
    vec2 e = far / vec2(textureSize(uCalm, 0));
    float l = textureLod(uCalm, tc - vec2(e.x, 0.0), lod).r, r = textureLod(uCalm, tc + vec2(e.x, 0.0), lod).r;
    float d = textureLod(uCalm, tc - vec2(0.0, e.y), lod).r, u = textureLod(uCalm, tc + vec2(0.0, e.y), lod).r;
    gStep = m * (0.5 * textureLod(uCalm, tc, lod).r + 0.125 * (l + r + d + u));
    gEdge = max(m * length(vec2(r - l, u - d)) / (2.0 * far) * uSteps.x, uSteps.y);     // the tone across uSteps.x target px
  }
  gField = m;
  vec4 glow = texture(uGlow, uv) * (uLight.x * m);
  if (uPaper > 0) {
    o = vec4(paper(tc, px, m, I, texture(uGlow, uv) * uLight.x) + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 1.0);
    return;
  }
  vec3 c = uVolume.x > 0.0 ? volume(tc, m, I, glow) : ramp(t);
  if (uCue.x + uCue.y > 0.0) {
    float s = depth(tc), on = smoothstep(0.0, 0.14, t);                    // the ground keeps its colour
    c *= mix(vec3(1.0), s < 0.0 ? uWarm : uCool, abs(s) * uCue.x * on);
    c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.0 - uCue.y * on * (s > 0.0 ? s : 0.25 * s));
  }
  vec3 l = glow.rgb + texture(uFlare, uv).rgb * (uLight.y * m);
  c += (1.0 - exp(-l)) * (1.0 - c);                                      // light fills what is dark, never clips what is bright
  if (lens > 0.0) {
    float tg = clamp(log2(1.0 + texture(uGas, 0.5 + (uv - 0.5) * uOverGas).r * uGasTone.x * uGasTone.y) / uGasTone.z, 0.0, 1.0) * uFade;
    c = mix(c, mix(vec3(0.062, 0.062, 0.058), vec3(0.62), tg), lens);
  }
  // Half a step of ordered noise: wide, faint gradients on a dark ground band in 8 bits without it.
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

// Pass 3. Galaxies, drawn as points over the lens elements only. One record per galaxy: its lattice site, the
// displacement at every saved scale factor and its luminosity (matter.py).
const GALAXY_VS = `#version 300 es
precision highp float;
precision highp int;
${PLACE}
layout(location = 0) in vec3 aD0;
layout(location = 1) in vec3 aD1;
layout(location = 2) in float aLum;   // log2 L/L*, mapped to 0..1
layout(location = 3) in uint aSite;
uniform vec4 uLum;            // log2 L/L* at 0 and at 1, brightness ~ L^z, brightness scale
uniform vec4 uSize;           // device px: smallest, largest, size of an L* galaxy at the reference depth, that depth
out float vB;
void main() {
  vec3 v;
  vec3 q = lattice(int(aSite));
  float fade = place(q + uW.x * aD0 + uW.y * aD1 + flow(q), v);
  if (fade <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vB = 0.0; return; }
  gl_Position = vec4(uProj * (v.xy / v.z + uLens), 0.0, 1.0);
  float L = exp2(mix(uLum.x, uLum.y, aLum));
  float want = uSize.z * sqrt(L) * uSize.w / v.z, size = clamp(want, uSize.x, uSize.y);
  gl_PointSize = size + 1.0;                                             // one px for the soft edge
  vB = uLum.w * pow(L, uLum.z) * fade * min(1.0, want * want / (size * size)) * 4.0;   // too small to draw: dimmer instead
}`;
const GALAXY_FS = `#version 300 es
precision highp float;
${LENS}
in float vB;
out vec4 o;
void main() {
  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uDpr;
  float lens = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uRects) break;
    if (uEdge[i].z > 0.0) lens = max(lens, clamp(0.5 - rounded(px, i) * uDpr, 0.0, 1.0));
  }
  vec2 c = (gl_PointCoord - 0.5) * 2.0;
  float k = max(0.0, 1.0 - dot(c, c));
  o = vec4(vec3(0.949) * min(1.0, vB * k * k) * lens, 0.0);
}`;

// Pass 2b. The particles of the dense cores as sharp points over the picture: small discs with an edge of one
// pixel, in the same view as the picture under them and dimmed with it outside the [data-field] elements. Only
// particles above a local density are drawn, so the voids and the filaments stay smooth. Each point adds light
// the way the glow does: what is dark fills up, what is bright does not clip (the blend is a screen).
const DOTS_VS = `#version 300 es
precision highp float;
precision highp int;
${PLACE}
${PARTICLE}
uniform vec4 uDot;            // device px: a point at the reference depth, smallest, largest; that depth
uniform vec3 uShine;          // log2 density where the points start, where they are full; light of one point
out float vB;
out float vSize;
out float vCore;              // 0 where the points start, 1 in the densest matter
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vB = 0.0; vSize = 1.0; vCore = 0.0;
  float lg = (uRho.x + aRho * uRho.y) * uRho.z;                          // as in the deposit: the contrast grows with the box
  if (lg <= uShine.x) return;
  vec3 v;
  float fade = place(particle(lattice(int(site(uint(gl_VertexID))))), v);
  if (fade <= 0.0) return;
  gl_Position = vec4(uProj * (v.xy / v.z + uLens), 0.0, 1.0);
  float want = uDot.x * uDot.w / v.z, size = clamp(want, uDot.y, uDot.z);
  vSize = size + 1.0;                                                    // one px for the edge
  gl_PointSize = vSize;
  vCore = smoothstep(uShine.x, uShine.y, lg);
  vB = uShine.z * vCore * fade * min(1.0, want * want / (size * size));  // too small to draw: dimmer instead
}`;
const DOTS_FS = `#version 300 es
precision highp float;
${LENS}
uniform vec3 uRamp[10];
uniform float uDim;
in float vB;
in float vSize;
in float vCore;
out vec4 o;
void main() {
  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uDpr;
  float m = uDim, lens = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uRects) break;
    float dist = rounded(px, i);
    if (uEdge[i].z > 0.0) lens = max(lens, clamp(0.5 - dist * uDpr, 0.0, 1.0));
    else m = max(m, mix(1.0, uDim, smoothstep(0.0, max(uEdge[i].x, 1.0), dist)));
  }
  float disc = clamp((1.0 - length(gl_PointCoord - 0.5) * 2.0) * 0.5 * vSize, 0.0, 1.0);
  vec3 c = mix(uRamp[8], uRamp[9], vCore);                               // cream, white in the densest matter
  o = vec4(c * min(1.0, vB) * disc * m * (1.0 - lens), 0.0);
}`;

// Pull. The pointer puts a point mass in front of the camera. Its pull is integrated on a coarse grid over the
// box: v += g dt, u += v dt, with a drag on v, where g is taken at the displaced position x + u so matter falls
// into the mass instead of through it. u is added to every particle in pass 1 and is never relaxed back.
const PULL_FS = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D uU, uV;
uniform vec3 uGrid, uBox, uMass;
uniform float uLayer;
uniform vec4 uK;              // G M, softening^2, time step, 1 / the time in which slow matter loses its speed
uniform float uReach;         // the pull is cut off smoothly beyond this distance
uniform float uCoast;         // 1 / F.pull.coast
uniform vec3 uSpin;           // the axis the mass turns the matter about, times the share of its pull that goes sideways
layout(location = 0) out vec4 oU;
layout(location = 1) out vec4 oV;
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uLayer + 0.5) / uGrid;
  vec3 u = texture(uU, p).xyz, v = texture(uV, p).xyz;
  vec3 d = uMass - (p * uBox + u);
  d -= uBox * floor(d / uBox + 0.5);                                    // nearest periodic image of the mass
  float r2 = dot(d, d);
  vec3 a = uK.x * d / pow(r2 + uK.y, 1.5) * exp(-r2 / (uReach * uReach));
  v += (a + cross(uSpin, a)) * uK.z;
  v /= 1.0 + uK.z * (uK.w + length(v) * uCoast);                        // braking: stronger the faster the matter moves
  oU = vec4(u + v * uK.z, 0.0);
  oV = vec4(v, 0.0);
}`;

// The depth slices of F.volume. The shaders that write and read them (DEPOSIT_FS, THICK_FS, SLICED) are written
// for this number: two textures of four channels.
const SLICES = 8;
// The waves of F.drift: turning rate (rad/s) and phase at the start, in the order of WAVES.
const DRIFT = [[0.071, 0.4], [0.053, 2.1], [0.089, 4.4], [0.047, 5.6], [0.061, 1.3], [0.079, 3.2]];
const lerpTable = (t, x) => { const f = Math.min(t.length - 1.001, Math.max(0, x * (t.length - 1))), i = Math.floor(f); return t[i] + (t[i + 1] - t[i]) * (f - i); };
const smooth = (t) => t * t * (3 - 2 * t);

// Depth cues to compare: ?depth=tint. Without the flag none is on.
const DEPTH = {
  off: { shift: 0, pale: 0, fog: 0.5 },
  tint: { shift: 1, pale: 0, fog: 0.5 },         // near matter warmer, far matter cooler
  haze: { shift: 0.4, pale: 0.7, fog: 0.5 },     // far matter paler
  fog: { shift: 0, pale: 0, fog: 0.3 },          // far matter fainter
  all: { shift: 1, pale: 0.5, fog: 0.36 },
};
function depthCue(name) {
  const { shift, pale, fog } = DEPTH[name] ?? DEPTH.off;
  Object.assign(F.depth, { shift, pale }); F.fog = fog;
}

export async function startField(canvas, S, { data, limit = Infinity, still = false } = {}) {
  window.__F = F;
  const { gl, caps } = initGL(canvas);
  const flags = new URLSearchParams(location.search);    // ?sheet=0, ?dof=0.6, ?glow=0: switch the experiments
  if (flags.has('sheet')) F.sheet.on = flags.get('sheet') !== '0';
  if (flags.has('dof')) F.dof.aperture = Number(flags.get('dof')) || 0;
  if (flags.get('glow') === '0') F.glow.gain = 0;
  if (flags.has('depth')) depthCue(flags.get('depth'));
  if (flags.get('dots') === '0') F.dots.share = 0;       // ?dots=0: without the points in the cores
  if (flags.get('look') === 'levels') F.volume.on = 0;   // ?look=levels: one column, colours in steps
  if (flags.get('dense') === '0') F.volume.dense.share = 0;   // ?dense=0: colour by the column alone
  if (flags.get('dense') === 'soft') Object.assign(F.volume.dense, { up: 0.15, down: 0.2 });
  if (flags.get('dense') === 'strict') Object.assign(F.volume.dense, { up: 0, down: 0, lift: 1, cool: 0 });
  if (flags.get('lit') === '0') F.volume.lit[0] = 0;     // ?lit=0: the cores do not light the matter around them
  if (flags.get('pull') === 'before') Object.assign(F.pull, { rise: 0, fall: 0, drag: 0.55, coast: Infinity, spin: 0, heat: 0 });
  if (flags.get('spin') === '0') F.pull.spin = 0;
  if (flags.get('heat') === '0') F.pull.heat = 0;
  if (flags.get('drift') === '0') F.drift.size = 0;      // ?drift=0: the box holds still
  const deposit = program(gl, DEPOSIT_VS, DEPOSIT_FS, { label: 'deposit' });
  const sheetProg = program(gl, SHEET_VS, DEPOSIT_FS, { label: 'sheet' });
  const averageProg = program(gl, FULLSCREEN_VS, AVERAGE_FS, { label: 'average' });
  const thickProg = program(gl, FULLSCREEN_VS, THICK_FS, { label: 'thick' });
  const show = program(gl, FULLSCREEN_VS, SHOW_FS, { label: 'show' });
  const calmProg = program(gl, FULLSCREEN_VS, CALM_FS, { label: 'calm' });
  const brightProg = program(gl, FULLSCREEN_VS, BRIGHT_FS, { label: 'bright' });
  const downProg = program(gl, FULLSCREEN_VS, DOWN_FS, { label: 'down' });
  const upProg = program(gl, FULLSCREEN_VS, UP_FS, { label: 'up' });
  const coresProg = program(gl, FULLSCREEN_VS, CORES_FS, { label: 'cores' });
  const streakProg = program(gl, FULLSCREEN_VS, STREAK_FS, { label: 'streak' });
  const gasProg = program(gl, GAS_VS, DEPOSIT_FS, { label: 'gas' });
  const galProg = program(gl, GALAXY_VS, GALAXY_FS, { label: 'galaxies' });
  const dotsProg = program(gl, DOTS_VS, DOTS_FS, { label: 'dots' });
  // The density scale takes its colours from the page's palette, so the field and the page cannot drift apart.
  let paper = 0;                                         // the material on a light page (F.paper): 1 ink, 2 dye, 3 relief. 0: a dark page
  const palette = () => {                                // window.__palette() reads the colours again, after a change
    const styles = getComputedStyle(document.documentElement), value = (name) => styles.getPropertyValue(name).trim();
    const colour = (name) => {
      const hex = (value(`--f-${name}`) || value(`--c-${name}`)).match(/^#([0-9a-f]{6})$/i)?.[1];
      if (!hex) (window.__glErrors ||= []).push(`[field] the palette has no colour --c-${name}`);
      return [0, 2, 4].map((i) => parseInt((hex ?? '000000').slice(i, i + 2), 16) / 255);
    };
    paper = ['ink', 'dye', 'relief'].indexOf(value('--f-paper')) + 1;
    const ramp = PALETTE.flatMap(colour);
    // On paper the light of the cores is only a measure of how much pigment there is, and the points take light away
    const kept = (name) => colour(name).map((v) => 1 - v);
    gl.useProgram(show.prog); gl.uniform3fv(show.u['uRamp[0]'], ramp); gl.uniform3fv(show.u.uVoid, colour('void'));
    gl.uniform1i(show.u.uPaper, paper);
    if (paper) gl.uniform3fv(show.u['uInks[0]'], ['sheet', 'ink', 'pigment', 'dense'].flatMap(colour));
    gl.useProgram(brightProg.prog); gl.uniform3fv(brightProg.u['uRamp[0]'], paper ? ramp.map(() => 1) : ramp);
    gl.useProgram(dotsProg.prog); gl.uniform3fv(dotsProg.u['uRamp[0]'], paper ? [...ramp.slice(0, 24), ...kept('dense'), ...kept('grain')] : ramp);
  };
  palette();
  window.__palette = palette;

  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`data: ${url} ${r.status}`); return r; };
  const meta = await (await get(data + '.json')).json();
  const [nx, ny, nz] = meta.shape, N = nx * ny * nz, K = meta.keyframes, stride = meta.stride ?? K * 3, den8 = meta.density;
  const cell = meta.spacing_mpc_h, spacing = Math.cbrt(cell[0] * cell[1] * cell[2]);
  const box = [nx * cell[0], ny * cell[1], nz * cell[2]];
  const histSum = den8 ? den8.hist.reduce((x, y) => x + y, 0) : 1;
  const want = Math.min(meta.count ?? N, limit);          // the file may hold a prefix of the shuffled lattice

  // Adaptive particle count. tick: the display's frame interval, measured before anything is drawn.
  const q = { ms: 0, level: 1, wait: 3, next: 0, quiet: 0, tick: 1000 / 60, enough: false, win: [] };
  q.tick = await new Promise((resolve) => {
    const t = []; let last = 0;
    const done = () => { t.sort((a, b) => a - b); resolve(t.length > 4 ? Math.min(34, Math.max(4, t[t.length >> 1])) : 1000 / 60); };
    const probe = (now) => { if (last) t.push(now - last); last = now; t.length < 30 ? requestAnimationFrame(probe) : done(); };
    requestAnimationFrame(probe);
    setTimeout(done, 900);                                // a background tab gets no frames
  });

  // Particles arrive in shuffled order, so any prefix of the file is a uniform sample of the box.
  // The buffer fills while the download runs and the drawn count follows it.
  const buf = gl.createBuffer(), vao = gl.createVertexArray();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, want * stride, gl.STATIC_DRAW);
  let loaded = 0, bracket = -1;
  function point(i) {                                    // attributes 0 and 1 read keyframes i and i + 1
    if (i === bracket) return;
    bracket = i;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    [i, Math.min(i + 1, K - 1)].forEach((k, loc) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.BYTE, true, stride, k * 3);
    });
    if (den8) { gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, true, stride, den8.offset); }
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.BYTE, true, stride, (K - 1) * 3);
    gl.bindVertexArray(null);
  }

  // Ordinary matter: the gas displacement field as a 3D texture and the galaxy catalogue as a second vertex
  // buffer. Both are small, optional, and arrive after the first particles.
  const matter = { push: null, gal: null, vao: null, count: 0, bracket: -1 };
  if (meta.gas) get(data + '.gas.bin').then((r) => r.arrayBuffer()).then((b) => {
    const t = gl.createTexture(), [gx, gy, gz] = meta.gas.shape;
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8_SNORM, gx, gy, gz, 0, gl.RGB, gl.BYTE, new Int8Array(b, 0, gx * gy * gz * 3));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
    gl.bindTexture(gl.TEXTURE_3D, null);
    matter.push = t;
  }).catch((e) => console.warn(e));
  if (meta.galaxies) get(data + '.gal.bin').then((r) => r.arrayBuffer()).then((b) => {
    matter.gal = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, matter.gal);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(b), gl.STATIC_DRAW);
    matter.vao = gl.createVertexArray();
    matter.count = Math.min(meta.galaxies.count, Math.floor(b.byteLength / meta.galaxies.stride));
  }).catch((e) => console.warn(e));
  function pointGalaxies(i) {                            // as point(), for the galaxy records
    const G = meta.galaxies;
    matter.bracket = i;
    gl.bindVertexArray(matter.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, matter.gal);
    [i, Math.min(i + 1, K - 1)].forEach((k, loc) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.BYTE, true, G.stride, 4 + k * 3);
    });
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, true, G.stride, G.luminosity.offset);
    gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_INT, G.stride, 0);
    gl.bindVertexArray(null);
  }
  // The sheet needs the whole lattice, a half-float target to average in, and a shuffle that covers it exactly.
  const pm0 = meta.perm, sheet = { psi: null, rho: null, low: null, have: 0, full: 1, frame: 0, prev: null, cur: 0, back: null };
  const sheetable = !still && caps.f16 && den8 && want === N && (!pm0 || 2 ** pm0.bits === N) && gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) >= Math.max(nx, ny, nz);
  function buildSheet(bytes) {                           // file order -> lattice order, as 3D textures (z fastest)
    const psi = Array.from({ length: K }, () => new Int8Array(N * 3)), rho = new Uint8Array(N), view = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length);
    const m = N - 1, b = pm0 ? pm0.bits : 0, s1 = (b >> 1) + 1, s2 = (b >> 1) - 1;
    for (let i = 0; i < N; i++) {
      let h = i;
      if (pm0) { h = Math.imul(i, pm0.mul[0]) & m; h ^= h >>> s1; h = Math.imul(h, pm0.mul[1]) & m; h ^= h >>> s2; h = Math.imul(h, pm0.mul[2]) & m; }
      const o = i * stride, t = h * 3;
      for (let k = 0; k < K; k++) { const d = psi[k], c = o + k * 3; d[t] = view[c]; d[t + 1] = view[c + 1]; d[t + 2] = view[c + 2]; }
      rho[h] = bytes[o + den8.offset];
    }
    const tex = (internal, format, type, pixels, c = 1) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, internal, nz / c, ny / c, nx / c, 0, format, type, pixels);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
      return t;
    };
    sheet.psi = psi.map((d) => tex(gl.RGB8_SNORM, gl.RGB, gl.BYTE, d));
    sheet.rho = tex(gl.R8, gl.RED, gl.UNSIGNED_BYTE, rho);
    const c = F.sheet.coarse;                            // the first keyframe averaged over c^3 sites
    if (c > 1 && nx % c === 0 && ny % c === 0 && nz % c === 0) {
      const cy = ny / c, cz = nz / c, sum = new Float32Array(N / c ** 3 * 3), first = psi[0];
      for (let ix = 0, h = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) {
        const row = (Math.floor(ix / c) * cy + Math.floor(iy / c)) * cz;
        for (let iz = 0; iz < nz; iz++, h += 3) { const t = (row + Math.floor(iz / c)) * 3; sum[t] += first[h]; sum[t + 1] += first[h + 1]; sum[t + 2] += first[h + 2]; }
      }
      sheet.low = tex(gl.RGB8_SNORM, gl.RGB, gl.BYTE, Int8Array.from(sum, (v) => Math.round(v / c ** 3)), c);
    }
    gl.bindTexture(gl.TEXTURE_3D, null);
    q.quiet = performance.now() + 700;                   // the rebuild is not a rendering cost
  }
  const first = new Promise((resolve, reject) => {
    (async () => {
      const res = await get(data + '.bin'), total = want * stride;
      const keep = sheetable ? new Uint8Array(total) : null;
      const put = (at, part) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, at, part); keep?.set(part, at); };
      if (!res.body?.getReader) {
        put(0, new Uint8Array(await res.arrayBuffer()).subarray(0, total));
        loaded = want; resolve(); if (keep) buildSheet(keep); return;
      }
      const reader = res.body.getReader(), t0 = performance.now();
      for (let got = 0; got < total;) {
        const { done, value } = await reader.read();
        if (done) break;
        // Stop early when this device already draws as many as it can, or when the connection is slow.
        if (q.enough || (performance.now() - t0 > F.patience * 1000 && loaded >= 2 ** 18)) { reader.cancel(); break; }
        const part = got + value.length > total ? value.subarray(0, total - got) : value;
        put(got, part);
        got += part.length; loaded = Math.floor(got / stride);
        if (loaded > 20000) resolve();
        if (got >= total) reader.cancel();
      }
      resolve();
      if (keep && loaded === N) buildSheet(keep);
    })().catch(reject);
  });

  // Keyframe weights for growth factor D: straight lines from the lattice to the first keyframe, then between keyframes.
  function weights(D) {
    const g = meta.growth, s = meta.scale;
    if (K === 1 || D <= g[0]) { point(0); return [Math.min(1, D / g[0]) * s[0], 0]; }
    let i = 0; while (i < K - 2 && D > g[i + 1]) i++;
    const t = Math.min(1, (D - g[i]) / (g[i + 1] - g[i]));
    point(i);
    return [(1 - t) * s[i], t * s[i + 1]];
  }

  // Density target: finer than CSS pixels on dense screens, capped at 4.4 M pixels, plus a margin so that
  // sprites centred just off screen still reach into it.
  let light = null;
  let den, denFar, denWarm, denBoth, acc, slices, slicesFar, warm, both, calm, gas, dense = false, W = 0, H = 0, TW = 0, TH = 0, GW = 0, GH = 0, ts = 1, margin = 0, gmargin = 0, deep = false, thick = false;
  const volumeOn = () => F.volume.on > 0 && caps.f16;
  const depthOn = () => !volumeOn() && (F.depth.shift > 0 || F.depth.pale > 0);
  const denseOn = () => volumeOn() && F.volume.dense.share > 0;
  function rebuild() {
    deep = depthOn();                                                  // the targets then carry the column times its depth
    thick = volumeOn();                                                // ... or the column's part in each depth slice
    dense = denseOn();                                                 // ... and the density tone of the matter in them
    W = Math.max(1, Math.round(canvas.clientWidth)); H = Math.max(1, Math.round(canvas.clientHeight));
    ts = Math.min(canvas.width / W, 2, Math.sqrt(4.4e6 / (W * H)));
    TW = Math.round(W * ts); TH = Math.round(H * ts);
    margin = Math.ceil(F.maxSprite / 2) + 1;
    // One framebuffer that writes several textures at once.
    const joint = (...targets) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      targets.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.tex, 0));
      gl.drawBuffers(targets.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) (window.__glErrors ||= []).push('[field] the framebuffer of the depth slices is incomplete');
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return f;
    };
    const four = () => target(gl, den.w, den.h, { type: 'f16' });
    [den, denFar, denWarm, ...(acc || []), ...(slices || []), ...(slicesFar || []), ...(warm || [])].forEach((t) => t?.dispose());
    [denBoth, ...(both || [])].forEach((f) => f && gl.deleteFramebuffer(f));
    den = thick ? target(gl, TW + 2 * margin, TH + 2 * margin, { type: 'f16' }) : oneChannel(TW + 2 * margin, TH + 2 * margin, deep);
    denFar = thick ? four() : null;                                    // the deposit of the depth slices takes two textures (DEPOSIT_FS)
    denWarm = dense ? four() : null;                                   // ... and a third for the density tone
    denBoth = thick ? joint(...[den, denFar, denWarm].filter(Boolean)) : null;
    const average = () => (deep ? four() : oneChannel(den.w, den.h, true));
    acc = sheetable ? [average(), average()] : null;                   // the average over frames, last and next
    slices = sheetable && thick ? [four(), four()] : null;             // the same for the depth slices: the nearer four
    slicesFar = slices && [four(), four()];                            // ... and the farther four
    warm = slices && dense ? [four(), four()] : null;                  // ... and the density tone
    both = slices && slices.map((t, i) => joint(...[acc[i], t, slicesFar[i], warm?.[i]].filter(Boolean)));   // written together
    q.quiet = performance.now() + 700;                                 // new targets are not a rendering cost: a window being resized must not lower the particle count
    calm?.dispose();
    calm = sheetable ? oneChannel(den.w, den.h) : null;                // the tone without its grain (F.outline)
    if (calm) { gl.bindTexture(gl.TEXTURE_2D, calm.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
    sheet.have = 0; sheet.prev = null;
    GW = Math.max(8, Math.round(TW * F.gas.res)); GH = Math.max(8, Math.round(TH * F.gas.res));
    gmargin = Math.ceil(F.gas.maxSprite / 2) + 1;
    gas?.dispose();
    gas = meta.gas ? oneChannel(GW + 2 * gmargin, GH + 2 * gmargin) : null;
    if (light) for (const t of Object.values(light).flat()) t.dispose();
    const type = caps.f16 ? 'f16' : 'u8', bw = Math.max(8, Math.ceil(TW / 4)), bh = Math.max(8, Math.ceil(TH / 4));
    const levels = [];                                   // a quarter of the resolution, then halved down to a few texels
    for (let w = bw, h = bh; levels.length < 8 && (levels.length < 2 || Math.min(w, h) >= 5); w = Math.ceil(w / 2), h = Math.ceil(h / 2)) levels.push([w, h]);
    const pyramid = () => levels.map(([w, h]) => target(gl, w, h, { type }));
    const line = () => target(gl, Math.max(8, Math.ceil(TW / 8)), Math.max(8, Math.ceil(TH / 2)), { type });
    light = { down: pyramid(), up: pyramid(), cores: line(), flare: line() };
  }
  function oneChannel(w, h, two = false) {               // R16F: a quarter of the blending traffic of RGBA16F. two: RG16F
    if (!caps.f16) return target(gl, w, h, { type: 'u8' });
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, two ? gl.RG16F : gl.R16F, w, h, 0, two ? gl.RG : gl.RED, gl.HALF_FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const t = { tex, fbo, w, h, dispose() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); } };
    if (!ok) { t.dispose(); return target(gl, w, h, { type: 'f16' }); }
    return t;
  }

  // Pull state: displacement and velocity, two copies each, as 3D half-float textures with one framebuffer per slice.
  const pull = (() => {
    if (!caps.f16) return null;
    const g = box.map((b) => Math.max(8, Math.min(128, Math.round(b / F.pull.cell))));
    const make = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, t);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, g[0], g[1], g[2], 0, gl.RGBA, gl.HALF_FLOAT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
      return t;
    };
    const U = [make(), make()], V = [make(), make()];
    let ok = true;
    const fbo = [0, 1].map((i) => Array.from({ length: g[2] }, (_, z) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, U[i], 0, z);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, V[i], 0, z);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      if (z === 0) { ok = ok && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.clearColor(0, 0, 0, 0); }
      gl.clear(gl.COLOR_BUFFER_BIT);
      return f;
    }));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) return null;
    return { g, U, V, fbo, prog: program(gl, FULLSCREEN_VS, PULL_FS, { label: 'pull' }), cur: 0, used: false, env: [0, 0], fast: 0, at: null, last: null };
  })();
  // One step of the pull. mass: where the pointer's mass is, in box coordinates; strength: of its pull, 0 once
  // it has let go; axis: the line of sight. pull.fast: how fast the matter around it moves, estimated in
  // render().
  function pullStep(dt, mass, strength, axis) {
    const P = F.pull;
    if (strength > 0) pull.used = true;
    if (!pull.used || (strength <= 0 && pull.fast < 0.02)) return;          // nothing is moving
    const h = Math.min(dt, 1 / 30), src = pull.cur, dst = 1 - src, g = pull.g;
    gl.useProgram(pull.prog.prog);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, g[0], g[1]);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, pull.U[src]); gl.uniform1i(pull.prog.u.uU, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, pull.V[src]); gl.uniform1i(pull.prog.u.uV, 3);
    gl.uniform3fv(pull.prog.u.uGrid, g); gl.uniform3fv(pull.prog.u.uBox, box);
    gl.uniform3fv(pull.prog.u.uMass, mass);
    gl.uniform4f(pull.prog.u.uK, P.gm * strength, P.soft * P.soft, h, 1 / P.drag);
    gl.uniform1f(pull.prog.u.uReach, P.reach); gl.uniform1f(pull.prog.u.uCoast, 1 / P.coast);
    gl.uniform3fv(pull.prog.u.uSpin, axis.map((x) => x * P.spin));
    for (let z = 0; z < g[2]; z++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, pull.fbo[dst][z]);
      gl.uniform1f(pull.prog.u.uLayer, z);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, null);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, null);
    gl.activeTexture(gl.TEXTURE0);
    pull.cur = dst;
  }

  // Camera. The base point flies between pages; the pointer swings the view around F.pivot; scrolling moves it
  // forward.
  const cam = { from: null, to: null, t: 1, base: null, yaw: [0, 0, 0], pitch: [0, 0, 0], sc: 0, look: [0, 0], place: null, centre: [0, 0, 0] };
  const wrapDelta = (d, L) => ((d % L) + 1.5 * L) % L - 0.5 * L;
  function fly() {
    const p = S.place, goal = [p.p[0] * cam.box[0], p.p[1] * cam.box[1], p.p[2] * cam.box[2]];
    if (!cam.base) {
      cam.base = goal; cam.from = cam.to = goal; cam.yaw = [p.yaw, p.yaw, p.yaw]; cam.pitch = [p.pitch, p.pitch, p.pitch];
    } else {
      cam.from = [...cam.centre];                        // absorb drift and scroll, then leave from where the camera is
      cam.to = cam.from.map((x, i) => x + wrapDelta(goal[i] - x, cam.box[i]));
      cam.yaw = [cam.yaw[2], p.yaw, cam.yaw[2]]; cam.pitch = [cam.pitch[2], p.pitch, cam.pitch[2]];
      cam.t = still ? 1 : 0; cam.sc = 0;
      q.quiet = performance.now() + 700;                 // the page rebuild is not a rendering cost
    }
    cam.place = p;
  }

  S.a = still ? S.targetA() : Math.min(S.targetA(), S.a0 ?? 0.25);
  let fadeIn = 0, time = 0, dim = S.dim ?? 0.4;

  function render(dt) {
    if (sizeCanvas(canvas) || !den || deep !== depthOn() || thick !== volumeOn() || dense !== denseOn()) rebuild();
    if (!still) time += dt;
    const ease = (rate) => (still ? 1 : 1 - Math.exp(-rate * dt));

    const da = (S.targetA() - S.a) * ease(S.rate ?? 1), most = still || S.speed == null ? Infinity : S.speed * dt;   // not Infinity * 0
    S.a += Math.max(-most, Math.min(most, da));
    fadeIn += (1 - fadeIn) * ease(2.2);

    // The depth window is one period of the box, starting a little ahead of the camera, so every particle is
    // drawn once. The field of view is the widest that keeps the far end inside one periodic image sideways.
    // Portrait windows turn the box so that its long axis goes up.
    const aspect = TW / TH, swap = aspect < 1;
    const bx = swap ? [box[1], box[0], box[2]] : box, cl = swap ? [cell[1], cell[0], cell[2]] : cell;
    const back = F.back, near0 = F.near[0] + back, near1 = F.near[1] + back, far = near0 + bx[2];
    const focus = F.dof.focus + back, refDepth = F.sheet.depth + back;
    // Turned by the pointer, the view leans against the box: at the far end a ray at the edge of the frame is then
    // further from the view axis, and must still be inside the same periodic image.
    const turned = (B, by) => 0.5 * B / far * Math.cos(by) ** 2 / (1 + 0.5 * B / far * Math.sin(by) * Math.cos(by));
    const tanV = Math.min(F.fov / Math.hypot(aspect, 1), 0.47 * bx[1] / far, 0.47 * bx[0] / (far * aspect),
      turned(bx[1], F.look[1]), turned(bx[0], F.look[0] + 0.02) / aspect);
    const focal = 0.5 * TH / tanV;                                         // target px at depth 1

    cam.box = bx;
    if (S.place !== cam.place) fly();
    if (cam.t < 1) cam.t = Math.min(1, cam.t + dt / F.flight);
    const e = smooth(smooth(cam.t));
    cam.base = cam.from.map((x, i) => x + (cam.to[i] - x) * e);
    cam.yaw[2] = cam.yaw[0] + (cam.yaw[1] - cam.yaw[0]) * e;
    cam.pitch[2] = cam.pitch[0] + (cam.pitch[1] - cam.pitch[0]) * e;
    if (!still) {
      cam.sc += (scrollY / Math.max(1, innerHeight) * F.scroll - cam.sc) * ease(11);
      cam.look[0] += ((S.ptr[0] - 0.5) * 2 - cam.look[0]) * ease(3.5);
      cam.look[1] += ((S.ptr[1] - 0.5) * 2 - cam.look[1]) * ease(3.5);
    }
    // Travel follows the page's own heading; the pointer only turns the head and shifts it sideways.
    const dirOf = (yaw, pitch) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const heading = dirOf(cam.yaw[2], cam.pitch[2]);
    const yaw = cam.yaw[2] + cam.look[0] * F.look[0] + (still ? 0 : 0.02 * Math.sin(time * 0.13));
    const pitch = cam.pitch[2] - cam.look[1] * F.look[1];
    const f = dirOf(yaw, pitch), r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    cam.centre = cam.base.map((x, i) => x + heading[i] * cam.sc);
    const sway = still ? [0, 0, 0] : [F.sway[0] * Math.sin(0.09 * time), F.sway[1] * Math.sin(0.13 * time + 1), F.sway[2] * Math.sin(0.07 * time + 2)];
    const eyeFree = cam.centre.map((x, i) => x + heading[i] * F.pivot - f[i] * (back + F.pivot) + sway[i] + r[i] * cam.look[0] * F.peek[0] - u[i] * cam.look[1] * F.peek[1]);
    const eye = eyeFree.map((x, i) => ((x % bx[i]) + bx[i]) % bx[i]);
    S.cam = { eye: eyeFree, base: cam.base, heading, r, u, f, tanV, back };

    // The page elements that show the field, and whether any of them is a lens.
    const rects = [], edges = [], lens = [];
    for (const el of document.querySelectorAll('[data-field]')) {
      const b = el.getBoundingClientRect(), [soft, radius, isLens] = el.dataset.field ? el.dataset.field.split(',').map(Number) : [S.soft ?? 220, 0, 0];
      if (b.bottom > -soft && b.top < H + soft && b.width > 0 && rects.length < 32) {
        rects.push(b.left, b.top, b.right, b.bottom); edges.push(soft, radius || 0, isLens || 0);
        if (isLens) lens.push(b);
      }
    }
    // The page dims the field in a third of a second. A page that shows it only inside its elements (S.dim 0)
    // costs nothing once they are scrolled away: one more frame clears the canvas, then none are drawn.
    dim += ((S.dim ?? 0.4) - dim) * ease(9);
    if (Math.abs((S.dim ?? 0.4) - dim) < 0.002) dim = S.dim ?? 0.4;
    const blank = dim <= 0 && rects.length === 0;
    if (blank && cam.blank) return;
    if (cam.blank) { sheet.have = 0; sheet.prev = null; }                  // back in view: the average starts over
    cam.blank = blank;

    // The pointer's mass does not switch on and off: its strength follows the pointer's (F.pull.rise, fall).
    let grip = 0;
    if (pull) {
      const P = F.pull, want = S.pull ? S.pull[2] ?? 1 : 0;
      if (S.pull) pull.at = [S.pull[0], S.pull[1]];
      const follow = (x, to) => x + (to - x) * (1 - Math.exp(-dt / Math.max(to > x ? P.rise : P.fall, 1e-4)));
      pull.env[0] = follow(pull.env[0], want); pull.env[1] = follow(pull.env[1], pull.env[0]);
      grip = pull.at && pull.env[1] > 1e-3 ? pull.env[1] : 0;
    }

    // Sheet: where the picture so far goes in this frame, and how many frames may be averaged.
    const D = lerpTable(meta.growth_table, S.a);
    const sheetOn = F.sheet.on && sheet.psi && acc && !still;
    let lensAt = [0, 0], eyeNow = eye;
    if (sheetOn) {
      const X = F.sheet, pv = sheet.prev, per = Math.min(0.05, Math.max(dt, 1 / 240)), rows = [r, u, f];
      sheet.full = Math.max(2, X.window / per); sheet.ref = Math.max(2, X.ref / per);
      let most = 1;
      sheet.back = null;
      if (pv) {
        const step = eye.map((x, i) => wrapDelta(x - pv.eye[i], bx[i]));
        // A point at depth d on this frame's ray (sx, sy, 1) was at pv.rows * (d * (sx r + sy u + f) + step).
        const backAt = (depth) => [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => pv.rows[i].reduce((a, x, k) => a + x * (rows[j][k] + (j === 2 ? step[k] / depth : 0)), 0)));
        sheet.back = backAt(refDepth);
        // Depth slices (F.volume) are each carried along at their own depth. A slice holds the matter between the
        // middles of its neighbours; these are evenly spaced in the light the fog lets through (DEPOSIT_FS).
        const edge = (u) => 1 / (near0 - F.fog * (far - near0) * Math.log(1 - Math.min(1, Math.max(0, u)) * (1 - Math.exp(-1 / F.fog))));
        const cut = thick ? Array.from({ length: SLICES }, (_, i) => [edge((i - 0.5) / SLICES), edge((i + 1.5) / SLICES)]) : null;   // 1 / depth at the two ends
        sheet.backs = cut && cut.flatMap(([a, b]) => backAt(2 / (a + b)));
        const apart = cut ? F.volume.spread * Math.max(...cut.map(([a, b]) => (a - b) / 2)) : 0.5 / refDepth;
        const left = apart * Math.hypot(...step) * focal                                       // parallax away from the depth the average is carried at
          + Math.abs(D - pv.D) * 0.35 * meta.scale[K - 1] * spacing * focal / refDepth          // growth
          + (still ? 0 : F.drift.size * 0.09 * F.drift.rate * per) * focal / refDepth;             // drift: the fastest wave at its rms
        most = Math.min(sheet.full, Math.max(X.shutter / per, 2, X.smear / Math.max(left, 1e-6)));
        if (X.cap) most = Math.min(most, X.cap);                                // tests: force a short average
      }
      sheet.prev = { eye, rows, D };
      // Around the pointer's mass the average is only as long as the fastest matter there takes to move F.pull.blur.
      if (pull?.at) sheet.held = { at: [margin + pull.at[0] * TW, margin + (1 - pull.at[1]) * TH] };
      sheet.short = pull?.used && pull.fast > 1e-3 ? Math.max(2, F.pull.blur / (pull.fast * per)) : 1e9;
      sheet.have = Math.max(1, Math.min(sheet.have + 1, most));
      sheet.frame++;
      const A = F.dof.aperture * Math.min(1, Math.max(0, (sheet.have / sheet.ref - 0.3) / 0.5));
      if (A > 0) {                                                         // this frame's point on the aperture
        const rr = A * Math.sqrt((sheet.frame * 0.7548776662) % 1), th = 2 * Math.PI * ((sheet.frame * 0.5698402910) % 1);
        lensAt = [rr * Math.cos(th), rr * Math.sin(th)];
        eyeNow = eye.map((x, i) => x + r[i] * lensAt[0] + u[i] * lensAt[1]);
      }
      sheet.open = A;
    } else { sheet.have = 0; sheet.prev = null; }

    // The pointer's mass sits on its line of sight, a fixed share of the way into the depth window. While it
    // lets go it stays under the place where the pointer was last.
    if (pull) {
      const P = F.pull;
      if (grip > 0) {
        const zk = near0 + P.depth * (far - near0);
        const vx = (pull.at[0] - 0.5) * TW / focal * zk, vy = -(pull.at[1] - 0.5) * TH / focal * zk;
        const w = [0, 1, 2].map((i) => eye[i] + r[i] * vx + u[i] * vy + f[i] * zk);
        pull.last = swap ? [w[1], w[0], w[2]] : w;
      }
      // How fast the matter around the mass moves (Mpc/h per second), for the frame average: the pull and the
      // braking of PULL_FS, for the matter they move most. The grid is not read back.
      const h = Math.min(dt, 1 / 30);
      pull.fast += P.near * 0.385 * P.gm / (P.soft * P.soft) * grip * Math.hypot(1, P.spin) * h;     // 0.385 G M / soft^2: the strongest pull of a softened mass
      pull.fast /= 1 + h * (1 / P.drag + pull.fast / P.coast);
      // Swapping the box's x and y mirrors it: the sense of the turn is kept on screen.
      pullStep(dt, pull.last || [0, 0, 0], grip, swap ? [-f[1], -f[0], -f[2]] : f);
    }

    // How many particles to draw: everything loaded, less when frames run long.
    const plain = Math.max(1, Math.floor(loaded * q.level));               // particles of the file
    const tracers = sheetOn ? [nx, ny, nz].map((n) => Math.max(4, Math.round(n * Math.cbrt(F.sheet.share * q.level)))) : null;
    const count = tracers ? tracers[0] * tracers[1] * tracers[2] : plain;
    const field = sheetOn ? acc[1 - sheet.cur] : den;                      // what the later passes read
    const fog = F.fog * (far - near0);
    let Z = 0;                                                             // integral of the depth fade
    for (let k = 0; k < 96; k++) {
      const z = near0 + (far - near0) * (k + 0.5) / 96;
      Z += smooth(Math.min(1, Math.max(0, (z - near0) / (near1 - near0)))) * smooth(Math.min(1, Math.max(0, (far - z) / (0.28 * (far - near0))))) * Math.exp(-(z - near0) / fog);
    }
    Z *= (far - near0) / 96;
    // Flux is set so that equal-brightness particles at mean density would deposit 1 per target pixel.
    const flux = (caps.f16 ? 1 : 0.02) * focal * focal * box[0] * box[1] * box[2] / (count * Math.max(1e-6, Z));
    // Brightness follows density^gamma, and the contrast grows with the box: log density scales with D.
    const lo = den8 ? den8.lo : 0, span = den8 ? den8.hi - den8.lo : 0;
    const Dw = sheetOn ? D * smooth(Math.min(1, Math.max(0, (D - F.sheet.weigh[0]) / (F.sheet.weigh[1] - F.sheet.weigh[0])))) : D;
    let mean = 1;
    if (den8) { mean = 0; for (let c = 0; c < 256; c++) mean += den8.hist[c] * 2 ** ((lo + span * c / 255) * Dw * F.gamma); mean /= histSum; }
    mean *= caps.f16 ? 1 : 0.02;
    let w2 = weights(D), lowW = 0;
    const t0 = D / meta.growth[0];                                         // before the first keyframe: see F.sheet
    if (sheet.low && t0 < 1) { const fast = t0 ** F.sheet.collapse; w2 = [fast * meta.scale[0], 0]; lowW = (t0 - fast) * meta.scale[0]; }
    const hs = spacing * Math.cbrt(N / count);                             // mean spacing of the particles drawn

    // What the three vertex shaders share.
    const drift = [still ? 0 : F.drift.size, ...DRIFT.map(([rate, phase]) => (phase + rate * F.drift.rate * time) % (2 * Math.PI))];
    const aim = (p, projX, projY, from = eye, lens = [0, 0]) => {
      gl.useProgram(p.prog);
      gl.uniform1fv(p.u['uDrift[0]'], drift);
      gl.uniform3i(p.u.uShape, nx, ny, nz);
      gl.uniform3fv(p.u.uCell, cl); gl.uniform3fv(p.u.uBox, bx); gl.uniform3fv(p.u.uCam, from);
      gl.uniform2f(p.u.uLens, lens[0] / focus, lens[1] / focus);
      gl.uniform1i(p.u.uSwap, swap ? 1 : 0);
      gl.uniformMatrix3fv(p.u.uView, false, [r[0], u[0], f[0], r[1], u[1], f[1], r[2], u[2], f[2]]);
      gl.uniform2f(p.u.uSlope, f[0] / f[2], f[1] / f[2]);
      gl.uniform2fv(p.u.uW, w2);
      gl.uniform1f(p.u.uLow, lowW);
      gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_3D, sheet.low); gl.uniform1i(p.u.uPsiLow, 9);
      gl.uniform2f(p.u.uProj, projX, projY);
      gl.uniform4f(p.u.uDepth, near0, near1, far, fog);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, pull ? pull.U[pull.cur] : null); gl.uniform1i(p.u.uPull, 2);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, pull ? pull.V[pull.cur] : null); gl.uniform1i(p.u.uPullV, 4);
      gl.uniform1f(p.u.uHeat, pull?.used ? F.pull.heat : 0);
      gl.uniform4f(p.u.uPullOn, 1 / cell[0], 1 / cell[1], 1 / cell[2], pull?.used ? 1 : 0);
      gl.activeTexture(gl.TEXTURE0);
    };
    const pm = meta.perm;
    const particles = (p, gamma, grown = D) => {
      gl.uniform4ui(p.u.uPerm, pm ? pm.bits : 0, pm ? pm.mul[0] : 1, pm ? pm.mul[1] : 1, pm ? pm.mul[2] : 1);
      gl.uniform1f(p.u.uJitter, 1.2 * (1 - D));
      gl.uniform4f(p.u.uRho, lo, span, grown, gamma);
      gl.uniform2f(p.u.uWarm, F.volume.dense.span[0], 1 / (F.volume.dense.span[1] - F.volume.dense.span[0]));
    };

    // Pass 1, dark matter.
    gl.bindFramebuffer(gl.FRAMEBUFFER, thick ? denBoth : den.fbo);
    gl.viewport(0, 0, den.w, den.h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const dm = sheetOn ? sheetProg : deposit;
    aim(dm, focal / (0.5 * den.w), focal / (0.5 * den.h), eyeNow, lensAt);
    particles(dm, F.gamma, Dw);
    // Kernels: wider while the box is smooth, narrower with the frames averaged (see F.sheet).
    const widen = sheetOn ? Math.max(1, sheet.ref / sheet.have) ** F.sheet.thin : 1;
    const early = (1 + F.epoch.smooth * (1 - D) ** 2) * (sheetOn ? widen / Math.cbrt(Math.max(sheet.have, sheet.ref)) : 1);
    const sharp = 1 / 3 + (F.sharp - 1 / 3) * Math.min(1, count * (sheetOn ? sheet.have : 1) / 2 ** 22);
    gl.uniform4f(dm.u.uKernel, F.h[0] * hs * early, F.h[1] * hs * early, F.h[2] * hs * early, sharp);
    gl.uniform3f(dm.u.uPoint, focal, Math.max(2, F.maxSprite), flux);
    gl.uniform1f(dm.u.uSlice, thick ? F.fog : 0);
    if (sheetOn) {
      const i1 = Math.min(bracket + 1, K - 1), f = sheet.frame;
      [sheet.psi[bracket], sheet.psi[i1], sheet.rho].forEach((t, i) => { gl.activeTexture(gl.TEXTURE6 + i); gl.bindTexture(gl.TEXTURE_3D, t); });
      gl.uniform1i(dm.u.uPsi0, 6); gl.uniform1i(dm.u.uPsi1, 7); gl.uniform1i(dm.u.uDens, 8);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform3i(dm.u.uTracers, ...tracers);
      gl.uniform1f(dm.u.uFloor, 2 * widen);
      gl.uniform1f(dm.u.uStep, (w2[0] + w2[1] + lowW) / 127);
      // The offsets follow a low-discrepancy sequence, so any run of frames fills the cell evenly.
      gl.uniform3f(dm.u.uShift, (0.5 + f * 0.8191725134) % 1 - 0.5, (0.5 + f * 0.6710436067) % 1 - 0.5, (0.5 + f * 0.5497004779) % 1 - 0.5);
      gl.uniform4f(dm.u.uSeed, f % 65536, F.sheet.jitter, 2 * F.dof.fill * sheet.open * focal, 1 / focus);
    }
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.POINTS, 0, count);

    // Pass 1, gas: only while a lens is on screen, and only the part of the target the lenses cover.
    const gasOn = gas && matter.push && lens.length > 0;
    let ncount = 0;
    if (gasOn) {
      ncount = Math.max(1, Math.floor(plain * meta.gas.fraction));
      const kx = GW / W, ky = GH / H, fx = focal * GW / TW, fy = focal * GH / TH;
      const x0 = Math.min(...lens.map((b) => b.left)), x1 = Math.max(...lens.map((b) => b.right));
      const y0 = Math.min(...lens.map((b) => b.top)), y1 = Math.max(...lens.map((b) => b.bottom));
      gl.bindFramebuffer(gl.FRAMEBUFFER, gas.fbo);
      gl.viewport(0, 0, gas.w, gas.h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor(gmargin + x0 * kx) - 2, Math.floor(gmargin + (H - y1) * ky) - 2, Math.ceil((x1 - x0) * kx) + 4, Math.ceil((y1 - y0) * ky) + 4);
      gl.clear(gl.COLOR_BUFFER_BIT);
      aim(gasProg, fx / (0.5 * gas.w), fy / (0.5 * gas.h));
      particles(gasProg, 0);
      const hg = spacing * Math.cbrt(N / ncount), grow = D * D;         // the gas is pushed out as structure forms
      gl.uniform4f(gasProg.u.uKernel, F.gas.h[0] * hg, F.gas.h[1] * hg, F.gas.h[2] * hg, 1 / 3);
      gl.uniform3f(gasProg.u.uPoint, fx, Math.max(2, F.gas.maxSprite), (caps.f16 ? 1 : 0.02) * fx * fy * box[0] * box[1] * box[2] / (ncount * Math.max(1e-6, Z)));
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, matter.push); gl.uniform1i(gasProg.u.uPush, 3);
      gl.uniform4f(gasProg.u.uPushOn, meta.gas.scale_mpc_h / cell[0] * grow, meta.gas.scale_mpc_h / cell[1] * grow, meta.gas.scale_mpc_h / cell[2] * grow, meta.scale[K - 1]);
      gl.activeTexture(gl.TEXTURE0);
      gl.drawArrays(gl.POINTS, 0, ncount);
      gl.disable(gl.SCISSOR_TEST);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    if (sheetOn) {                                                         // average = average + (frame - average) / frames
      const old = acc[sheet.cur], next = acc[1 - sheet.cur], px = focal / (0.5 * den.w), py = focal / (0.5 * den.h);
      const ap = thick ? thickProg : averageProg, one = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, thick ? both[1 - sheet.cur] : next.fbo);
      gl.viewport(0, 0, next.w, next.h);
      gl.useProgram(ap.prog);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, old.tex); gl.uniform1i(ap.u.uOld, 1);
      if (thick) {                                                         // the same for every depth slice, each at its own depth
        gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, slices[sheet.cur].tex); gl.uniform1i(ap.u.uOldSlices, 11);
        gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D, slicesFar[sheet.cur].tex); gl.uniform1i(ap.u.uOldFar, 12);
        gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D, denFar.tex); gl.uniform1i(ap.u.uNowFar, 13);
        gl.uniform1f(ap.u.uWarmOn, dense ? 1 : 0);                         // ... and for the density tone
        gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, (dense ? warm[sheet.cur] : den).tex); gl.uniform1i(ap.u.uOldWarm, 14);
        gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, (dense ? denWarm : den).tex); gl.uniform1i(ap.u.uNowWarm, 15);
        gl.uniformMatrix3fv(ap.u['uBacks[0]'], false, sheet.back && sheet.backs ? sheet.backs : Array(SLICES).fill(one).flat());
      }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, den.tex); gl.uniform1i(ap.u.uNow, 0);
      gl.uniformMatrix3fv(ap.u.uBack, false, sheet.back || one);
      gl.uniform4f(ap.u.uRay, px, py, 1 / px, 1 / py);
      gl.uniform3f(ap.u.uMost, sheet.have, sheet.back ? 1 : 0, Math.min(sheet.short, 1e6));
      const reach = F.pull.reach * focal / (near0 + F.pull.depth * (far - near0));   // px
      gl.uniform4f(ap.u.uHold, ...(sheet.held?.at || [0, 0]), 0.2 * reach, 0.6 * reach);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      sheet.cur = 1 - sheet.cur;
    }

    // The depth slices, and the density tone of their matter, for the passes that read them: from the average, or
    // the deposit itself.
    const sliced = (p) => {
      const [a, b] = thick ? (sheetOn ? [slices[sheet.cur], slicesFar[sheet.cur]] : [den, denFar]) : [field, field];
      gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.uniform1i(p.u.uSlices, 11);
      gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform1i(p.u.uSlicesFar, 12);
      gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D, (dense ? (sheetOn ? warm[sheet.cur] : denWarm) : field).tex); gl.uniform1i(p.u.uTones, 13);
      const X = F.volume.dense;
      if (p === show) { gl.uniform4f(p.u.uDense, dense ? X.share : 0, X.up, X.down, X.dim); gl.uniform2f(p.u.uLift, X.lift, X.cool); } else gl.uniform2f(p.u.uDense, dense ? X.share : 0, X.up);
    };

    // Tone and colour follow the epoch (see RAMP).
    const E = F.epoch, warmth = smooth(Math.min(1, Math.max(0, (D - E.warm[0]) / (E.warm[1] - E.warm[0]))));
    const reveal = smooth(Math.min(1, Math.max(0, (D - E.reveal[0]) / (E.reveal[1] - E.reveal[0]))));
    const toned = (p) => {
      gl.uniform1f(p.u.uGain, F.gain); gl.uniform1f(p.u.uRange, F.range);
      gl.uniform1f(p.u.uScale, 1 / mean); gl.uniform1f(p.u.uFade, fadeIn * (E.dawn + (1 - E.dawn) * reveal));
      const firm = sheetOn ? 0.4 + 0.6 * Math.min(1, sheet.have / sheet.ref) : 0;   // a short average flickers along a hard edge
      gl.uniform1f(p.u.uHard, thick ? 0 : F.outline.hard * firm);     // the volume has no steps
      gl.uniform1f(p.u.uFine, Math.max(1, Math.round(F.outline.fine)));
      gl.uniform3f(p.u.uWeb, F.outline.web[0], F.outline.web[1], thick ? 0 : F.outline.web[2] * firm);
      gl.uniform3f(p.u.uEpoch, warmth, reveal * F.steep * (1 + E.contrast * (1 - D) ** 2), Math.log2(1 + F.gain) / F.range);
    };

    // Light: glow (emission, pyramid down and up) and flare (cores, streak).
    const glowOn = F.glow.gain > 0, flareOn = F.flare.gain > 0;
    const full = (p, dst, src, name) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo); gl.viewport(0, 0, dst.w, dst.h);
      gl.useProgram(p.prog); gl.uniform2f(p.u.uSize, dst.w, dst.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(p.u[name], 0);
    };
    const fromField = (p, dst, cut) => {
      full(p, dst, field, 'uDen'); toned(p);
      gl.uniform2f(p.u.uOver, TW / den.w, TH / den.h); gl.uniform2f(p.u.uTap, 1 / den.w, 1 / den.h);
      gl['uniform' + cut.length + 'f'](p.u.uCut, ...cut);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    if (glowOn) {
      const G = F.glow, down = light.down, up = light.up, n = down.length;
      gl.useProgram(brightProg.prog);                                      // with depth slices, the light keeps the slice it comes from
      sliced(brightProg); gl.uniform1f(brightProg.u.uSliced, thick ? (sheetOn ? 1 : 2) : 0);
      fromField(brightProg, down[0], [G.cut[0], G.cut[1], G.ref, G.stops]);
      for (let k = 1; k < n; k++) {
        full(downProg, down[k], down[k - 1], 'uSrc');
        gl.uniform2f(downProg.u.uStep, 1 / down[k - 1].w, 1 / down[k - 1].h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      // The finest level adds nothing of its own: it is the unblurred emission, and would show its texels.
      let sum = 0;
      for (let k = 1; k < n; k++) sum += G.falloff ** (k - 1);
      for (let k = n - 1; k >= 0; k--) {
        const coarser = k < n - 1 ? up[k + 1] : down[k];
        full(upProg, up[k], coarser, 'uSrc');
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, down[k].tex); gl.uniform1i(upProg.u.uOwn, 1);
        gl.uniform2f(upProg.u.uStep, 0.5 / coarser.w, 0.5 / coarser.h);
        const w = k ? G.falloff ** (k - 1) / sum : 0, t = n > 2 ? (k - 1) / (n - 2) : 0;
        gl.uniform4f(upProg.u.uTint, ...[0, 1, 2].map((c) => w * (G.near[c] + (G.far[c] - G.near[c]) * t)), k < n - 1 ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.activeTexture(gl.TEXTURE0);
    }
    if (flareOn) {
      fromField(coresProg, light.cores, F.flare.cut);
      full(streakProg, light.flare, light.cores, 'uSrc');
      gl.uniform2f(streakProg.u.uStreak, F.flare.length * light.flare.w, F.flare.gain);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // The tone without its grain, for the outlines.
    const O = F.outline, calmOn = sheetOn && calm && (O.radius > 0 || O.hard > 0 || O.web[2] > 0);
    if (calmOn) {
      full(calmProg, calm, field, 'uDen'); toned(calmProg);
      gl.uniform2f(calmProg.u.uOutline, O.radius, O.keen);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (O.hard > 0 || O.web[2] > 0) { gl.bindTexture(gl.TEXTURE_2D, calm.tex); gl.generateMipmap(gl.TEXTURE_2D); }    // coarser levels, for the edges
    }

    // Pass 2.
    const dpr = canvas.width / W;
    const lenses = (p) => {
      if (rects.length) { gl.uniform4fv(p.u['uRect[0]'], rects); gl.uniform3fv(p.u['uEdge[0]'], edges); }
      gl.uniform1i(p.u.uRects, rects.length / 4);
      gl.uniform2f(p.u.uCanvas, canvas.width, canvas.height);
      gl.uniform1f(p.u.uDpr, dpr);
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(show.prog);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gasOn ? gas.tex : field.tex); gl.uniform1i(show.u.uGas, 1);
    [light.up[0], light.flare].forEach((t, i) => { gl.activeTexture(gl.TEXTURE4 + i); gl.bindTexture(gl.TEXTURE_2D, t.tex); });
    gl.uniform1i(show.u.uGlow, 4); gl.uniform1i(show.u.uFlare, 5);
    gl.uniform2f(show.u.uLight, glowOn ? F.glow.gain : 0, flareOn ? 1 : 0);
    gl.uniform2f(show.u.uLit, thick && glowOn ? F.volume.lit[0] : 0, F.volume.lit[1]);
    gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, calmOn ? calm.tex : field.tex); gl.uniform1i(show.u.uCalm, 10);
    gl.uniform1f(show.u.uCalmOn, calmOn ? 1 : 0);
    sliced(show);
    gl.uniform4f(show.u.uVolume, thick ? F.volume.gain : 0, F.volume.absorb, sheetOn ? 0 : 1, Math.max(1, F.volume.even * ts));
    gl.uniform3fv(show.u.uFar, F.volume.far);
    if (paper) {
      const X = F.paper, step = (px, i) => px * dpr / [canvas.width, canvas.height][i] * [TW / den.w, TH / den.h][i];
      gl.uniform3f(show.u.uSoak, glowOn ? X.bleed : 0, ...X.edge);
      gl.uniform4f(show.u.uCast, step(X.cast[0], 0), -step(X.cast[1], 1), ...X.blur.map((px) => Math.max(0, Math.log2(px * ts))));
      gl.uniform2f(show.u.uVeil, X.shadow, X.haze);
    }
    gl.uniform2f(show.u.uEven, ...O.even.map((px) => Math.max(0, Math.log2(px * ts))));
    gl.uniform2f(show.u.uSteps, O.edge * TW / canvas.width, O.soft);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, field.tex); gl.uniform1i(show.u.uDen, 0);
    gl.uniform2f(show.u.uOver, TW / den.w, TH / den.h);
    if (gasOn) gl.uniform2f(show.u.uOverGas, GW / gas.w, GH / gas.h); else gl.uniform2f(show.u.uOverGas, TW / den.w, TH / den.h);
    lenses(show);
    gl.uniform1f(show.u.uDim, dim);
    gl.uniform4f(show.u.uCue, deep ? F.depth.shift : 0, deep ? F.depth.pale : 0, ...F.depth.span);
    gl.uniform4f(show.u.uCuePick, 0, sheetOn ? 0 : 1, sheetOn ? 1 : 0, 0);
    gl.uniform3fv(show.u.uWarm, F.depth.warm); gl.uniform3fv(show.u.uCool, F.depth.cool);
    toned(show);
    // Without the gas model (older exports) a lens shows the dark matter in grey.
    if (gasOn) gl.uniform3f(show.u.uGasTone, caps.f16 ? 1 : 50, F.gas.gain, F.gas.range); else gl.uniform3f(show.u.uGasTone, 1 / mean, F.gain, F.range);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2b, the particles of the cores as points. A prefix of the file is a uniform sample, so a share is a prefix.
    const dots = F.dots.share > 0 && !(paper && !F.paper.grain) ? Math.floor(plain * Math.min(1, F.dots.share)) : 0;
    if (dots) {
      const X = F.dots;
      aim(dotsProg, focal / (0.5 * TW), focal / (0.5 * TH));
      particles(dotsProg, 0);
      lenses(dotsProg);
      gl.uniform1f(dotsProg.u.uDim, dim);
      gl.uniform4f(dotsProg.u.uDot, X.size[0] * dpr, X.size[1] * dpr, X.size[2] * dpr, X.at);
      gl.uniform3f(dotsProg.u.uShine, X.cut[0], X.cut[1], X.gain * fadeIn * (paper ? 0.55 * F.paper.grain : 1));
      gl.enable(gl.BLEND); gl.blendFunc(...(paper ? [gl.ZERO, gl.ONE_MINUS_SRC_COLOR] : [gl.ONE_MINUS_DST_COLOR, gl.ONE]));
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.POINTS, 0, dots);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }

    // Pass 3, galaxies.
    if (matter.vao && matter.count && lens.length > 0) {
      if (matter.bracket !== bracket) pointGalaxies(bracket);
      const X = F.galaxies, L = meta.galaxies.luminosity;
      const born = smooth(Math.min(1, Math.max(0, (S.a - X.born[0]) / (X.born[1] - X.born[0]))));
      aim(galProg, focal / (0.5 * TW), focal / (0.5 * TH));
      lenses(galProg);
      gl.uniform4f(galProg.u.uLum, L.lo, L.hi, X.gamma, X.gain * born * fadeIn);
      const zoom = Math.min(1, focal / ts / 1200);                      // px per Mpc/h against a 1000 px high desktop window
      gl.uniform4f(galProg.u.uSize, X.size[0] * dpr, X.size[1] * dpr * Math.max(0.5, zoom), X.size[2] * dpr * zoom, X.at);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(matter.vao);
      gl.drawArrays(gl.POINTS, 0, Math.max(1, Math.round(matter.count * zoom ** 1.5)));     // the file is sorted brightest first
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }
    window.__sim = { a: S.a, particles: loaded, drawn: count, dots, gas: ncount, galaxies: matter.count, of: N, frames: (window.__sim?.frames || 0) + 1, float: caps.f16, ms: q.ms, tick: q.tick, far, eye, sheet: sheetOn ? sheet.have : 0, full: sheet.full };
  }

  // The share of long frames over the last ~90 decides: many lower the drawn particle count, none raise it
  // again step by step. Single hitches (page changes, data arriving) do not count.
  function pace(ms, now) {
    if (ms > 250) { q.win.length = 0; return; }           // tab was in the background
    q.ms = q.ms ? q.ms + (ms - q.ms) * 0.08 : ms;
    if (now < q.quiet) return;
    q.win.push(ms); if (q.win.length > 90) q.win.shift();
    if (q.win.length < 45) return;
    const slow = q.win.filter((x) => x > 1.5 * q.tick).length / q.win.length;
    if (slow > 0.3 && q.level > 0.1) {
      q.level = Math.max(0.1, q.level * 0.85); q.win.length = 0;
      q.enough = true;                                    // stop downloading more than can be drawn
      q.next = now + q.wait * 1000; q.wait = Math.min(60, q.wait * 1.6);
    } else if (slow < 0.04 && q.level < 1 && now > q.next) {
      q.level = Math.min(1, q.level * 1.12); q.win.length = 0; q.next = now + 1200;
    }
  }

  await first;
  q.quiet = performance.now() + 1500;                     // shader compilation and the first uploads
  window.__step = (n = 60, dt = 1 / 60) => { for (let i = 0; i < n; i++) render(dt); };      // advance n frames at once (tests)
  // Tests: the fastest matter (Mpc/h per second) and the largest displacement (Mpc/h) in the layer of the pointer's mass.
  window.__pull = () => {
    if (!pull?.last) return null;
    const g = pull.g, z = Math.floor((((pull.last[2] / box[2]) % 1) + 1) % 1 * g[2]) % g[2], px = new Float32Array(g[0] * g[1] * 4);
    const most = (from) => {
      gl.readBuffer(from); gl.readPixels(0, 0, g[0], g[1], gl.RGBA, gl.FLOAT, px);
      let m = 0;
      for (let i = 0; i < px.length; i += 4) m = Math.max(m, Math.hypot(px[i], px[i + 1], px[i + 2]));
      return m;
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, pull.fbo[pull.cur][z]);
    const out = { speed: most(gl.COLOR_ATTACHMENT1), moved: most(gl.COLOR_ATTACHMENT0), strength: pull.env[1], fast: pull.fast, frames: Math.min(sheet.short ?? 1e9, sheet.full ?? 1e9) };
    gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  };
  let last = performance.now();
  const frame = (now) => {
    const ms = now - last; last = now;
    pace(ms, now);
    render(Math.min(0.05, ms / 1000));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return { meta, particles: () => loaded };
}
