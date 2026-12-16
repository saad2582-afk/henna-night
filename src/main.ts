// Placeholder entry (M0). The game loop arrives in M1.
import levels from './content/levels.json';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d');
if (ctx) {
  canvas.width = 360;
  canvas.height = 120;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(`Henna Night: ${levels.levels.length} levels loaded`, 10, 60);
}
