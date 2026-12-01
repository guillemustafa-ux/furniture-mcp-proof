import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { Hono } from "hono";
import type { HtmlEscapedString } from "hono/utils/html";
import { CATALOG, findPiece, type Piece } from "./catalog";
import { homeContent, layout, messageContent, normalizeEmail, renderSignInScreen } from "./utils";

export type Bindings = Env & {
	OAUTH_PROVIDER: OAuthHelpers;
};

const app = new Hono<{
	Bindings: Bindings;
}>();

async function htmlResponse(
	page: HtmlEscapedString | Promise<HtmlEscapedString>,
	status: number,
	extra?: Headers,
): Promise<Response> {
	const headers = new Headers(extra);
	headers.set("Content-Type", "text/html; charset=UTF-8");
	return new Response((await page).toString(), { status, headers });
}

// Home page: renders the README
app.get("/", async (c) => {
	const content = await homeContent(c.req.raw);
	return c.html(layout(content, "Furniture MCP (demo)"));
});

// Consent + demo sign-in. The provider stores the validated request and binds a one-time
// handle to this browser with a cookie; the form only posts the handle back.
app.get("/authorize", async (c) => {
	const provider = c.env.OAUTH_PROVIDER;
	try {
		const authRequest = await provider.parseAuthRequest(c.req.raw);
		const consent = await provider.describeConsent(authRequest);
		const transaction = await provider.beginConsent(authRequest);
		return htmlResponse(
			layout(await renderSignInScreen(consent, transaction.handle), "Furniture MCP - Sign in"),
			200,
			transaction.headers,
		);
	} catch {
		return htmlResponse(
			layout(
				await messageContent("Invalid authorization request", "Start the connection again from your MCP client."),
				"Furniture MCP - Error",
			),
			400,
		);
	}
});

app.post("/approve", async (c) => {
	const provider = c.env.OAUTH_PROVIDER;
	const body = await c.req.parseBody();
	const handle = typeof body.handle === "string" ? body.handle : "";
	try {
		if (body.action === "deny") {
			const denied = await provider.denyConsent(c.req.raw, handle);
			return new Response(null, { status: 302, headers: denied.headers });
		}
		const email = normalizeEmail(body.email);
		if (!email) {
			// The handle is not consumed yet, so going back and retrying still works.
			return htmlResponse(
				layout(
					await messageContent("Enter an email address", "Go back and type any address, e.g. you@example.com."),
					"Furniture MCP - Sign in",
				),
				400,
			);
		}
		const approved = await provider.approveConsent(c.req.raw, handle);
		const { redirectTo } = await provider.completeAuthorization({
			request: approved.request,
			userId: email,
			metadata: { label: email },
			scope: approved.request.scope,
			props: { userId: email },
		});
		const headers = new Headers(approved.headers);
		headers.set("Location", redirectTo);
		return new Response(null, { status: 302, headers });
	} catch {
		return htmlResponse(
			layout(
				await messageContent(
					"Sign-in could not be completed",
					"This sign-in page expired or was already used. Start the connection again from your MCP client.",
				),
				"Furniture MCP - Error",
			),
			400,
		);
	}
});

const escapeXml = (s: string) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function placeholderSvg(p: Piece, view: string): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
<rect width="800" height="600" fill="#efe9e1"/>
<rect x="40" y="40" width="720" height="520" fill="none" stroke="#b9ab97" stroke-width="4" stroke-dasharray="12 10"/>
<text x="400" y="270" font-family="Georgia, serif" font-size="34" text-anchor="middle" fill="#4a3f33">${escapeXml(p.name)}</text>
<text x="400" y="320" font-family="Helvetica, Arial, sans-serif" font-size="22" text-anchor="middle" fill="#6b5e4f">${escapeXml(`${p.id} · ${p.width_cm}×${p.depth_cm}×${p.height_cm} cm · ${view} view`)}</text>
<text x="400" y="370" font-family="Helvetica, Arial, sans-serif" font-size="18" text-anchor="middle" fill="#8a7c6b">Placeholder image (mock catalog)</text>
</svg>`;
}

// Placeholder product images referenced by get_piece
app.get("/images/:id/:file", (c) => {
	const piece = findPiece(CATALOG, c.req.param("id"));
	const file = c.req.param("file");
	if (!piece || (file !== "1.svg" && file !== "2.svg")) return c.notFound();
	return c.body(placeholderSvg(piece, file === "1.svg" ? "front" : "side"), 200, {
		"Content-Type": "image/svg+xml",
		"Cache-Control": "public, max-age=86400",
	});
});

export default app;
