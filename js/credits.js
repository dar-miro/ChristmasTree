// Підказка «Про проєкт» з вікном для розробників.
export function initCredits() {
  const btn = document.getElementById('info-btn');
  const pop = document.getElementById('info-pop');
  const close = document.getElementById('info-close');

  const setOpen = open => {
    pop.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', open);
  };

  btn.addEventListener('click', e => {
    e.stopPropagation();
    setOpen(pop.classList.contains('hidden'));
  });
  close.addEventListener('click', () => setOpen(false));
  pop.addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
}