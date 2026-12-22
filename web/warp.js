const VERTEX = `
attribute vec2 position;
attribute vec2 source;
attribute float depth;
uniform vec2 size;
varying vec2 uv;
void main() {
  uv = source / size;
  vec2 clip = position / size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, clamp(depth * 2.0, -0.99, 0.99), 1.0);
}`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D image;
varying vec2 uv;
void main() {
  gl_FragColor = texture2D(image, uv);
}`;

function compile(gl, type, text) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, text);
  gl.compileShader(shader);
  return shader;
}

export function createWarp(canvas) {
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, depth: true });
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  gl.useProgram(program);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  const positionBuffer = gl.createBuffer();
  const sourceBuffer = gl.createBuffer();
  const depthBuffer = gl.createBuffer();
  const depthAttribute = gl.getAttribLocation(program, "depth");
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  const position = gl.getAttribLocation(program, "position");
  const source = gl.getAttribLocation(program, "source");
  const size = gl.getUniformLocation(program, "size");

  function draw(image, width, height, from, to, depth) {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.uniform2f(size, width, height);
    const frame = [0, 0, width, 0, 0, height, width, 0, width, height, 0, height];
    const fromAll = new Float32Array(frame.length + from.length);
    const toAll = new Float32Array(frame.length + to.length);
    fromAll.set(frame); fromAll.set(from, frame.length);
    toAll.set(frame); toAll.set(to, frame.length);
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, toAll, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, sourceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, fromAll, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(source);
    gl.vertexAttribPointer(source, 2, gl.FLOAT, false, 0, 0);
    const depthAll = new Float32Array(frame.length / 2 + depth.length);
    depthAll.fill(0.49, 0, frame.length / 2);
    depthAll.set(depth, frame.length / 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, depthBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, depthAll, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(depthAttribute);
    gl.vertexAttribPointer(depthAttribute, 1, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, toAll.length / 2);
  }

  return { draw };
}