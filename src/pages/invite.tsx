import { useState } from 'react';
import { ArrowRight, GraduationCap, Mail, UserPlus } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import { Button, Card, Spinner, useToast } from '../ui';

type InvitationInfo = { classroom: string; owner: string; room: string | null; email: string; status: string; expiresAt: string };

export default function InvitePage({ token }: { token: string }) {
  const { navigate } = useRouter();
  const { notify } = useToast();
  const invite = useAsync(() => api.get<{ invitation: InvitationInfo }>('/api/invitations/' + encodeURIComponent(token)), [token]);
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    try {
      const result = await api.post<{ classroomId: string }>('/api/invitations/accept', { token });
      notify('You joined the classroom.', 'success');
      navigate('/classrooms/' + result.classroomId);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  const info = invite.data?.invitation;
  const usable = info?.status === 'pending';

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <Card className="w-full max-w-lg overflow-hidden">
        <div className="bg-ink px-6 py-7 text-white">
          <div className="flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand"><GraduationCap className="h-5 w-5" aria-hidden /></span>
            <div><p className="font-display text-xl">Learnova</p><p className="text-[10px] uppercase tracking-[0.2em] text-white/50">Classroom invitation</p></div>
          </div>
          <p className="mt-5 font-display text-2xl">{info ? info.classroom : 'Checking your invitation…'}</p>
          {info && <p className="mt-1 text-sm text-white/60">Teacher: {info.owner}{info.room ? ' · Room: ' + info.room : ''}</p>}
        </div>
        <div className="p-6">
          {invite.loading && !info ? <Spinner /> : !info ? (
            <div className="text-sm text-bad">{invite.error ?? 'This invitation is not available.'}</div>
          ) : (
            <>
              <div className="flex items-center gap-2 rounded-lg bg-paper px-3 py-2 text-sm text-ink-600">
                <Mail className="h-4 w-4 text-ink-400" aria-hidden />
                Invited email: <strong>{info.email}</strong>
              </div>
              <p className="mt-3 text-sm text-ink-500">
                {usable
                  ? 'Accepting adds you to this classroom so you can open shared materials and assigned assessments.'
                  : info.status === 'accepted'
                    ? 'This invitation has already been accepted. Open your classrooms to continue.'
                    : 'This invitation is no longer active. Ask your teacher for a new link.'}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {usable && <Button variant="primary" loading={busy} onClick={accept}><UserPlus className="h-4 w-4" aria-hidden /> Accept invitation</Button>}
                <Button onClick={() => navigate('/')}>Go to my workspace <ArrowRight className="h-4 w-4" aria-hidden /></Button>
              </div>
              <p className="mt-3 text-[11px] text-ink-400">Expires {new Date(info.expiresAt).toLocaleString()}. The invitation only works for the email above.</p>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
