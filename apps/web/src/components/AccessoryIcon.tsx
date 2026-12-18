import { ACCESSORY_ICON_ATLAS, atlasCssStyle } from '../data/iconAtlas';

interface AccessoryIconProps {
  accessoryId: string;
  sizeClass?: string;
}

export function AccessoryIcon({ accessoryId, sizeClass = 'w-6 h-6' }: AccessoryIconProps) {
  const entry = ACCESSORY_ICON_ATLAS[accessoryId];
  return (
    <div
      className={`${sizeClass} cw-chamfer-xs overflow-hidden bg-[#141110] shrink-0`}
      style={atlasCssStyle(entry)}
    />
  );
}
