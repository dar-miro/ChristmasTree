// Правила доступу на стороні інтерфейсу (кнопки, повідомлення).
// УВАГА: це лише зручність. Справжній захист — політики RLS у sql/admin-control.sql.

/** CREATE-09 + 2.6: створювати можна, лише коли ялинку відкрито й власної прикраси ще немає */
export function canCreate(isOpen, myOrnament) {
  return isOpen && !myOrnament;
}

/** ACCESS-01…03: власну — завжди, чужу — лише адміністратор. Коли ялинку закрито, не можна нікому. */
export function canDelete(ornament, user, isAdmin, isOpen) {
  if (!user || !isOpen) return false;
  return isAdmin || ornament.user_id === user.id;
}

export function findMyOrnament(ornaments, user) {
  return user ? ornaments.find(o => o.user_id === user.id) || null : null;
}