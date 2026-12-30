import '@/global.css';

// Palette inspirée de l'artisanat marocain : vert émeraude du zellige,
// terre cuite, safran, sur un fond sable clair.
export const Colors = {
  primary: '#0B6E5E',
  primaryDark: '#084C42',
  primarySoft: '#E3F2EE',
  terracotta: '#C8553D',
  terracottaSoft: '#FBE9E3',
  accent: '#E8A838',
  accentSoft: '#FDF2DA',
  text: '#1F2A28',
  textSecondary: '#66736F',
  background: '#FBF7F1',
  card: '#FFFFFF',
  border: '#ECE4D8',
  danger: '#B42318',
  dangerSoft: '#FDECEA',
  success: '#157F3B',
  successSoft: '#E4F5EA',
  warningSoft: '#FDF2DA',
  warning: '#8A5A06',
  blueSoft: '#E4EEFB',
  blue: '#2B5FA8',
  plumSoft: '#F3E8F6',
  plum: '#7B3F8C',
} as const;

/** Couleurs des tuiles de métiers et des menus : fond doux + couleur d'icône, attribuées à tour de rôle. */
export const Tints = [
  { bg: Colors.primarySoft, fg: Colors.primary },
  { bg: Colors.terracottaSoft, fg: Colors.terracotta },
  { bg: Colors.accentSoft, fg: Colors.warning },
  { bg: Colors.blueSoft, fg: Colors.blue },
  { bg: Colors.plumSoft, fg: Colors.plum },
] as const;
export const tintOf = (i: number) => Tints[((i % Tints.length) + Tints.length) % Tints.length]!;

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const Radius = { sm: 8, md: 14, lg: 20, xl: 28, pill: 999 } as const;
export const Shadow = { boxShadow: '0 4px 14px rgba(40, 30, 10, 0.07)' } as const;
export const MaxContentWidth = 640;
