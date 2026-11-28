import { Hono } from 'hono';
import {
  all, assertClassroomAccess, assertClassroomTeacher, audit, currentUser, exec, fail, getClassroom, isTeacherOf,
  membership, notify, nowIso, one, text, uid, type AppContext, type AppEnv,
} from '../lib';

const materials = new Hono<AppEnv>();

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/plain': 'txt',
  'text/markdown': 'md',
};

type MaterialRow = {
  id: string; owner_id: string; folder_id: string | null; title: string; file_name: string; mime_type: string;
  size: number; storage_key: string | null; body: string | null; status: string; created_at: string; updated_at: string;
};

function safeName(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, '_').slice(-120) || 'file';
}

async function ownedMaterial(c: Parameters<typeof one>[0], id: string, userId: string): Promise<MaterialRow> {
  const row = await one<MaterialRow>(c, 'SELECT * FROM materials WHERE id = ?', id);
  if (!row || row.owner_id !== userId) fail('Material not found in your library.', 404);
  return row;
}

/** Owner, classroom owner, or an enrolled student in a classroom it is shared with. */
async function readableMaterial(c: AppContext, id: string): Promise<MaterialRow> {
  const user = currentUser(c);
  const row = await one<MaterialRow>(c, 'SELECT * FROM materials WHERE id = ?', id);
  if (!row) fail('Material not found.', 404);
  if (row.owner_id === user.id) return row;
  const share = await one<{ classroom_id: string }>(c,
    `SELECT s.classroom_id FROM material_shares s JOIN classrooms c ON c.id = s.classroom_id
     WHERE s.material_id = ? AND (c.owner_id = ? OR EXISTS (SELECT 1 FROM memberships m WHERE m.classroom_id = c.id AND m.user_id = ?)) LIMIT 1`,
    row.id, user.id, user.id);
  if (!share) fail('You do not have access to this material.', 403);
  return row;
}

async function breadcrumb(c: Parameters<typeof one>[0], folderId: string | null, ownerId: string) {
  const trail: Array<{ id: string; name: string }> = [];
  let cursor = folderId;
  for (let depth = 0; cursor && depth < 20; depth += 1) {
    const row = await one<{ id: string; name: string; parent_id: string | null }>(c, 'SELECT id, name, parent_id FROM folders WHERE id = ? AND owner_id = ?', cursor, ownerId);
    if (!row) break;
    trail.unshift({ id: row.id, name: row.name });
    cursor = row.parent_id;
  }
  return trail;
}

materials.get('/folders', async c => {
  const user = currentUser(c);
  const rows = await all(c, 'SELECT id, name, parent_id, created_at FROM folders WHERE owner_id = ? ORDER BY name', user.id);
  return c.json({ folders: rows });
});

materials.get('/materials', async c => {
  const user = currentUser(c);
  const folderId = c.req.query('folderId') || null;
  const search = (c.req.query('q') ?? '').trim().toLowerCase();
  if (folderId) {
    const folder = await one(c, 'SELECT id FROM folders WHERE id = ? AND owner_id = ?', folderId, user.id);
    if (!folder) fail('Folder not found.', 404);
  }
  const folders = await all<{ id: string; name: string; parent_id: string | null; created_at: string }>(c,
    `SELECT id, name, parent_id, created_at FROM folders WHERE owner_id = ? AND parent_id IS ? ORDER BY name`, user.id, folderId);
  const rows = await all<MaterialRow>(c,
    `SELECT * FROM materials WHERE owner_id = ? AND folder_id IS ? ${search ? 'AND (LOWER(title) LIKE ? OR LOWER(file_name) LIKE ?)' : ''} ORDER BY created_at DESC`,
    ...(search ? [user.id, folderId, '%' + search + '%', '%' + search + '%'] : [user.id, folderId]));
  const shares = await all<{ material_id: string; classroom: string }>(c,
    `SELECT s.material_id, c.name AS classroom FROM material_shares s JOIN classrooms c ON c.id = s.classroom_id
     WHERE s.material_id IN (SELECT id FROM materials WHERE owner_id = ?)`, user.id);
  const shareMap = new Map<string, string[]>();
  for (const row of shares) {
    const list = shareMap.get(row.material_id) ?? [];
    list.push(row.classroom);
    shareMap.set(row.material_id, list);
  }
  const usage = await one<{ bytes: number; count: number }>(c, 'SELECT COALESCE(SUM(size), 0) AS bytes, COUNT(*) AS count FROM materials WHERE owner_id = ?', user.id);
  return c.json({
    folders,
    materials: rows.map(row => ({
      id: row.id, title: row.title, fileName: row.file_name, mimeType: row.mime_type, size: Number(row.size),
      status: row.status, folderId: row.folder_id, createdAt: row.created_at,
      sharedWith: shareMap.get(row.id) ?? [],
    })),
    breadcrumb: await breadcrumb(c, folderId, user.id),
    usage: { bytes: Number(usage?.bytes ?? 0), count: Number(usage?.count ?? 0), limitBytes: 2 * 1024 * 1024 * 1024 },
  });
});

