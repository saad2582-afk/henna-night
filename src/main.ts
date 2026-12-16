import '@fontsource/el-messiri/latin-500.css';
import '@fontsource/el-messiri/latin-700.css';
import '@fontsource/el-messiri/arabic-500.css';
import '@fontsource/el-messiri/arabic-700.css';
import './style.css';
import { App } from './app.ts';

// Block browser gestures (scroll, pinch-zoom, pull-to-refresh, double-tap zoom) on the game.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
const canvas = document.getElementById('game') as HTMLCanvasElement;
canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

void new App(canvas, document.getElementById('ui') as HTMLElement).start();
