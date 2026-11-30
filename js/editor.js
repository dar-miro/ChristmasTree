// Редактор прикраси: 3D-превʼю з малюванням і написами + панель налаштувань
// (CREATE-01…03, 06, 07, 08, ORN-02…06) + вибір місця.
import { createOrnament, uploadTexture, friendlyError } from './supabase.js';
import { PATTERNS, drawPattern } from './patterns.js';
import { SHAPES, SHAPE_IDS, TEX_W, TEX_H } from './shapes.js';
import { FONTS, paintBase, paintSegment, replayStrokes, compose, canvasToBlob, loadFonts } from './art.js';
import { createPreview } from './preview3d.js';

const COLORS = ['#d62839', '#f77f00', '#fcbf49', '#2a9d8f', '#3a86ff', '#8338ec', '#ff5fa2', '#f1f1f1'];
const PATTERN_COLORS = ['#ffffff', '#fcbf49', '#1d3557', '#d62839', '#2a9d8f', '#111111'];
const INK_COLORS = ['#ffffff', '#fcbf49', '#d62839', '#ff5fa2', '#3a86ff', '#2a9d8f', '#1d3557', '#111111'];
const BRUSHES = [{ size: 8, name: 'Тонкий' }, { size: 18, name: 'Середній' }, { size: 38, name: 'Широкий' }];
const MAX_TEXTS = 4;

const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const SHAPE_ICONS = {
  ball: svg('<circle cx="12" cy="14" r="8"/><path d="M10 6V3.500h4V6"/>'),
  star: svg('<path d="M12 3l2.600 5.900 6.400.600-4.800 4.300 1.400 6.300L12 16.800l-5.600 3.300 1.400-6.300L3 9.500l6.400-.600z"/>'),
  heart: svg('<path d="M12 20C7 16.500 3.500 13.200 3.500 9.300a4.300 4.300 0 0 1 8.500-1.100 4.300 4.300 0 0 1 8.500 1.100c0 3.900-3.500 7.200-8.500 10.700z"/>'),
  bell: svg('<path d="M4 18c3-2 2-6 3-9.500C8 5.500 10 5 12 5s4 .500 5 3.500c1 3.500 0 7.500 3 9.500z"/><path d="M10 20.500a2 2 0 0 0 4 0M12 5V3"/>'),
  gift: svg('<path d="M5 10h14v10H5zM4 7h16v3H4zM12 7v13M12 7C9 7 7.500 3.500 10 3.500S12 7 12 7s-.500-3.500 2-3.500S15 7 12 7"/>'),
};
const TABS = [
  { id: 'look', name: 'Вигляд' },
  { id: 'draw', name: 'Малюнок' },
  { id: 'text', name: 'Напис' },
  { id: 'sign', name: 'Підпис' },
];

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = TEX_W;
  c.height = TEX_H;
  return c;
}

/**
 * pickSlot(previewRow) → Promise<індекс місця з 0 | null>
 * onSlotTaken() — викликається, якщо обране місце встигли зайняти.
 */
