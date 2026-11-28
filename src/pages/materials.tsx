import { useEffect, useRef, useState } from 'react';
import {
  BookOpen, ChevronRight, Download, Eye, FileText, Folder, FolderPlus, HardDrive, Pencil, Share2, Trash2, Upload, X,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useUser } from '../lib/user';
import type { ClassroomSummary, Folder as FolderType, MaterialItem, MaterialsResponse } from '../lib/types';
import {
  Badge, Button, Card, CardHead, Empty, Field, Input, Modal, ProgressBar, Select, Spinner, formatBytes, formatDate, useToast,
} from '../ui';

export default function MaterialsPage() {
  const user = useUser();
  const { notify } = useToast();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const query = '/api/materials?' + new URLSearchParams({ ...(folderId ? { folderId } : {}), ...(search ? { q: search } : {}) }).toString();
  const data = useAsync(() => api.get<MaterialsResponse>(query), [folderId, search]);
  const tree = useAsync(() => api.get<{ folders: FolderType[] }>('/api/folders'), []);
  const classrooms = useAsync(() => api.get<{ classrooms: ClassroomSummary[] }>('/api/classrooms'), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [newFolder, setNewFolder] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState<MaterialItem | null>(null);
  const [shareIds, setShareIds] = useState<string[]>([]);
  const [moving, setMoving] = useState<MaterialItem | null>(null);
  const [moveTarget, setMoveTarget] = useState('');
  const [renaming, setRenaming] = useState<MaterialItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [preview, setPreview] = useState<MaterialItem | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<MaterialItem | null>(null);

  useEffect(() => { setSearch(''); }, [folderId]);

  const folders = data.data?.folders ?? [];
  const materials = data.data?.materials ?? [];
  const breadcrumb = data.data?.breadcrumb ?? [];
  const usage = data.data?.usage;
  const canShare = user.role !== 'student';

  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    setProgress(8);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('title', file.name.replace(/\.[^.]+$/, ''));
      if (folderId) form.append('folderId', folderId);
      const timer = window.setInterval(() => setProgress(value => Math.min(90, value + 7)), 250);
      await api.post('/api/materials', form);
      window.clearInterval(timer);
      setProgress(100);
      notify('Uploaded ' + file.name + '.', 'success');
      await data.reload();
      await tree.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setUploading(false);
      window.setTimeout(() => setProgress(0), 700);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function createFolder() {
    setBusy(true);
    try {
      await api.post('/api/folders', { name: folderName, parentId: folderId });
      setNewFolder(false);
      setFolderName('');
      notify('Folder created.', 'success');
      await data.reload();
      await tree.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!sharing || !shareIds.length) return;
    setBusy(true);
    try {
      await api.post('/api/materials/' + sharing.id + '/shares', { classroomIds: shareIds });
      notify('Shared with ' + shareIds.length + ' classroom' + (shareIds.length > 1 ? 's' : '') + '.', 'success');
      setSharing(null);
      setShareIds([]);
      await data.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function openPreview(material: MaterialItem) {
    setPreview(material);
    setPreviewText('');
    if (material.mimeType.startsWith('text/')) {
      try {
        const response = await fetch('/api/materials/' + material.id + '/download?inline=1');
        if (!response.ok) throw new Error('Preview unavailable.');
        setPreviewText(await response.text());
      } catch (err) {
        setPreviewText(errorMessage(err));
      }
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Personal library</p>
          <h1 className="mt-1 text-3xl">Materials</h1>
          <p className="mt-1 text-sm text-ink-500">Private files stay private until you share them with a specific classroom.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setNewFolder(true)}><FolderPlus className="h-4 w-4" aria-hidden /> New folder</Button>
          <Button variant="primary" onClick={() => fileInput.current?.click()} loading={uploading}><Upload className="h-4 w-4" aria-hidden /> Upload</Button>
          <input ref={fileInput} type="file" accept=".pdf,.docx,.txt,.md" className="hidden" aria-label="Upload a material"
            onChange={event => void upload(event.target.files?.[0])} />
        </div>
      </header>

      {progress > 0 && <ProgressBar value={progress} label="Upload progress" />}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button onClick={() => setFolderId(null)} className={breadcrumb.length === 0 ? 'font-semibold text-ink' : 'text-brand hover:underline'}>My materials</button>
        {breadcrumb.map(folder => (
          <span key={folder.id} className="flex items-center gap-2">
            <ChevronRight className="h-3.5 w-3.5 text-ink-300" aria-hidden />
            <button onClick={() => setFolderId(folder.id)} className={breadcrumb[breadcrumb.length - 1].id === folder.id ? 'font-semibold text-ink' : 'text-brand hover:underline'}>{folder.name}</button>
          </span>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search files" aria-label="Search files" className="h-9 w-40 sm:w-56" />
          {search && <Button size="sm" onClick={() => setSearch('')}><X className="h-3.5 w-3.5" aria-hidden /></Button>}
        </div>
      </div>

      {usage && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ink/10 bg-white px-4 py-2.5 text-xs text-ink-500">
          <HardDrive className="h-4 w-4 text-ink-400" aria-hidden />
          <span>{usage.count} files · {formatBytes(usage.bytes)} stored</span>
          <span className="text-ink-300">|</span>
          <span>Per-owner isolation enforced on every download</span>
        </div>
      )}

      {data.loading && !data.data ? <Spinner /> : data.error ? <p className="text-sm text-bad">{data.error}</p> : (
        <div className="space-y-4">
          {folders.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {folders.map(folder => (
                <div key={folder.id} className="card flex items-center gap-2 p-3">
                  <button onClick={() => setFolderId(folder.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent"><Folder className="h-4 w-4" /></span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{folder.name}</span>
                      <span className="block text-[11px] text-ink-400">Folder</span>
                    </span>
                  </button>
                  <Button size="sm" variant="ghost" onClick={async () => {
                    const next = window.prompt('Rename folder', folder.name);
                    if (!next || next.trim() === folder.name) return;
                    try { await api.patch('/api/folders/' + folder.id, { name: next.trim() }); notify('Folder renamed.', 'success'); await data.reload(); await tree.reload(); }
                    catch (err) { notify(errorMessage(err), 'error'); }
                  }} aria-label={'Rename ' + folder.name}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="danger" onClick={async () => {
                    if (!window.confirm('Delete folder “' + folder.name + '” and everything inside it? This cannot be undone.')) return;
                    try { await api.delete('/api/folders/' + folder.id + '?force=1'); notify('Folder deleted.', 'success'); await data.reload(); await tree.reload(); }
                    catch (err) { notify(errorMessage(err), 'error'); }
                  }} aria-label={'Delete ' + folder.name}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              ))}
            </div>
          )}

          <Card>
            <CardHead title={breadcrumb.length ? breadcrumb[breadcrumb.length - 1].name : 'Files'} subtitle={materials.length + ' item' + (materials.length === 1 ? '' : 's')} />
            {materials.length === 0 ? (
              <div className="p-4 sm:p-5">
                <Empty icon={<BookOpen className="h-7 w-7" />} title="No files here yet"
                  hint="Upload a PDF, DOCX, TXT or Markdown file. Files are stored privately and only classroom shares make them visible to students."
                  action={<Button variant="primary" onClick={() => fileInput.current?.click()}><Upload className="h-4 w-4" aria-hidden /> Upload a file</Button>} />
              </div>
            ) : (
              <ul className="divide-y divide-ink/5">
                {materials.map(material => (
                  <li key={material.id} className="flex flex-wrap items-start gap-3 p-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper text-ink-500"><FileText className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold">{material.title}</p>
                        {material.sharedWith.length > 0
                          ? material.sharedWith.map(name => <Badge key={name} tone="brand">Shared · {name}</Badge>)
                          : <Badge tone="neutral">Private</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-ink-400">{material.fileName} · {formatBytes(material.size)} · {formatDate(material.createdAt, false)}</p>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" onClick={() => void openPreview(material)}><Eye className="h-3.5 w-3.5" aria-hidden /> Preview</Button>
                      <a className="btn btn-ghost btn-sm" href={'/api/materials/' + material.id + '/download'}><Download className="h-3.5 w-3.5" aria-hidden /> Download</a>
                      {canShare && <Button size="sm" onClick={() => { setSharing(material); setShareIds([]); }}><Share2 className="h-3.5 w-3.5" aria-hidden /> Share</Button>}
                      <Button size="sm" onClick={() => { setMoving(material); setMoveTarget(material.folderId ?? ''); }}>Move</Button>
                      <Button size="sm" onClick={() => { setRenaming(material); setRenameValue(material.title); }}><Pencil className="h-3.5 w-3.5" aria-hidden /></Button>
                      <Button size="sm" variant="danger" onClick={() => setConfirmDelete(material)}><Trash2 className="h-3.5 w-3.5" aria-hidden /></Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      <Modal open={newFolder} onClose={() => setNewFolder(false)} title="New folder"
        footer={<><Button onClick={() => setNewFolder(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={createFolder} disabled={!folderName.trim()}>Create folder</Button></>}>
        <Field label="Folder name" htmlFor="folder-name"><Input id="folder-name" value={folderName} onChange={event => setFolderName(event.target.value)} placeholder="Algebra" /></Field>
        <p className="mt-2 text-xs text-ink-400">Nested inside {breadcrumb.length ? breadcrumb[breadcrumb.length - 1].name : 'My materials'}.</p>
      </Modal>

      <Modal open={Boolean(sharing)} onClose={() => setSharing(null)} title={'Share “' + (sharing?.title ?? '') + '”'}
        footer={<><Button onClick={() => setSharing(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={share} disabled={!shareIds.length}>Share with {shareIds.length || 'no'} classroom{shareIds.length === 1 ? '' : 's'}</Button></>}>
        <p className="text-sm text-ink-500">Only members of the classrooms you select will see this file. The original stays in your private library.</p>
        <div className="mt-3 space-y-2">
          {(classrooms.data?.classrooms ?? []).filter(room => room.role === 'teacher' && !room.archived).map(room => (
            <label key={room.id} className="flex items-center gap-2 rounded-lg border border-ink/10 p-2.5 text-sm">
              <input type="checkbox" checked={shareIds.includes(room.id)} className="h-4 w-4 rounded border-ink/30"
                onChange={event => setShareIds(old => event.target.checked ? [...old, room.id] : old.filter(id => id !== room.id))} />
              <span className="flex-1">{room.name}</span>
              <span className="text-xs text-ink-400">{room.students} students</span>
            </label>
          ))}
          {(classrooms.data?.classrooms ?? []).filter(room => room.role === 'teacher' && !room.archived).length === 0 && (
            <p className="text-sm text-ink-400">Create a classroom first — sharing targets your own classrooms.</p>
          )}
        </div>
      </Modal>

      <Modal open={Boolean(moving)} onClose={() => setMoving(null)} title="Move file"
        footer={<><Button onClick={() => setMoving(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={async () => {
          if (!moving) return;
          setBusy(true);
          try {
            await api.patch('/api/materials/' + moving.id, { folderId: moveTarget || null });
            notify('File moved.', 'success');
            setMoving(null);
            await data.reload();
          } catch (err) { notify(errorMessage(err), 'error'); } finally { setBusy(false); }
        }}>Move file</Button></>}>
        <Field label="Destination" htmlFor="move-target">
          <Select id="move-target" value={moveTarget} onChange={event => setMoveTarget(event.target.value)}>
            <option value="">My materials (root)</option>
            {(tree.data?.folders ?? []).map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </Select>
        </Field>
      </Modal>

      <Modal open={Boolean(renaming)} onClose={() => setRenaming(null)} title="Rename file"
        footer={<><Button onClick={() => setRenaming(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={async () => {
          if (!renaming) return;
          setBusy(true);
          try {
            await api.patch('/api/materials/' + renaming.id, { title: renameValue });
            notify('File renamed.', 'success');
            setRenaming(null);
            await data.reload();
          } catch (err) { notify(errorMessage(err), 'error'); } finally { setBusy(false); }
        }}>Save name</Button></>}>
        <Field label="Title" htmlFor="rename-value"><Input id="rename-value" value={renameValue} onChange={event => setRenameValue(event.target.value)} /></Field>
      </Modal>

      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title={preview?.title ?? 'Preview'} wide
        footer={<><a className="btn btn-ghost" href={preview ? '/api/materials/' + preview.id + '/download' : '#'}><Download className="h-4 w-4" aria-hidden /> Download original</a><Button variant="primary" onClick={() => setPreview(null)}>Close</Button></>}>
        {preview?.mimeType === 'application/pdf' ? (
          <iframe title={preview.title} src={'/api/materials/' + preview.id + '/download?inline=1'} className="h-[65vh] w-full rounded-lg border border-ink/10" />
        ) : preview?.mimeType.startsWith('text/') ? (
          <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg bg-paper p-4 text-xs leading-relaxed scroll-thin">{previewText || 'Loading…'}</pre>
        ) : (
          <div className="rounded-lg border border-ink/10 bg-paper p-6 text-sm text-ink-500">
            <p className="font-semibold text-ink">Preview is not available for this format</p>
            <p className="mt-1">DOCX files can be downloaded and opened in a document editor. PDF and text files preview in the browser.</p>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(confirmDelete)} onClose={() => setConfirmDelete(null)} title="Delete this file?"
        footer={<><Button onClick={() => setConfirmDelete(null)}>Keep file</Button><Button variant="danger" loading={busy} onClick={async () => {
          if (!confirmDelete) return;
          setBusy(true);
          try {
            await api.delete('/api/materials/' + confirmDelete.id);
            notify('File deleted.', 'success');
            setConfirmDelete(null);
            await data.reload();
          } catch (err) { notify(errorMessage(err), 'error'); } finally { setBusy(false); }
        }}>Delete permanently</Button></>}>
        <p className="text-sm text-ink-600">“{confirmDelete?.title}” will be removed from storage, along with every classroom share of it. This cannot be undone.</p>
      </Modal>
    </div>
  );
}
