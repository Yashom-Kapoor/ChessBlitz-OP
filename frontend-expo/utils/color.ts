/**
 * Relative luminance of a `#RRGGBB` colour (WCAG sRGB formula), or `null` if it cannot be parsed.
 */
export function luminance(color: string): number | null {
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return null;

    const channels = [1, 3, 5].map((offset) => {
        const value = parseInt(color.slice(offset, offset + 2), 16) / 255;
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** WCAG contrast ratio between two `#RRGGBB` colours (1 to 21), or `null` if either cannot be parsed. */
export function contrastRatio(a: string, b: string): number | null {
    const la = luminance(a);
    const lb = luminance(b);
    if (la === null || lb === null) return null;
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Whether text on this colour should be light. Falls back to `fallback` when it isn't plain hex. */
export function isDarkColor(color: string, fallback: boolean): boolean {
    const value = luminance(color);
    return value === null ? fallback : value < 0.5;
}
