import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/catalog";
import { CursorError, type SearchFilters, matches, searchPage, suggestRelaxations } from "../src/search";

const WALNUT_SIDEBOARD: SearchFilters = {
	category: "sideboard",
	material: "walnut",
	max_width_cm: 180,
	max_price_usd: 4000,
};

function allPages(filters: SearchFilters, limit: number) {
	const ids: string[] = [];
	let cursor: string | undefined;
	let pages = 0;
	do {
		const page = searchPage(CATALOG, filters, { limit, cursor });
		ids.push(...page.items.map((p) => p.id));
		cursor = page.next_cursor ?? undefined;
		pages++;
	} while (cursor);
	return { ids, pages };
}

describe("filtering", () => {
	it("finds walnut sideboards up to 180 cm wide and $4,000, cheapest first", () => {
		const page = searchPage(CATALOG, WALNUT_SIDEBOARD, { limit: 25 });
		expect(page.items.map((p) => p.id)).toEqual(["SB-111", "SB-105", "SB-101", "SB-108", "SB-102"]);
		expect(page.total).toBe(5);
		expect(page.next_cursor).toBeNull();
		for (const p of page.items) {
			expect(p.category).toBe("sideboard");
			expect(p.materials).toContain("walnut");
			expect(p.width_cm).toBeLessThanOrEqual(180);
			expect(p.price_usd).toBeLessThanOrEqual(4000);
		}
	});

	it("returns exactly the pieces a brute-force check accepts", () => {
		const expected = CATALOG.filter(
			(p) => p.category === "sideboard" && p.materials.includes("walnut") && p.width_cm <= 180 && p.price_usd <= 4000,
		).map((p) => p.id);
		const got = searchPage(CATALOG, WALNUT_SIDEBOARD, { limit: 25 }).items.map((p) => p.id);
		expect([...got].sort()).toEqual([...expected].sort());
	});

	it("treats size and price limits as inclusive", () => {
		// SB-108 is exactly 180 cm wide.
		expect(searchPage(CATALOG, WALNUT_SIDEBOARD, { limit: 25 }).items.map((p) => p.id)).toContain("SB-108");
		expect(
			searchPage(CATALOG, { ...WALNUT_SIDEBOARD, max_width_cm: 179 }, { limit: 25 }).items.map((p) => p.id),
		).not.toContain("SB-108");
	});

	it("in_stock: true drops sold-out pieces; false does not filter", () => {
		const inStock = searchPage(CATALOG, { ...WALNUT_SIDEBOARD, in_stock: true }, { limit: 25 }).items.map((p) => p.id);
		expect(inStock).toEqual(["SB-111", "SB-101", "SB-108", "SB-102"]);
		const any = searchPage(CATALOG, { ...WALNUT_SIDEBOARD, in_stock: false }, { limit: 25 }).items.map((p) => p.id);
		expect(any).toHaveLength(5);
	});

	it("matches a material anywhere in the piece", () => {
		const sb104 = CATALOG.find((p) => p.id === "SB-104")!;
		expect(matches(sb104, { material: "brass" })).toBe(true);
		expect(matches(sb104, { material: "walnut" })).toBe(true);
	});
});

describe("pagination", () => {
	it("walks the whole catalog in stable, non-overlapping pages", () => {
		const { ids, pages } = allPages({}, 7);
		expect(pages).toBe(Math.ceil(CATALOG.length / 7));
		expect(new Set(ids).size).toBe(CATALOG.length);
		expect(ids).toEqual(searchPage(CATALOG, {}, { limit: 100 }).items.map((p) => p.id));
	});

	it("gives the same pages with in_stock omitted or false", () => {
		expect(allPages({ in_stock: false }, 5).ids).toEqual(allPages({}, 5).ids);
	});

	it("rejects a cursor reused with different filters", () => {
		const first = searchPage(CATALOG, { category: "dining_chair" }, { limit: 3 });
		expect(first.next_cursor).not.toBeNull();
		expect(() =>
			searchPage(CATALOG, { category: "lounge_chair" }, { limit: 3, cursor: first.next_cursor! }),
		).toThrowError(/different filters/);
	});

	it("rejects a malformed cursor", () => {
		expect(() => searchPage(CATALOG, {}, { limit: 3, cursor: "not-a-cursor" })).toThrowError(CursorError);
	});
});

describe("zero results", () => {
	it("says how far to raise the price limit, and what else would help", () => {
		const filters = { ...WALNUT_SIDEBOARD, max_price_usd: 1500 };
		expect(searchPage(CATALOG, filters, { limit: 8 }).total).toBe(0);
		const suggestions = suggestRelaxations(CATALOG, filters);
		expect(suggestions[0]).toEqual({
			filter: "max_price_usd",
			raise_to: 1950,
			matches_at_that_value: 1,
			matches_without_filter: 7,
		});
		expect(suggestions).toContainEqual({ filter: "category", remove: true, matches_without_filter: 2 });
		expect(suggestions.map((s) => s.filter)).not.toContain("max_width_cm");
	});
});
