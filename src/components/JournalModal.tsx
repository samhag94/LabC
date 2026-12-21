/** Upptäcktsdagboken: everything the player has collected, in three tabs. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MapDatasets } from '../services/dataRepository';
import { stepsToday, type GameProgress, type GameStats } from '../store/progressState';
import type { LatLng, Monument } from '../types/geo';
import type { LandmarkKind } from '../types/mapBridge';
import { explorationShare } from '../utils/exploration';
import { formatCount, formatDate, formatPercent } from '../utils/format';
import { landmarkFor } from '../utils/mapWorld';
import { getMonumentStory } from '../utils/monumentStory';
import { badgeProgress, BADGES, type Badge } from '../utils/progression';
import { PoiDetailSheet, type PoiRef } from './PoiDetailSheet';
import { ProgressBar } from './ProgressBar';
import { COLORS, FLOATING } from './theme';

interface JournalModalProps {
  visible: boolean;
  datasets: MapDatasets;
  progress: GameProgress;
  stats: GameStats;
  player: LatLng;
  onClose: () => void;
  /** Closes the journal and moves the camera to the place. */
  onShowOnMap: (poi: PoiRef) => void;
}

const TABS = ['Översikt & badges', 'Fornlämningar', 'Reservat & eldplatser'] as const;

/** Filters for the monuments, one for each kind of landmark on the map. */
const GROUPS: { kind: LandmarkKind; label: string }[] = [
  { kind: 'runestone', label: 'Runor & ristningar' },
  { kind: 'fort', label: 'Borgar & värn' },
  { kind: 'stone_circle', label: 'Gravar' },
  { kind: 'mound', label: 'Högar' },
  { kind: 'camp', label: 'Boplatser & fynd' },
  { kind: 'house', label: 'Hus & arbete' },
  { kind: 'cairn', label: 'Övrigt' },
];