export function initEditor({ onCreated, pickSlot, onSlotTaken }) {
  const btn = document.createElement('button');
  btn.id = 'create-btn';
  btn.className = 'hidden';
  btn.textContent = 'Створити прикрасу';

  const modal = document.createElement('div');
  modal.id = 'editor';
  modal.className = 'hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'ed-title');
  modal.innerHTML = `
    <form id="ed-form" autocomplete="off" novalidate>
      <section class="ed-stage">
        <canvas id="ed-preview" tabindex="0" aria-label="Ваша прикраса. Стрілки на клавіатурі обертають її."></canvas>
        <p id="ed-hint" aria-live="polite"></p>
        <button type="button" id="ed-front">Повернути лицем</button>
      </section>
      <section class="ed-panel">
        <header>
          <h2 id="ed-title">Нова прикраса</h2>
          <button type="button" id="ed-close" aria-label="Закрити">${svg('<path d="M6 6l12 12M18 6L6 18"/>')}</button>
        </header>
        <div class="ed-tabs" role="tablist">
          ${TABS.map(t => `<button type="button" role="tab" data-tab="${t.id}" id="ed-tab-${t.id}" aria-controls="ed-pane-${t.id}">${t.name}</button>`).join('')}
        </div>
        <div class="ed-body">
          <div class="ed-pane" id="ed-pane-look" role="tabpanel" aria-labelledby="ed-tab-look">
            <h3>Форма</h3>
            <div id="ed-shapes" class="ed-tiles ed-shapes">
              ${SHAPE_IDS.map(id => `<button type="button" data-shape="${id}">${SHAPE_ICONS[id]}<span>${SHAPES[id].name}</span></button>`).join('')}
            </div>
            <p id="ed-shape-note" class="hidden">Малюнок і напис у кожної форми свої. Опублікується те, що видно зараз.</p>
            <h3>Колір прикраси</h3>
            <div id="ed-colors" class="palette"></div>
            <h3>Орнамент</h3>
            <div id="ed-pat" class="ed-tiles ed-patterns"></div>
            <div id="ed-pcolor-wrap" class="hidden">
              <h3>Колір орнаменту</h3>
              <div id="ed-pcolors" class="palette"></div>
            </div>
          </div>

          <div class="ed-pane" id="ed-pane-draw" role="tabpanel" aria-labelledby="ed-tab-draw">
            <div class="ed-seg" id="ed-tools">
              <button type="button" data-tool="brush">Пензель</button>
              <button type="button" data-tool="eraser">Гумка</button>
              <button type="button" data-tool="rotate">Крутити</button>
            </div>
            <h3>Товщина</h3>
            <div class="ed-seg" id="ed-sizes">
              ${BRUSHES.map(b => `<button type="button" data-size="${b.size}"><i style="--d:${Math.round(b.size / 2) + 2}px"></i>${b.name}</button>`).join('')}
            </div>
            <h3>Колір пензля</h3>
            <div id="ed-ink" class="palette"></div>
            <div class="ed-row">
              <button type="button" id="ed-undo" class="ed-soft">Крок назад</button>
              <button type="button" id="ed-clear" class="ed-soft">Стерти весь малюнок</button>
            </div>
          </div>

          <div class="ed-pane" id="ed-pane-text" role="tabpanel" aria-labelledby="ed-tab-text">
            <div id="ed-text-list" class="ed-chips"></div>
            <label>Текст на прикрасі <input id="ed-text" maxlength="24" placeholder="Наприклад, З Новим роком!"></label>
            <h3>Шрифт</h3>
            <div class="ed-seg" id="ed-fonts">
              ${FONTS.map(f => `<button type="button" data-font="${f.id}" style="font-family:'${f.family}',cursive">${f.name}</button>`).join('')}
            </div>
            <label>Розмір <input type="range" id="ed-text-size" min="32" max="110" step="2"></label>
            <h3>Колір напису</h3>
            <div id="ed-tcolors" class="palette"></div>
            <div class="ed-row">
              <button type="button" id="ed-text-add" class="ed-soft">Ще один напис</button>
              <button type="button" id="ed-text-del" class="ed-soft">Прибрати напис</button>
            </div>
          </div>

          <div class="ed-pane" id="ed-pane-sign" role="tabpanel" aria-labelledby="ed-tab-sign">
            <div class="ed-two">
              <label>Ім'я <input id="ed-first" required maxlength="50"></label>
              <label>Прізвище <input id="ed-last" required maxlength="50"></label>
            </div>
            <label>Група <input id="ed-group" required maxlength="30"></label>
            <label>Побажання або коментар (необов'язково) <textarea id="ed-comment" maxlength="200" rows="2"></textarea></label>
            <div class="ed-slot">
              <button type="button" id="ed-slot-btn" class="ed-soft">Обрати місце на ялинці</button>
              <span id="ed-slot-info">не обрано</span>
            </div>
            <label class="ed-check">
              <input type="checkbox" id="ed-agree" required>
              <span>Розумію, що ім'я, прізвище, група, коментар, малюнок і напис будуть видимі всім відвідувачам сайту.</span>
            </label>
          </div>
        </div>
        <footer>
          <div id="ed-error" class="hidden" role="alert"></div>
          <div class="ed-buttons">
            <button type="button" id="ed-cancel">Скасувати</button>
            <button type="submit" id="ed-submit">Далі</button>
          </div>
        </footer>
      </section>
    </form>`;
  document.body.append(btn, modal);

  const $ = id => modal.querySelector('#' + id);
  let color = COLORS[0];
  let patternId = null;            // null = без орнаменту
  let pcolor = PATTERN_COLORS[0];
  let slotIndex = null;            // індекс обраного місця (з 0)
  let shape = 'ball';
  let tab = 'look';
  let tool = 'brush';
  let ink = INK_COLORS[0];
  let brushSize = BRUSHES[1].size;
  let textStyle = { color: INK_COLORS[0], size: 64, font: FONTS[0].id };
  let preview = null;              // створюється при першому відкритті

  // Малюнок і написи окремі для кожної форми: розкладка текстури в них різна
  let arts = {};
  const art = () => (arts[shape] ??= { layer: makeCanvas(), strokes: [], texts: [], sel: -1 });
  const hasArt = () => art().strokes.some(s => !s.erase) || art().texts.some(t => t.text.trim());

  // ---------- Текстура ----------
  const baseCanvas = makeCanvas();
  const texCanvas = makeCanvas();
  let queued = false;

  function composeNow() {
    compose(texCanvas, SHAPES[shape], baseCanvas, art().layer, art().texts);
    preview?.refresh();
  }
  function redraw() {              // не частіше одного разу за кадр
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; composeNow(); });
  }
  function repaintBase() {
    paintBase(baseCanvas.getContext('2d'), color, patternId, pcolor);
    redraw();
  }

  // ---------- Палітри ----------
  function makePalette(container, colors, get, set) {
    colors.forEach(c => {
      const s = document.createElement('button');
      s.type = 'button';
      s.className = 'sw';
      s.dataset.c = c;
      s.style.setProperty('--c', c);
      s.setAttribute('aria-label', 'Колір ' + c);
      s.onclick = () => set(c);
      container.appendChild(s);
    });
    const wrap = document.createElement('label');
    wrap.className = 'sw sw-custom';
    wrap.title = 'Свій колір';
    const custom = document.createElement('input');
    custom.type = 'color';
    custom.setAttribute('aria-label', 'Свій колір');
    custom.oninput = () => set(custom.value);
    wrap.appendChild(custom);
    container.appendChild(wrap);
    return () => {
      custom.value = get();
      container.querySelectorAll('button.sw').forEach(s => press(s, s.dataset.c === get()));
      const own = !colors.includes(get());
      wrap.classList.toggle('sel', own);
      wrap.style.setProperty('--c', own ? get() : '');
    };
  }
  function press(el, on) {
    el.classList.toggle('sel', on);
    el.setAttribute('aria-pressed', on);
  }

  const syncColor = makePalette($('ed-colors'), COLORS, () => color, c => { color = c; refresh(); });
  const syncPColor = makePalette($('ed-pcolors'), PATTERN_COLORS, () => pcolor, c => { pcolor = c; refresh(); });
  const syncInk = makePalette($('ed-ink'), INK_COLORS, () => ink, c => {
    ink = c;
    if (tool !== 'brush') tool = 'brush';
    syncDraw();
  });
  const syncTColor = makePalette($('ed-tcolors'), INK_COLORS, () => textStyle.color, c => setText({ color: c }));

  // ---------- Вигляд: форма й орнамент ----------
  const patternTiles = [{ id: null, name: 'Без орнаменту' }, ...PATTERNS].map(p => {
    const item = document.createElement('button');
    item.type = 'button';
    item.title = p.name;
    item.setAttribute('aria-label', p.name);
    const icon = document.createElement('canvas');
    icon.width = icon.height = 64;
    item.appendChild(icon);
    item.onclick = () => { patternId = p.id; refresh(); };
    $('ed-pat').appendChild(item);
    return { id: p.id, item, icon };
  });

  function syncLook() {
    syncColor();
    syncPColor();
    $('ed-pcolor-wrap').classList.toggle('hidden', !patternId);
    for (const { id, item, icon } of patternTiles) {
      const g = icon.getContext('2d');
      if (id) drawPattern(g, 64, 64, id, color, pcolor, 32);
      else { g.fillStyle = color; g.fillRect(0, 0, 64, 64); }
      press(item, id === patternId);
    }
    modal.querySelectorAll('[data-shape]').forEach(b => press(b, b.dataset.shape === shape));
    $('ed-shape-note').classList.toggle('hidden', !Object.entries(arts).some(
      ([id, a]) => id !== shape && (a.strokes.length || a.texts.some(t => t.text.trim()))));
  }

  function refresh() {
    syncLook();
    repaintBase();
  }

  modal.querySelectorAll('[data-shape]').forEach(b => {
    b.onclick = () => {
      shape = b.dataset.shape;
      preview?.setShape(shape);
      syncLook();
      syncDraw();
      syncText();
      redraw();
    };
  });

  // ---------- Малювання пензлем ----------
  let stroke = null;
  function addPoint(p) {
    const prev = p.start ? null : stroke.points[stroke.points.length - 1];
    stroke.points.push(p);
    paintSegment(art().layer.getContext('2d'), SHAPES[shape], stroke, prev, p);
    redraw();
  }
  const handlers = {
    strokeStart(p) {
      stroke = { color: ink, size: brushSize, erase: tool === 'eraser', points: [] };
      art().strokes.push(stroke);
      addPoint(p);
    },
    strokeMove(p) { if (stroke) addPoint(p); },
    strokeEnd() { stroke = null; syncDraw(); },
    place(p) {                       // переносимо вибраний напис у точку дотику
      const t = art().texts[art().sel];
      if (!t) return;
      t.x = p.x;
      t.y = p.y;
      redraw();
    },
  };

  function syncDraw() {
    syncInk();
    modal.querySelectorAll('[data-tool]').forEach(b => press(b, b.dataset.tool === tool));
    modal.querySelectorAll('[data-size]').forEach(b => press(b, +b.dataset.size === brushSize));
    $('ed-undo').disabled = $('ed-clear').disabled = !art().strokes.length;
    syncMode();
  }

  function undo() {
    if (!art().strokes.length) return;
    art().strokes.pop();
    replayStrokes(art().layer, SHAPES[shape], art().strokes);
    syncDraw();
    redraw();
  }
  $('ed-undo').onclick = undo;
  $('ed-clear').onclick = () => {
    if (!confirm('Стерти весь малюнок на цій прикрасі?')) return;
    art().strokes = [];
    replayStrokes(art().layer, SHAPES[shape], []);
    syncDraw();
    redraw();
  };
  modal.querySelectorAll('[data-tool]').forEach(b => { b.onclick = () => { tool = b.dataset.tool; syncDraw(); }; });
  modal.querySelectorAll('[data-size]').forEach(b => { b.onclick = () => { brushSize = +b.dataset.size; syncDraw(); }; });

  // ---------- Написи ----------
  /** Новий напис ставиться на той бік, який зараз бачить користувач. */
  function addText(text = '') {
    const a = art();
    if (a.texts.length >= MAX_TEXTS) return;
    const p = preview?.centerPoint() ?? (shape === 'gift' ? { x: 128, y: 150 } : { x: 256, y: 256 });
    // не накладаємо новий напис на попередні
    const busy = y => a.texts.some(t => Math.abs(t.y - y) < 50 && Math.abs(t.x - p.x) < 150);
    let y = p.y;
    for (const dy of [0, 80, -80, 150]) if (!busy(p.y + dy)) { y = p.y + dy; break; }
    a.texts.push({ text, x: p.x, y, ...textStyle });
    a.sel = a.texts.length - 1;
  }

  function setText(change) {
    textStyle = { ...textStyle, ...change };
    const t = art().texts[art().sel];
    if (t) {
      Object.assign(t, change);
      loadFonts([t]).then(redraw);
    }
    syncText();
    redraw();
  }

  function syncText() {
    const a = art();
    const t = a.texts[a.sel];
    if (t) textStyle = { color: t.color, size: t.size, font: t.font };
    if ($('ed-text').value !== (t?.text ?? '')) $('ed-text').value = t?.text ?? '';
    $('ed-text-size').value = textStyle.size;
    syncTColor();
    modal.querySelectorAll('[data-font]').forEach(b => press(b, b.dataset.font === textStyle.font));
    $('ed-text-list').replaceChildren(...(a.texts.length > 1 ? a.texts.map((item, i) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = item.text || 'Порожній напис';
      press(chip, i === a.sel);
      chip.onclick = () => { a.sel = i; syncText(); };
      return chip;
    }) : []));
    $('ed-text-add').disabled = !t || !t.text.trim() || a.texts.length >= MAX_TEXTS;
    $('ed-text-del').disabled = !t;
  }

  $('ed-text').addEventListener('input', e => {
    const value = e.target.value;
    if (!art().texts[art().sel]) addText(value);
    setText({ text: value });
  });
  $('ed-text').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  });
  $('ed-text-size').oninput = e => setText({ size: +e.target.value });
  modal.querySelectorAll('[data-font]').forEach(b => { b.onclick = () => setText({ font: b.dataset.font }); });
  $('ed-text-add').onclick = () => { addText(); syncText(); $('ed-text').focus(); };
  $('ed-text-del').onclick = () => {
    const a = art();
    if (a.sel < 0) return;
    a.texts.splice(a.sel, 1);
    a.sel = a.texts.length - 1;
    syncText();
    redraw();
  };

  // ---------- Вкладки ----------
  function syncMode() {
    const mode = tab === 'draw' && tool !== 'rotate' ? 'paint' : tab === 'text' ? 'text' : 'rotate';
    preview?.setMode(mode);
    $('ed-hint').textContent = {
      paint: 'Малюйте прямо по прикрасі. Щоб обернути її, тягніть поруч.',
      text: 'Торкніться прикраси, щоб перенести напис. Щоб обернути, тягніть поруч.',
      rotate: 'Потягніть, щоб обернути прикрасу.',
    }[mode];
  }

  function showTab(id) {
    tab = id;
    modal.querySelectorAll('[data-tab]').forEach(b => {
      b.setAttribute('aria-selected', b.dataset.tab === id);
    });
    TABS.forEach(t => $('ed-pane-' + t.id).classList.toggle('hidden', t.id !== id));
    modal.querySelector('.ed-body').scrollTop = 0;
    $('ed-submit').textContent = id === 'sign' ? 'Опублікувати' : 'Далі: підпис і місце';
    $('ed-error').classList.add('hidden');
    syncMode();
  }
  modal.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });

  // ---------- Вибір місця ----------
  function updateSlotInfo() {
    const info = $('ed-slot-info');
    info.textContent = slotIndex === null ? 'не обрано' : `місце №${slotIndex + 1}`;
    info.classList.toggle('ok', slotIndex !== null);
    $('ed-slot-btn').textContent = slotIndex === null ? 'Обрати місце на ялинці' : 'Змінити місце';
  }
  updateSlotInfo();

  $('ed-slot-btn').onclick = async () => {
    let textureCanvas = null;
    if (hasArt()) { composeNow(); textureCanvas = texCanvas; }
    hide();                             // форму ховаємо, введені дані зберігаються
    const idx = await pickSlot({
      shape,
      background_color: color,
      pattern: patternId,
      pattern_color: patternId ? pcolor : null,
      textureCanvas,                    // лише для превʼю на ялинці
    });
    show();
    if (idx !== null && idx !== undefined) slotIndex = idx;
    updateSlotInfo();
    $('ed-error').classList.add('hidden');
  };

  // ---------- Відкриття / закриття ----------
  function show() {
    modal.classList.remove('hidden');
    document.body.classList.add('editing');
    if (!preview) {
      try {
        preview = createPreview($('ed-preview'), texCanvas, handlers);
        preview.setShape(shape);
      } catch (err) {
        console.error(err);
      }
    }
    preview?.start();
    syncMode();
    redraw();
  }
  function hide() {
    modal.classList.add('hidden');
    document.body.classList.remove('editing');
    preview?.stop();
  }
  function open() {
    $('ed-error').classList.add('hidden');
    show();
  }
  function close() { hide(); }

  btn.onclick = open;
  $('ed-cancel').onclick = close;
  $('ed-close').onclick = close;
  $('ed-front').onclick = () => preview?.faceFront();
  modal.addEventListener('pointerdown', e => { if (e.target === modal) close(); });
  document.addEventListener('keydown', e => {
    if (modal.classList.contains('hidden')) return;
    if (e.key === 'Escape') close();
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && tab === 'draw') { e.preventDefault(); undo(); }
  });

  // ---------- Відправка ----------
  function showErr(text) {
    const el = $('ed-error');
    el.textContent = text;
    el.classList.remove('hidden');
  }

  function resetEditor() {
    $('ed-form').reset();
    color = COLORS[0];
    patternId = null;
    pcolor = PATTERN_COLORS[0];
    slotIndex = null;
    shape = 'ball';
    tool = 'brush';
    ink = INK_COLORS[0];
    brushSize = BRUSHES[1].size;
    textStyle = { color: INK_COLORS[0], size: 64, font: FONTS[0].id };
    arts = {};
    preview?.setShape(shape);
    updateSlotInfo();
    refresh();
    syncDraw();
    syncText();
    showTab('look');
  }

  $('ed-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (tab !== 'sign') return showTab('sign');
    const fields = {
      first_name: $('ed-first').value.trim(),
      last_name: $('ed-last').value.trim(),
      group_name: $('ed-group').value.trim(),
      comment: $('ed-comment').value.trim() || null,
      shape,
      background_color: color,
      pattern: patternId,
      pattern_color: patternId ? pcolor : null,
      slot: slotIndex === null ? null : slotIndex + 1,
    };
    if (!fields.first_name || !fields.last_name || !fields.group_name) {
      return showErr('Заповніть ім\'я, прізвище та групу.');
    }
    if (fields.slot === null) return showErr('Оберіть місце на ялинці.');
    if (!$('ed-agree').checked) return showErr('Поставте позначку, що згодні з тим, що це побачать усі.');

    const submit = $('ed-submit');
    submit.disabled = true;
    submit.textContent = 'Збереження…';
    $('ed-error').classList.add('hidden');
    try {
      if (hasArt()) {                  // малюнок і напис зберігаються однією картинкою
        await loadFonts(art().texts);
        composeNow();
        fields.texture_url = await uploadTexture(await canvasToBlob(texCanvas));
      }
      const row = await createOrnament(fields);
      close();
      resetEditor();
      onCreated(row);
    } catch (err) {
      console.log('texture_url =', JSON.stringify(fields.texture_url));
      console.error(err);
      if (err.code === '23505' && (err.message || '').includes('slot')) {
        slotIndex = null;               // місце встигли зайняти
        updateSlotInfo();
        if (onSlotTaken) onSlotTaken();
      }
      showErr(friendlyError(err));
    } finally {
      submit.disabled = false;
      submit.textContent = tab === 'sign' ? 'Опублікувати' : 'Далі: підпис і місце';
    }
  });

  refresh();
  syncDraw();
  syncText();
  showTab('look');
  document.fonts?.ready.then(redraw);

  /** Показує або ховає кнопку «Створити прикрасу» */
  return { setAvailable: on => btn.classList.toggle('hidden', !on) };
}
