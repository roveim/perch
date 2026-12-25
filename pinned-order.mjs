const LIMIT = 500;

export function normalizePinnedOrder(saved) {
  const result = [], seen = new Set();
  if (!Array.isArray(saved)) return result;
  for (const value of saved) {
    const entry = typeof value === "string" ? { id: value, index: result.length } : value;
    if (!entry || typeof entry.id !== "string" || !entry.id || seen.has(entry.id)
      || !Number.isSafeInteger(entry.index) || entry.index < 0) continue;
    seen.add(entry.id);
    result.push({ id: entry.id, index: entry.index });
    if (result.length >= LIMIT) break;
  }
  return result;
}

export function applyPinnedOrder(naturalRows, saved) {
  const rows = new Map(naturalRows.map(row => [row.id, row]));
  const order = normalizePinnedOrder(saved).filter(entry => rows.has(entry.id));
  const slots = Array(naturalRows.length).fill(null);
  const pinned = new Set(order.map(entry => entry.id));
  const occupied = new Set();
  // Reserve each distinct exact slot before filling overflow or conflicts.
  const fallback = [];
  for (const { id, index } of order) {
    if (index >= slots.length || occupied.has(index)) fallback.push({ id, index });
    else {
      slots[index] = rows.get(id);
      occupied.add(index);
    }
  }
  // Preserve the relative order of overflow entries when candidates shrink.
  const free = slots.flatMap((row, index) => row ? [] : [index]);
  fallback.sort((a, b) => a.index - b.index);
  let nextFree = 0;
  for (const [offset, { id, index }] of fallback.entries()) {
    const last = free.length - fallback.length + offset;
    while (nextFree < last && free[nextFree] < index) nextFree++;
    slots[free[nextFree++]] = rows.get(id);
  }
  const dynamic = naturalRows.filter(row => !pinned.has(row.id));
  let next = 0;
  return slots.map(row => row ?? dynamic[next++]);
}

export function movePinnedSite(allOrderedRows, scopeRows, saved, from, to) {
  const all = allOrderedRows.map(row => row.id);
  const scoped = new Set(scopeRows.map(row => row.id));
  const ids = all.filter(id => scoped.has(id));
  const start = ids.indexOf(from), finish = ids.indexOf(to);
  if (start < 0 || finish < 0) return null;
  ids.splice(start, 1);
  ids.splice(finish, 0, from);
  let i = 0;
  const next = all.map(id => scoped.has(id) ? ids[i++] : id);
  const before = new Map(all.map((id, index) => [id, index]));
  const after = new Map(next.map((id, index) => [id, index]));
  return [
    { id: from, index: after.get(from) },
    ...normalizePinnedOrder(saved).filter(entry => entry.id !== from).map(entry =>
      before.has(entry.id) && before.get(entry.id) !== after.get(entry.id)
        ? { id: entry.id, index: after.get(entry.id) } : entry),
  ].slice(0, LIMIT);
}

// Keep a site where it was dropped. `row` holds the ids of its row as shown then:
// it takes the place of the neighbour it was moved past, and stays put if there is none.
export function dropSite(all, row, saved, id) {
  const place = new Map(all.map((item, index) => [item.id, index]));
  const at = row.indexOf(id), from = place.get(id);
  const to = place.get(row[at + 1]) < from ? row[at + 1] : place.get(row[at - 1]) > from ? row[at - 1] : id;
  return movePinnedSite(all, all, saved, id, to);
}