materials.post('/folders', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = text(body.name, 80);
  const parentId = body.parentId ? String(body.parentId) : null;
  if (name.length < 1) fail('Give the folder a name.', 400);
  if (parentId) {
    const parent = await one(c, 'SELECT id FROM folders WHERE id = ? AND owner_id = ?', parentId, user.id);
    if (!parent) fail('Parent folder not found.', 404);
    const trail = await breadcrumb(c, parentId, user.id);
    if (trail.length >= 6) fail('Folders can be nested up to six levels deep.', 400);
  }
  const id = uid('fld');
  await exec(c, 'INSERT INTO folders (id, owner_id, name, parent_id, created_at) VALUES (?, ?, ?, ?, ?)', id, user.id, name, parentId, nowIso());
  await audit(c, user.id, 'folder.create', 'folder', id, name);
  return c.json({ folder: { id, name, parent_id: parentId } }, 201);
});

materials.patch('/folders/:id', async c => {
  const user = currentUser(c);
  const folder = await one<{ id: string; name: string; parent_id: string | null }>(c, 'SELECT id, name, parent_id FROM folders WHERE id = ? AND owner_id = ?', c.req.param('id'), user.id);
  if (!folder) fail('Folder not found.', 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = body.name === undefined ? folder.name : text(body.name, 80);
  if (!name) fail('Give the folder a name.', 400);
  let parentId = body.parentId === undefined ? folder.parent_id : (body.parentId ? String(body.parentId) : null);
  if (parentId === folder.id) fail('A folder cannot contain itself.', 400);
  if (parentId) {
    const parent = await one(c, 'SELECT id FROM folders WHERE id = ? AND owner_id = ?', parentId, user.id);
    if (!parent) fail('Parent folder not found.', 404);
    let cursor: string | null = parentId;
    for (let depth = 0; cursor && depth < 20; depth += 1) {
      if (cursor === folder.id) fail('A folder cannot be moved inside its own subfolder.', 400);
      const row: { parent_id: string | null } | undefined = await one(c, 'SELECT parent_id FROM folders WHERE id = ?', cursor);
      cursor = row?.parent_id ?? null;
    }
  }
  await exec(c, 'UPDATE folders SET name = ?, parent_id = ? WHERE id = ?', name, parentId, folder.id);
  return c.json({ ok: true });
});

materials.delete('/folders/:id', async c => {
  const user = currentUser(c);
  const folder = await one<{ id: string }>(c, 'SELECT id FROM folders WHERE id = ? AND owner_id = ?', c.req.param('id'), user.id);
  if (!folder) fail('Folder not found.', 404);
  const children = await one<{ materials: number; folders: number }>(c,
    `SELECT (SELECT COUNT(*) FROM materials WHERE folder_id = ?) AS materials, (SELECT COUNT(*) FROM folders WHERE parent_id = ?) AS folders`,
    folder.id, folder.id);
  if (Number(children?.materials ?? 0) + Number(children?.folders ?? 0) > 0 && c.req.query('force') !== '1') {
    fail('This folder is not empty. Move or delete its contents first, or delete it with its contents.', 409);
  }
  const order: string[] = [folder.id];
  for (let index = 0; index < order.length && index < 100; index += 1) {
    const rows = await all<{ id: string }>(c, 'SELECT id FROM folders WHERE parent_id = ? AND owner_id = ?', order[index], user.id);
    rows.forEach(row => order.push(row.id));
  }
  const fileRows = await all<{ id: string; storage_key: string | null }>(c,
    `SELECT id, storage_key FROM materials WHERE owner_id = ? AND folder_id IN (${order.map(() => '?').join(',')})`, user.id, ...order);
  for (const row of fileRows) if (row.storage_key) await c.env.FILES.delete(row.storage_key);
  await exec(c, `DELETE FROM materials WHERE owner_id = ? AND folder_id IN (${order.map(() => '?').join(',')})`, user.id, ...order);
  await exec(c, `DELETE FROM folders WHERE id IN (${order.map(() => '?').join(',')})`, ...order);
  await audit(c, user.id, 'folder.delete', 'folder', folder.id, String(order.length));
  return c.json({ ok: true, folders: order.length, materials: fileRows.length });
});

materials.post('/materials', async c => {
  const user = currentUser(c);
  if (!['teacher', 'admin', 'student'].includes(user.role)) fail('Your account cannot upload materials.', 403);
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    fail('Upload a file using the material form.', 400);
  }
  const file = form.get('file');
  if (!(file instanceof File)) fail('Choose a file to upload.', 400);
  if (file.size === 0) fail('That file is empty.', 400);
  if (file.size > MAX_BYTES) fail('Files must be 25 MB or smaller.', 413);
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  const byMime = ALLOWED[file.type];
  const byExt = ['pdf', 'docx', 'txt', 'md'].includes(ext) ? ext : undefined;
  const kind = byMime ?? byExt;
  if (!kind) fail('Supported formats: PDF, DOCX, TXT and Markdown.', 415);

  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  if (kind === 'pdf' && !isPdf) fail('That file is not a valid PDF.', 415);
  if (kind === 'docx' && !isZip) fail('That file is not a valid DOCX document.', 415);

  const folderId = form.get('folderId') ? String(form.get('folderId')) : null;
  if (folderId) {
    const folder = await one(c, 'SELECT id FROM folders WHERE id = ? AND owner_id = ?', folderId, user.id);
    if (!folder) fail('Target folder not found.', 404);
  }
  const id = uid('mat');
  const storageKey = 'materials/' + user.id + '/' + id + '/' + safeName(file.name);
  await c.env.FILES.put(storageKey, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type || 'application/octet-stream' },
    customMetadata: { owner: user.id, material: id },
  });
  const title = text(form.get('title'), 160) || file.name.replace(/\.[^.]+$/, '');
  const mime = file.type || (kind === 'pdf' ? 'application/pdf' : kind === 'docx' ? ALLOWED['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] : 'text/plain');
  await exec(c, `INSERT INTO materials (id, owner_id, folder_id, title, file_name, mime_type, size, storage_key, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?)`,
    id, user.id, folderId, title.slice(0, 160), file.name.slice(0, 200), mime, file.size, storageKey, nowIso(), nowIso());
  await audit(c, user.id, 'material.upload', 'material', id, file.name);
  return c.json({ material: { id, title, fileName: file.name, mimeType: mime, size: file.size, status: 'ready', folderId, sharedWith: [] } }, 201);
});