export function JournalModal(props: JournalModalProps) {
  const { visible, datasets, progress, player, onClose } = props;
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState(0);
  const [selected, setSelected] = useState<PoiRef | null>(null);

  const close = () => {
    setSelected(null);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      // The back button on Android closes one thing at a time.
      onRequestClose={() => (selected ? setSelected(null) : close())}
    >
      <View style={[styles.page, { paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            Upptäcktsdagbok
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Stäng dagboken" onPress={close} style={styles.close}>
            <MaterialCommunityIcons name="close" size={28} color={COLORS.ink} />
          </Pressable>
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((label, index) => (
            <Pressable
              key={label}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === index }}
              onPress={() => {
                setTab(index);
                setSelected(null);
              }}
              style={[styles.tab, tab === index && styles.tabSelected]}
            >
              <Text style={[styles.tabText, tab === index && styles.tabTextSelected]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.fill}>
          {tab === 0 && <OverviewTab {...props} bottom={insets.bottom} />}
          {tab === 1 && <MonumentsTab {...props} bottom={insets.bottom} onOpen={setSelected} />}
          {tab === 2 && <NatureTab {...props} bottom={insets.bottom} />}
        </View>
        {selected && (
          <View style={[styles.sheet, { bottom: Math.max(insets.bottom, 8) }]}>
            <PoiDetailSheet
              poi={selected}
              datasets={datasets}
              progress={progress}
              player={player}
              onClose={() => setSelected(null)}
            />
          </View>
        )}
      </View>
    </Modal>
  );
}

type TabProps = JournalModalProps & { bottom: number };

function OverviewTab({ progress, stats, bottom }: TabProps) {
  const { level, xp, achievements } = stats;
  const sources: [label: string, xp: number][] = [
    ['Fornlämningar', xp.monuments],
    ['Steg', xp.steps],
    ['Utforskad karta', xp.cells],
    ['Naturreservat', xp.reserves],
    ['Eldplatser', xp.firepits],
    ['Badges', xp.badges],
  ];
  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}>
      <View style={styles.summary}>
        <Text style={styles.levelTitle}>{level.title}</Text>
        <Text style={styles.muted}>
          Nivå {level.level} · {formatCount(xp.total)} XP
        </Text>
        <ProgressBar value={level.currentXp / level.neededXp} label="Erfarenhet till nästa nivå" color={COLORS.gold} />
        <Text style={styles.muted}>{formatCount(level.neededXp - level.currentXp)} XP kvar till nästa nivå</Text>
      </View>

      <View style={styles.summary}>
        <Text style={styles.heading}>{formatPercent(achievements.explorationShare)} av Huddinge utforskat</Text>
        <ProgressBar value={achievements.explorationShare} label="Utforskat i Huddinge" />
        <Text style={styles.muted}>
          {formatCount(progress.steps.total)} steg totalt, {formatCount(stepsToday(progress))} i dag
        </Text>
      </View>

      <View>
        <Text style={styles.heading}>Så har du fått dina XP</Text>
        {sources.map(([label, value]) => (
          <View key={label} style={styles.xpRow}>
            <Text style={styles.text}>{label}</Text>
            <Text style={styles.strong}>{formatCount(value)} XP</Text>
          </View>
        ))}
      </View>

      <View style={styles.badgeSection}>
        <Text style={styles.heading}>
          Badges {Object.keys(progress.badges).length} / {BADGES.length}
        </Text>
        <View style={styles.badges}>
          {BADGES.map((badge) => (
            <BadgeTile
              key={badge.id}
              badge={badge}
              share={badgeProgress(badge, achievements)}
              unlockedAt={progress.badges[badge.id]}
              isNew={progress.unseenBadges.includes(badge.id)}
            />
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

interface BadgeTileProps {
  badge: Badge;
  share: number;
  unlockedAt: string | undefined;
  isNew: boolean;
}

function BadgeTile({ badge, share, unlockedAt, isNew }: BadgeTileProps) {
  return (
    <View style={[styles.badge, unlockedAt ? styles.badgeUnlocked : styles.badgeLocked]}>
      <MaterialCommunityIcons name={badge.icon} size={32} color={unlockedAt ? COLORS.gold : COLORS.muted} />
      <Text style={[styles.badgeName, unlockedAt && styles.onForest]}>{badge.name}</Text>
      <Text style={[styles.badgeText, unlockedAt && styles.onForest]}>{badge.description}</Text>
      {unlockedAt ? (
        <Text style={[styles.badgeText, styles.onForest]}>{isNew ? 'Ny!' : formatDate(unlockedAt)}</Text>
      ) : (
        <View style={styles.badgeBar}>
          <ProgressBar value={share} label={`Framsteg mot ${badge.name}`} />
        </View>
      )}
    </View>
  );
}

function MonumentsTab({ datasets, progress, bottom, onOpen, onShowOnMap }: TabProps & { onOpen: (poi: PoiRef) => void }) {
  const [group, setGroup] = useState<LandmarkKind | null>(null);
  const total = datasets.monuments.length;
  const isFound = ({ id }: Monument) => id in progress.monuments;
  const found = datasets.monuments
    .filter(isFound)
    .sort((a, b) => progress.monuments[b.id]!.at.localeCompare(progress.monuments[a.id]!.at));
  const shown = group ? found.filter(({ type }) => landmarkFor(type) === group) : found;

  return (
    <FlatList
      data={shown}
      keyExtractor={({ id }) => id}
      contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <Text style={styles.heading}>
            {found.length} / {total} upptäckta
          </Text>
          <ProgressBar value={found.length / total} label="Upptäckta fornlämningar" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label="Alla" count={found.length} isSelected={group === null} onPress={() => setGroup(null)} />
            {GROUPS.map(({ kind, label }) => (
              <Chip
                key={kind}
                label={label}
                count={found.filter(({ type }) => landmarkFor(type) === kind).length}
                isSelected={group === kind}
                onPress={() => setGroup(kind)}
              />
            ))}
          </ScrollView>
        </View>
      }
      ListEmptyComponent={
        <Text style={styles.empty}>
          {group ? 'Du har inte hittat någon av den här sorten än.' : 'Du har inte upptäckt någon fornlämning än.'} Leta efter
          ett ? på kartan och gå dit!
        </Text>
      }
      renderItem={({ item }) => (
        <View style={styles.item}>
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Öppnar historien"
            onPress={() => onOpen({ id: item.id, kind: 'monument' })}
            style={({ pressed }) => [styles.itemMain, pressed && styles.pressed]}
          >
            <Text style={styles.emoji}>{getMonumentStory(item.type).emoji}</Text>
            <View style={styles.fill}>
              <Text style={styles.strong}>{item.name}</Text>
              <Text style={styles.muted}>
                {[item.raaNumber, formatDate(progress.monuments[item.id]!.at)].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </Pressable>
          <ShowOnMap name={item.name} onPress={() => onShowOnMap({ id: item.id, kind: 'monument' })} />
        </View>
      )}
    />
  );
}

function NatureTab({ datasets, progress, bottom, onShowOnMap }: TabProps) {
  const visited = datasets.firepits.filter(({ id }) => id in progress.firepits);
  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}>
      <Text style={styles.heading}>
        Naturreservat {Object.keys(progress.reserves).length} / {datasets.reserves.length} besökta
      </Text>
      {datasets.reserves.map((reserve) => {
        const share = explorationShare(reserve.polygons, progress.places);
        const isVisited = reserve.id in progress.reserves;
        return (
          <View key={reserve.id} style={styles.item}>
            <MaterialCommunityIcons
              name={isVisited ? 'check-circle' : 'circle-outline'}
              size={24}
              color={isVisited ? COLORS.leaf : COLORS.line}
              accessibilityLabel={isVisited ? 'Besökt' : 'Inte besökt'}
            />
            <View style={styles.reserve}>
              <View style={styles.xpRow}>
                <Text style={[styles.strong, styles.shrink]}>{reserve.name}</Text>
                <Text style={styles.muted}>{formatPercent(share)}</Text>
              </View>
              <ProgressBar value={share} label={`Utforskat i ${reserve.name}`} />
            </View>
            <ShowOnMap name={reserve.name} onPress={() => onShowOnMap({ id: reserve.id, kind: 'reserve' })} />
          </View>
        );
      })}

      <Text style={[styles.heading, styles.nextHeading]}>
        Eldplatser {visited.length} / {datasets.firepits.length} besökta
      </Text>
      {visited.length === 0 && (
        <Text style={styles.empty}>Du har inte besökt någon eldplats än. Leta efter en flamma på kartan!</Text>
      )}
      {visited.map(({ id, name }) => (
        <View key={id} style={styles.item}>
          <MaterialCommunityIcons name="campfire" size={24} color={COLORS.rust} />
          <View style={styles.fill}>
            <Text style={styles.strong}>{name}</Text>
            <Text style={styles.muted}>{formatDate(progress.firepits[id]!.at)}</Text>
          </View>
          <ShowOnMap name={name} onPress={() => onShowOnMap({ id, kind: 'firepit' })} />
        </View>
      ))}
    </ScrollView>
  );
}

function Chip(props: { label: string; count: number; isSelected: boolean; onPress: () => void }) {
  const { label, count, isSelected, onPress } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      onPress={onPress}
      style={[styles.chip, isSelected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, isSelected && styles.onForest]}>
        {label} {count}
      </Text>
    </Pressable>
  );
}

function ShowOnMap({ name, onPress }: { name: string; onPress: () => void }): ReactNode {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Visa ${name} på kartan`}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.mapButton, pressed && styles.pressed]}
    >
      <MaterialCommunityIcons name="map-search" size={20} color={COLORS.forest} />
      <Text style={styles.mapButtonText}>Visa på kartan</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.parchment },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 10 },
  title: { fontSize: 25, fontWeight: '800', color: COLORS.ink },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  tab: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabSelected: { borderBottomColor: COLORS.forest },
  tabText: { fontSize: 14, textAlign: 'center', color: COLORS.muted },
  tabTextSelected: { fontWeight: '700', color: COLORS.forest },
  sheet: { position: 'absolute', left: 12, right: 12 },

  content: { padding: 20, gap: 12 },
  summary: { gap: 6, marginBottom: 8 },
  levelTitle: { fontSize: 22, fontWeight: '800', color: COLORS.forest },
  heading: { fontSize: 17, fontWeight: '700', color: COLORS.ink },
  nextHeading: { marginTop: 16 },
  text: { fontSize: 15, color: COLORS.ink },
  strong: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  muted: { fontSize: 13, lineHeight: 18, color: COLORS.muted },
  empty: { fontSize: 15, lineHeight: 22, color: COLORS.muted },
  xpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 4 },

  badgeSection: { gap: 10, marginTop: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: { flexGrow: 1, flexBasis: '45%', borderRadius: 16, padding: 12, gap: 4, borderWidth: 1 },
  badgeLocked: { borderColor: COLORS.line },
  badgeUnlocked: { borderColor: COLORS.forest, backgroundColor: COLORS.forest },
  badgeName: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  badgeText: { fontSize: 13, lineHeight: 18, color: COLORS.muted },
  onForest: { color: COLORS.parchment },
  badgeBar: { marginTop: 'auto', paddingTop: 6 },

  listHeader: { gap: 10 },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { minHeight: 40, justifyContent: 'center', borderRadius: 20, paddingHorizontal: 14, borderWidth: 1, borderColor: COLORS.line },
  chipSelected: { borderColor: COLORS.forest, backgroundColor: COLORS.forest },
  chipText: { fontSize: 14, fontWeight: '600', color: COLORS.ink },

  item: { ...FLOATING, elevation: 1, shadowOpacity: 0.1, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 10 },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  emoji: { fontSize: 24 },
  reserve: { flex: 1 },
  pressed: { opacity: 0.6 },
  mapButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 4 },
  mapButtonText: { fontSize: 11, color: COLORS.forest },
});
