import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// All models are CC0 by Kenney (kenney.nl). They are baked into single
// vertex-coloured geometries so each kind is one draw call when instanced.
const FILES = {
  hex: ['unit-house', 'unit-mansion', 'unit-mill', 'unit-tower', 'unit-wall-tower', 'unit-ship', 'unit-ship-large'],
  town: ['fountain-round', 'lantern', 'stall-red', 'stall-green', 'cart', 'fence', 'hedge', 'banner-red', 'banner-green'],
  nature: [
    'tree_pineRoundA', 'tree_pineRoundC', 'tree_pineTallA', 'tree_pineSmallA', 'tree_default', 'tree_oak', 'tree_fat',
    'tree_detailed', 'tree_default_fall', 'tree_oak_fall', 'tree_detailed_fall', 'tree_palmTall', 'tree_palmBend',
    'rock_largeA', 'rock_largeC', 'rock_tallA', 'rock_tallC', 'stone_tallB', 'stone_largeB', 'flower_redA',
    'flower_yellowA', 'flower_purpleA', 'mushroom_redGroup', 'plant_bush', 'plant_bushLarge', 'grass_large',
    'campfire_stones', 'tent_smallOpen', 'log_stack', 'stump_round',
  ],
  pirate: ['ship-small', 'boat-row-small'],
}

const pixelCache = new WeakMap()
function getPixels(image) {
  let p = pixelCache.get(image)
  if (!p) {
    const c = document.createElement('canvas')
    c.width = image.width
    c.height = image.height
    const ctx = c.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(image, 0, 0)
    p = { data: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }
    pixelCache.set(image, p)
  }
  return p
}

// Flat palette overrides by material name: recolours the Kenney nature kit to match the art
// direction, and gives the Sketchfab models (spec/gloss materials three no longer reads) their colours.
const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace)
const PALETTE = {
  leafsGreen: srgb(0.47, 0.82, 0.32),
  leafsDark: srgb(0.2, 0.64, 0.42),
  leafsFall: srgb(0.97, 0.52, 0.16),
  woodBark: srgb(0.5, 0.32, 0.2),
  woodBarkDark: srgb(0.4, 0.25, 0.17),
  grass: srgb(0.42, 0.76, 0.3),
  dirt: srgb(0.58, 0.56, 0.62),
  stone: srgb(0.66, 0.66, 0.72),
  // houses (Sketchfab, wErTT)
  'Material.001': srgb(0.66, 0.66, 0.7), // stone
  'Material.002': srgb(0.98, 0.93, 0.8), // plaster
  'Material.003': srgb(0.4, 0.25, 0.16), // timber
  'Material.005': srgb(1.0, 0.8, 0.4), // windows
  'Material.004': srgb(0.93, 0.4, 0.45), // roofs…
  'Material.006': srgb(0.42, 0.78, 0.45),
  Material: srgb(0.62, 0.47, 0.93),
  'Material.007': srgb(0.1, 0.09, 0.11),
  'Material.008': srgb(0.56, 0.38, 0.24),
  'Material.009': srgb(0.84, 0.52, 0.46),
  'Material.010': srgb(0.98, 0.8, 0.36),
  'Material.011': srgb(0.3, 0.78, 0.74),
  // sheep (Sketchfab, isogl)
  white: srgb(0.84, 0.82, 0.78),
  black: srgb(0.14, 0.13, 0.15),
  dkbrown: srgb(0.32, 0.22, 0.17),
}

const _c = new THREE.Color()
function bakeMesh(mesh, matrix) {
  let g = mesh.geometry.clone()
  if (g.index) g = g.toNonIndexed()
  const mat = mesh.material
  const count = g.attributes.position.count
  const colors = new Float32Array(count * 3)
  const uv = g.attributes.uv
  const flat = PALETTE[mat.name]
  const px = !flat && mat.map && mat.map.image ? getPixels(mat.map.image) : null
  for (let i = 0; i < count; i++) {
    if (flat) {
      _c.copy(flat)
    } else if (px && uv) {
      let u = uv.getX(i), v = uv.getY(i)
      u -= Math.floor(u)
      v -= Math.floor(v)
      const x = Math.min(px.w - 1, Math.floor(u * px.w))
      const y = Math.min(px.h - 1, Math.floor(v * px.h))
      const o = (y * px.w + x) * 4
      _c.setRGB(px.data[o] / 255, px.data[o + 1] / 255, px.data[o + 2] / 255, THREE.SRGBColorSpace)
      _c.multiply(mat.color)
    } else {
      _c.copy(mat.color)
    }
    colors[i * 3] = _c.r
    colors[i * 3 + 1] = _c.g
    colors[i * 3 + 2] = _c.b
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', g.attributes.position)
  if (!g.attributes.normal) g.computeVertexNormals()
  out.setAttribute('normal', g.attributes.normal)
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  out.applyMatrix4(matrix)
  return out
}

function bake(root, filter = () => true, local = false) {
  root.updateMatrixWorld(true)
  const parts = []
  const I = new THREE.Matrix4()
  root.traverse((o) => {
    if (o.isMesh && filter(o)) parts.push(bakeMesh(o, local ? I : o.matrixWorld))
  })
  const g = parts.length === 1 ? parts[0] : mergeGeometries(parts, false)
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

// The Sketchfab file is one scene with 5 houses side by side: split it into 5 normalised
// geometries (footprint ≈ 1 unit, sitting on y = 0) + their window panes (used as night lights).
function splitHouses(scene, out) {
  scene.updateMatrixWorld(true)
  const items = []
  scene.traverse((o) => {
    if (!o.isMesh) return
    const g = bakeMesh(o, o.matrixWorld)
    g.computeBoundingBox()
    const c = g.boundingBox.getCenter(new THREE.Vector3())
    const size = g.boundingBox.getSize(new THREE.Vector3())
    items.push({ g, c, vol: size.x * size.y * size.z, window: o.material.name === 'Material.005' })
  })
  items.sort((a, b) => b.vol - a.vol)
  const clusters = []
  for (const it of items) {
    let best = null
    for (const cl of clusters) {
      const d = Math.hypot(it.c.x - cl.c.x, it.c.z - cl.c.z)
      if (d < 9.4 && (!best || d < best.d)) best = { cl, d }
    }
    if (best) best.cl.items.push(it)
    else clusters.push({ c: it.c.clone(), items: [it] })
  }
  clusters.filter((c) => c.items.length > 4).forEach((cl, i) => {
    const body = mergeGeometries(cl.items.filter((x) => !x.window).map((x) => x.g), false)
    const winParts = cl.items.filter((x) => x.window).map((x) => x.g)
    body.computeBoundingBox()
    const bb = body.boundingBox
    const k = 1 / Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z)
    const m = new THREE.Matrix4()
      .makeScale(k, k, k)
      .multiply(new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2))
    body.applyMatrix4(m)
    body.computeBoundingBox()
    body.computeBoundingSphere()
    out[`house-${i}`] = body
    if (winParts.length) {
      const w = mergeGeometries(winParts, false)
      w.applyMatrix4(m)
      out[`house-${i}-win`] = w
    }
  })
}

