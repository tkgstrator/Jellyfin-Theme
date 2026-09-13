import { readdir, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const SHOTS_DIR = process.env.SHOTS_DIR ?? "/home/vscode/pw/out";
const PORT = Number(process.env.PORT ?? 17655);
const ROOT = import.meta.dir;

// Longest first, so `iphone-land` is recognised before anything that merely
// starts the same way.
const DEVICES = ["iphone-land", "iphone", "ipad", "pc"];

type Shot = {
	tag: string;
	page: string;
	device: string;
	file: string;
	mtime: number;
	w: number;
	h: number;
};

// Pixel dimensions live at a fixed offset in the PNG IHDR chunk.
async function pngSize(path: string): Promise<{ w: number; h: number }> {
	const head = new DataView(await Bun.file(path).slice(0, 24).arrayBuffer());
	return head.byteLength < 24
		? { w: 0, h: 0 }
		: { w: head.getUint32(16), h: head.getUint32(20) };
}

// Filenames are `<tag>-<page>-<device>.png`. The device is matched off the end
// against the known list rather than split on a hyphen, because `iphone-land`
// carries one itself; whatever is left splits into tag and page at the first
// hyphen, which leaves room for a page like `album-hover`.
function parse(name: string): Omit<Shot, "file" | "mtime" | "w" | "h"> | null {
	const device = DEVICES.find((d) => name.endsWith(`-${d}`));
	if (!device) return null;
	const rest = name.slice(0, -(device.length + 1));
	const split = rest.indexOf("-");
	if (split <= 0 || split === rest.length - 1) return null;
	return { tag: rest.slice(0, split), page: rest.slice(split + 1), device };
}

async function scan(): Promise<Shot[]> {
	const entries = await readdir(SHOTS_DIR).catch(() => [] as string[]);
	const shots: Shot[] = [];
	for (const file of entries) {
		if (!file.endsWith(".png")) continue;
		const parsed = parse(file.slice(0, -4));
		if (!parsed) continue;
		const path = join(SHOTS_DIR, file);
		const info = await stat(path).catch(() => null);
		if (!info) continue;
		shots.push({
			...parsed,
			file,
			mtime: info.mtimeMs,
			...(await pngSize(path)),
		});
	}
	return shots;
}

function serveImage(name: string): Promise<Response> {
	const safe = basename(name);
	const path = resolve(SHOTS_DIR, safe);
	if (!path.startsWith(resolve(SHOTS_DIR)) || !safe.endsWith(".png")) {
		return Promise.resolve(new Response("not found", { status: 404 }));
	}
	const file = Bun.file(path);
	return file
		.exists()
		.then((ok) =>
			ok
				? new Response(file, { headers: { "cache-control": "no-cache" } })
				: new Response("not found", { status: 404 }),
		);
}

const serve = () =>
	Bun.serve({
		port: PORT,
		idleTimeout: 60,
		async fetch(req) {
			const url = new URL(req.url);

			if (url.pathname === "/api/shots") {
				return Response.json({ dir: SHOTS_DIR, shots: await scan() });
			}

			if (url.pathname.startsWith("/img/")) {
				return serveImage(decodeURIComponent(url.pathname.slice(5)));
			}

			const page = Bun.file(join(ROOT, "public", "index.html"));
			return new Response(page, {
				headers: {
					"content-type": "text/html; charset=utf-8",
					"cache-control": "no-cache",
				},
			});
		},
	});

try {
	serve();
	console.log(`shots: http://localhost:${PORT}  (dir: ${SHOTS_DIR})`);
} catch (err) {
	if ((err as { code?: string }).code !== "EADDRINUSE") throw err;
	console.log(
		`shots: port ${PORT} is already taken — another instance is probably serving http://localhost:${PORT}`,
	);
	console.log(
		`stop it with: kill $(lsof -t -i:${PORT})   or start this one on PORT=<other>`,
	);
	process.exit(1);
}
