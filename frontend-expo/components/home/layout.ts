/** How much to scale Home's tablet design (drawn at 912pt wide) for a screen this wide. */
export const tabletHomeScale = (width: number) => Math.min(width, 1024) / 912;