materials.get('/materials/:id', async c => {
  const user = currentUser(c);
  const material = await readableMaterial(c, c.req.param('id'));
  const shares = await all<{ id: string; classroom_id: string; name: string; created_at: string }>(c,
    `SELECT s.id, s.classroom_id, c.name, s.created_at FROM material_shares s JOIN classrooms c ON c.id = s.classroom_id WHERE s.material_id = ?`, material.id);
  const owner = material.owner_id === user.id;
  return c.json({
    material: {
      id: material.id, title: material.title, fileName: material.file_name, mimeType: material.mime_type,
      size: Number(material.size), status: material.status, createdAt: material.created_at, ownerId: material.owner_id,
    },
    shares: owner ? shares : shares.filter(row => row.classroom_id && row.name),
    canManage: owner,
    canShare: owner && user.role !== 'student',
  });
});

materials.patch('/materials/:id', async c => {
  const user = currentUser(c);
  const material = await ownedMaterial(c, c.req.param('id'), user.id);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const title = body.title === undefined ? material.title : text(body.title, 160);
  if (!title) fail('Give the material a title.', 400);
  let folderId: string | null = material.folder_id;
  if (body.folderId !== undefined) {
    folderId = body.folderId ? String(body.folderId) : null;
    if (folderId) {
      const folder = await one(c, 'SELECT id FROM folders WHERE id = ? AND owner_id = ?', folderId, user.id);
      if (!folder) fail('Target folder not found.', 404);
    }
  }
  await exec(c, 'UPDATE materials SET title = ?, folder_id = ?, updated_at = ? WHERE id = ?', title, folderId, nowIso(), material.id);
  return c.json({ ok: true });
});

