import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { api, ApiError } from '../api';
import { colors, space } from '../theme';
import type { Book, BookSection, BookSectionFull } from '../types';
import { Badge, Button, Card, Empty, Header, Loader, Notice, Row, Screen, T } from '../ui';

export default function ExploreScreen() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Book | null>(null);
  const [sections, setSections] = useState<BookSection[]>([]);
  const [sectionsLoading, setSectionsLoading] = useState(false);
  const [reader, setReader] = useState<BookSectionFull | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.get<{ books: Book[] }>('/api/books/catalog');
      setBooks(result.books ?? []);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load the catalogue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadCatalog(); }, [loadCatalog]);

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
          <T variant="tiny" style={{ color: colors.inkFaint, marginBottom: 8 }}>Section {reader.idx + 1}{reader.page_no ? ' · Page ' + reader.page_no : ''}</T>
          <T variant="body" style={{ lineHeight: 22 }}>{reader.text}</T>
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
        <Header title={selected.title} subtitle={selected.subject + ' · ' + selected.section_count + ' sections'} onBack={() => { setSelected(null); setSections([]); }} />
        {sectionsLoading && sections.length === 0 ? <Loader label="Loading sections…" /> : null}
        {sections.length === 0 && !sectionsLoading ? <Empty title="No sections found" hint="This book has no readable content yet." /> : null}
        {sections.map(section => (
          <Pressable key={section.idx} onPress={() => void openSection(section.idx)} accessibilityRole="button">
            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T variant="h3">{section.idx + 1}. {section.title}</T>
                  <T variant="small" style={{ marginTop: 2 }}>{section.preview}</T>
                </View>
                <Badge tone="neutral">{section.page_no ? 'p.' + section.page_no : section.length + ' chars'}</Badge>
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
      <Header title="Explore" subtitle="Books your teachers published." />
      {error ? <Notice>{error}</Notice> : null}
      {loading && books.length === 0 ? <Loader label="Loading the catalogue…" /> : null}
      {books.length === 0 && !loading ? <Empty title="Nothing published yet" hint="When a teacher publishes a book to students, it appears here." /> : null}
      {books.map(book => (
        <Pressable key={book.id} onPress={() => void openBook(book)} accessibilityRole="button">
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T variant="h3">{book.title}</T>
                <T variant="small" style={{ marginTop: 2 }}>{book.subject || 'General'} · {book.grade || 'All grades'} · {book.section_count} sections</T>
                <T variant="small" style={{ marginTop: 2, color: colors.inkFaint }}>{book.questions} questions</T>
              </View>
              <Badge tone={book.visibility === 'students' ? 'good' : 'brand'}>{book.visibility}</Badge>
            </Row>
            </Card>
          </Pressable>
        ))}
    </Screen>
  );
}
