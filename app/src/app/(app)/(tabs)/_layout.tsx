import { Navigator } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { StyleSheet, View } from 'react-native';

import { AppBackdrop } from '@/components/app-backdrop';
import { ScreenFade } from '@/components/screen-fade';
import { APP_TABS, TabBar, TabBarButton } from '@/components/ui/tab-bar';
import { useBookshelf } from '@/features/bookshelf/use-bookshelf';
import { useTopInset } from '@/lib/use-top-inset';

/**
 * The three tabs — Play / Library / Settings. Headless `expo-router/ui` tabs
 * rather than the styled navigator, which brings its own indicator and tinting to
 * fight. The scoring flow sits outside this group; the playlist at the end of it draws
 * the same bar for itself with `AppTabBar`.
 */
export default function TabsLayout() {
  const bookshelf = useBookshelf();
  // Ours, not the design's, which has no disabled tab: Play has nothing behind it until
  // something is scored. On `isSuccess` rather than on falsy data, so the tab starts live
  // and only dims once the shelf is known empty.
  const isShelfEmpty = bookshelf.isSuccess && bookshelf.data.length === 0;

  return (
    <Tabs>
      <TabsContent />

      <TabList asChild>
        <TabBar>
          {APP_TABS.map(({ name, href, label, icon }) => (
            <TabTrigger key={name} name={name} href={href} asChild>
              <TabBarButton
                label={label}
                icon={icon}
                disabled={name === 'now' && isShelfEmpty}
              />
            </TabTrigger>
          ))}
        </TabBar>
      </TabList>
    </Tabs>
  );
}

/**
 * A child of `<Tabs>` so it can read the navigator's state, which the component
 * rendering `<Tabs>` cannot see. The focused route name is the only thing that says a
 * tab changed: `usePathname()` reports the global route, so a push to `/book/<id>`
 * would replay the enter animation and tear the tab screens down around every push.
 */
function TabsContent() {
  const topInset = useTopInset();
  const { state } = Navigator.useContext();
  const focusedTab = state.routes[state.index].name;

  return (
    <View
      className="px-screen flex-1"
      style={{
        paddingTop: topInset + 6,
        // The tab bar below already applies the inset.
        paddingBottom: 20,
      }}>
      <AppBackdrop />

      <ScreenFade replayOn={focusedTab}>
        {/* `TabSlot`'s own container is `flexShrink: 0`, which on web keeps it at its
            content height and pushes a long screen out past the tab bar. */}
        <TabSlot style={styles.slot} />
      </ScreenFade>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { flexShrink: 1, minHeight: 0 },
});
