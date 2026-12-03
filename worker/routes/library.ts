import { Hono } from 'hono';
import { all, audit, currentUser, exec, fail, nowIso, one, text, uid, type AppEnv } from '../lib';
import { entitlementsFor } from '../plans';

/**
 * Teacher personal library.
 *
 * Collecting a catalogue book creates a `library_items` row owned by the collector; it
 * never copies the book or changes its ownership. Folders are private to their owner.
 */
const library = new Hono<AppEnv>();

async function ownedFolder(c: Parameters<typeof one>[0], id: string, ownerId: string) {
  const row = await one<{ id: string; owner_id: string; name: string }>(c, 'SELECT id, owner_id, name FROM library_folders WHERE id = ?', id);
  if (!row || row.owner_id !== ownerId) fail('Folder not found.', 404);
  return row;
}

/** A book the caller may see: own book, admin, published to their role, or published to all. */
async function readable(c: Parameters<typeof one>[0], bookId: string, user: { id: string; role: string }) {
  const book = await one<{ id: string; owner_id: string; title: string; publish_status: string; visibility: string; pricing_type: string; price_amount: number; currency: string }>(
    c, 'SELECT id, owner_id, title, publish_status, visibility, pricing_type, price_amount, currency FROM books WHERE id = ?', bookId);
  if (!book) fail('Book not found.', 404);
  if (book.owner_id === user.id || user.role === 'admin') return book;
  if (book.publish_status !== 'published') fail('Book not found.', 404);
  if (book.visibility === 'teachers' && user.role === 'teacher') return book;
  if (book.visibility === 'all') return book;
  if (book.visibility === 'students' && user.role === 'student') {
    const enrolled = await one<{ n: number }>(c,
      `SELECT COUNT(*) AS n FROM memberships m JOIN classrooms c ON c.id = m.classroom_id
       WHERE m.user_id = ? AND c.owner_id = ? AND m.role = 'student'`, user.id, book.owner_id);
    if (Number(enrolled?.n ?? 0) > 0) return book;
  }
  fail('Book not found.', 404);
}

library.get('/library', async c => {
  const user = currentUser(c);
  const [folders, items] = await Promise.all([
    all<{ id: string; name: string; created_at: string }>(c, 'SELECT id, name, created_at FROM library_folders WHERE owner_id = ? ORDER BY name', user.id),
    all<Record<string, unknown>>(c,
      `SELECT li.id, li.folder_id, li.created_at, b.id AS book_id, b.title, b.subject, b.exam, b.grade, b.language,
        b.section_count, b.publish_status, b.visibility, b.pricing_type, b.price_amount, b.currency, b.description,
        u.name AS owner,
        (SELECT COUNT(*) FROM questions q WHERE q.book_id = b.id) AS questions
       FROM library_items li JOIN books b ON b.id = li.book_id JOIN users u ON u.id = b.owner_id
       WHERE li.owner_id = ? ORDER BY li.created_at DESC`, user.id),
  ]);
  return c.json({ folders, items });
});

library.post('/library/folders', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { name?: string };
  const name = text(body.name, 60);
  if (name.length < 1) fail('Name the folder.', 400);
  const count = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM library_folders WHERE owner_id = ?', user.id);
  const entitlements = await entitlementsFor(c, user);
  // Folder count follows the plan's book allowance when one is configured.
  const cap = entitlements.limits.maxBooks;
  if (cap && Number(count?.n ?? 0) >= cap) fail('Your plan allows ' + cap + ' library folders.', 402);
  const id = uid('lf');
  await exec(c, 'INSERT INTO library_folders (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)', id, user.id, name, nowIso());
  await audit(c, user.id, 'library.folder.create', 'library_folder', id, name);
  return c.json({ folder: { id, name, created_at: nowIso() } }, 201);
});

library.patch('/library/folders/:id', async c => {
  const user = currentUser(c);
  const folder = await ownedFolder(c, c.req.param('id'), user.id);
  const body = (await c.req.json().catch(() => ({}))) as { name?: string };
  const name = text(body.name, 60);
  if (name.length < 1) fail('Name the folder.', 400);
  await exec(c, 'UPDATE library_folders SET name = ? WHERE id = ?', name, folder.id);
  return c.json({ ok: true });
});

library.delete('/library/folders/:id', async c => {
  const user = currentUser(c);
  const folder = await ownedFolder(c, c.req.param('id'), user.id);
  // Items are kept but moved back to the root so deleting a folder never loses a book.
  await exec(c, 'UPDATE library_items SET folder_id = NULL WHERE owner_id = ? AND folder_id = ?', user.id, folder.id);
  await exec(c, 'DELETE FROM library_folders WHERE id = ?', folder.id);
  await audit(c, user.id, 'library.folder.delete', 'library_folder', folder.id, folder.name);
  return c.json({ ok: true });
});

library.post('/library/items', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { bookId?: string; folderId?: string };
  const book = await readable(c, String(body.bookId ?? ''), user);
  if (body.folderId) await ownedFolder(c, String(body.folderId), user.id);
  const id = uid('li');
  await exec(c,
    `INSERT INTO library_items (id, owner_id, book_id, folder_id, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(owner_id, book_id) DO UPDATE SET folder_id = excluded.folder_id`,
    id, user.id, book.id, body.folderId ? String(body.folderId) : null, nowIso());
  const row = await one<{ id: string }>(c, 'SELECT id FROM library_items WHERE owner_id = ? AND book_id = ?', user.id, book.id);
  await audit(c, user.id, 'library.item.add', 'book', book.id, book.title);
  return c.json({ item: { id: row?.id ?? id, bookId: book.id, folderId: body.folderId ?? null } }, 201);
});

library.patch('/library/items/:id', async c => {
  const user = currentUser(c);
  const item = await one<{ id: string; owner_id: string }>(c, 'SELECT id, owner_id FROM library_items WHERE id = ?', c.req.param('id'));
  if (!item || item.owner_id !== user.id) fail('Library item not found.', 404);
  const body = (await c.req.json().catch(() => ({}))) as { folderId?: string | null };
  if (body.folderId) await ownedFolder(c, String(body.folderId), user.id);
  await exec(c, 'UPDATE library_items SET folder_id = ? WHERE id = ?', body.folderId ? String(body.folderId) : null, item.id);
  return c.json({ ok: true });
});

library.delete('/library/items/:id', async c => {
  const user = currentUser(c);
  const item = await one<{ id: string; owner_id: string }>(c, 'SELECT id, owner_id FROM library_items WHERE id = ?', c.req.param('id'));
  if (!item || item.owner_id !== user.id) fail('Library item not found.', 404);
  await exec(c, 'DELETE FROM library_items WHERE id = ?', item.id);
  return c.json({ ok: true });
});

export default library;
