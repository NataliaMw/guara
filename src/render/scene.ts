import { createColourTarget, createDepthTarget, createMesh, createProgram } from './gl.ts'
import type { Mesh, Program } from './gl.ts'
import * as shaders from './shaders.ts'
import { Builder, MAT } from './geometry.ts'
import { baleModel, basketModel, boardModel, featherModel, hyacinthModel, knotModel, landingModel, mangroveModel, moundModel, raftModel, ringModel } from './models.ts'
import { identity, lookAt, multiply, ortho, placed, transform, add3, mul3 } from './math.ts'
import type { Mat4, Vec3 } from './math.ts'
import { DECK, MAST_HEIGHT, MAST_X, boardLocal, boardTurn } from './shape.ts'
import { sailData, ropeData } from './rig.ts'
import { plantShores } from './shores.ts'
import type { Plant } from './shores.ts'
import { BOARDS } from '../sim/raft.ts'
import type { River } from '../sim/river.ts'
import type { Frame, Renderer } from './frame.ts'
import type { Sample } from '../sim/voyage.ts'

const SHADOW_SIZE = 1536
const TRAIL_SIZE = 1024
const TRAIL_METRES = 128
const CELL = 0.75
const CELLS = 140

type Point = { x: number; y: number; nx: number; ny: number }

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

  const empty = new Float32Array(0)
  const meshes = {
    raft: createMesh(gl, raftModel()),
    board: createMesh(gl, boardModel()),
    bale: createMesh(gl, baleModel()),
    basket: createMesh(gl, basketModel()),
    feather: createMesh(gl, featherModel()),
    landing: createMesh(gl, landingModel()),
    knot: createMesh(gl, knotModel()),
    mound: createMesh(gl, moundModel()),
    ring: createMesh(gl, ringModel()),
    sail: createMesh(gl, empty),
    ropes: createMesh(gl, empty),
    lead: createMesh(gl, empty),
    pole: createMesh(gl, empty),
  }
  const mangroves = [11, 23, 37].map((seed) => createMesh(gl, mangroveModel(seed), true))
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
  let plantedAt = { x: Infinity, y: Infinity, yaw: 0, width: 0 }

  const bake = (river: River) => {
    const { minX, minY, maxX, maxY } = river.bounds
    const top = -maxY
    const width = Math.ceil((maxX - minX) / 0.7)
    const height = Math.ceil((maxY - minY) / 0.7)
    const data = new Float32Array(width * height)
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const x = minX + ((i + 0.5) / width) * (maxX - minX)
        const z = top + ((j + 0.5) / height) * (maxY - minY)
        data[j * width + i] = river.distanceToBank({ x, y: -z })
      }
    gl.bindTexture(gl.TEXTURE_2D, field)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, width, height, 0, gl.RED, gl.FLOAT, data)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    bounds = [minX, top, maxX - minX, maxY - minY]
    plants = plantShores(river)
    plantedAt = { x: Infinity, y: Infinity, yaw: 0, width: 0 }
    bakedRiver = river
  }

  const gather = (frame: Frame) => {
    const [x, , z] = frame.camera.target
    const { width, height } = frame.view
    const seen = (p: Plant) => {
      if (Math.hypot(p.x - x, p.z - z) > 52) return false
      const at = frame.camera.project([p.x, 2, p.z])
      return at.x > -170 && at.x < width + 170 && at.y > -200 && at.y < height + 220
    }
    plants.forEach((list, variant) => {
      const near = list.filter(seen)
      const data = new Float32Array(near.length * 5)
      near.forEach((p, i) => data.set([p.x, p.y, p.z, p.size, p.turn], i * 5))
      mangroves[variant].instances(data)
    })
    plantedAt = { x, y: z, yaw: frame.heading, width }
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

  type Draw = [mesh: Mesh, model: Mat4, wetTop?: number, highlight?: number]

  const solids = (frame: Frame): Draw[] => {
    const raft = frame.raftModel
    const on = (p: Vec3, yaw = 0, size: Vec3 = [1, 1, 1]) => multiply(raft, scaled(p, yaw, size))
    const list: Draw[] = [[meshes.raft, raft]]
    BOARDS.forEach((_, i) => {
      list.push([meshes.board, on(boardLocal(i, frame.depths[i], 0), boardTurn(i)), frame.wetTops[i], frame.highlight === i ? 1 : 0])
      const load = Math.min(1, frame.loads[i])
      if (load > 0.05) {
        const water = toWater(frame, i)
        list.push([meshes.mound, on([BOARDS[i].x + water.x, DECK - 0.1, -BOARDS[i].y + water.z * 0.2], boardTurn(i), [0.46 + load * 0.2, 0.06 + load * 0.2, 0.24 + load * 0.1])])
      }
    })
    if (frame.highlight >= 0 && frame.highlight < BOARDS.length) {
      const board = BOARDS[frame.highlight]
      const breath = 1 + Math.sin(frame.time * 5) * 0.09
      list.push([meshes.ring, on([board.x, DECK + 0.16, -board.y], 0, [breath, 1, breath]), 0, 1])
    }
    for (const { item, local } of frame.cargo) {
      list.push([item.kind === 'cotton' ? meshes.bale : meshes.basket, on(local, item.slot * 0.7)])
    }
    const downwind = Math.atan2(frame.wind.y, frame.wind.x)
    const top = transform(raft, [MAST_X, MAST_HEIGHT + 0.55, 0])
    const flap = Math.sin(frame.time * 7.3) * 0.09 + Math.sin(frame.time * 12.1) * 0.05
    list.push([meshes.feather, multiply(placed(top, downwind + flap), identity())])
    for (const quay of frame.quays) list.push([meshes.landing, placed([quay.at.x, 0, -quay.at.y], quay.turn)])
    list.push([meshes.ropes, identity(), 0, frame.highlight === 7 ? 1 : 0])
    if (frame.poling) list.push([meshes.pole, identity()])
    return list
  }

  const lee = (frame: Frame) => Math.sign(-(-frame.wind.x * Math.sin(frame.heading) + frame.wind.y * Math.cos(frame.heading))) || 1

  const toWater = (frame: Frame, index: number) => {
    const c = Math.cos(frame.heading)
    const s = Math.sin(frame.heading)
    const side = -frame.current.x * s + frame.current.y * c
    return { x: 0, z: Math.sign(side || BOARDS[index].y || 1) }
  }

  const drawAll = (program: Program, frame: Frame, list: Draw[], lightPass: boolean) => {
    gl.uniform1f(program.at('u_instanced'), 0)
    gl.uniform1f(program.at('u_time'), frame.time)
    for (const [mesh, model, wetTop = 0, highlight = 0] of list) {
      gl.uniformMatrix4fv(program.at('u_model'), false, model)
      if (!lightPass) {
        gl.uniform1f(program.at('u_wetTop'), wetTop)
        gl.uniform1f(program.at('u_highlight'), highlight)
      }
      mesh.draw()
    }
    gl.uniform1f(program.at('u_instanced'), 1)
    for (const mesh of [...mangroves, ...hyacinths]) mesh.draw()
    gl.uniform1f(program.at('u_instanced'), 0)
    gl.uniformMatrix4fv(program.at('u_model'), false, identity())
    meshes.sail.draw()
  }

  const rig = (frame: Frame) => {
    meshes.sail.update(sailData(frame))
    const ropes = ropeData(frame)
    meshes.ropes.update(ropes.rig)
    meshes.lead.update(ropes.lead)
    if (!frame.poling) return
    const b = new Builder()
    const swing = Math.sin(frame.time * 2.2)
    const hand = transform(frame.raftModel, [-1.6 + swing * 0.5, DECK + 1.9, 2.3])
    const foot = transform(frame.raftModel, [0.6 - swing * 1.4, -0.4, 4.3])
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
    const points: number[] = []
    const ribbonOf = (path: Point[], width: number, alpha: number) => {
      for (let i = 0; i + 1 < path.length; i++)
        for (const [j, side] of [[i, -1], [i, 1], [i + 1, 1], [i, -1], [i + 1, 1], [i + 1, -1]]) {
          const p = path[j]
          points.push(p.x + p.nx * side * width, -(p.y + p.ny * side * width), alpha)
        }
    }
    const laneBeside = (path: Sample[], offset: number): Point[] =>
      path.map(([, x, y], i) => {
        const [, ax, ay] = path[Math.max(0, i - 2)]
        const [, bx, by] = path[Math.min(path.length - 1, i + 2)]
        const len = Math.hypot(bx - ax, by - ay) || 1
        const nx = -(by - ay) / len
        const ny = (bx - ax) / len
        return { x: x + nx * offset, y: y + ny * offset, nx, ny }
      })
    if (frame.ghost && frame.ghost.length > 1) {
      const next = frame.ghost.findIndex(([t]) => t > frame.ghostTime)
      for (const offset of [-1.9, 1.9]) {
        const lane = laneBeside(frame.ghost, offset)
        ribbonOf(lane, 0.08, 0.14)
        if (next > 0) ribbonOf(lane.slice(Math.max(0, next - 8), next + 1), 0.16, 0.3)
      }
    }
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

  const handle = (frame: Frame) => {
    const facing = Math.atan2(-(frame.camera.target[2] - frame.camera.eye[2]), frame.camera.target[0] - frame.camera.eye[0]) + Math.PI / 2
    lit.use()
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.uniform1f(lit.at('u_highlight'), frame.highlight === 7 ? 1 : 0)
    gl.uniform1f(lit.at('u_instanced'), 0)
    gl.uniformMatrix4fv(lit.at('u_model'), false, identity())
    meshes.lead.draw()
    gl.uniformMatrix4fv(lit.at('u_model'), false, placed(frame.knot, facing))
    meshes.knot.draw()
  }

  const render = (frame: Frame) => {
    if (frame.river !== bakedRiver) bake(frame.river)
    const [tx, , tz] = frame.camera.target
    const turned = Math.abs(Math.sin((frame.heading - plantedAt.yaw) / 2)) > 0.03
    if (turned || frame.view.width !== plantedAt.width || Math.hypot(tx - plantedAt.x, tz - plantedAt.y) > 2) gather(frame)
    hyacinthInstances(frame)
    rig(frame)
    paintTrail(frame)

    const centre = frame.camera.target
    const lightEye = add3(centre, mul3(frame.sun, 60))
    const light = multiply(ortho(24, 10, 120), lookAt(lightEye, centre, [0, 1, 0]))
    const list = solids(frame)
    gl.enable(gl.DEPTH_TEST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.framebuffer)
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    depth.use()
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.uniformMatrix4fv(depth.at('u_viewProj'), false, light)
    drawAll(depth, frame, list, true)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0.35, 0.3, 0.22, 1)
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
    }

    lit.use()
    common(lit)
    const splash = BOARDS.flatMap((board, i) => {
      const p = transform(frame.raftModel, [board.x, DECK, -board.y])
      return [p[0], p[2], Math.min(1, frame.loads[i])]
    })
    gl.uniform3fv(lit.at('u_splash'), splash)
    const mast = [[MAST_X, DECK, 1.5], [MAST_X, MAST_HEIGHT, 0], [MAST_X, DECK, -1.5], [MAST_X, MAST_HEIGHT, 0]].flatMap((p) => transform(frame.raftModel, p as Vec3))
    gl.uniform3fv(lit.at('u_mast'), mast)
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
    handle(frame)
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
