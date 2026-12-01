import type { Category, Location, Material, Piece } from "./catalog";

export interface SearchFilters {
	category?: Category;
	material?: Material;
	max_width_cm?: number;
	max_depth_cm?: number;
	max_height_cm?: number;
	max_price_usd?: number;
	in_stock?: boolean;
	location?: Location;
}

type NumericFilter = "max_width_cm" | "max_depth_cm" | "max_height_cm" | "max_price_usd";

const NUMERIC_FIELD: Record<NumericFilter, keyof Piece> = {
	max_width_cm: "width_cm",
	max_depth_cm: "depth_cm",
	max_height_cm: "height_cm",
	max_price_usd: "price_usd",
};

const FILTER_KEYS: (keyof SearchFilters)[] = [
	"category",
	"material",
	"max_width_cm",
	"max_depth_cm",
	"max_height_cm",
	"max_price_usd",
	"in_stock",
	"location",
];

/** The filters that actually narrow the search. `in_stock: false` means "don't filter on stock". */
export function activeFilters(filters: SearchFilters): SearchFilters {
	const out: SearchFilters = {};
	for (const key of FILTER_KEYS) {
		if (filters[key] === undefined || (key === "in_stock" && filters[key] === false)) continue;
		(out as Record<string, unknown>)[key] = filters[key];
	}
	return out;
}

export function matches(piece: Piece, f: SearchFilters): boolean {
	if (f.category !== undefined && piece.category !== f.category) return false;
	if (f.material !== undefined && !piece.materials.includes(f.material)) return false;
	if (f.max_width_cm !== undefined && piece.width_cm > f.max_width_cm) return false;
	if (f.max_depth_cm !== undefined && piece.depth_cm > f.max_depth_cm) return false;
	if (f.max_height_cm !== undefined && piece.height_cm > f.max_height_cm) return false;
	if (f.max_price_usd !== undefined && piece.price_usd > f.max_price_usd) return false;
	if (f.in_stock === true && piece.stock <= 0) return false;
	if (f.location !== undefined && piece.location !== f.location) return false;
	return true;
}

/** All matches, cheapest first; ties broken by id so pages are stable. */
export function filterPieces(catalog: readonly Piece[], f: SearchFilters): Piece[] {
	return catalog
		.filter((p) => matches(p, f))
		.sort((a, b) => a.price_usd - b.price_usd || a.id.localeCompare(b.id));
}

export class CursorError extends Error {}

// FNV-1a over the canonical filter JSON: binds a cursor to the search that produced it.
function filterHash(f: SearchFilters): string {
	const canonical = JSON.stringify(activeFilters(f));
	let h = 0x811c9dc5;
	for (let i = 0; i < canonical.length; i++) {
		h ^= canonical.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h.toString(16);
}

export function encodeCursor(offset: number, f: SearchFilters): string {
	const json = JSON.stringify({ o: offset, h: filterHash(f) });
	return btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeCursor(cursor: string, f: SearchFilters): number {
	let parsed: unknown;
	try {
		const b64 = cursor.replace(/-/g, "+").replace(/_/g, "/");
		parsed = JSON.parse(atob(b64));
	} catch {
		throw new CursorError("The cursor is not valid. Call search_pieces again without a cursor.");
	}
	const { o, h } = (parsed ?? {}) as { o?: unknown; h?: unknown };
	if (typeof o !== "number" || !Number.isInteger(o) || o < 0 || typeof h !== "string") {
		throw new CursorError("The cursor is not valid. Call search_pieces again without a cursor.");
	}
	if (h !== filterHash(f)) {
		throw new CursorError(
			"This cursor belongs to a search with different filters. Repeat the exact same filters with the cursor, or start over without one.",
		);
	}
	return o;
}

export interface SearchPage {
	total: number;
	offset: number;
	items: Piece[];
	next_cursor: string | null;
}

export function searchPage(
	catalog: readonly Piece[],
	f: SearchFilters,
	opts: { limit: number; cursor?: string },
): SearchPage {
	const all = filterPieces(catalog, f);
	const offset = opts.cursor ? decodeCursor(opts.cursor, f) : 0;
	if (offset > 0 && offset >= all.length) {
		throw new CursorError("The cursor is past the end of the results. Call search_pieces again without a cursor.");
	}
	const items = all.slice(offset, offset + opts.limit);
	const nextOffset = offset + items.length;
	return {
		total: all.length,
		offset,
		items,
		next_cursor: nextOffset < all.length ? encodeCursor(nextOffset, f) : null,
	};
}

export type Relaxation =
	| { filter: NumericFilter; raise_to: number; matches_at_that_value: number; matches_without_filter: number }
	| { filter: Exclude<keyof SearchFilters, NumericFilter>; remove: true; matches_without_filter: number };

/**
 * For a search with no results: which single filter, changed alone, would produce matches,
 * and for numeric limits the smallest value that does.
 */
export function suggestRelaxations(catalog: readonly Piece[], f: SearchFilters): Relaxation[] {
	const out: Relaxation[] = [];
	for (const key of Object.keys(activeFilters(f)) as (keyof SearchFilters)[]) {
		const rest = { ...activeFilters(f), [key]: undefined };
		const candidates = filterPieces(catalog, rest);
		if (candidates.length === 0) continue;
		if (key in NUMERIC_FIELD) {
			const field = NUMERIC_FIELD[key as NumericFilter];
			const raiseTo = Math.min(...candidates.map((p) => p[field] as number));
			out.push({
				filter: key as NumericFilter,
				raise_to: raiseTo,
				matches_at_that_value: candidates.filter((p) => (p[field] as number) <= raiseTo).length,
				matches_without_filter: candidates.length,
			});
		} else {
			out.push({
				filter: key as Exclude<keyof SearchFilters, NumericFilter>,
				remove: true,
				matches_without_filter: candidates.length,
			});
		}
	}
	return out.sort((a, b) => b.matches_without_filter - a.matches_without_filter);
}
