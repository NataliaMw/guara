import { createColourTarget, createDepthTarget, createMesh, createProgram } from './gl.ts'
import type { Mesh, Program } from './gl.ts'
import * as shaders from './shaders.ts'
import { Builder, MAT } from './geometry.ts'
import { HILL, baleModel, basketModel, boardModel, chapelModel, dugoutModel, heronModel, hillHeight, hillModel, houseModel, hyacinthModel, knotModel, landingModel, mangroveModel, raftModel, ringModel, slotModel, swirlModel } from './models.ts'
import { identity, lookAt, multiply, ortho, placed, transform, add3, mul3 } from './math.ts'
import type { Mat4, Vec3 } from './math.ts'
import { BOARD_LENGTH, DECK, MAST_HEIGHT, MAST_X, boardLocal, boardTurn, submerged } from './shape.ts'
import { sailData, ropeData, pennantData } from './rig.ts'
import { MANGROVE_SEEDS, plantShores } from './shores.ts'
import type { Plant } from './shores.ts'
import { creekDistance, placesOf } from './places.ts'
import type { Places, Spot } from './places.ts'
import { ghostFoam } from './ghost.ts'
import { valueNoise } from '../sim/random.ts'
import { BOARDS } from '../sim/raft.ts'
import type { River } from '../sim/river.ts'
import type { Frame, Renderer } from './frame.ts'

const SHADOW_SIZE = 1024
const TRAIL_SIZE = 1024
const TRAIL_METRES = 128
const CELL = 0.75
const CELLS = 140

const scaled = (position: Vec3, yaw: number, size: Vec3): Mat4 => {
  const m = placed(position, yaw)
  return multiply(m, new Float32Array([size[0], 0, 0, 0, 0, size[1], 0, 0, 0, 0, size[2], 0, 0, 0, 0, 1]))
}

const gridData = (): Float32Array => {
  const data = new Float32Array(CELLS * CELLS * 12)
  let k = 0
  for (let i = 0; i < CELLS; i++)
    for (let j = 0; j < CELLS; j++)
      for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        data[k++] = (i + a - CELLS / 2) * CELL
        data[k++] = (j + b - CELLS / 2) * CELL
      }
  return data
}

