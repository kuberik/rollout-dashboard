/** Banners are v2 by default (Luka 2026-12-05); `?banner=v1` draws the previous banners for comparison. */
export const bannerV2 = (url: URL): boolean => url.searchParams.get('banner') !== 'v1';
