import { Monitor, Moon, Palette, Sun, ChevronRight, Image as ImageIcon, Hash, Flame, Inbox, Pencil } from 'lucide';

// Static subset of Ui’s icon registry used by this application and layout.
export const UiIconName = {
  Monitor: 'monitor',
  Moon: 'moon',
  Palette: 'palette',
  Sun: 'sun',
  ChevronRight: 'chevron-right',
  Image: 'image',
  Hash: 'hash',
  Flame: 'flame',
  Inbox: 'inbox',
  Pencil: 'pencil',
} as const;
export type UiIconName = (typeof UiIconName)[keyof typeof UiIconName];

export const UI_ICONS = {
  [UiIconName.Monitor]: Monitor,
  [UiIconName.Moon]: Moon,
  [UiIconName.Palette]: Palette,
  [UiIconName.Sun]: Sun,
  [UiIconName.ChevronRight]: ChevronRight,
  [UiIconName.Image]: ImageIcon,
  [UiIconName.Hash]: Hash,
  [UiIconName.Flame]: Flame,
  [UiIconName.Inbox]: Inbox,
  [UiIconName.Pencil]: Pencil,
} as const;
