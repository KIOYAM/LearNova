import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { api, ApiError } from '../api';
import { countLabel } from '../format';
import { colors, radius, space } from '../theme';
import type { Book, BookSection, BookSectionFull } from '../types';
import { Badge, Button, Card, Empty, Header, Loader, Notice, Row, Screen, SearchField, T } from '../ui';

const COVERS = [colors.brand, colors.ink, colors.grape, colors.good, colors.accent];

function BookTile({ title, subject, index }: { title: string; subject?: string; index: number }) {
  return (
    <View style={[styles.cover, { backgroundColor: COVERS[index % COVERS.length] }]}>
      <T numberOfLines={4} style={styles.coverTitle}>{title}</T>
      <T numberOfLines={1} style={styles.coverMeta}>{subject || 'General'}</T>
    </View>
  );
}

export default function ExploreScreen() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('All');
  const [selected, setSelected] = useState<Book | null>(null);
  const [sections, setSections] = useState<BookSection[]>([]);
  const [sectionsLoading, setSectionsLoading] = useState(false);
  const [reader, setReader] = useState<BookSectionFull | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // The catalogue only returns books that were published to this role, so
      // unpublished drafts never appear here.
      const result = await api.get<{ books: Book[] }>('/api/books/catalog');
      setBooks(result.books ?? []);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load the catalogue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadCatalog(); }, [loadCatalog]);

  const topics = useMemo(() => {
    const names = new Set<string>();
    for (const book of books) names.add(book.subject || 'General');
    return ['All', ...Array.from(names).slice(0, 6)];
  }, [books]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return books.filter(book => {
      const subject = book.subject || 'General';
      if (topic !== 'All' && subject !== topic) return false;
      if (!term) return true;
      return book.title.toLowerCase().includes(term) || subject.toLowerCase().includes(term);
    });
  }, [books, search, topic]);

  async function openBook(book: Book) {
    setSelected(book);
    setSections([]);
    setReader(null);
    setSectionsLoading(true);
    try {
      const result = await api.get<{ book: Book; sections: BookSection[] }>('/api/books/' + book.id);
      setSelected(result.book);
      setSections(result.sections ?? []);
    } catch (err) {
      Alert.alert('Could not open this book', err instanceof Error ? err.message : 'Please try again.');
      setSelected(null);
    } finally {
      setSectionsLoading(false);
    }
  }

  async function openSection(idx: number) {
    if (!selected) return;
    setReaderLoading(true);
    try {
      const result = await api.get<{ section: BookSectionFull }>('/api/books/' + selected.id + '/sections/' + idx);
      setReader(result.section);
    } catch (err) {
      Alert.alert('Could not load this section', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setReaderLoading(false);
    }
  }

  if (reader) {
    return (
      <Screen>
        <Header title={reader.title} subtitle={selected?.title} onBack={() => setReader(null)} />
        <Card>
          <T variant="tiny" style={{ marginBottom: 8 }}>Section {reader.idx + 1}{reader.page_no ? ' · Page ' + reader.page_no : ''}</T>
          <T variant="body" style={{ lineHeight: 24 }}>{reader.text}</T>
        </Card>
        <Row style={{ gap: 8, marginTop: 4 }}>
          <Button title="Back to sections" variant="soft" onPress={() => setReader(null)} style={{ flex: 1 }} />
        </Row>
      </Screen>
    );
  }

  if (selected) {
    return (
      <Screen onRefresh={() => { if (selected) void openBook(selected); }} refreshing={sectionsLoading}>
        <Header
          title={selected.title}
          subtitle={selected.subject + ' · ' + countLabel(selected.section_count, 'section')}
          onBack={() => { setSelected(null); setSections([]); }}
        />
        {sectionsLoading && sections.length === 0 ? <Loader label="Loading sections…" /> : null}
        {sections.length === 0 && !sectionsLoading ? <Empty title="No sections found" hint="This book has no readable content yet." /> : null}
        {sections.map(section => (
          <Pressable key={section.idx} onPress={() => void openSection(section.idx)} accessibilityRole="button">
            <Card>
              <Row style={{ alignItems: 'flex-start', gap: 12 }}>
                <View style={styles.sectionNum}><T variant="small" style={{ fontWeight: '700', color: colors.brand, fontSize: 12 }}>{section.idx + 1}</T></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T variant="h3" numberOfLines={2}>{section.title}</T>
                  <T variant="small" style={{ marginTop: 2 }} numberOfLines={2}>{section.preview}</T>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.inkFaint} />
              </Row>
            </Card>
          </Pressable>
        ))}
        {readerLoading ? <Loader label="Opening section…" /> : null}
      </Screen>
    );
  }

  return (
    <Screen onRefresh={loadCatalog} refreshing={loading}>
      <Header
        title="Explore"
        subtitle="Books your teachers and the platform published."
      />

      <SearchField value={search} onChangeText={setSearch} placeholder="Search titles and subjects" />

      {topics.length > 2 ? (
        <Row style={{ flexWrap: 'wrap', gap: 6, marginBottom: space.md }}>
          {topics.map(name => {
            const active = topic === name;
            return (
              <Pressable key={name} onPress={() => setTopic(name)} accessibilityRole="button" accessibilityState={{ selected: active }} style={[styles.chip, active ? styles.chipActive : null]}>
                <T variant="small" style={{ fontSize: 12, fontWeight: '600', color: active ? colors.white : colors.inkSoft }}>{name}</T>
              </Pressable>
            );
          })}
        </Row>
      ) : null}

      {error ? <Notice>{error}</Notice> : null}
      {loading && books.length === 0 ? <Loader label="Loading the catalogue…" /> : null}
      {!loading && visible.length === 0 ? (
        <Empty
          title={books.length === 0 ? 'Nothing published yet' : 'No books match'}
          hint={books.length === 0
            ? 'When a teacher publishes a book, it appears here.'
            : 'Try a different search or topic.'}
          action={books.length > 0 ? <Button title="Clear filters" variant="soft" onPress={() => { setSearch(''); setTopic('All'); }} /> : undefined}
        />
      ) : null}

      {visible.map((book, index) => {
        return (
          <Pressable key={book.id} onPress={() => void openBook(book)} accessibilityRole="button">
            <Card>
              <Row style={{ alignItems: 'flex-start', gap: 12 }}>
                <BookTile title={book.title} subject={book.subject} index={index} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <T variant="h3" style={{ flex: 1 }} numberOfLines={2}>{book.title}</T>
                    <Badge tone={book.visibility === 'students' ? 'good' : 'brand'}>{book.visibility}</Badge>
                  </Row>
                  <T variant="small" style={{ marginTop: 3 }} numberOfLines={1}>{book.subject || 'General'} · {book.grade || 'All grades'}</T>
                  <Row style={{ marginTop: 7, gap: 10 }}>
                    <Row style={{ gap: 4 }}><Ionicons name="layers-outline" size={13} color={colors.inkSoft} /><T variant="small" style={{ fontSize: 12 }}>{book.section_count}</T></Row>
                    <Row style={{ gap: 4 }}><Ionicons name="help-circle-outline" size={13} color={colors.inkSoft} /><T variant="small" style={{ fontSize: 12 }}>{book.questions}</T></Row>
                  </Row>
                </View>
              </Row>
            </Card>
          </Pressable>
        );
      })}
      <View style={{ height: space.lg }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cover: { width: 62, height: 82, borderRadius: 8, padding: 6, justifyContent: 'space-between' },
  coverTitle: { color: colors.white, fontSize: 8.5, fontWeight: '700', lineHeight: 9.5 },
  coverMeta: { color: 'rgba(255,255,255,0.7)', fontSize: 6.5, fontWeight: '600' },
  sectionNum: { width: 28, height: 28, borderRadius: 8, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
});
