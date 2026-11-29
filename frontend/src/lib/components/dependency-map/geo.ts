/**
 * DEPENDENCY MAP GEOMETRY (film Grow chapter, exp/overview-film-deps 2026-11-29). Pure. The card is the film's node (film5.js depMap
 * node()): app glyph + name; a hairline; the state mark, the version (mono) and one state word. Sizes are in WORLD units; the camera
 * never draws the map under MIN_K, so the smallest text on screen (the version and the word, 15 x 0.75) stays over the 11px floor.
 *
 * Widths come from a fixed table of Inter 600 advances (measured in the product's font, ported from the film restyle r3 geo.ts), never a
 * live measurement, so the layout is the same before and after the web font lands and nothing moves on first paint. A name is never
 * cut: every card is as wide as its full name needs.
 */
const EM: Record<string, number> = {"0":0.638,"1":0.38,"2":0.586,"3":0.613,"4":0.644,"5":0.592,"6":0.606,"7":0.557,"8":0.604,"9":0.606,"a":0.541,"b":0.587,"c":0.544,"d":0.587,"e":0.553,"f":0.309,"g":0.587,"h":0.573,"i":0.232,"j":0.233,"k":0.536,"l":0.232,"m":0.869,"n":0.573,"o":0.57,"p":0.587,"q":0.587,"r":0.361,"s":0.505,"t":0.315,"u":0.573,"v":0.54,"w":0.796,"x":0.527,"y":0.54,"z":0.508,"A":0.704,"B":0.643,"C":0.725,"D":0.697,"E":0.599,"F":0.572,"G":0.734,"H":0.715,"I":0.25,"J":0.553,"K":0.668,"L":0.55,"M":0.882,"N":0.72,"O":0.748,"P":0.625,"Q":0.748,"R":0.644,"S":0.64,"T":0.627,"U":0.704,"V":0.707,"W":0.995,"X":0.68,"Y":0.674,"Z":0.627,"-":0.439,".":0.236,"_":0.468};
/** a string's width in em (Inter 600), +2% for kerning; an unknown character counts as a wide one */
export const nameEm = (s: string) => [...s].reduce((w, c) => w + (EM[c] ?? 0.75), 0) * 1.02;
const MONO_EM = 0.6;

export const GRID = 24;
/** the film's card: 248 x 84 (desktop), the floor every card keeps */
export const NODE_W = 248;
export const NODE_H = 84;
/** phone card: one width for the column grid, 56 tall at 11px text, the film's phone node (r3, landing thread 2026-11-29) */
export const NODE_H_PHONE = 56;
/** phone row pitch: the film's phone grid puts rows 175 apart for its 56px card (film5.js depMap PY_), so the gap is 119 */
export const ROW_PITCH_PHONE = 175;
/** the smallest zoom the map is ever drawn at on a desktop: 15px world text -> 11.25px on screen (the 11px floor) */
export const MIN_K = 0.75;
/** the largest: 1 (a small estate is never blown up past its drawn size) */
export const MAX_K = 1;

/** world type sizes (desktop / phone) */
export const T = {
	name: 16,
	small: 15,
	glyph: 24,
	mark: 16,
	pad: 12,
	phone: { name: 11, small: 11, glyph: 20, mark: 16, pad: 6 }
} as const;

/** the widest word of a closed set, in px at `size` */
export const wordsWidth = (words: readonly string[], size: number) => Math.max(...words.map((w) => nameEm(w))) * size;

/** desktop card width: both rows whole at their world sizes, never under NODE_W */
export function cardWidth(name: string, verChars: number, words: readonly string[]): number {
	// the glyph's slot is 32: it counter-scales to its own 24px on screen down to MIN_K (24 / 0.75), then the 8px gap
	const row1 = T.pad + T.glyph / MIN_K + 8 + nameEm(name) * T.name + T.pad;
	const row2 = T.pad + T.mark + 8 + Math.max(6, verChars) * MONO_EM * T.small + 16 + wordsWidth(words, T.small) + T.pad;
	return Math.max(NODE_W, Math.ceil(Math.max(row1, row2) + 2));
}

/** phone card width: no word (the mark carries the state, as the film's phone node) */
export function cardWidthPhone(name: string, verChars: number): number {
	const p = T.phone;
	const row1 = p.pad + p.glyph + 6 + nameEm(name) * p.name + p.pad;
	const row2 = p.pad + p.mark + 6 + Math.max(6, verChars) * MONO_EM * p.small + p.pad;
	return Math.ceil(Math.max(row1, row2) + 2);
}

/** a gate chip's width: held mark + the range (mono) */
export function chipWidth(text: string, phone = false): number {
	const s = phone ? T.phone.small : T.small;
	return Math.ceil((phone ? 8 + 12 + 6 : 10 + 16 + 6) + text.length * MONO_EM * s + (phone ? 8 : 12));
}
export const CHIP_H = 28;
export const CHIP_H_PHONE = 22;
