export const COLORS = {
  ink: '#241F20',
  surface: '#FFFFFF',
  subtle: '#F4F2F0',
  muted: '#696466',
  warm: '#FAF6F2',
  divider: '#E8E4E1',
  reaction: '#DF3758',
  scrim: 'rgba(0, 0, 0, 0.55)',
  backdrop: 'rgba(18, 15, 16, 0.96)',
  danger: '#B42318',
  dangerSoft: '#FEF3F2',
  success: '#1D6F42',
  successSoft: '#EDF7F1',
};

export const FONTS = {
  serif: 'DMSerifDisplay_400Regular',
  bold: 'DMSans_700Bold',
  medium: 'DMSans_500Medium',
};

export const SPACING = {
  xs: 5,
  sm: 10,
  md: 15,
  lg: 20,
  xl: 25,
  xxl: 30,
};

export const RADII = {
  image: 10,
  panel: 15,
  pill: 100,
};

export const formatIdr = (amount) => {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  const formatted = num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp${formatted}`;
};

export const formatRelativeTime = (isoString) => {
  if (!isoString) return '';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(isoString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
};