function normalised(geo, length = 1) {
  geo.computeBoundingBox()
  const bb = geo.boundingBox
  const size = bb.getSize(new THREE.Vector3())
  const k = length / Math.max(size.x, size.z)
  geo.applyMatrix4(
    new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2)),
  )
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

// Split a pack scene into one normalised geometry (height = 1, base on y = 0) per matching node.
function splitPack(scene, pattern, prefix, out, max = 99) {
  scene.updateMatrixWorld(true)
  const nodes = []
  scene.traverse((o) => {
    if (pattern.test(o.name) && !o.isMesh) nodes.push(o)
  })
  let n = 0
  for (const node of nodes) {
    if (n >= max) break
    let any = false
    node.traverse((o) => (any ||= o.isMesh))
    if (!any) continue
    const g = bake(node)
    const bb = g.boundingBox
    const h = bb.max.y - bb.min.y
    if (h < 1e-4) continue
    const k = 1 / h
    g.applyMatrix4(
      new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2)),
    )
    g.computeBoundingBox()
    g.computeBoundingSphere()
    g.userData.aspect = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / h
    out[`${prefix}-${n++}`] = g
  }
  out[`${prefix}-count`] = n
}

// Autumn copy of a tree: greens become oranges / reds.
function autumnize(geo, seed) {
  const g = geo.clone()
  const c = g.attributes.color.clone()
  const warm = [srgb(0.98, 0.55, 0.14), srgb(0.93, 0.3, 0.16), srgb(1.0, 0.76, 0.2)][seed % 3]
  for (let i = 0; i < c.count; i++) {
    const r = c.getX(i), gg = c.getY(i), b = c.getZ(i)
    if (gg > r * 1.08 && gg > b * 1.08) {
      const l = gg / 0.45
      c.setXYZ(i, warm.r * l, warm.g * l, warm.b * l)
    }
  }
  g.setAttribute('color', c)
  return g
}

function heightNormalised(geo) {
  geo.computeBoundingBox()
  const bb = geo.boundingBox
  const k = 1 / (bb.max.y - bb.min.y)
  geo.applyMatrix4(
    new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2)),
  )
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

let promise = null
export function loadAssets() {
  if (promise) return promise
  const loader = new GLTFLoader()
  const jobs = []
  const out = {}
  for (const [kit, names] of Object.entries(FILES)) {
    for (const name of names) {
      jobs.push(
        loader.loadAsync(`/models/${kit}/${name}.glb`).then((gltf) => {
          if (name === 'unit-mill') {
            out['mill-body'] = bake(gltf.scene, (o) => o.name !== 'rotate-x')
            const blades = gltf.scene.getObjectByName('rotate-x')
            out['mill-blades'] = bake(gltf.scene, (o) => o.name === 'rotate-x', true)
            out['mill-pivot'] = blades.position.clone()
          } else {
            out[name] = bake(gltf.scene)
          }
        }),
      )
    }
  }
  jobs.push(loader.loadAsync('/models/sketchfab/village_houses.glb').then((gltf) => splitHouses(gltf.scene, out)))
  jobs.push(loader.loadAsync('/models/sketchfab/sheep.glb').then((gltf) => (out.sheep = normalised(bake(gltf.scene)))))
  const sk = (f) => loader.loadAsync(`/models/sketchfab/${f}.glb`)
  jobs.push(sk('tree_pack').then((g) => splitPack(g.scene, /^SM_FreeTree_/, 'pine', out)))
  jobs.push(
    sk('nature_pack').then((g) => {
      splitPack(g.scene, /^Tree/, 'leafy', out, 8)
      for (let i = 0; i < out['leafy-count']; i++) out[`fall-${i}`] = autumnize(out[`leafy-${i}`], i)
    }),
  )
  jobs.push(sk('coconut_tree').then((g) => (out.palm = heightNormalised(bake(g.scene)))))
  jobs.push(sk('whale').then((g) => (out.whale = normalised(bake(g.scene, (o) => !/transp/.test(o.material.name))))))
  jobs.push(sk('robot').then((g) => (out.robot = heightNormalised(bake(g.scene)))))
  jobs.push(sk('starship').then((g) => (out.starship = normalised(bake(g.scene)))))
  jobs.push(sk('camel').then((g) => (out.camel = heightNormalised(bake(g.scene)))))
  promise = Promise.all(jobs).then(() => out)
  return promise
}
