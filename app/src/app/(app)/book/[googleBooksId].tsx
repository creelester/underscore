import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { BookCover } from '@/components/book-cover';
import { BookFacts } from '@/components/book-facts';
import { DemoLimitNote } from '@/components/demo-notice';
import { ExpandableText } from '@/components/expandable-text';
import { ScoringScreen } from '@/components/scoring-screen';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useBook } from '@/features/books/use-book';
import { useIsAtDemoLimit } from '@/features/demo/use-demo-session';
import { isApiError } from '@/lib/api-client';
import { bookDetailMetaLine, bookFacts, plainText } from '@/lib/book-display';
import { CONTENT_GAP } from '@/lib/theme';

/**
 * Book detail — the first step of the scoring flow. It asks for nothing: the mood
 * controls belong to the mood screen, leaving this purely a confirmation that the
 * right book was picked, so `Analyze →` is live whenever there is a score to be had —
 * which on the shared demo account means its one playlist is still free.
 */

const COVER_WIDTH = 108;
const COVER_HEIGHT = 158;
const COVER_RADIUS = 8;

/** The design collapses the blurb to three lines, with `More` to open it out. */
const BLURB_LINES = 3;

export default function BookDetailScreen() {
  const { googleBooksId } = useLocalSearchParams<{ googleBooksId: string }>();
  const { data: book, error } = useBook(googleBooksId);
  const isAtDemoLimit = useIsAtDemoLimit();

  if (error) {
    // A volume Google no longer knows is not worth a retry.
    const isMissing = isApiError(error) && error.code === 'BOOK_NOT_FOUND';

    return (
      <ScoringScreen>
        <View className="gap-2.5 pt-2">
          <Text className="text-foreground font-display text-body-lg">
            {isMissing ? 'This book has gone missing.' : 'This book is unavailable right now.'}
          </Text>
          <Text className="text-ink-muted font-body text-body-sm">
            {isMissing
              ? 'Google Books no longer lists it. Search again, or add it by hand.'
              : 'Try again in a moment.'}
          </Text>
        </View>
      </ScoringScreen>
    );
  }

  // No spinner: arriving from a search row seeds this from cache and paints at once.
  if (!book) return <ScoringScreen />;

  const author = book.authors.join(', ');
  const meta = bookDetailMetaLine(book);
  const facts = bookFacts(book);

  return (
    <ScoringScreen>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ gap: CONTENT_GAP }}
        showsVerticalScrollIndicator={false}>
        <View className="flex-row items-start gap-4">
          <BookCover
            googleBooksId={book.googleBooksId}
            thumbnailUrl={book.thumbnailUrl}
            title={book.title}
            width={COVER_WIDTH}
            height={COVER_HEIGHT}
            radius={COVER_RADIUS}
          />

          <View className="min-w-0 flex-1 gap-2">
            <Text className="text-foreground font-display text-title">{book.title}</Text>

            {!!author && <Text className="text-ink-muted font-body text-body-sm">{author}</Text>}

            {/* Mixed case, unlike the app's other eyebrows — see `bookDetailMetaLine`. */}
            {!!meta && (
              <Text className="text-ink-faint font-mono text-eyebrow tracking-eyebrow font-bold">
                {meta}
              </Text>
            )}
          </View>
        </View>

        {!!book.description && (
          <ExpandableText collapsedLines={BLURB_LINES}>
            {plainText(book.description)}
          </ExpandableText>
        )}

        {facts.length > 0 && (
          <>
            <View className="bg-border h-px" />
            <BookFacts facts={facts} />
          </>
        )}
      </ScrollView>

      <View className="gap-2.5 pt-4">
        {/* Ours, not the design's: the server refuses a second demo score, and finding that
            out here beats finding it out after the whole mood flow. */}
        {isAtDemoLimit && <DemoLimitNote />}
        <Button
          size="lg"
          disabled={isAtDemoLimit}
          onPress={() => router.push({ pathname: '/mood', params: { googleBooksId } })}>
          <Text>Analyze →</Text>
        </Button>
      </View>
    </ScoringScreen>
  );
}
