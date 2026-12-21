/** Colours shared by the controls that float over the map. */
export const COLORS = {
  parchment: '#F8EFD6',
  parchmentDark: '#E9D8B0',
  line: '#C9A96A',
  ink: '#3A2412',
  muted: '#6B5236',
  forest: '#2F5D3A',
  leaf: '#4E8F5B',
  gold: '#E3A82B',
  rust: '#96401C',
} as const;

/** Sheets at the bottom are at most this share of the screen, so that the map's middle stays visible. */
export const MAX_SHEET_SHARE = 0.46;

/** Parchment look of everything that floats over the map. */
export const FLOATING = {
  backgroundColor: COLORS.parchment,
  borderColor: COLORS.line,
  borderWidth: 1,
  shadowColor: '#2A1606',
  shadowOpacity: 0.28,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
  elevation: 5,
} as const;
