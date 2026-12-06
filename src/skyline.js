// Hero skyline: a pixel-art toronto waterfront (cn tower, the dome, condo
// clusters, the lake) generated from a fixed seed onto a low-res canvas, so it
// looks the same on every visit but fits any width. Scrolling out of the hero
// dissolves it pixel by pixel; the edge of the decay glows and the lost pixels
// fall away.

// colour slots
const FAR = 1, NEAR = 2, LIT = 3, DARK = 4, WIN = 5, WIN2 = 6, TOWER = 7, TLIT = 8,
  POD = 9, DOME = 10, RIB = 11, SHORE = 12, TREE = 13, CLOUD = 14, WATER = 15, RIPPLE = 16, GLOW = 17

const PALETTES = {
  light: ['#e7eedb', '#d3ddb8', '#e2ebcb', '#bccb9b', '#8fb86a', '#5a8c50', '#b5c79a', '#cfdcb6',
    '#8fd4ae', '#c3dc8f', '#a9c878', '#b1c590', '#8fb86a', '#eef3e3', '#f1f6e6', '#d8e6c2', '#5a8c50'],
  dark: ['#1a2316', '#263420', '#34472b', '#1d2818', '#6f9c55', '#e2f5a4', '#3d5534', '#5a7a4c',
    '#8fd4ae', '#4f7a45', '#6f9c55', '#2f3f27', '#b1db68', '#1a2115', '#121a0e', '#2a3a22', '#e2f5a4'],
}

const FRAME = 1000 / 15 // the water only needs a slow shimmer

