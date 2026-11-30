// Точка входу: збирає сцену, базу даних і права доступу.
import { createTreeScene } from './tree.js';
import { addDecor } from './decor.js';
import { renderOrnaments, getSlots } from './ornaments.js';
import { initEditor } from './editor.js';
import { createViewer } from './viewer.js';
import { ensureSession, checkIsAdmin, fetchOrnaments, fetchIsOpen, friendlyError } from './supabase.js';
import { canCreate, findMyOrnament } from './permissions.js';
import { initCredits } from './credits.js';
import { initAdmin } from './admin.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

// Спільний стан застосунку.
export const state = {
  user: null,
  isAdmin: false,
  isOpen: true,
  ornaments: [],
  three: null,
};

let editor = null;
let viewer = null;
let admin = null;

function showStatus(text) {
  const el = $('status');
  el.textContent = text;
  el.classList.remove('hidden', 'fade');
}
function hideStatus(delay = 0) {
  setTimeout(() => $('status').classList.add('fade'), delay);
}
function showError(text) {
  $('error-text').textContent = text;
  $('error').classList.remove('hidden');
}
function renderPeriodBanner() {
  const b = $('banner');
  const msgs = {
    before: 'Додавання прикрас розпочнеться 1 грудня.',
    ended: 'Період додавання завершено. Ялинка в режимі перегляду.',
  };
  const msg = msgs[state.periodState];
  b.textContent = msg || '';
  b.classList.toggle('hidden', !msg);
}
function renderBanner() {
  const b = $('banner');
  b.textContent = state.isOpen ? '' : 'Ялинку закрито адміністраторами. Додавати й видаляти прикраси поки що не можна.';
  b.classList.toggle('hidden', state.isOpen);
}
/** Лічильник прикрас на ялинці */
function renderCounter() {
  const el = $('counter');
  const total = getSlots(state.three).length;
  el.textContent = `Прикрас: ${state.ornaments.length} з ${total}`;
  el.classList.remove('hidden');
}
function redraw() {
  renderCounter();
  renderOrnaments(state.three, state.ornaments, state.user?.id); // TREE-02
  viewer.update();
}
/** Кнопка «Створити прикрасу»: лише в період активності й коли власної прикраси ще немає */
function updateCreateButton() {
  const available = !!state.user &&
    canCreate(state.isOpen, findMyOrnament(state.ornaments, state.user));
  editor.setAvailable(available);
}

function applyOpen(value) {
  if (state.isOpen === value) return;
  state.isOpen = value;
  renderBanner();
  updateCreateButton();
  admin.sync();
  viewer.goHome();   // закриває відкриту картку, щоб на ній не лишилась кнопка видалення
}

async function refreshOrnaments() {
  try {
    state.ornaments = await fetchOrnaments();
    redraw();
    updateCreateButton();
  } catch (e) {
    console.error(e);
  }
}

async function loadData() {
  $('error').classList.add('hidden');
  try {
    state.user = await ensureSession();
    state.isAdmin = await checkIsAdmin(state.user.id);
    state.isOpen = await fetchIsOpen();
    state.ornaments = await fetchOrnaments();
    renderBanner();
    admin.sync();
    redraw();
    updateCreateButton();
    hideStatus();
    console.log('Користувач:', state.user.id, '| адмін:', state.isAdmin, '| відкрито:', state.isOpen,
      '| може створити:', canCreate(state.isOpen, findMyOrnament(state.ornaments, state.user)));
  } catch (e) {
    console.error(e);
    $('status').classList.add('hidden');
    showError(friendlyError(e));
  }
}

async function init() {
  initCredits();
  state.three = createTreeScene($('scene'));

  viewer = createViewer(state.three, {
    getCtx: () => state,
    onDeleted: id => {
      state.ornaments = state.ornaments.filter(o => o.id !== id);
      redraw();
      updateCreateButton();
    },
  });

  editor = initEditor({
    pickSlot: row => viewer.pickSlot(row),
    onSlotTaken: refreshOrnaments,
    onCreated: row => {
      state.ornaments.push(row);
      redraw();
      updateCreateButton();
      viewer.focusOrnament(row.id);   // летимо до нової прикраси
    },
  });

  admin = initAdmin({ getState: () => state, onOpenChange: applyOpen });

  renderBanner();
  showStatus('Завантаження ялинки…');

  const [treeOk, sceneOk] = await Promise.all([state.three.loadModel(), addDecor(state.three)]);
  const missing = [];
  if (!treeOk) missing.push('models/tree.glb');
  if (!sceneOk) missing.push('models/scene.glb');

  await loadData();
  if (missing.length) showStatus('Не знайдено файли: ' + missing.join(', '));

  // Службові режими: ?edit — розмітка місць, ?light — підбір світла
  if (params.has('edit')) (await import('./slot-picker.js')).enableSlotPicker(state.three);
  if (params.has('light')) (await import('./light-panel.js')).enableLightPanel(state.three);

  // Підхоплюємо закриття/відкриття ялинки без перезавантаження сторінки
  setInterval(async () => {
    try { applyOpen(await fetchIsOpen()); } catch { /* тимчасово немає зв'язку */ }
  }, 15_000);
}

$('retry').addEventListener('click', loadData);
init();