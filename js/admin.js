// Панель адміністратора: закрити/відкрити ялинку, експорт прикрас у PNG.
import { fetchOrnaments, setIsOpen, friendlyError } from './supabase.js';
import { exportOrnaments } from './export.js';

export function initAdmin({ getState, onOpenChange }) {
  const bar = document.createElement('div');
  bar.id = 'admin-bar';
  bar.className = 'hidden';
  bar.innerHTML = `
    <b>Адміністратор</b>
    <button type="button" id="adm-toggle"></button>
    <button type="button" id="adm-export">⬇ Експорт PNG</button>
    <div id="adm-msg" class="hidden" role="status"></div>`;
  document.body.appendChild(bar);

  const toggle = bar.querySelector('#adm-toggle');
  const exportBtn = bar.querySelector('#adm-export');
  const msg = bar.querySelector('#adm-msg');

  function say(text, isError = false) {
    msg.textContent = text;
    msg.classList.toggle('err', isError);
    msg.classList.toggle('hidden', !text);
  }

  /** Викликати після зміни isAdmin / isOpen */
  function sync() {
    const { isAdmin, isOpen } = getState();
    bar.classList.toggle('hidden', !isAdmin);
    toggle.textContent = isOpen ? '🔒 Закрити ялинку' : '🔓 Відкрити ялинку';
  }

  toggle.onclick = async () => {
    const { isOpen } = getState();
    const ask = isOpen
      ? 'Закрити ялинку? Ніхто, включно з адміністраторами, не зможе додавати чи видаляти прикраси.'
      : 'Відкрити ялинку? Користувачі знову зможуть додавати й видаляти свої прикраси.';
    if (!confirm(ask)) return;
    toggle.disabled = true;
    say('');
    try {
      await setIsOpen(!isOpen);
      onOpenChange(!isOpen);
    } catch (err) {
      console.error(err);
      say(friendlyError(err), true);
    } finally {
      toggle.disabled = false;
    }
  };

  exportBtn.onclick = async () => {
    if (!window.showDirectoryPicker) {
      return say('Вибір папки працює в Chrome або Edge на комп\'ютері.', true);
    }
    // Вікно вибору папки треба відкривати одразу після кліку, до будь-яких await
    let dir;
    try {
      dir = await window.showDirectoryPicker({ mode: 'readwrite' });
    } catch {
      return;   // користувач скасував
    }
    exportBtn.disabled = true;
    say('Завантаження списку прикрас…');
    try {
      const rows = await fetchOrnaments();
      if (!rows.length) return say('Прикрас ще немає.');
      const { saved, failed } = await exportOrnaments(rows, dir, (i, n) => say(`Експорт: ${i} з ${n}…`));
      say(`Збережено ${saved} з ${rows.length}.` + (failed.length ? ` Не вдалося: ${failed.join(', ')}` : ''), failed.length > 0);
    } catch (err) {
      console.error(err);
      say(friendlyError(err), true);
    } finally {
      exportBtn.disabled = false;
    }
  };

  return { sync };
}