materials.delete('/materials/:id', async c => {
  const user = currentUser(c);
  const material = await ownedMaterial(c, c.req.param('id'), user.id);
  const books = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM books WHERE material_id = ?', material.id);
  if (Number(books?.n ?? 0) > 0) fail('A study book was imported from this file. Delete that book first.', 409);
  if (material.storage_key) await c.env.FILES.delete(material.storage_key);
  await exec(c, 'DELETE FROM materials WHERE id = ?', material.id);
  await audit(c, user.id, 'material.delete', 'material', material.id, material.file_name);
  return c.json({ ok: true });
});

materials.get('/materials/:id/download', async c => {
  const material = await readableMaterial(c, c.req.param('id'));
  if (!material.storage_key) fail('This material has no stored file.', 404);
  const object = await c.env.FILES.get(material.storage_key);
  if (!object) fail('The stored file is unavailable.', 404);
  const inline = c.req.query('inline') === '1' && ['application/pdf', 'text/plain', 'text/markdown'].includes(material.mime_type);
  const headers = new Headers();
  headers.set('Content-Type', material.mime_type || 'application/octet-stream');
  headers.set('Content-Length', String(object.size));
  headers.set('Cache-Control', 'private, max-age=0, no-store');
  headers.set('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName(material.file_name)}"`);
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(object.body, { headers });
});

materials.post('/materials/:id/shares', async c => {
  const user = currentUser(c);
  const material = await ownedMaterial(c, c.req.param('id'), user.id);
  const body = (await c.req.json().catch(() => ({}))) as { classroomIds?: string[] };
  const ids = Array.isArray(body.classroomIds) ? [...new Set(body.classroomIds.map(String))].slice(0, 20) : [];
  if (!ids.length) fail('Choose at least one classroom to share with.', 400);
  const shared: string[] = [];
  for (const classroomId of ids) {
    const classroom = await assertClassroomTeacher(c, classroomId);
    const existing = await one<{ id: string }>(c, 'SELECT id FROM material_shares WHERE material_id = ? AND classroom_id = ?', material.id, classroom.id);
    if (existing) { shared.push(classroom.id); continue; }
    await exec(c, 'INSERT INTO material_shares (id, material_id, classroom_id, shared_by, created_at) VALUES (?, ?, ?, ?, ?)',
      uid('shr'), material.id, classroom.id, user.id, nowIso());
    shared.push(classroom.id);
    const students = await all<{ user_id: string }>(c, 'SELECT user_id FROM memberships WHERE classroom_id = ? AND role = ?', classroom.id, 'student');
    for (const student of students) await notify(c, student.user_id, 'material.shared', 'New material in ' + classroom.name, material.title);
  }
  await audit(c, user.id, 'material.share', 'material', material.id, shared.join(','));
  return c.json({ ok: true, sharedWith: shared });
});

materials.delete('/shares/:id', async c => {
  const user = currentUser(c);
  const share = await one<{ id: string; material_id: string; classroom_id: string }>(c, 'SELECT id, material_id, classroom_id FROM material_shares WHERE id = ?', c.req.param('id'));
  if (!share) fail('Share not found.', 404);
  const material = await one<{ owner_id: string }>(c, 'SELECT owner_id FROM materials WHERE id = ?', share.material_id);
  const classroom = await getClassroom(c, share.classroom_id);
  if (material?.owner_id !== user.id && classroom.owner_id !== user.id) fail('You cannot revoke this share.', 403);
  await exec(c, 'DELETE FROM material_shares WHERE id = ?', share.id);
  await audit(c, user.id, 'material.unshare', 'material', share.material_id, share.classroom_id);
  return c.json({ ok: true });
});

materials.get('/classrooms/:id/materials', async c => {
  const { classroom, member } = await assertClassroomAccess(c, c.req.param('id'));
  const rows = await all<{ share_id: string; id: string; title: string; file_name: string; mime_type: string; size: number; shared_at: string; shared_by: string }>(c,
    `SELECT s.id AS share_id, m.id, m.title, m.file_name, m.mime_type, m.size, s.created_at AS shared_at, u.name AS shared_by
     FROM material_shares s JOIN materials m ON m.id = s.material_id JOIN users u ON u.id = s.shared_by
     WHERE s.classroom_id = ? ORDER BY s.created_at DESC`, classroom.id);
  const books = await all<{ id: string; title: string; subject: string; section_count: number; owner_id: string }>(c,
    `SELECT id, title, subject, section_count, owner_id FROM books WHERE owner_id = ? ORDER BY created_at DESC`, classroom.owner_id);
  return c.json({
    materials: rows,
    books: (classroom.owner_id === currentUser(c).id || isTeacherOf(member)) ? books : [],
  });
});

export default materials;
