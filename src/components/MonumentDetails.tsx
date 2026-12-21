/**
 * The history of a discovered monument: first a story for the whole family,
 * then photos, and last the original text from RAÄ for those who want it.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMonumentHistory } from '../hooks/useMonumentHistory';
import type { Monument, MonumentImage } from '../types/geo';
import { buildMonumentCard } from '../utils/monumentStory';
import { openLink, SourceLink } from './SourceLink';
import { COLORS } from './theme';

/** "CC BY 4.0" from the address of a Creative Commons licence. */
export function licenseName(url: string): string {
  const [, kind, name, version] = /creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/([\d.]+)/.exec(url) ?? [];
  if (kind === 'licenses') return `CC ${name!.toUpperCase()} ${version}`;
  if (name === 'zero') return 'CC0';
  return name === 'mark' ? 'Fri från upphovsrätt' : 'Se licens';
}

function Photo({ image }: { image: MonumentImage }) {
  const [isBroken, setIsBroken] = useState(false);
  if (isBroken) return null;
  const credit = [image.byline && `Foto: ${image.byline}`, image.licenseUrl && licenseName(image.licenseUrl)];
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={image.caption ?? 'Foto av fornlämningen'}
      onPress={() => openLink(image.imageUrl ?? image.thumbnailUrl)}
      style={styles.photo}
    >
      <Image source={{ uri: image.thumbnailUrl }} style={styles.image} onError={() => setIsBroken(true)} />
      {image.caption && (
        <Text style={styles.caption} numberOfLines={2}>
          {image.caption}
        </Text>
      )}
      <Text style={styles.credit}>{credit.filter(Boolean).join(' · ')}</Text>
    </Pressable>
  );
}

export function MonumentDetails({ monument }: { monument: Monument }) {
  const result = useMonumentHistory(monument);
  const [isExpanded, setIsExpanded] = useState(false);
  const { story, authenticText, timePeriod, sourceUrl } = buildMonumentCard(monument, result?.data);
  const images = result?.data.images ?? [];

  return (
    <View style={styles.sections}>
      <View>
        <Text style={styles.storyTitle}>
          {story.emoji} {story.title}
        </Text>
        <Text style={styles.heading}>Vad är det här?</Text>
        <Text style={styles.body}>{story.whatIsThis}</Text>
      </View>
      <View style={styles.funFact}>
        <Text style={styles.heading}>Visste du?</Text>
        <Text style={styles.body}>{story.funFact}</Text>
      </View>
      {timePeriod && (
        <Text style={styles.body}>
          <Text style={styles.strong}>Tid som nämns i källan: </Text>
          {timePeriod}
        </Text>
      )}
      {!result && (
        <View style={styles.loading}>
          <ActivityIndicator color={COLORS.forest} />
          <Text style={styles.muted}>Letar i arkivet …</Text>
        </View>
      )}
      {images.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
          {images.map((image) => (
            <Photo key={image.thumbnailUrl} image={image} />
          ))}
        </ScrollView>
      )}
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          onPress={() => setIsExpanded((current) => !current)}
          style={styles.expander}
        >
          <Text style={[styles.strong, styles.expanderText]}>Originaltext från Riksantikvarieämbetet / K-samsök</Text>
          <MaterialCommunityIcons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={24} color={COLORS.ink} />
        </Pressable>
        {isExpanded && (
          <>
            {result?.source === 'fallback' && (
              <Text style={styles.muted}>Arkivet svarar inte just nu. Här är den korta texten som följer med appen.</Text>
            )}
            <Text style={styles.body} selectable>
              {authenticText}
            </Text>
          </>
        )}
        <SourceLink label="Läs mer hos Riksantikvarieämbetet (Fornsök)" url={sourceUrl} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: 14 },
  storyTitle: { fontSize: 17, fontWeight: '700', color: COLORS.rust, marginBottom: 6 },
  heading: { fontSize: 14, fontWeight: '700', color: COLORS.forest, marginBottom: 2 },
  body: { fontSize: 16, lineHeight: 23, color: COLORS.ink },
  strong: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  muted: { fontSize: 14, lineHeight: 20, color: COLORS.muted },
  funFact: { borderRadius: 14, padding: 12, backgroundColor: COLORS.parchmentDark },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  photos: { gap: 12 },
  photo: { width: 220 },
  image: { width: 220, height: 150, borderRadius: 12, backgroundColor: COLORS.parchmentDark },
  caption: { marginTop: 4, fontSize: 13, lineHeight: 18, color: COLORS.ink },
  credit: { fontSize: 12, color: COLORS.muted },
  expander: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  expanderText: { flex: 1 },
});
