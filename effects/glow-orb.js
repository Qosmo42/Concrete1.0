// A small shader effect, a good starting point for your own GLSL effect.
// All inputs are listed in CONTRIBUTING.md ("Shader effects").
export default {
  name: "Glow Orb",
  author: "loopscope",
  description: "A soft orb that swells with the bass, ringed by the spectrum.",
  type: "shader",
  settings: {
    size: { type: "range", label: "Size", min: 0.1, max: 0.6, step: 0.01, default: 0.25 },
  },
  fragment: `
void main() {
  vec2 p = (uv - 0.5) * vec2(resolution.x / resolution.y, 1.0);
  float r = length(p);
  float a = atan(p.y, p.x) / 6.2831853 + 0.5;

  float radius = size * (0.8 + bass * 0.6 + beat * 0.15);
  float orb = smoothstep(radius, radius * 0.2, r);
  float ring = spectrumAt(abs(a * 2.0 - 1.0)) * 0.25;
  float edge = 0.004 / abs(r - radius - ring * radius);

  vec3 col = background;
  col += primary * orb * (0.3 + mid * 0.7);
  col += accent * edge * (0.5 + treble);
  col = max(col, texture2D(previous, uv).rgb * 0.8);   // soft trail
  gl_FragColor = vec4(col, 1.0);
}
`,
};
