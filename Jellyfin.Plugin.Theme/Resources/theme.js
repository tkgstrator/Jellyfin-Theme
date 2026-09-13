/*
 * The only thing this script is allowed to do is write `data-item-type` onto
 * #itemDetailPage. See docs/design.md section 1.
 *
 * Library pages expose their kind through a stable id (#moviesPage, #musicPage, ...),
 * so they need no JavaScript. The detail page is the exception: movies, albums and
 * artists all render the same #itemDetailPage, and `item.Type` never reaches the DOM.
 *
 * Everything visual lives in the stylesheets. If this script breaks, the detail page
 * falls back to the default palette rather than losing its layout.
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
})();
