/*
 * The two things the stylesheets cannot reach. See docs/design.md section 1.
 *
 *   1. `data-item-type` on #itemDetailPage. Library pages expose their kind through
 *      a stable id (#moviesPage, #musicPage, ...), but the detail page renders the
 *      same DOM for a film, an album and an artist, and `item.Type` never lands in
 *      it. Without this the detail page cannot pick a half.
 *
 *   2. Landscape artwork on the home rows. Netflix's shelves are 16:9; Jellyfin
 *      asks every card for the portrait Primary image and writes the URL into an
 *      inline style, which no stylesheet can rewrite per item.
 *
 * Both are additive: if this script does not run, the detail page falls back to the
 * default palette and the rows keep their posters. Neither loses its layout.
 */
(() => {
	var ATTRIBUTE = "data-item-type";
	var POLL_INTERVAL_MS = 100;
	var POLL_TIMEOUT_MS = 5000;

	var types = new Map();
	var pending = null;

	// #/details?id=<guid>&serverId=<guid>
	function currentItemId() {
		var hash = window.location.hash || "";
		if (hash.indexOf("/details") === -1) {
			return null;
		}

		var query = hash.slice(hash.indexOf("?") + 1);
		return new URLSearchParams(query).get("id");
	}

	// There can be more than one #itemDetailPage: the router mounts a new one and
	// leaves the old, hidden, ahead of it in the document. The visible one is the
	// only one worth writing to.
	function visiblePage() {
		return document.querySelector("#itemDetailPage:not(.hide)");
	}

	// The router leaves the page it navigated away from mounted with `.hide`, so a
	// stale attribute stays in the document and keeps matching the `:has()` rules
	// that pick a palette. Clearing on every navigation is what keeps the music
	// pages from inheriting the video accent and the other way round.
	function clearAttribute() {
		var pages = document.querySelectorAll("#itemDetailPage[" + ATTRIBUTE + "]");
		Array.prototype.forEach.call(pages, (page) =>
			page.removeAttribute(ATTRIBUTE),
		);
	}

	// Neither the page element nor the API client is there when this first runs:
	// the router swaps pages in asynchronously and the app bundle boots after us.
	function poll(get) {
		return new Promise((resolve) => {
			var deadline = Date.now() + POLL_TIMEOUT_MS;

			(function attempt() {
				var value = get();
				if (value || Date.now() > deadline) {
					resolve(value || null);
					return;
				}

				window.setTimeout(attempt, POLL_INTERVAL_MS);
			})();
		});
	}

	function lookupType(itemId) {
		if (types.has(itemId)) {
			return Promise.resolve(types.get(itemId));
		}

		return poll(() => window.ApiClient).then((client) => {
			if (!client) {
				return null;
			}

			return client.getItem(client.getCurrentUserId(), itemId).then(
				(item) => {
					var type = item && item.Type ? item.Type : null;
					types.set(itemId, type);
					return type;
				},
				() => null,
			);
		});
	}

	function apply() {
		var token = {};
		pending = token;

		clearAttribute();

		var itemId = currentItemId();
		if (!itemId) {
			return;
		}

		Promise.all([poll(visiblePage), lookupType(itemId)]).then((results) => {
			// A newer navigation started while we were waiting.
			if (pending !== token) {
				return;
			}

			// Re-read rather than trusting what the poll found: navigating between two
			// detail pages leaves the old element in the document, hidden and ahead of
			// the new one, so whichever element was current a moment ago may no longer
			// be the one on screen.
			var page = visiblePage();
			var type = results[1];

			if (page && type) {
				page.setAttribute(ATTRIBUTE, type);
			}
		});
	}

	window.addEventListener("hashchange", apply);
	apply();

	// --- landscape artwork ---------------------------------------------------

	var ART_ATTRIBUTE = "data-theme-art";
	// Every video surface, and only the video shapes on it. Square cards are music,
	// and Apple Music's grids are square by design. Person cards are headshots:
	// there is no landscape version of a face.
	var ART_PAGES = [
		"#indexPage",
		"#moviesPage",
		"#tvshowsPage",
		"#boxsetsPage",
		"#searchPage",
		"#homevideos",
		"#musicvideos",
		"#liveTvPage",
		'#itemDetailPage[data-item-type="Movie"]',
		'#itemDetailPage[data-item-type="Series"]',
		'#itemDetailPage[data-item-type="Season"]',
		'#itemDetailPage[data-item-type="Episode"]',
		'#itemDetailPage[data-item-type="BoxSet"]',
	];
	var ART_SELECTOR = ART_PAGES.map(
		(page) =>
			page + " .card:is(.overflowPortraitCard, .portraitCard):not(.personCard)",
	).join(", ");
	// Wide enough for a shelf tile at 2x, small enough not to cost a full backdrop.
	var ART_WIDTH = 640;

	// The id comes from the card's own link rather than from the image URL. Cards
	// below the fold have no image yet — Jellyfin fills those in on scroll — and
	// waiting for one would leave a few portrait cards in an otherwise landscape
	// row, which stretches the whole row back to poster height.
	function cardItemId(card) {
		var link = card.querySelector('a[href*="/details?id="]');
		var match = link && link.getAttribute("href").match(/[?&]id=([^&]+)/);
		return match ? match[1] : null;
	}

	// Most items carry a 16:9 Thumb, but not all — Jellyfin answers 404 for the ones
	// that do not. So nothing is assumed: the card only changes shape once the
	// landscape image has actually loaded, and an item without one keeps its poster.
	function useLandscapeArt(card) {
		if (card.getAttribute(ART_ATTRIBUTE)) {
			return;
		}

		var itemId = cardItemId(card);
		if (!itemId) {
			return;
		}

		card.setAttribute(ART_ATTRIBUTE, "pending");

		var landscape =
			window.location.origin +
			"/Items/" +
			itemId +
			"/Images/Thumb?fillWidth=" +
			ART_WIDTH +
			"&quality=96";

		var probe = new Image();

		probe.addEventListener("load", () => {
			// Set on the card rather than the image box: Jellyfin replaces the image
			// box's inline style when the card scrolls into view, and would undo this.
			card.style.setProperty("--theme-art-image", 'url("' + landscape + '")');
			card.setAttribute(ART_ATTRIBUTE, "landscape");
		});

		probe.addEventListener("error", () => {
			card.setAttribute(ART_ATTRIBUTE, "portrait");
		});

		probe.src = landscape;
	}

	// Cards are filled in as they scroll into view, so one pass is never enough.
	var scanQueued = false;

	function scanArt() {
		scanQueued = false;
		Array.prototype.forEach.call(
			document.querySelectorAll(ART_SELECTOR),
			useLandscapeArt,
		);
	}

	function queueScan() {
		if (scanQueued) {
			return;
		}

		scanQueued = true;
		window.requestAnimationFrame(scanArt);
	}

	new MutationObserver(queueScan).observe(document.body, {
		childList: true,
		subtree: true,
		attributeFilter: ["style"],
	});

	queueScan();
})();
