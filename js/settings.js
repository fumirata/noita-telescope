import { getDateAndTime } from "./utils.js";

export const appSettings = {
	enableStaticPixelScenes: 'some',
	skipCosmeticScenes: true,
	enableEdgeNoise: true,
	blockEdgeSpawns: false,
	fixHolyMountainEdgeNoise: true,
	rngInfo: false,
	recolorMaterials: true,
	clearSpawnPixels: false,
	visitedCoalmineAltShrine: false,
	excludeTaikasauva: false,
	excludeEdgeCases: false, // Not yet implemented
	biomeOverlayMode: 'cheap',
	showEnemies: false,
	enableHamisHints: false,
	gameMode: 'normal',
	noMoreShuffle: false,
	greedCurse: false,
	extraItemsInHolyMountain: 0,
	accessibilityMode: false,
	simplePoiSymbols: false,
	poiScale: 1,
	scalePoisWithZoom: false,
	highlightPoiScale: 1,
	scaleHighlightedPoisWithZoom: true,
	date: null,
	spellFlags: [],
	// Special flags
	sunGem: false,
	darksunGem: false,
	sunState: false,
	darksunState: false,
	// Entangled Worlds (multiplayer mod)
	ewEnabled: false,
	ewPeerIds: '', // One player per line: "<peer id> [name]", the first line is you
	ewIndependentPerks: true, // EW: "Have perk pools be independent of each other"
	ewSameLoadout: false, // EW: "Players have the same starting loadout"
	// UI related options are not included here, this is mainly for settings which the web workers will need
}

export function updateSettings(newSettings) {
	const spellFlags = newSettings.spellFlags ?? appSettings.spellFlags ?? [];
    Object.assign(appSettings, newSettings);
	appSettings.date = getDateAndTime();
	appSettings.spellFlags = spellFlags;
}

export function updateSettingsFromUI() {
	const newSettings = {
		enableStaticPixelScenes: document.getElementById('enable-static-pixel-scenes')?.value || 'some',
		skipCosmeticScenes: document.getElementById('skip-cosmetic-scenes')?.checked || false,
		enableEdgeNoise: document.getElementById('enable-edge-noise')?.checked || false,
		blockEdgeSpawns: document.getElementById('debug-block-edge-spawns')?.checked || false,
		fixHolyMountainEdgeNoise: document.getElementById('fix-holy-mountain-edge-noise')?.checked || true,
		rngInfo: document.getElementById('rng-info')?.checked || false,
		recolorMaterials: document.getElementById('recolor-materials')?.checked || true,
		clearSpawnPixels: document.getElementById('clear-spawn-pixels')?.checked || false,
		visitedCoalmineAltShrine: document.getElementById('visited-coalmine-alt-shrine')?.checked || false,
		excludeTaikasauva: document.getElementById('exclude-taikasauva')?.checked ?? false,
		excludeEdgeCases: document.getElementById('exclude-edge-cases')?.checked || false,
		biomeOverlayMode: document.getElementById('debug-biome-overlay-mode')?.value || 'cheap',
		showEnemies: document.getElementById('show-enemy-spawns')?.checked || false,
		enableHamisHints: document.getElementById('enable-hamis-hints')?.checked || false,
		gameMode: document.getElementById('game-mode')?.value || 'normal',
		noMoreShuffle: document.getElementById('no-more-shuffle')?.checked || false,
		greedCurse: document.getElementById('greed-curse')?.checked || false,
		extraItemsInHolyMountain: parseInt(document.getElementById('extra-shop-items')?.value) || 0,
		accessibilityMode: document.getElementById('accessibility-mode')?.checked || false,
		simplePoiSymbols: document.getElementById('debug-simple-poi-symbols')?.checked || false,
		poiScale: parseFloat(document.getElementById('debug-poi-scale')?.value) || 1,
		scalePoisWithZoom: document.getElementById('debug-pois-zoom')?.checked || false,
		highlightPoiScale: parseFloat(document.getElementById('debug-highlight-poi-scale')?.value) || 1,
		scaleHighlightedPoisWithZoom: document.getElementById('debug-highlight-pois-zoom')?.checked ?? true,
		ewEnabled: document.getElementById('ew-enabled')?.checked ?? false,
		ewPeerIds: document.getElementById('ew-peer-ids')?.value ?? '',
		ewIndependentPerks: document.getElementById('ew-independent-perks')?.checked ?? true,
		ewSameLoadout: document.getElementById('ew-same-loadout')?.checked ?? false,
	};
	updateSettings(newSettings);
}

