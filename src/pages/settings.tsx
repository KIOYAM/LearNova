import { useEffect, useState } from 'react';
import { Bell, KeyRound, Save, ShieldCheck, UserRound } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useUser } from '../lib/user';
import type { AiSettings, Profile } from '../lib/types';
import { Badge, Button, Card, CardHead, Field, Input, Select, Spinner, useToast } from '../ui';

export default function SettingsPage() {
  const user = useUser();
  const { notify } = useToast();
  const bootstrap = useAsync(() => api.get<{ profile: Profile | null }>('/api/bootstrap'), []);
  const ai = useAsync(() => api.get<AiSettings>('/api/ai/settings'), []);
  const reminders = useAsync(() => api.get<{ frequency: string; time: string; timezone: string; push_enabled: number }>('/api/reminders'), []);

  const [profile, setProfile] = useState<Profile>({ grade: '', exam: '', language: 'English', subjects: [], phone: '', emailOptIn: true, smsOptIn: false });
  const [name, setName] = useState(user.name);
  const [subjects, setSubjects] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [provider, setProvider] = useState('gemini');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState('');
  const [frequency, setFrequency] = useState('Daily');
  const [time, setTime] = useState('19:00');
  const [reminderBusy, setReminderBusy] = useState(false);

  useEffect(() => {
    if (bootstrap.data?.profile) {
      setProfile(bootstrap.data.profile);
      setSubjects(bootstrap.data.profile.subjects.join(', '));
    }
  }, [bootstrap.data]);

  useEffect(() => {
    if (ai.data) { setProvider(ai.data.provider); setModel(ai.data.models[ai.data.provider] ?? ai.data.model ?? ''); }
  }, [ai.data]);

  useEffect(() => {
    if (reminders.data) { setFrequency(reminders.data.frequency); setTime(reminders.data.time); }
  }, [reminders.data]);

  async function saveProfile() {
    setSavingProfile(true);
    try {
      await api.put('/api/profile', { name, ...profile, subjects: subjects.split(',').map(value => value.trim()).filter(Boolean) });
      notify('Profile saved.', 'success');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveAi(remove = false) {
    setAiBusy(true);
    setAiStatus('');
    try {
      if (remove) {
        await api.delete('/api/ai/settings', { provider });
        setApiKey('');
        setAiStatus('Saved key removed for ' + provider + '.');
        notify('API key removed.', 'success');
      } else {
        await api.put('/api/ai/settings', { provider, model, apiKey });
        setApiKey('');
        setAiStatus('Settings saved. Press “Test connection” to confirm the key works.');
        notify('AI settings saved.', 'success');
      }
      await ai.reload();
    } catch (err) {
      setAiStatus(errorMessage(err));
      notify(errorMessage(err), 'error');
    } finally {
      setAiBusy(false);
    }
  }

  async function testAi() {
    setAiBusy(true);
    setAiStatus('Testing the provider connection…');
    try {
      const result = await api.post<{ provider: string }>('/api/ai/test');
      setAiStatus('Connection works with ' + result.provider + '.');
    } catch (err) {
      setAiStatus(errorMessage(err));
    } finally {
      setAiBusy(false);
    }
  }

  async function saveReminders() {
    setReminderBusy(true);
    try {
      await api.put('/api/reminders', { frequency, time, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata', pushEnabled: frequency !== 'Off' });
      notify('Reminder schedule saved. Nudges appear in your notifications.', 'success');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setReminderBusy(false);
    }
  }

  const info = ai.data;

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-semibold text-ink-400">Account</p>
        <h1 className="mt-1 text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-ink-500">Your profile, AI provider keys and study reminders.</p>
      </header>

      <Card>
        <CardHead title="Profile" subtitle="Shown to teachers in classrooms you belong to" action={<UserRound className="h-4 w-4 text-ink-400" />} />
        <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
          <Field label="Full name" htmlFor="p-name"><Input id="p-name" value={name} onChange={event => setName(event.target.value)} /></Field>
          <Field label="Email" htmlFor="p-email"><Input id="p-email" value={user.email} disabled /></Field>
          <Field label="Grade / class" htmlFor="p-grade"><Input id="p-grade" value={profile.grade} onChange={event => setProfile(old => ({ ...old, grade: event.target.value }))} placeholder="Grade 10" /></Field>
          <Field label="Exam or goal" htmlFor="p-exam"><Input id="p-exam" value={profile.exam} onChange={event => setProfile(old => ({ ...old, exam: event.target.value }))} placeholder="TNPSC Group IV" /></Field>
          <Field label="Preferred language" htmlFor="p-language"><Input id="p-language" value={profile.language} onChange={event => setProfile(old => ({ ...old, language: event.target.value }))} /></Field>
          <Field label="Subjects" htmlFor="p-subjects" hint="Comma separated."><Input id="p-subjects" value={subjects} onChange={event => setSubjects(event.target.value)} placeholder="Mathematics, Science" /></Field>
          <Field label="Phone (SMS reminders)" htmlFor="p-phone" hint="Optional. Only used for assessment reminders you opt into.">
            <Input id="p-phone" value={profile.phone ?? ''} onChange={event => setProfile(old => ({ ...old, phone: event.target.value }))} placeholder="+91 90000 00000" inputMode="tel" />
          </Field>
        </div>
        <div className="space-y-2 px-4 pb-4 sm:px-5">
          <label className="flex items-center gap-2 text-sm text-ink-600">
            <input type="checkbox" checked={profile.emailOptIn !== false} onChange={event => setProfile(old => ({ ...old, emailOptIn: event.target.checked }))} className="h-4 w-4 rounded border-ink/30" />
            Email me assessment reminders
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-600">
            <input type="checkbox" checked={Boolean(profile.smsOptIn)} onChange={event => setProfile(old => ({ ...old, smsOptIn: event.target.checked }))} className="h-4 w-4 rounded border-ink/30" disabled={!profile.phone} />
            Text me assessment reminders{!profile.phone && <span className="text-[11px] text-ink-400">(add a phone number first)</span>}
          </label>
          <p className="text-[11px] text-ink-400">In-app notifications are always delivered. Email and SMS need a provider configured by the platform owner.</p>
        </div>
        <div className="flex justify-end border-t border-ink/10 px-4 py-3 sm:px-5">
          <Button variant="primary" loading={savingProfile} onClick={saveProfile}><Save className="h-4 w-4" aria-hidden /> Save profile</Button>
        </div>
      </Card>

      <Card>
        <CardHead title="AI engine" subtitle="AI features use your own provider key. Keys are encrypted at rest and never sent to the browser again."
          action={<KeyRound className="h-4 w-4 text-ink-400" />} />
        <div className="p-4 sm:p-5">
          {ai.loading && !info ? <Spinner /> : (
            <>
              {!info?.vaultReady && (
                <p className="mb-3 rounded-lg border border-bad/25 bg-bad-soft px-3 py-2 text-sm text-bad">
                  The server has no <code>AI_KEY_SECRET</code>, so provider keys cannot be stored. Ask the app owner to set it, then reload this page.
                </p>
              )}
              {info && info.configuredProviders.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {info.configuredProviders.map(item => <Badge key={item} tone="good">{info.labels[item] ?? item} · ••••{info.keyLast4[item]}</Badge>)}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Provider" htmlFor="ai-provider">
                  <Select id="ai-provider" value={provider} onChange={event => { setProvider(event.target.value); setModel(info?.models[event.target.value] ?? info?.defaultModels[event.target.value] ?? ''); }}>
                    {Object.entries(info?.labels ?? { gemini: 'Google Gemini', openai: 'OpenAI', grok: 'xAI Grok', claude: 'Anthropic Claude' }).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </Select>
                </Field>
                <Field label="Model" htmlFor="ai-model" hint={'Default: ' + (info?.defaultModels[provider] ?? '')}><Input id="ai-model" value={model} onChange={event => setModel(event.target.value)} placeholder={info?.defaultModels[provider] ?? ''} /></Field>
                <Field label="API key" htmlFor="ai-key" hint="Paste only the key. It is encrypted before storage." className="sm:col-span-2">
                  <Input id="ai-key" type="password" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder={info?.hasKey ? 'A key is saved — enter a new one to replace it' : 'Paste your provider API key'} autoComplete="off" />
                </Field>
              </div>
              {aiStatus && <p className="mt-3 rounded-lg border border-ink/10 bg-paper px-3 py-2 text-sm text-ink-600">{aiStatus}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="primary" loading={aiBusy} onClick={() => void saveAi(false)} disabled={!apiKey && !info?.hasKey}>Save key & model</Button>
                <Button loading={aiBusy} onClick={testAi} disabled={!info?.hasKey}>Test connection</Button>
                <Button variant="danger" loading={aiBusy} onClick={() => void saveAi(true)} disabled={!info?.configuredProviders.length}>Remove saved key</Button>
              </div>
              <p className="mt-2 text-xs text-ink-400">Without a key, AI generation, the tutor and OCR are unavailable — the app tells you so instead of failing silently.</p>
            </>
          )}
        </div>
      </Card>

      <Card>
        <CardHead title="Study reminders" subtitle="In-app nudges appear in your notification bell" action={<Bell className="h-4 w-4 text-ink-400" />} />
        <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
          <Field label="Frequency" htmlFor="r-frequency">
            <Select id="r-frequency" value={frequency} onChange={event => setFrequency(event.target.value)}>
              {['Off', 'Daily', 'Weekdays', 'Weekly'].map(value => <option key={value}>{value}</option>)}
            </Select>
          </Field>
          <Field label="Time" htmlFor="r-time"><Input id="r-time" type="time" value={time} onChange={event => setTime(event.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 px-4 py-3 sm:px-5">
          <p className="text-xs text-ink-400">{reminders.data ? 'Time zone: ' + reminders.data.timezone : 'Using this device’s time zone.'}</p>
          <Button loading={reminderBusy} onClick={saveReminders}><ShieldCheck className="h-4 w-4" aria-hidden /> Save reminders</Button>
        </div>
      </Card>
    </div>
  );
}
