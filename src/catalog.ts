// Mock catalog. Every maker, piece, price and stock level here is invented for the demo.

export const CATEGORIES = [
	"sideboard",
	"dining_table",
	"coffee_table",
	"dining_chair",
	"lounge_chair",
] as const;

export const MATERIALS = [
	"walnut",
	"oak",
	"teak",
	"rosewood",
	"cherry",
	"ash",
	"mahogany",
	"marble",
	"brass",
	"steel",
	"glass",
	"leather",
	"cane",
	"lacquer",
] as const;

export const LOCATIONS = ["Los Angeles", "New York", "London"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Material = (typeof MATERIALS)[number];
export type Location = (typeof LOCATIONS)[number];

export interface Piece {
	id: string;
	name: string;
	category: Category;
	materials: Material[];
	maker: string;
	period: string;
	width_cm: number;
	depth_cm: number;
	height_cm: number;
	price_usd: number;
	stock: number;
	location: Location;
	description: string;
}

type Row = [
	id: string,
	name: string,
	category: Category,
	materials: Material[],
	maker: string,
	period: string,
	dims: [number, number, number],
	price: number,
	stock: number,
	location: Location,
	description: string,
];

const ROWS: Row[] = [
	// Sideboards
	["SB-101", "Low walnut credenza", "sideboard", ["walnut"], "Atelier Norrland", "1960s", [172, 45, 74], 3450, 2, "Los Angeles", "Four sliding doors over adjustable shelves; original oil finish."],
	["SB-102", "Walnut sideboard with tambour doors", "sideboard", ["walnut"], "Hollis & Vane", "Contemporary", [160, 48, 78], 3890, 1, "New York", "Tambour doors over two cabinets; solid walnut top."],
	["SB-103", "Long walnut sideboard", "sideboard", ["walnut"], "Okada Studio", "1950s", [214, 46, 76], 3200, 3, "Los Angeles", "Six drawers and two cabinets; light wear on the top."],
	["SB-104", "Walnut and brass sideboard", "sideboard", ["walnut", "brass"], "Marlowe Works", "1970s", [178, 50, 80], 4650, 1, "Los Angeles", "Brass pulls and sabots; restored finish."],
	["SB-105", "Compact walnut cabinet", "sideboard", ["walnut"], "Fenwick Joinery", "Contemporary", [120, 42, 85], 2150, 0, "London", "Two doors and one drawer; made to order, about 10 weeks."],
	["SB-106", "Oak sideboard", "sideboard", ["oak"], "Bergstrom Mobler", "1960s", [175, 45, 75], 2800, 4, "Los Angeles", "White-oiled oak with three drawers."],
	["SB-107", "Teak sideboard", "sideboard", ["teak"], "Bergstrom Mobler", "1960s", [180, 46, 78], 3100, 2, "London", "Recessed handles; Danish-style construction."],
	["SB-108", "Walnut sideboard with cane doors", "sideboard", ["walnut", "cane"], "Casa Treviso", "1970s", [180, 45, 72], 3600, 1, "New York", "Sliding doors with cane inserts."],
	["SB-109", "Rosewood sideboard", "sideboard", ["rosewood"], "Atelier Norrland", "1960s", [200, 48, 74], 5900, 1, "London", "Book-matched rosewood veneer; four doors."],
	["SB-110", "Ebonized oak credenza", "sideboard", ["oak"], "Hollis & Vane", "Contemporary", [190, 50, 70], 4200, 2, "New York", "Ebonized oak on a recessed plinth."],
	["SB-111", "Walnut media console", "sideboard", ["walnut"], "Kettle Pond Furniture", "Contemporary", [150, 44, 60], 1950, 5, "Los Angeles", "Low console with cable management and one drop-front door."],
	["SB-112", "Burl walnut sideboard", "sideboard", ["walnut"], "Marlowe Works", "1930s Art Deco", [168, 52, 88], 7800, 1, "New York", "Burl walnut veneer with a stepped top."],
	["SB-113", "Cherry sideboard", "sideboard", ["cherry"], "Fenwick Joinery", "Contemporary", [165, 45, 80], 3300, 2, "London", "Solid cherry with hand-cut dovetails."],
	["SB-114", "Lacquered sideboard", "sideboard", ["lacquer", "ash"], "Casa Treviso", "1980s", [220, 50, 75], 3950, 0, "Los Angeles", "High-gloss lacquer over an ash frame."],
	// Dining tables
	["DT-201", "Round walnut pedestal table", "dining_table", ["walnut"], "Okada Studio", "1960s", [120, 120, 74], 2900, 2, "Los Angeles", "Seats four; single turned pedestal."],
	["DT-202", "Walnut extension table", "dining_table", ["walnut"], "Atelier Norrland", "1960s", [180, 90, 74], 4400, 1, "New York", "Extends to 260 cm with two leaves stored underneath."],
	["DT-203", "Oak trestle table", "dining_table", ["oak"], "Fenwick Joinery", "Contemporary", [220, 95, 75], 3800, 3, "London", "Seats eight; trestle base with a stretcher."],
	["DT-204", "Marble tulip table", "dining_table", ["marble", "steel"], "Casa Treviso", "1970s", [137, 137, 73], 5200, 1, "New York", "Round marble top on a cast steel base."],
	["DT-205", "Teak dining table", "dining_table", ["teak"], "Bergstrom Mobler", "1960s", [160, 90, 73], 2400, 2, "London", "Tapered legs; minor marks on the top."],
	["DT-206", "Live-edge walnut table", "dining_table", ["walnut"], "Kettle Pond Furniture", "Contemporary", [240, 100, 76], 6900, 1, "Los Angeles", "Single slab with a live edge on both sides."],
	["DT-207", "Glass and brass dining table", "dining_table", ["glass", "brass"], "Marlowe Works", "1970s", [200, 100, 74], 3600, 0, "Los Angeles", "Smoked glass top on a brass frame."],
	["DT-208", "Ash farmhouse table", "dining_table", ["ash"], "Fenwick Joinery", "Contemporary", [200, 90, 76], 2100, 4, "London", "Solid ash with a soap finish."],
	["DT-209", "Rosewood oval table", "dining_table", ["rosewood"], "Atelier Norrland", "1960s", [190, 105, 72], 6400, 1, "New York", "Oval top with one leaf."],
	["DT-210", "Mahogany pedestal table", "dining_table", ["mahogany"], "Hollis & Vane", "1930s Art Deco", [150, 150, 75], 4800, 1, "New York", "Round top on a fluted pedestal."],
	["DT-211", "Compact oak table", "dining_table", ["oak"], "Kettle Pond Furniture", "Contemporary", [140, 80, 75], 1800, 6, "Los Angeles", "Seats four; fits small dining rooms."],
	["DT-212", "Marble banquet table", "dining_table", ["marble"], "Casa Treviso", "1980s", [300, 110, 74], 11800, 1, "Los Angeles", "Seats twelve; two-part marble top."],
	// Coffee tables
	["CT-301", "Walnut coffee table", "coffee_table", ["walnut"], "Okada Studio", "1950s", [120, 60, 40], 1650, 3, "Los Angeles", "Floating top on splayed legs."],
	["CT-302", "Marble coffee table", "coffee_table", ["marble"], "Casa Treviso", "1970s", [110, 110, 35], 2900, 1, "New York", "Square marble top on a plinth."],
	["CT-303", "Teak surfboard coffee table", "coffee_table", ["teak"], "Bergstrom Mobler", "1960s", [150, 50, 42], 1400, 2, "London", "Surfboard-shaped top."],
	["CT-304", "Brass and glass coffee table", "coffee_table", ["brass", "glass"], "Marlowe Works", "1970s", [100, 100, 38], 2250, 0, "Los Angeles", "Two glass tiers in a brass frame."],
	["CT-305", "Oak block coffee table", "coffee_table", ["oak"], "Fenwick Joinery", "Contemporary", [90, 90, 32], 1250, 5, "London", "Solid oak block on casters."],
	["CT-306", "Lacquer nesting tables, set of two", "coffee_table", ["lacquer"], "Hollis & Vane", "1980s", [60, 45, 45], 980, 2, "New York", "Dimensions are for the larger table."],
	// Dining chairs (price per chair)
	["CH-401", "Walnut dining chair", "dining_chair", ["walnut", "leather"], "Atelier Norrland", "1960s", [48, 50, 78], 690, 8, "Los Angeles", "Leather seat; sold individually."],
	["CH-402", "Oak spindle chair", "dining_chair", ["oak"], "Fenwick Joinery", "Contemporary", [46, 49, 80], 420, 12, "London", "Spindle back; sold individually."],
	["CH-403", "Cane-back chair", "dining_chair", ["ash", "cane"], "Casa Treviso", "1970s", [47, 52, 82], 560, 6, "New York", "Cane back on an ash frame."],
	["CH-404", "Teak dining chair", "dining_chair", ["teak"], "Bergstrom Mobler", "1960s", [45, 48, 79], 380, 4, "London", "Wool seat pad included."],
	["CH-405", "Steel and leather chair", "dining_chair", ["steel", "leather"], "Marlowe Works", "1970s", [50, 54, 80], 890, 2, "Los Angeles", "Chromed steel frame with a leather sling."],
	["CH-406", "Walnut side chair", "dining_chair", ["walnut"], "Okada Studio", "1950s", [44, 47, 76], 520, 0, "Los Angeles", "Sculpted seat; restock date not set."],
	["CH-407", "Mahogany carver chair", "dining_chair", ["mahogany", "leather"], "Hollis & Vane", "1930s Art Deco", [55, 52, 92], 1200, 2, "New York", "Armchair for the head of the table."],
	["CH-408", "Upholstered oak chair", "dining_chair", ["oak", "leather"], "Kettle Pond Furniture", "Contemporary", [52, 56, 84], 640, 10, "Los Angeles", "Fully upholstered seat and back."],
	["CH-409", "Rosewood dining chair", "dining_chair", ["rosewood", "leather"], "Atelier Norrland", "1960s", [46, 50, 77], 1650, 4, "London", "Rosewood frame with leather seat."],
	["CH-410", "Cherry Windsor chair", "dining_chair", ["cherry"], "Fenwick Joinery", "Contemporary", [52, 50, 90], 480, 7, "London", "Steam-bent cherry."],
	// Lounge chairs
	["LC-501", "Walnut lounge chair", "lounge_chair", ["walnut", "leather"], "Okada Studio", "1950s", [80, 82, 78], 3400, 1, "Los Angeles", "Molded walnut shell with leather cushions."],
	["LC-502", "Teak easy chair", "lounge_chair", ["teak"], "Bergstrom Mobler", "1960s", [72, 78, 74], 1900, 2, "London", "Loose cushions; reupholstered."],
	["LC-503", "Leather club chair", "lounge_chair", ["leather"], "Hollis & Vane", "1930s Art Deco", [85, 90, 80], 2600, 0, "New York", "Aged leather; deep seat."],
	["LC-504", "Cane lounge chair", "lounge_chair", ["cane", "ash"], "Casa Treviso", "1970s", [70, 80, 76], 1450, 3, "Los Angeles", "Woven cane seat and back."],
	["LC-505", "Steel cantilever lounge chair", "lounge_chair", ["steel", "leather"], "Marlowe Works", "1970s", [64, 82, 78], 2200, 1, "New York", "Cantilevered steel frame with a leather seat."],
	["LC-506", "Oak lounge chair", "lounge_chair", ["oak"], "Kettle Pond Furniture", "Contemporary", [76, 84, 80], 1750, 4, "Los Angeles", "Oak frame with wool upholstery."],
	["LC-507", "Rosewood recliner with ottoman", "lounge_chair", ["rosewood", "leather"], "Atelier Norrland", "1960s", [84, 88, 100], 6800, 1, "London", "Reclining chair with a matching ottoman."],
	["LC-508", "Walnut rocking chair", "lounge_chair", ["walnut"], "Fenwick Joinery", "Contemporary", [66, 90, 96], 1600, 2, "London", "Hand-shaped walnut rocker."],
];

export const CATALOG: readonly Piece[] = ROWS.map(
	([id, name, category, materials, maker, period, [width_cm, depth_cm, height_cm], price_usd, stock, location, description]) => ({
		id,
		name,
		category,
		materials,
		maker,
		period,
		width_cm,
		depth_cm,
		height_cm,
		price_usd,
		stock,
		location,
		description,
	}),
);

export function findPiece(catalog: readonly Piece[], id: string): Piece | undefined {
	const wanted = id.trim().toUpperCase();
	return catalog.find((p) => p.id === wanted);
}
