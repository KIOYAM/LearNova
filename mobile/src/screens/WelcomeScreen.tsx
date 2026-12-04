import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme';
import { BrandMark, Button, Screen } from '../ui';

const FEATURES = [
  { title: 'Import the book you already teach from', body: 'Drop in a PDF or DOCX. Learnova sections it and keeps the text exactly as published.' },
  { title: 'Grounded question generation', body: 'Questions are generated against one section, then land in a review queue. Nothing reaches a student unapproved.' },
  { title: 'Assessments graded on the server', body: 'Timers, attempt limits and answer release are enforced by the server, never by the browser.' },
  { title: 'Classrooms and student seats', body: 'Invite by email, assign rooms, and cap how many students each teacher can licence.' },
];

const STEPS = [
  { title: 'Import a book', body: 'PDF or DOCX in, sections and pages out. The text stays exactly as published.' },
  { title: 'Generate and approve', body: 'Choose a section and a difficulty. Approve what you like; drafts stay invisible to students.' },
  { title: 'Publish an assessment', body: 'Attach approved questions, pick the window, and watch results land per student.' },
];

const ROLES = [
  { name: 'Students', points: ['A catalogue of the books your teachers published', 'Timed assessments with instant feedback in learning mode', 'Per-question review once your teacher releases answers'] },
  { name: 'Teachers', points: ['Classrooms, materials and shareable books', 'Question generation with an approval queue', 'Results per student, with a review of every attempt'] },
  { name: 'Administrators', points: ['Seats, limits and professions from one settings page', 'Publish queue for every book on the platform', 'Audit trail for every privileged action'] },
];

