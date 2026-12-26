import type { AvatarId } from '../../shared/gameTypes';

export const HERO_BANNER_URL = '/src/assets/images/hero_notebook_banner_1798303720858.jpg';

export interface AvatarOption {
  id: AvatarId;
  label: string;
  src: string;
  bgClass: string;
  accent: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'toucan',
    label: 'Tucano',
    src: '/src/assets/images/sticker_avatar_toucan_1798303720375.jpg',
    bgClass: 'bg-amber-50',
    accent: '#2563EB',
  },
  {
    id: 'fox',
    label: 'Raposa',
    src: '/src/assets/images/sticker_avatar_fox_1798303721036.jpg',
    bgClass: 'bg-sky-50',
    accent: '#EA580C',
  },
  {
    id: 'frog',
    label: 'Sapo',
    src: '/src/assets/images/sticker_avatar_frog_1798303720881.jpg',
    bgClass: 'bg-emerald-50',
    accent: '#059669',
  },
  {
    id: 'cat',
    label: 'Gato',
    src: '/src/assets/images/sticker_avatar_cat_1798303721286.jpg',
    bgClass: 'bg-rose-50',
    accent: '#E11D48',
  },
  {
    id: 'capybara',
    label: 'Capivara',
    src: '/src/assets/images/sticker_avatar_capybara_1798303721237.jpg',
    bgClass: 'bg-indigo-50',
    accent: '#7C3AED',
  },
];

export function getAvatarOption(id: AvatarId): AvatarOption {
  return AVATAR_OPTIONS.find((a) => a.id === id) ?? AVATAR_OPTIONS[0];
}
