import { Hono } from 'hono';
import { HttpError, resolveUser, type AppEnv } from './lib';
import { ensureSchema } from './schema';
import adminRoutes from './routes/admin';
import authRoutes from './routes/auth';
import billingRoutes from './routes/billing';
import classroomRoutes from './routes/classrooms';
import learningRoutes from './routes/learning';
import libraryRoutes from './routes/library';
import materialRoutes from './routes/materials';
import reminderRoutes from './routes/reminders';
import seedRoutes from './routes/seed';
import testRoutes from './routes/tests';
import toolRoutes from './routes/tools';

const app = new Hono<AppEnv>();

app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'SAMEORIGIN');
});

app.use('/api/*', async (c, next) => {
  // Additive platform DDL once per isolate so preview/production databases pick up the
  // settings table and publishing columns without a manual migration step.
  await ensureSchema(c);
  c.set('user', await resolveUser(c));
  await next();
  c.header('Cache-Control', 'no-store');
});

app.get('/api/health', c => c.json({ ok: true, service: 'learnova', time: new Date().toISOString() }));

// Razorpay signs the exact raw body, so this route is registered before any JSON body
// middleware. The route handler itself calls c.req.text().

// Public Android build descriptor for the landing page. Values come from deployment
// configuration (ANDROID_APK_URL / _VERSION / _BYTES), so publishing a new APK never needs
// a front-end release; with no URL configured the landing page hides the download button.
app.get('/api/public/app', c => {
  const url = (c.env.ANDROID_APK_URL ?? '').trim();
  if (!url) return c.json({ android: null });
  const bytes = Number(c.env.ANDROID_APK_BYTES ?? '');
  return c.json({
    android: {
      url,
      version: (c.env.ANDROID_APK_VERSION ?? '1.0.0').trim(),
      sizeBytes: Number.isFinite(bytes) && bytes > 0 ? bytes : undefined,
    },
  });
});

app.route('/api', authRoutes);
app.route('/api', classroomRoutes);
app.route('/api', materialRoutes);
app.route('/api', learningRoutes);
app.route('/api', libraryRoutes);
app.route('/api', billingRoutes);
app.route('/api', reminderRoutes);
app.route('/api', testRoutes);
app.route('/api', toolRoutes);
app.route('/api', adminRoutes);
app.route('/api', seedRoutes);

app.notFound(c => {
  if (new URL(c.req.url).pathname.startsWith('/api/')) {
    return c.json({ error: 'That API endpoint does not exist.' }, 404);
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400);
  console.error('Unhandled error', err);
  return c.json({ error: 'Something went wrong on the server. Please retry.' }, 500);
});

export default app;
