/**
 * The header star's touch target. The glyph stays 16px; an invisible `::before` draws a 44px square
 * around it. The square is not centred: the header's title sits 12px to the star's left (the title's
 * `gap-x-3`) and a non-interactive "/" plus the build link sit further right, so the box reaches
 * 12px left (never into the title's own hit area) and 16px right. Below the star at lg the commit link starts 20px under its centre (12px under the glyph), so the square reaches 12px down and 16px up. Size = reach + glyph + reach on each axis.
 */
export const STAR_GLYPH = 16;
export const STAR_HIT = { size: 44, reachLeft: 12, reachRight: 16, reachUp: 16, reachDown: 12 } as const;
/** The square's centre sits this far right of the glyph's centre (px). */
export const STAR_HIT_SHIFT = (STAR_HIT.reachRight - STAR_HIT.reachLeft) / 2;
/** The square's centre sits this far below the glyph's centre (px). */
export const STAR_HIT_SHIFT_Y = (STAR_HIT.reachDown - STAR_HIT.reachUp) / 2;