export const createScene = (canvas: HTMLCanvasElement): Renderer | null => {
  const context = canvas.getContext('webgl2', { antialias: window.devicePixelRatio < 1.5, alpha: false, powerPreference: 'high-performance' })
  if (!context) return null
  const gl: WebGL2RenderingContext = context
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  gl.getExtension('OES_texture_float_linear')

  const lit = createProgram(gl, shaders.LIT_VERTEX, shaders.LIT_FRAGMENT)
  const depth = createProgram(gl, shaders.DEPTH_VERTEX, shaders.DEPTH_FRAGMENT)
  const ground = createProgram(gl, shaders.GROUND_VERTEX, shaders.GROUND_FRAGMENT)
  const stamp = createProgram(gl, shaders.STAMP_VERTEX, shaders.STAMP_FRAGMENT)
  const copy = createProgram(gl, shaders.COPY_VERTEX, shaders.COPY_FRAGMENT)
  const ribbon = createProgram(gl, shaders.RIBBON_VERTEX, shaders.RIBBON_FRAGMENT)
  const section = createProgram(gl, shaders.SECTION_VERTEX, shaders.SECTION_FRAGMENT)

  const grain = gl.createTexture()
  gl.activeTexture(gl.TEXTURE3)
  gl.bindTexture(gl.TEXTURE_2D, grain)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 65536 }, (_, i) => valueNoise((i % 256) * 17.13, Math.floor(i / 256) * 31.71) * 255))
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.activeTexture(gl.TEXTURE0)
  for (const program of [lit, ground, ribbon, section]) {
    program.use()
    gl.uniform1i(program.at('u_noise'), 3)
  }

  const sectionArray = gl.createVertexArray()
  gl.bindVertexArray(sectionArray)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0)

  const empty = new Float32Array(0)
  const meshes = {
    raft: createMesh(gl, raftModel()),
    board: createMesh(gl, boardModel()),
    bale: createMesh(gl, baleModel()),
    basket: createMesh(gl, basketModel()),
    pennant: createMesh(gl, empty),
    landing: createMesh(gl, landingModel()),
    knot: createMesh(gl, knotModel()),
    slot: createMesh(gl, slotModel()),
    swirl: createMesh(gl, swirlModel()),
    hill: createMesh(gl, hillModel()),
    chapel: createMesh(gl, chapelModel()),
    dugout: createMesh(gl, dugoutModel()),
    standing: createMesh(gl, heronModel(0, false)),
    flying: createMesh(gl, empty),
    ring: createMesh(gl, ringModel()),
    sail: createMesh(gl, empty),
    ropes: createMesh(gl, empty),
    lead: createMesh(gl, empty),
    pole: createMesh(gl, empty),
  }
  const mangroves = MANGROVE_SEEDS.map((seed, variant) => createMesh(gl, mangroveModel(seed, variant), true))
  const houses = [2, 9, 13].map((seed) => createMesh(gl, houseModel(seed)))
  const hyacinths = [3, 8].map((seed) => createMesh(gl, hyacinthModel(seed), true))

  const gridArray = gl.createVertexArray()
  gl.bindVertexArray(gridArray)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, gridData(), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0)

  const stampArray = gl.createVertexArray()
  const stampBuffer = gl.createBuffer()
  gl.bindVertexArray(stampArray)
  gl.bindBuffer(gl.ARRAY_BUFFER, stampBuffer)
  for (const [index, size, offset] of [[0, 4, 0], [1, 2, 4]]) {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, 24, offset * 4)
  }

  const ribbonArray = gl.createVertexArray()
  const ribbonBuffer = gl.createBuffer()
  gl.bindVertexArray(ribbonArray)
  gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuffer)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0)
  gl.bindVertexArray(null)

  const shadow = createDepthTarget(gl, SHADOW_SIZE)
  let trail = [createColourTarget(gl, TRAIL_SIZE), createColourTarget(gl, TRAIL_SIZE)]
  let trailCentre = { x: 0, y: 0 }
  let ticks = 0

  const field = gl.createTexture()
  let bakedRiver: River | null = null
  let bounds = [0, 0, 1, 1]
  let plants: Plant[][] = [[], [], []]
  let plantedAt = { x: Infinity, y: Infinity, yaw: 0, width: 0, reach: 0 }
  let places: Places
  let startled: (number | null)[] = []
  let lightDrawn: Mat4 = identity()
  let frames = 0

  const bake = (river: River, voyage: number) => {
    places = placesOf(river, voyage)
    startled = places.herons.map(() => null)
    const { minX, minY, maxX, maxY } = river.bounds
    const top = -maxY
    const width = Math.ceil((maxX - minX) / 0.7)
    const height = Math.ceil((maxY - minY) / 0.7)
    const data = new Float32Array(width * height)
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const x = minX + ((i + 0.5) / width) * (maxX - minX)
        const z = top + ((j + 0.5) / height) * (maxY - minY)
        const at = { x, y: -z }
        const dry = river.distanceToBank(at)
        data[j * width + i] = dry > 0 ? Math.min(dry, ...places.creeks.map((creek) => creekDistance(creek, at))) : dry
      }
    gl.bindTexture(gl.TEXTURE_2D, field)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, width, height, 0, gl.RED, gl.FLOAT, data)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    bounds = [minX, top, maxX - minX, maxY - minY]
    plants = plantShores(river, places)
    plantedAt = { x: Infinity, y: Infinity, yaw: 0, width: 0, reach: 0 }
    frames = 0
    bakedRiver = river
  }

  const reachFor = (frame: Frame) => (frame.camera.eye[1] < 16 ? 150 : 52)

  const gather = (frame: Frame) => {
    const [x, , z] = frame.camera.target
    const { width, height } = frame.view
    const seen = (p: Plant) => {
      if (Math.hypot(p.x - x, p.z - z) > reachFor(frame)) return false
      if (reachFor(frame) > 52) return true
      const at = frame.camera.project([p.x, 2, p.z])
      return at.x > -170 && at.x < width + 170 && at.y > -200 && at.y < height + 220
    }
    plants.forEach((list, variant) => {
      const near = list.filter(seen)
      const data = new Float32Array(near.length * 5)
      near.forEach((p, i) => data.set([p.x, p.y, p.z, p.size, p.turn], i * 5))
      mangroves[variant].instances(data)
    })
    plantedAt = { x, y: z, yaw: frame.heading, width, reach: reachFor(frame) }
  }

  const clearTrail = () => {
    for (const target of trail) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
  }

  const paintTrail = (frame: Frame) => {
    ticks += 1
    const at = { x: frame.raft.x - frame.flowDrift.x, y: -frame.raft.y - frame.flowDrift.y }
    const moved = Math.hypot(at.x - trailCentre.x, at.y - trailCentre.y) > 24
    const fading = ticks % 14 === 0
    gl.viewport(0, 0, TRAIL_SIZE, TRAIL_SIZE)
    gl.disable(gl.DEPTH_TEST)
    if (moved || fading) {
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, trail[1].framebuffer)
      copy.use()
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, trail[0].texture)
      gl.uniform1i(copy.at('u_source'), 0)
      const next = moved ? at : trailCentre
      gl.uniform2f(copy.at('u_offset'), (next.x - trailCentre.x) / TRAIL_METRES, (next.y - trailCentre.y) / TRAIL_METRES)
      gl.uniform1f(copy.at('u_fade'), fading ? 1.2 / 255 : 0)
      gl.bindVertexArray(null)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      trailCentre = next
      trail = [trail[1], trail[0]]
    }
    if (frame.stamps.length) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, trail[0].framebuffer)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      stamp.use()
      gl.uniform3f(stamp.at('u_trailWindow'), trailCentre.x, trailCentre.y, TRAIL_METRES)
      gl.bindVertexArray(stampArray)
      gl.bindBuffer(gl.ARRAY_BUFFER, stampBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(frame.stamps), gl.DYNAMIC_DRAW)
      gl.drawArrays(gl.POINTS, 0, frame.stamps.length / 6)
      gl.disable(gl.BLEND)
    }
    gl.enable(gl.DEPTH_TEST)
  }

  type Draw = [mesh: Mesh, model: Mat4, wetTop?: number, highlight?: number, cutBelow?: number]

  const solids = (frame: Frame): Draw[] => {
    const raft = frame.raftModel
    const on = (p: Vec3, yaw = 0, size: Vec3 = [1, 1, 1]) => multiply(raft, scaled(p, yaw, size))
    const list: Draw[] = [[meshes.raft, raft, 0, 0, 1.1]]
    BOARDS.forEach((board, i) => {
      list.push([meshes.board, on(boardLocal(i, frame.depths[i], 0), boardTurn(i)), frame.wetTops[i], frame.highlight === i ? 1 : 0, frame.close?.index === i ? -100 : 100])
      const depth = frame.depths[i]
      const load = Math.min(1, frame.loads[i])
      if (depth < 0.06) return
      const at: Vec3 = [board.x, DECK + 0.005, -board.y]
      const swell = 1.15 + depth * 0.45 + load * 0.3
      list.push([meshes.slot, on(at, boardTurn(i), [swell, 1, swell * 1.25]), 0, 0, 100])
      const pulse = 1 + Math.sin(frame.time * 6 + i) * 0.04
      if (!frame.close) list.push([meshes.swirl, on([at[0], DECK + 0.03, at[2]], 0, [(0.8 + load * 0.75) * pulse, 0.3 + depth * 0.35 + load * 0.6, (1 + depth * 0.45 + load * 0.45) * pulse]), 0, 0, 100])
    })
    const ring = frame.beckon ?? (frame.highlight >= 0 && frame.highlight < BOARDS.length ? frame.highlight : null)
    if (ring !== null && !frame.close) {
      const board = BOARDS[ring]
      const breath = frame.beckon === null ? 1 + Math.sin(frame.time * 5) * 0.09 : 0.8 + ((frame.time * 0.8) % 1) * 0.7
      list.push([meshes.ring, on([board.x, DECK + 0.16, -board.y], 0, [breath, 0.6, breath]), 0, 1])
    }
    for (const { item, local } of frame.cargo) {
      list.push([item.kind === 'cotton' ? meshes.bale : meshes.basket, on(local, item.slot * 0.7)])
    }
    list.push([meshes.pennant, identity()])
    for (const quay of frame.quays) list.push([meshes.landing, placed([quay.at.x, 0, -quay.at.y], quay.turn)])
    list.push([meshes.ropes, identity(), 0, frame.highlight === 7 ? 1 : 0])
    if (frame.poling) list.push([meshes.pole, identity()])
    scenery(frame, list)
    return list
  }

  const stand = (spot: Spot, y: number, size = 1) => scaled([spot.x, y, -spot.y], spot.turn, [size, size, size])

  const scenery = (frame: Frame, list: Draw[]) => {
    const near = (p: { x: number; y: number }, reach = reachFor(frame)) => Math.hypot(p.x - frame.raft.x, p.y - frame.raft.y) < reach
    if (places.hill && near(places.hill, 160)) {
      const hill = places.hill
      list.push([meshes.hill, placed([hill.x, 0, -hill.y], 0), 0, 0, 100])
      list.push([meshes.chapel, placed([hill.x, hillHeight(0, 0) - 0.4, -hill.y], places.chapel!.turn), 0, 0, 100])
      for (let i = 0; i < 26; i++) {
        const angle = -1.75 + (i % 13) * 0.29 + (i > 12 ? 0.14 : 0)
        const radius = HILL.radius * (i > 12 ? 0.82 : 0.6) + Math.sin(i * 7.3) * 1.1
        const x = Math.cos(angle) * radius
        const z = Math.sin(angle) * radius
        list.push([houses[i % houses.length], scaled([hill.x + x, hillHeight(x, z) - 0.9, -hill.y + z], Math.PI - angle + Math.PI / 2, [0.8, 0.8, 0.8]), 0, 0, 100])
      }
    }
    places.houses.forEach((house, i) => {
      if (near(house)) list.push([houses[i % houses.length], stand(house, Math.min(0.55, house.inland * 0.15), 0.95), 0, 0, 100])
    })
    for (const dugout of places.dugouts)
      if (near(dugout)) list.push([meshes.dugout, stand(dugout, Math.sin(frame.time * 1.4 + dugout.x) * 0.03), 0, 0, 100])
    places.herons.forEach((heron, i) => {
      if (startled[i] === null && near(heron, 17)) startled[i] = frame.time
      const since = startled[i] === null ? 0 : frame.time - startled[i]!
      if (since === 0) {
        if (near(heron)) list.push([meshes.standing, stand(heron, 0.75, 1.15), 0, 0, 100])
        return
      }
      if (since > 9 || since < 0) return
      const away = Math.atan2(heron.y - frame.raft.y, heron.x - frame.raft.x) + 0.5
      const gone = since * since * 0.35 + since * 2.2
      list.push([meshes.flying, scaled([heron.x + Math.cos(away) * gone, 0.8 + Math.min(since * 1.5, 7), -(heron.y + Math.sin(away) * gone)], away, [1.35, 1.35, 1.35]), 0, 0, 100])
    })
  }

  const lee = (frame: Frame) => Math.sign(-(-frame.wind.x * Math.sin(frame.heading) + frame.wind.y * Math.cos(frame.heading))) || 1

  const drawAll = (program: Program, frame: Frame, list: Draw[], lightPass: boolean) => {
    gl.uniform1f(program.at('u_instanced'), 0)
    gl.uniform1f(program.at('u_time'), frame.time)
    for (const [mesh, model, wetTop = 0, highlight = 0, cutBelow = 1.1] of list) {
      gl.uniformMatrix4fv(program.at('u_model'), false, model)
      if (!lightPass) {
        gl.uniform1f(program.at('u_cutBelow'), cutBelow)
        gl.uniform1f(program.at('u_wetTop'), wetTop)
        gl.uniform1f(program.at('u_highlight'), highlight)
      }
      mesh.draw()
    }
    if (!lightPass) gl.uniform1f(program.at('u_cutBelow'), 100)
    gl.uniform1f(program.at('u_instanced'), 1)
    for (const mesh of [...mangroves, ...hyacinths]) mesh.draw()
    gl.uniform1f(program.at('u_instanced'), 0)
    gl.uniformMatrix4fv(program.at('u_model'), false, identity())
    if (lightPass) meshes.sail.draw()
  }

  const rig = (frame: Frame) => {
    meshes.sail.update(sailData(frame))
    const ropes = ropeData(frame)
    meshes.ropes.update(ropes.rig)
    meshes.lead.update(ropes.lead)
    meshes.pennant.update(pennantData(frame))
    if (startled.some((at) => at !== null)) meshes.flying.update(heronModel(frame.time * 8, true))
    if (!frame.poling) return
    const b = new Builder()
    const swing = Math.sin(frame.time * 2.2)
    const hand = transform(frame.raftModel, [-1.6 + swing * 0.5, DECK + 1.9, frame.mudSide * 2.3])
    const foot = transform(frame.raftModel, [0.6 - swing * 1.4, -0.4, frame.mudSide * 4.3])
    b.tube([add3(hand, mul3([hand[0] - foot[0], hand[1] - foot[1], hand[2] - foot[2]], 0.2)), foot], () => 0.06, 7, MAT.wood)
    meshes.pole.update(b.build())
  }

  const hyacinthInstances = (frame: Frame) => {
    const count = frame.hyacinth.length / 5
    hyacinths.forEach((mesh, v) => {
      const data: number[] = []
      for (let i = v; i < count; i += 2) data.push(...frame.hyacinth.subarray(i * 5, i * 5 + 5))
      mesh.instances(new Float32Array(data))
    })
  }

  const paintGhost = (frame: Frame) => {
    const points = frame.ghost ? ghostFoam(frame.ghost, frame.ghostTime) : []
    if (!points.length) return
    ribbon.use()
    gl.uniformMatrix4fv(ribbon.at('u_viewProj'), false, frame.camera.viewProj)
    gl.uniform1f(ribbon.at('u_time'), frame.time)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    gl.bindVertexArray(ribbonArray)
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.DYNAMIC_DRAW)
    gl.drawArrays(gl.TRIANGLES, 0, points.length / 3)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
  }

  const paintSection = (frame: Frame) => {
    const close = frame.close
    if (!close) return
    const board = BOARDS[close.index]
    const foot = transform(frame.raftModel, [board.x, DECK, -board.y])
    const origin: Vec3 = [close.cut[0] * close.cut[2], 0, close.cut[1] * close.cut[2]]
    const along: Vec3 = [-close.cut[1], 0, close.cut[0]]
    const slide = (foot[0] - origin[0]) * along[0] + (foot[2] - origin[2]) * along[2]
    const flow = frame.current.x - frame.velocity.x
    const stream = flow * along[0] - (frame.current.y - frame.velocity.y) * along[2]
    section.use()
    gl.uniformMatrix4fv(section.at('u_viewProj'), false, frame.camera.viewProj)
    gl.uniform3fv(section.at('u_origin'), [origin[0] + along[0] * slide, 0, origin[2] + along[2] * slide])
    gl.uniform3fv(section.at('u_along'), along)
    gl.uniform1f(section.at('u_time'), frame.time)
    gl.uniform1f(section.at('u_show'), Math.min(1, close.amount * 1.6))
    gl.uniform4f(section.at('u_blade'), 0, DECK - submerged(frame.depths[close.index]), Math.min(1, frame.loads[close.index]), stream < 0 ? -1 : 1)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    gl.bindVertexArray(sectionArray)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
    gl.depthMask(true)
    paintBlade(frame, close.index)
    gl.disable(gl.BLEND)
  }

  const paintBlade = (frame: Frame, index: number) => {
    lit.use()
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.uniform1f(lit.at('u_under'), 1)
    gl.uniform1f(lit.at('u_cutBelow'), -100)
    gl.uniform1f(lit.at('u_instanced'), 0)
    gl.uniform1f(lit.at('u_wetTop'), frame.wetTops[index])
    gl.uniform1f(lit.at('u_highlight'), 0)
    gl.uniformMatrix4fv(lit.at('u_model'), false, multiply(frame.raftModel, scaled(boardLocal(index, frame.depths[index], 0), boardTurn(index), [1, 1, 1])))
    meshes.board.draw()
    gl.uniform1f(lit.at('u_under'), 0)
  }

  const handle = (frame: Frame) => {
    const facing = Math.atan2(-(frame.camera.target[2] - frame.camera.eye[2]), frame.camera.target[0] - frame.camera.eye[0]) + Math.PI / 2
    lit.use()
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.uniform4f(lit.at('u_cut'), 0, 0, 0, 0)
    gl.uniform1f(lit.at('u_highlight'), frame.highlight === 7 ? 1 : 0)
    gl.uniform1f(lit.at('u_instanced'), 0)
    gl.uniformMatrix4fv(lit.at('u_model'), false, identity())
    meshes.lead.draw()
    gl.uniformMatrix4fv(lit.at('u_model'), false, placed(frame.knot, facing))
    meshes.knot.draw()
  }

  const render = (frame: Frame) => {
    if (frame.river !== bakedRiver) bake(frame.river, frame.voyage)
    const [tx, , tz] = frame.camera.target
    const turned = Math.abs(Math.sin((frame.heading - plantedAt.yaw) / 2)) > 0.03
    if (turned || frame.view.width !== plantedAt.width || reachFor(frame) !== plantedAt.reach || Math.hypot(tx - plantedAt.x, tz - plantedAt.y) > 2) gather(frame)
    hyacinthInstances(frame)
    rig(frame)
    paintTrail(frame)

    const centre = frame.camera.target
    const lightEye = add3(centre, mul3(frame.sun, 60))
    const list = solids(frame)
    gl.enable(gl.DEPTH_TEST)
    if (frames++ % 2 === 0) {
      lightDrawn = multiply(ortho(24, 10, 120), lookAt(lightEye, centre, [0, 1, 0]))
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.framebuffer)
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      depth.use()
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, null)
      gl.uniformMatrix4fv(depth.at('u_viewProj'), false, lightDrawn)
      drawAll(depth, frame, list, true)
    }
    const light = lightDrawn

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0.79, 0.71, 0.58, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, field)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, trail[0].texture)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, shadow.texture)

    const common = (program: Program) => {
      gl.uniformMatrix4fv(program.at('u_viewProj'), false, frame.camera.viewProj)
      gl.uniformMatrix4fv(program.at('u_light'), false, light)
      gl.uniform1i(program.at('u_shadow'), 2)
      gl.uniform3fv(program.at('u_eye'), frame.camera.eye)
      gl.uniform3fv(program.at('u_sun'), frame.sun)
      gl.uniform3fv(program.at('u_sunColor'), frame.sunColour)
      gl.uniform1f(program.at('u_time'), frame.time)
      gl.uniform4fv(program.at('u_cut'), frame.close ? [...frame.close.cut, 1] : [0, 0, 0, 0])
      gl.uniform1f(program.at('u_tide'), frame.tide)
    }

    lit.use()
    common(lit)
    const splash = BOARDS.flatMap((board, i) => {
      const p = transform(frame.raftModel, [board.x, DECK, -board.y])
      return [p[0], p[2], Math.min(1, Math.max(frame.loads[i], frame.depths[i] * 0.62))]
    })
    gl.uniform3fv(lit.at('u_splash'), splash)
    const mast = [[MAST_X, DECK, 1.5], [MAST_X, MAST_HEIGHT, 0], [MAST_X, DECK, -1.5], [MAST_X, MAST_HEIGHT, 0]].flatMap((p) => transform(frame.raftModel, p as Vec3))
    gl.uniform3fv(lit.at('u_mast'), mast)
    const ratio = canvas.width / frame.view.width
    const device = (p: Vec3) => {
      const q = frame.camera.project(transform(frame.raftModel, p))
      return [q.x * ratio, canvas.height - q.y * ratio]
    }
    gl.uniform4fv(lit.at('u_see'), BOARDS.flatMap((_, i) => [
      ...device(boardLocal(i, frame.depths[i], BOARD_LENGTH * 0.55)),
      ...device(boardLocal(i, frame.depths[i], BOARD_LENGTH + 0.3)),
    ]))
    gl.uniform1f(lit.at('u_seeRadius'), Math.hypot(...device([0, DECK, 0.45]).map((v, k) => v - device([0, DECK, -0.45])[k])))
    gl.uniform3fv(lit.at('u_clear'), transform(frame.raftModel, [0, 1, 0]))
    gl.uniform1f(lit.at('u_clearing'), reachFor(frame) > 52 ? 0 : 1)
    gl.uniform1f(lit.at('u_nearFade'), reachFor(frame) > 52 ? (frame.close ? 0 : 30) : 0)
    gl.uniform1f(lit.at('u_under'), 0)
    gl.uniform3f(lit.at('u_raftAt'), frame.raft.x, -frame.raft.y, frame.heading)
    drawAll(lit, frame, list, false)

    ground.use()
    common(ground)
    gl.uniform1i(ground.at('u_field'), 0)
    gl.uniform1i(ground.at('u_trail'), 1)
    gl.uniform4fv(ground.at('u_bounds'), bounds)
    gl.uniform2f(ground.at('u_centre'), Math.round(centre[0] / CELL) * CELL, Math.round(centre[2] / CELL) * CELL)
    gl.uniform3f(ground.at('u_trailWindow'), trailCentre.x, trailCentre.y, TRAIL_METRES)
    gl.uniform2f(ground.at('u_wind'), frame.wind.x, -frame.wind.y)
    gl.uniform2f(ground.at('u_windDrift'), frame.windDrift.x, -frame.windDrift.y)
    gl.uniform4fv(ground.at('u_gusts'), frame.gusts.flatMap((g) => [g.x, -g.y, g.radius, g.strength]))
    gl.uniform2f(ground.at('u_flow'), frame.flowAxis.x, -frame.flowAxis.y)
    gl.uniform2f(ground.at('u_flowDrift'), frame.flowDrift.x, frame.flowDrift.y)
    gl.uniform3f(ground.at('u_raft'), frame.raft.x, -frame.raft.y, frame.heading)
    gl.uniform1f(ground.at('u_speed'), frame.speed)
    gl.uniform4fv(ground.at('u_heaps'), BOARDS.flatMap((board, i) => {
      const p = transform(frame.raftModel, [board.x, 0, lee(frame) * 2.35])
      return [p[0], p[2], Math.min(1, frame.loads[i]), Math.atan2(-Math.sin(frame.heading), Math.cos(frame.heading))]
    }))
    gl.bindVertexArray(gridArray)
    gl.drawArrays(gl.TRIANGLES, 0, CELLS * CELLS * 6)
    paintGhost(frame)
    lit.use()
    gl.uniform1f(lit.at('u_cutBelow'), 1.1)
    gl.uniform1f(lit.at('u_instanced'), 0)
    gl.uniformMatrix4fv(lit.at('u_model'), false, identity())
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    meshes.sail.draw()
    gl.disable(gl.BLEND)
    paintSection(frame)
    if (!frame.close && reachFor(frame) <= 52) handle(frame)
  }

  return {
    name,
    render,
    resize: (view, ratio) => {
      canvas.width = Math.round(view.width * ratio)
      canvas.height = Math.round(view.height * ratio)
    },
    reset: () => {
      clearTrail()
      bakedRiver = null
    },
  }
}