export default function WelcomeScreen({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  return (
    <Screen>
      <View style={styles.brandRow}>
        <BrandMark size={36} />
        <Text style={styles.wordmark}>Learnova</Text>
      </View>

      <Text style={styles.headline}>Turn your book into an assessment.</Text>
      <Text style={styles.subhead}>
        Learnova sections the material your teachers already have, generates grounded questions for review, and grades every attempt on the server.
      </Text>

      <View style={styles.actions}>
        <Button title="Get started free" onPress={onStart} />
        <Button title="Sign in" variant="ghost" onPress={onSignIn} style={{ marginTop: 8 }} />
      </View>
      <Text style={styles.trust}>Session cookies only · Runs on Cloudflare Workers</Text>

      <View style={styles.preview}>
        <View style={styles.previewHead}>
          <Text style={styles.meta}>Algebra · Chapter 3</Text>
          <Text style={styles.previewTitle}>Factorising the difference of two squares</Text>
        </View>
        <View style={styles.previewBody}>
          <View style={styles.questionCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.meta}>Approved question</Text>
              <Text style={styles.meta}>Q3 of 5</Text>
            </View>
            <Text style={styles.questionText}>Factor x² − 9</Text>
            <View style={[styles.option, styles.optionActive]}>
              <View style={styles.keyActive}><Text style={styles.keyActiveText}>A</Text></View>
              <Text style={styles.optionActiveText}>(x − 3)(x + 3)</Text>
            </View>
            <View style={styles.option}>
              <View style={styles.key}><Text style={styles.keyText}>B</Text></View>
              <Text style={styles.optionText}>(x − 9)(x + 1)</Text>
            </View>
            <Text style={styles.graded}>Graded on the server</Text>
          </View>

          <View style={styles.reviewCard}>
            <Text style={styles.meta}>Attempt review</Text>
            <Text style={styles.reviewScore}>2 / 5</Text>
            <Text style={styles.reviewNote}>40% · answers released</Text>
            <View style={styles.track}><View style={styles.fill} /></View>
            <Text style={[styles.reviewNote, { marginTop: 10 }]}>Answers open after the assessment window closes.</Text>
          </View>
        </View>
      </View>

      <Text style={styles.eyebrow}>What it does</Text>
      <Text style={styles.h2}>From a book chapter to a graded assessment</Text>
      <View style={styles.rule} />
      {FEATURES.map(feature => (
        <View key={feature.title} style={styles.featureRow}>
          <Text style={styles.featureTitle}>{feature.title}</Text>
          <Text style={styles.featureBody}>{feature.body}</Text>
        </View>
      ))}

      <Text style={styles.eyebrow}>How it works</Text>
      <Text style={styles.h2}>Three steps, one loop</Text>
      <View style={styles.rule} />
      {STEPS.map((step, index) => (
        <View key={step.title} style={styles.stepRow}>
          <View style={styles.stepNum}><Text style={styles.stepNumText}>{index + 1}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.featureTitle}>{step.title}</Text>
            <Text style={styles.featureBody}>{step.body}</Text>
          </View>
        </View>
      ))}

      <Text style={styles.eyebrow}>Built for three people</Text>
      <Text style={styles.h2}>Same platform, three different jobs</Text>
      <View style={styles.rule} />
      {ROLES.map(role => (
        <View key={role.name} style={styles.roleCard}>
          <Text style={styles.featureTitle}>{role.name}</Text>
          {role.points.map(point => (
            <View key={point} style={styles.rolePointRow}>
              <Text style={styles.roleCheck}>✓</Text>
              <Text style={styles.rolePoint}>{point}</Text>
            </View>
          ))}
        </View>
      ))}

      <View style={styles.cta}>
        <BrandMark size={44} />
        <Text style={styles.ctaTitle}>Bring your own book. Publish in an afternoon.</Text>
        <Text style={styles.ctaBody}>Create a teacher account, import a chapter and generate your first approved questions.</Text>
        <Button title="Create an account" onPress={onStart} style={{ alignSelf: 'stretch', marginTop: 16 }} />
        <Button title="I already have one" variant="ghost" onPress={onSignIn} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Learnova</Text>
        <Text style={styles.footerText}>Read, practise, master.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  wordmark: { fontSize: 19, fontWeight: '600', color: colors.ink, letterSpacing: -0.3 },
  headline: { fontSize: 32, fontWeight: '600', color: colors.ink, letterSpacing: -0.6, lineHeight: 36, marginTop: 28 },
  subhead: { fontSize: 15, color: colors.inkSoft, lineHeight: 22, marginTop: 12 },
  actions: { marginTop: 24 },
  trust: { fontSize: 12, color: colors.inkFaint, marginTop: 12 },
  preview: { marginTop: 24, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.lineSoft, backgroundColor: colors.card, overflow: 'hidden' },
  previewHead: { padding: 16, backgroundColor: colors.paper, borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  previewTitle: { fontSize: 15, fontWeight: '600', color: colors.ink, marginTop: 2 },
  previewBody: { padding: 16, gap: 12 },
  meta: { fontSize: 11, fontWeight: '600', color: colors.inkFaint },
  questionCard: { borderWidth: 1, borderColor: colors.lineSoft, borderRadius: radius.md, padding: 14 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  questionText: { fontSize: 15, fontWeight: '600', color: colors.ink, marginTop: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: radius.sm, padding: 10, marginTop: 8 },
  optionActive: { borderColor: 'rgba(11,87,255,0.3)', backgroundColor: colors.brandSoft },
  key: { width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(11,11,20,0.05)', alignItems: 'center', justifyContent: 'center' },
  keyActive: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontSize: 10, fontWeight: '700', color: colors.inkSoft },
  keyActiveText: { fontSize: 10, fontWeight: '700', color: colors.white },
  optionText: { fontSize: 13, color: colors.inkSoft },
  optionActiveText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  graded: { fontSize: 12, fontWeight: '600', color: colors.good, marginTop: 12 },
  reviewCard: { borderWidth: 1, borderColor: colors.lineSoft, borderRadius: radius.md, padding: 14, backgroundColor: colors.paper },
  reviewScore: { fontSize: 24, fontWeight: '600', color: colors.ink, marginTop: 6 },
  reviewNote: { fontSize: 11, color: colors.inkFaint, marginTop: 2 },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(11,11,20,0.08)', marginTop: 8, overflow: 'hidden' },
  fill: { width: '40%', height: '100%', borderRadius: 3, backgroundColor: colors.brand },
  eyebrow: { fontSize: 12, fontWeight: '600', color: colors.brand, marginTop: 36 },
  h2: { fontSize: 22, fontWeight: '600', color: colors.ink, lineHeight: 28, marginTop: 4 },
  rule: { width: 48, height: 2, borderRadius: 1, backgroundColor: colors.accent, opacity: 0.7, marginTop: 8, marginBottom: 16 },
  featureRow: { marginBottom: 16 },
  featureTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  featureBody: { fontSize: 13, color: colors.inkSoft, lineHeight: 19, marginTop: 2 },
  stepRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  stepNum: { width: 28, height: 28, borderRadius: radius.sm, backgroundColor: 'rgba(11,11,20,0.04)', alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontSize: 13, fontWeight: '600', color: colors.inkSoft },
  roleCard: { borderWidth: 1, borderColor: colors.lineSoft, borderRadius: radius.md, padding: 14, backgroundColor: colors.card, marginBottom: 10 },
  rolePointRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  roleCheck: { fontSize: 12, fontWeight: '700', color: colors.good, lineHeight: 19 },
  rolePoint: { flex: 1, fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  cta: { alignItems: 'center', borderWidth: 1, borderColor: colors.lineSoft, borderRadius: radius.lg, backgroundColor: colors.card, padding: 20, marginTop: 32 },
  ctaTitle: { fontSize: 20, fontWeight: '600', color: colors.ink, textAlign: 'center', lineHeight: 26, marginTop: 12 },
  ctaBody: { fontSize: 13, color: colors.inkSoft, textAlign: 'center', lineHeight: 19, marginTop: 6 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.lineSoft, paddingTop: 16, marginTop: 24 },
  footerText: { fontSize: 12, color: colors.inkFaint },
});
