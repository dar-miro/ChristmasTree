// Вікно малювання на кульці (ORN-04). Малюнок — прозорий квадрат DRAW_SIZE×DRAW_SIZE:
// це вигляд кульки спереду, у ornaments.js він накладається на передню півсферу.
import { drawPattern } from './patterns.js';

export const DRAW_SIZE = 256;

const COLORS = ['#111111', '#ffffff', '#d62839', '#f77f00', '#fcbf49',
                '#2a9d8f', '#3a86ff', '#8338ec', '#ff5fa2', '#8b5a2b'];
const MAX_HISTORY = 30;

/** Чи є на полотні хоч один намальований піксель */
export function hasInk(canvas) {
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
  return false;
}

/**
 * Відкриває вікно малювання.
 * initial — попередній малюнок (canvas) або null.
 * Повертає Promise: canvas (готовий малюнок) | null (порожньо) | undefined (скасовано).
 */
export function openDrawing({ bg, pattern, patternColor, initial }) {
  return new Promise(resolve => {
    const S = DRAW_SIZE;
    const root = document.createElement('div');
    root.id = 'draw-overlay';
    root.innerHTML = `
      <div class="dr-box">
        <h2>Малюнок на кульці</h2>
        <div class="dr-stage">
          <canvas class="dr-bg" width="${S}" height="${S}"></canvas>
          <canvas class="dr-layer" width="${S}" height="${S}"></canvas>
        </div>
        <div class="dr-hint">Це сторона кульки, що дивиться назовні від ялинки.</div>
        <div class="dr-colors"></div>
        <div class="dr-row">
          <span>Товщина</span>
          <input type="range" class="dr-size" min="2" max="30" value="8">
          <button type="button" class="dr-eraser">Гумка</button>
        </div>
        <div class="dr-row">
          <button type="button" class="dr-undo">↶ Крок назад</button>
          <button type="button" class="dr-clear">Очистити</button>
        </div>
        <div class="dr-buttons">
          <button type="button" class="dr-cancel">Скасувати</button>
          <button type="button" class="dr-ok">Готово</button>
        </div>
      </div>`;
    document.body.appendChild(root);

    const q = s => root.querySelector(s);
    const layer = q('.dr-layer');
    const g = layer.getContext('2d');
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Фон: колір кульки + орнамент
    const bgCtx = q('.dr-bg').getContext('2d');
    if (pattern) drawPattern(bgCtx, S, S, pattern, bg, patternColor, 32);
    else { bgCtx.fillStyle = bg; bgCtx.fillRect(0, 0, S, S); }

    if (initial) g.drawImage(initial, 0, 0, S, S);

    // ---------- Інструменти ----------
    let color = COLORS[0];
    let eraser = false;
    const sizeInput = q('.dr-size');

    const palette = q('.dr-colors');
    const custom = document.createElement('input');
    custom.type = 'color';
    custom.value = color;
    function syncTools() {
      palette.querySelectorAll('.sw').forEach(s => s.classList.toggle('sel', !eraser && s.dataset.c === color));
      q('.dr-eraser').classList.toggle('on', eraser);
    }
    COLORS.forEach(c => {
      const s = document.createElement('button');
      s.type = 'button';
      s.className = 'sw';
      s.dataset.c = c;
      s.style.background = c;
      s.onclick = () => { color = c; eraser = false; custom.value = c; syncTools(); };
      palette.appendChild(s);
    });
    custom.oninput = () => { color = custom.value; eraser = false; syncTools(); };
    palette.appendChild(custom);
    q('.dr-eraser').onclick = () => { eraser = !eraser; syncTools(); };
    syncTools();

    // ---------- Історія ----------
    const history = [];
    const pushHistory = () => {
      history.push(g.getImageData(0, 0, S, S));
      if (history.length > MAX_HISTORY) history.shift();
    };
    q('.dr-undo').onclick = () => { const h = history.pop(); if (h) g.putImageData(h, 0, 0); };
    q('.dr-clear').onclick = () => { pushHistory(); g.clearRect(0, 0, S, S); };

    // ---------- Малювання ----------
    let drawing = false;
    let last = null;
    const point = e => {
      const r = layer.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * S, y: ((e.clientY - r.top) / r.height) * S };
    };
    function setup() {
      g.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
      g.strokeStyle = g.fillStyle = eraser ? '#000' : color;
      g.lineWidth = parseFloat(sizeInput.value);
    }
    layer.addEventListener('pointerdown', e => {
      e.preventDefault();
      layer.setPointerCapture(e.pointerId);
      pushHistory();
      drawing = true;
      last = point(e);
      setup();
      g.beginPath();
      g.arc(last.x, last.y, g.lineWidth / 2, 0, Math.PI * 2);   // одиночний дотик = крапка
      g.fill();
    });
    layer.addEventListener('pointermove', e => {
      if (!drawing) return;
      const p = point(e);
      setup();
      g.beginPath();
      g.moveTo(last.x, last.y);
      g.lineTo(p.x, p.y);
      g.stroke();
      last = p;
    });
    const stop = () => { drawing = false; };
    layer.addEventListener('pointerup', stop);
    layer.addEventListener('pointercancel', stop);

    // ---------- Завершення ----------
    function finish(result) {
      document.removeEventListener('keydown', onKey);
      root.remove();
      resolve(result);
    }
    function onKey(e) { if (e.key === 'Escape') finish(undefined); }
    document.addEventListener('keydown', onKey);
    q('.dr-cancel').onclick = () => finish(undefined);
    q('.dr-ok').onclick = () => finish(hasInk(layer) ? layer : null);
  });
}