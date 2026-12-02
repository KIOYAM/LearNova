import { useState } from 'react';
import { ArrowRight, Mail, UserPlus, X, Clock, ShieldCheck, GraduationCap } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import { Button, Card, useToast, Spinner, cx } from '../ui';
import { Lock } from 'lucide-react';

type InvitationInfo = {
  classroom: string;
  owner: string;
  room: string | null;
  email: string;
  status: string;
  expiresAt: string;
};

export default function InvitePage({ token }: { token: string }) {
  const { navigate } = useRouter();
  const { notify } = useToast();
  const invite = useAsync(
    () => api.get<{ invitation: InvitationInfo }>('/api/invitations/' + encodeURIComponent(token)),
    [token],
  );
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
    <div
      className="relative min-h-screen items-center justify-center px-4 py-10 overflow-hidden"
      style={{
        background:
          'radial-gradient(1200px 600px at 100% -10%, rgba(59, 58, 143, 0.08), transparent 60%),' +
          'radial-gradient(900px 500px at -10% 110%, rgba(194, 112, 61, 0.08), transparent 60%)',
      }}
    >
      <Card className="w-full max-w-lg backdrop-blur-xl overflow-hidden">
        {/* Left accent stripe */}
        <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-gradient-to-b from-brand to-brand-dark opacity-90" aria-hidden />
        <div className="relative z-10 p-6">

          {/* Header */}
          <div className="flex items-center gap-2 mb-6">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white shadow-lg shadow-brand/30">
              <GraduationCap className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="font-display text-xl text-ink">Learnova</p>
              <p className="text-[10px] uppercase tracking-[0.2em] text-ink-400">Classroom invitation</p>
            </div>
          </div>

          {/* Info banner */}
          <div className="mb-6 rounded-xl border border-ink/15 bg-paper/60 p-4 text-sm text-ink-500">
            <span className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-ink-400" aria-hidden /> Invited email:
              <strong className="font-medium text-ink">{info?.email}</strong>
            </span>
          </div>

          {/* Classroom details */}
          <p className="font-display text-2xl text-ink mb-2">
            {info?.classroom || 'Checking your invitation…'}
          </p>
          {info && (
            <p className="text-[11px] text-ink-500 mb-4">
              {info.owner} {info.room ? '· Room: ' + info.room : ''}
            </p>
          )}

          {/* Status */}
          <p
            className={cx(
              'mt-3 text-[11px] leading-relaxed text-ink-400',
              usable ? '' : 'text-bad',
            )}
          >
            {usable
              ? 'Accepting adds you to this classroom so you can open shared materials and assigned assessments.'
              : info?.status === 'accepted'
                ? 'This invitation has already been accepted. Open your classrooms to continue.'
                : 'This invitation is no longer active. Ask your teacher for a new link.'}
          </p>

          {/* Expiry info */}
          {info && (
            <div className="mt-4 flex items-center justify-between text-xs text-ink-400">
              <span>
                Expires {new Date(info.expiresAt).toLocaleString()}
              </span>
              <span>
                The invitation only works for the email above.
              </span>
            </div>
          )}

          {/* Action buttons */}
          <div className="mt-6 flex flex-wrap gap-2">
            {usable && (
              <Button
                variant="primary"
                loading={busy}
                onClick={accept}
              >
                <UserPlus className="h-4 w-4" aria-hidden /> Accept invitation
              </Button>
            )}
            <Button
              onClick={() => navigate('/')}
              className="flex items-center justify-center gap-2 rounded-lg border border-ink/10 bg-white px-4 py-2.5 text-sm font-medium text-ink transition hover:border-ink/25 hover:bg-paper"
            >
              Go to my workspace <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