const canvas = document.querySelector('.skyline')
if (canvas) skyline(canvas)

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// cheap stable noise for the ripples
function hash(a, b) {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function skyline(canvas) {
  const hero = canvas.parentElement
  const ctx = canvas.getContext('2d')
  const root = document.documentElement
  const systemDark = matchMedia('(prefers-color-scheme: dark)')
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

  let W = 0, H = 0, PX = 4, shore = 0
  let scene = null // colour slot per pixel above the waterline
  let thr = null // when each pixel decays, 0..1 of the way through the scroll-out
  let order = null // pixel indices sorted by thr, to find the ones that just decayed
  let img = null, buf = null
  let colors = null, reflect = null
  let progress = 0, shown = 0
  let time = 0
  let visible = true
  const bits = []

  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16)
    return [n >> 16, (n >> 8) & 255, n & 255]
  }
  // ImageData is little-endian RGBA, so a Uint32 pixel reads as ABGR
  function pack([r, g, b], a = 1) {
    return ((Math.round(a * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0
  }

  function pickPalette() {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : systemDark.matches
    const list = [null, ...PALETTES[dark ? 'dark' : 'light'].map(rgb)]
    const water = list[WATER]
    colors = list.map((c) => c && pack(c))
    // the lake shows everything at half strength, tinted by the water
    reflect = list.map((c) => c && pack(c.map((v, i) => Math.round(v * 0.5 + water[i] * 0.5))))
    colors.raw = list
  }

  function build() {
    const box = hero.getBoundingClientRect()
    PX = box.width < 700 ? 3 : 4
    W = Math.ceil(box.width / PX)
    H = Math.ceil((box.height * 0.4) / PX)
    shore = Math.round(H * 0.72)
    canvas.width = W
    canvas.height = H
    canvas.style.width = `${W * PX}px`
    canvas.style.height = `${H * PX}px`
    img = ctx.createImageData(W, H)
    buf = new Uint32Array(img.data.buffer)

    const rand = mulberry32(416)
    scene = new Uint8Array(W * shore)
    const set = (x, y, c) => {
      if (x >= 0 && x < W && y >= 0 && y < shore) scene[y * W + x] = c
    }
    const block = (x0, y0, w, h, c) => {
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, c)
    }

    // clouds: a few flat puffs high up
    for (let i = 0; i < Math.max(2, Math.round(W / 45)); i++) {
      const cx = Math.floor(rand() * W)
      const cy = Math.floor(shore * (0.06 + rand() * 0.3))
      const len = 6 + Math.floor(rand() * 14)
      block(cx, cy, len, 1, CLOUD)
      block(cx + 2, cy - 1, Math.floor(len * 0.6), 1, CLOUD)
      block(cx - 2, cy + 1, len + 4, 1, CLOUD)
    }

    // far skyline, a flat haze of shorter towers behind everything
    for (let x = 0; x < W; ) {
      const w = 3 + Math.floor(rand() * 6)
      const h = Math.floor(shore * (0.12 + rand() * 0.26))
      block(x, shore - h, w, h, FAR)
      x += w + (rand() < 0.3 ? 1 : 0)
    }

    // how tall the near towers get across the waterfront, roughly like the
    // photo: condos on the left, low around the dome and the tower (which also
    // keeps the centred hero text readable), the financial district further
    // right, then tapering off east
    const reach = (fx) => {
      if (fx < 0.25) return 0.5
      if (fx < 0.41) return 0.16
      if (fx < 0.56) return 0.22
      if (fx < 0.76) return 0.62 - Math.abs(fx - 0.65) * 1.6
      return 0.42 - (fx - 0.76) * 0.7
    }

    const building = (x, w, h) => {
      const top = shore - h
      block(x, top, w, h, NEAR)
      block(x, top, 1, h, LIT)
      block(x + w - 1, top, 1, h, DARK)
      for (let y = top + 2; y < shore - 2; y += 2) {
        for (let wx = x + 1; wx < x + w - 1; wx += 2) {
          if (rand() < 0.3) set(wx, y, rand() < 0.15 ? WIN2 : WIN)
        }
      }
      const roof = rand()
      if (roof < 0.25 && w > 4) block(x + 1, top - 2, w - 2, 2, NEAR)
      else if (roof < 0.4) block(x + Math.floor(w / 2), top - 2 - Math.floor(rand() * 4), 1, 4, TLIT)
    }

    for (let x = 0; x < W; ) {
      const w = 4 + Math.floor(rand() * 6)
      const h = Math.floor(shore * reach((x + w / 2) / W) * (0.55 + rand() * 0.45))
      building(x, w, Math.max(3, h))
      x += w + (rand() < 0.4 ? 1 : 0) + (rand() < 0.12 ? 2 + Math.floor(rand() * 3) : 0)
    }

    // the dome, ribbed, on a dark base
    const dx = Math.round(W * 0.335)
    const rx = Math.max(6, Math.round(W * 0.06))
    const ry = Math.max(3, Math.round(rx * 0.5))
    for (let x = dx - rx; x <= dx + rx; x++) {
      const h = Math.round(ry * Math.sqrt(Math.max(0, 1 - ((x - dx) / rx) ** 2)))
      for (let y = shore - 4 - h; y < shore - 3; y++) set(x, y, (x - dx) % 3 === 0 ? RIB : DOME)
      set(x, shore - 4 - h, RIB)
    }
    block(dx - rx - 1, shore - 4, 2 * rx + 3, 4, DARK)
    for (let x = dx - rx; x <= dx + rx; x += 2) set(x, shore - 3, WIN)

    // the cn tower: flared base, shaded shaft, the pod, a thin upper shaft,
    // the skypod, then the antenna
    const tx = Math.round(W * 0.44)
    const top = Math.max(1, shore - Math.round(shore * 0.95))
    const pod = shore - Math.round((shore - top) * 0.62)
    const sky = top + Math.round((pod - top) * 0.45)
    for (let y = pod + 2; y < shore; y++) {
      const flare = y > shore - 4 ? 1 : 0
      block(tx - 1 - flare, y, 3 + flare * 2, 1, TOWER)
      set(tx - 1 - flare, y, TLIT)
    }
    block(tx - 2, pod - 2, 5, 1, TOWER)
    block(tx - 3, pod - 1, 7, 1, TLIT)
    for (let x = tx - 3; x <= tx + 3; x++) set(x, pod, x % 2 ? POD : WIN2)
    block(tx - 2, pod + 1, 5, 1, TOWER)
    block(tx, sky, 1, pod - 2 - sky, TOWER)
    block(tx - 1, sky, 3, 1, TLIT)
    block(tx, top, 1, sky - top, TLIT)

    // the shoreline, with yellow-green trees along it
    block(0, shore - 1, W, 1, SHORE)
    for (let x = 0; x < W; x++) if (rand() < 0.25) set(x, shore - 2, TREE)

    // decay order: mostly random, a little top-first so the tower tip and the
    // sky go before the water
    thr = new Float32Array(W * H)
    for (let i = 0; i < thr.length; i++) thr[i] = 0.75 * rand() + 0.25 * (Math.floor(i / W) / H)
    order = Uint32Array.from(thr.keys()).sort((a, b) => thr[a] - thr[b])
  }

  // first index in order whose thr is >= p
  function seek(p) {
    let lo = 0, hi = order.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (thr[order[mid]] < p) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  // pixels that decayed since the last frame drop away as falling bits
  function crumble(from, to) {
    if (reduceMotion.matches || to <= from) return
    const a = seek(from), b = seek(to)
    const stride = Math.max(1, Math.ceil((b - a) / 300))
    for (let k = a; k < b && bits.length < 1500; k += stride) {
      const i = order[k]
      const x = i % W, y = Math.floor(i / W)
      const c = y < shore ? scene[i] : WATER
      if (!c || c === WATER) continue
      bits.push({ x, y, vx: (Math.random() - 0.5) * 0.4, vy: Math.random() * 0.3, life: 1, c })
    }
  }

  function draw() {
    const p = progress
    buf.fill(0)
    const edge = colors[GLOW]

    for (let y = 0; y < shore; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x
        const c = scene[i]
        if (!c) continue
        const t = thr[i]
        if (t < p) continue
        buf[i] = p > 0 && t - p < 0.03 ? edge : colors[c]
      }
    }

    // the lake mirrors the scene, squashed and wobbling more the further out it is
    for (let y = shore; y < H; y++) {
      const d = y - shore
      const srcY = shore - 2 - Math.floor(d * 1.7)
      const amp = 1 + d * 0.15
      const drift = Math.floor(time * 3) * (d % 2 ? 1 : -1)
      for (let x = 0; x < W; x++) {
        const i = y * W + x
        const t = thr[i]
        if (t < p) continue
        let c = WATER
        let out = colors[WATER]
        if (srcY >= 0) {
          const sx = x + Math.round(Math.sin(d * 0.8 + time * 1.6 + x * 0.05) * amp)
          if (sx >= 0 && sx < W) {
            const j = srcY * W + sx
            if (scene[j] && thr[j] >= p) {
              c = scene[j]
              out = reflect[c]
            }
          }
        }
        if (hash(Math.floor((x + drift) / 5), y) < 0.1) out = colors[RIPPLE]
        buf[i] = p > 0 && t - p < 0.03 ? edge : out
      }
    }

    for (const b of bits) {
      const x = Math.round(b.x), y = Math.round(b.y)
      if (x < 0 || x >= W || y < 0 || y >= H) continue
      buf[y * W + x] = pack(colors.raw[b.life > 0.6 ? GLOW : b.c], Math.min(1, b.life * 1.5))
    }

    ctx.putImageData(img, 0, 0)
  }

  function step(k) {
    time += (k * FRAME) / 1000
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]
      b.vy += 0.06 * k
      b.x += b.vx * k
      b.y += b.vy * k
      b.life -= 0.05 * k
      if (b.life <= 0 || b.y >= H) bits.splice(i, 1)
    }
  }

  function readScroll() {
    // fully gone by the time 60% of the hero has scrolled past
    const p = Math.min(1, Math.max(0, -hero.getBoundingClientRect().top / (hero.offsetHeight * 0.6)))
    crumble(shown, p)
    shown = p
    progress = p
  }

  let last = 0
  let queued = false
  function frame(now) {
    queued = false
    readScroll()
    const animate = !reduceMotion.matches && visible && (progress < 1 || bits.length)
    if (!animate) {
      draw()
      return
    }
    queue()
    if (now - last < FRAME) return
    const k = last ? Math.min(3, (now - last) / FRAME) : 1
    last = now
    step(k)
    draw()
  }
  function queue() {
    if (queued) return
    queued = true
    requestAnimationFrame(frame)
  }

  let size = ''
  new ResizeObserver(() => {
    const box = hero.getBoundingClientRect()
    const next = `${Math.round(box.width)}x${Math.round(box.height)}`
    if (next === size) return
    size = next
    build()
    queue()
  }).observe(hero)

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) queue()
  }).observe(hero)

  addEventListener('scroll', queue, { passive: true })
  new MutationObserver(() => {
    pickPalette()
    queue()
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] })
  systemDark.addEventListener('change', () => {
    pickPalette()
    queue()
  })
  reduceMotion.addEventListener('change', queue)

  pickPalette()
}
