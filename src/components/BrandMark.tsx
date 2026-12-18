import appIconUrl from "../assets/app-icon.png";

/**
 * Ender ModMan emblem (forged gold "E" over dark-iron hexagonal gear, obsidian + ember glow).
 */
export function BrandMark({ className = "size-6" }: { className?: string }) {
  return (
    <img
      src={appIconUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`object-contain select-none ${className}`}
    />
  );
}