// Entangled Worlds derives a per-player RNG offset from the player's peer id
// (quant.ew/init.lua, "ew_per_peer_seed"): the id is formatted as 16 hex digits
// and two overlapping slices of it are read as numbers, string.sub(id, 8, 12)
// and string.sub(id, 12). The peer id is the SteamID64 in Steam lobbies, or a
// small integer in IP lobbies. Returns null if the id can't be parsed.
export function parseEwPeerSeed(peerId) {
	const text = String(peerId ?? '').trim();
	if (!/^\d{1,20}$/.test(text)) return null;
	const id = BigInt(text);
	if (id > 0xFFFFFFFFFFFFFFFFn) return null;
	const hex = id.toString(16).padStart(16, '0');
	return {
		x: parseInt(hex.substring(7, 12), 16),
		y: parseInt(hex.substring(11), 16),
	};
}

// Parses the player list: one player per line, "<peer id>" optionally followed
// by a name ("76561198000000000 Alice"). Blank lines are skipped. Returns the
// valid players, in order, and the lines that could not be read.
export function parseEwPlayers(text) {
	const players = [];
	const invalid = [];
	const seen = new Set();
	for (const rawLine of String(text ?? '').split(/\r?\n/)) {
		const line = rawLine.trim();
		if (line === '') continue;
		const match = line.match(/^(\d+)(?:[\s,;:]+(.*))?$/);
		const offset = match ? parseEwPeerSeed(match[1]) : null;
		if (!offset) {
			invalid.push(line);
			continue;
		}
		const id = match[1];
		if (seen.has(id)) continue;
		seen.add(id);
		const name = match[2]?.trim() || '';
		players.push({ id, name, label: name || `…${id.slice(-6)}`, x: offset.x, y: offset.y });
	}
	return { players, invalid };
}

function getEwPlayers() {
	if (!appSettings.ewEnabled) return [];
	return parseEwPlayers(appSettings.ewPeerIds).players;
}

// The players whose wands to generate, you first. Empty when wands are not
// per player. EW's rnd_wands system adds each player's offset to
// SetRandomSeed(x, y) in every gun/procedural script unless the host enabled
// "Players have the same starting loadout"; despite the name, that covers all
// generated wands, not only the starting ones. In multiplayer, a wand in an
// area another player loaded first comes from that player's game, so it
// matches their offset instead of yours.
export function getEwWandPlayers() {
	if (appSettings.ewSameLoadout) return [];
	return getEwPlayers();
}

// Runs generate(offset) once per player and returns your wand, with the other
// players' versions of it in wand.ewVariants. offset is null outside EW.
export function generateForEwPlayers(generate) {
	const players = getEwWandPlayers();
	if (players.length === 0) return generate(null);
	const wand = generate(players[0]);
	wand.ewPlayer = players[0].label;
	if (players.length > 1) {
		wand.ewVariants = players.slice(1).map(player => {
			const variant = generate(player);
			variant.ewPlayer = player.label;
			return variant;
		});
	}
	return wand;
}

// Applies fn to a wand and to every player's version of it.
export function forEachEwVariant(wand, fn) {
	if (!wand) return;
	fn(wand);
	for (const variant of wand.ewVariants ?? []) fn(variant);
}

// Your own wand offset, for items only you get (the starting loadout).
export function getEwWandSeedOffset() {
	return getEwWandPlayers()[0] ?? null;
}

// Offset added to the perk deck's SetRandomSeed(1, 2), for your own perks. EW's
// randomize_perks system does this when "Have perk pools be independent of
// each other" is on.
export function getEwPerkSeedOffset() {
	if (!appSettings.ewIndependentPerks) return null;
	return getEwPlayers()[0] ?? null;
}

export function updateSpellFlags(spells) {
	appSettings.spellFlags = spells;
	console.log(appSettings.spellFlags);
}

export function updateSpecialFlags(specialFlags) {
	appSettings.sunGem = specialFlags.sunGem ?? appSettings.sunGem;
	appSettings.darksunGem = specialFlags.darksunGem ?? appSettings.darksunGem;
	appSettings.sunState = specialFlags.sunState ?? appSettings.sunState;
	appSettings.darksunState = specialFlags.darksunState ?? appSettings.darksunState;
	console.log('Updated special flags:', {
		sunGem: appSettings.sunGem,
		darksunGem: appSettings.darksunGem,
		sunState: appSettings.sunState,
		darksunState: appSettings.darksunState,
	});
}