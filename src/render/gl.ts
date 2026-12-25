import { STRIDE } from './geometry.ts'

export type Program = {
  use: () => void
  at: (name: string) => WebGLUniformLocation | null
}

export const createProgram = (gl: WebGL2RenderingContext, vertex: string, fragment: string): Program => {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link')
  const cache = new Map<string, WebGLUniformLocation | null>()
  return {
    use: () => gl.useProgram(program),
    at: (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name))
      return cache.get(name)!
    },
  }
}

export type Mesh = {
  update: (data: Float32Array) => void
  instances: (data: Float32Array) => void
  draw: () => void
}

export const createMesh = (gl: WebGL2RenderingContext, initial: Float32Array, instanced = false): Mesh => {
  const array = gl.createVertexArray()
  const buffer = gl.createBuffer()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  const layout = [[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 1, 8]]
  for (const [index, size, offset] of layout) {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, STRIDE * 4, offset * 4)
  }
  const extra = instanced ? gl.createBuffer() : null
  if (extra) {
    gl.bindBuffer(gl.ARRAY_BUFFER, extra)
    for (const [index, size, offset] of [[4, 4, 0], [5, 1, 4]]) {
      gl.enableVertexAttribArray(index)
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, 20, offset * 4)
      gl.vertexAttribDivisor(index, 1)
    }
  }
  gl.bindVertexArray(null)
  let count = 0
  let copies = 0
  const update = (data: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
    count = data.length / STRIDE
  }
  update(initial)
  return {
    update,
    instances: (data) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, extra)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
      copies = data.length / 5
    },
    draw: () => {
      if (instanced && copies === 0) return
      gl.bindVertexArray(array)
      if (instanced) gl.drawArraysInstanced(gl.TRIANGLES, 0, count, copies)
      else gl.drawArrays(gl.TRIANGLES, 0, count)
    },
  }
}

export type Target = { framebuffer: WebGLFramebuffer; texture: WebGLTexture }

export const createColourTarget = (gl: WebGL2RenderingContext, size: number): Target => {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const framebuffer = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  return { framebuffer, texture }
}

export const createDepthTarget = (gl: WebGL2RenderingContext, size: number): Target => {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  const framebuffer = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0)
  return { framebuffer, texture }
}
