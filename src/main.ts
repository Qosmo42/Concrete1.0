import { WebGLRenderer } from 'three';
import { Game } from './Game';
import { installAtmosphere } from './gfx/lighting';
import './ui/styles.css';

function fail(message: string): void {
  for (const el of document.querySelectorAll('.screen')) el.classList.toggle('on', el.id === 'fatal');
  document.getElementById('fatal-text')!.textContent = message;
}

async function boot(): Promise<void> {
  installAtmosphere();
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  } catch {
    fail('This game needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.');
    return;
  }
  renderer.shadowMap.enabled = true;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); renderer.setAnimationLoop(null); fail('The graphics device was reset. Reload the page to continue.'); });
  const game = new Game(renderer);
  // Opt-in handle for the automated tests and for profiling.
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { blackout: { game, renderer } });
  await game.load();
}

boot().catch((e: unknown) => {
  console.error(e);
  fail('Something went wrong while starting. Reload the page to try again.');
});
