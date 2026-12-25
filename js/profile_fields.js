// The page controls saved in a profile. Adding a control here is all it takes to save it.
// Not included: the search text and local search mode (one-off actions, the text is in the
// URL), the current PW, and the perk deck picks, which belong to the opened world.
import { GENERATOR_CONFIG } from './generator_config.js';
import { UNLOCKABLES } from './unlocks.js';

const FIELD_IDS = {
	// World
	gameMode: 'game-mode',
	ewEnabled: 'ew-enabled',
	ewPeerIds: 'ew-peer-ids',
	ewIndependentPerks: 'ew-independent-perks',
	ewSameLoadout: 'ew-same-loadout',
	noMoreShuffle: 'no-more-shuffle',
	greedCurse: 'greed-curse',
	extraItemsInHolyMountain: 'extra-shop-items',
	skipCosmeticScenes: 'skip-cosmetic-scenes',
	// Debug options
	accessibilityMode: 'accessibility-mode',
	simplePoiSymbols: 'debug-simple-poi-symbols',
	showWandSpriteRarity: 'show-wand-sprite-rarity',
	visitedCoalmineAltShrine: 'visited-coalmine-alt-shrine',
	excludeTaikasauva: 'exclude-taikasauva',
	recolorMaterials: 'recolor-materials',
	clearSpawnPixels: 'clear-spawn-pixels',
	customArt: 'custom-art',
	enableStaticPixelScenes: 'enable-static-pixel-scenes',
	hidePois: 'debug-hide-pois',
	poiScale: 'debug-poi-scale',
	scalePoisWithZoom: 'debug-pois-zoom',
	highlightPoiScale: 'debug-highlight-poi-scale',
	scaleHighlightedPoisWithZoom: 'debug-highlight-pois-zoom',
	originalBiomeMap: 'debug-original-biome-map',
	enableEdgeNoise: 'enable-edge-noise',
	edgeNoiseDebug: 'debug-edge-noise',
	overlayMode: 'debug-biome-overlay-mode',
	showTileBounds: 'debug-show-tile-bounds',
	showPath: 'debug-show-path',
	showEnemies: 'show-enemy-spawns',
	enableHamisHints: 'enable-hamis-hints',
	blockEdgeSpawns: 'debug-block-edge-spawns',
	smallPois: 'debug-small-pois',
	fixHolyMountainEdgeNoise: 'debug-fix-holy-mountain-edge-noise',
	excludeEdgeCases: 'exclude-edge-cases',
	extraRerolls: 'debug-extra-rerolls',
	rngInfo: 'debug-rng-info',
	// Search options
	searchName: 'search-name',
	searchSprite: 'search-sprite',
	searchAlwaysCast: 'search-ac',
	searchAlwaysCastMode: 'search-ac-mode',
	searchShuffleMode: 'search-shuffle-mode',
	searchAllPW: 'search-all-pw',
	searchPWLimit: 'search-pw-limit',
	searchVerticalPW: 'search-vertical-pw',
	searchPWVerticalLimit: 'search-pw-vertical-limit',
	excludeNegativeVerticals: 'exclude-negative-verticals',
	searchBackground: 'search-background',
	// Overlays
	showMissingProgress: 'progress-show-missing',
	showAlwaysCasts: 'show-always-casts',
};

// Wand stat filters, each a pair of "<prefix>-min-range" and "<prefix>-max-range" sliders
const SLIDER_PREFIXES = ['spells', 'delay', 'rech', 'mana', 'manarech', 'cap', 'spread', 'speed', 'len', 'rarity', 'tier'];

function getFields() {
	const fields = Object.entries(FIELD_IDS);
	for (const unlock of Object.keys(UNLOCKABLES)) fields.push([`unlock_${unlock}`, `unlock-${unlock}`]);
	for (const region of Object.keys(GENERATOR_CONFIG)) {
		// Only regions with tiles have a checkbox
		if (GENERATOR_CONFIG[region].wangFile) fields.push([`region_${region}`, `region-${region}`]);
	}
	return fields.map(([key, id]) => [key, document.getElementById(id)]);
}

function readControl(el) {
	if (el.type === 'checkbox') return el.checked;
	if ((el.type === 'number' || el.type === 'range') && el.value !== '') return Number(el.value);
	return el.value;
}

// The default comes from the HTML attributes, not from the current state of the control
function getDefault(el) {
	if (el.type === 'checkbox') return el.defaultChecked;
	if (el.tagName === 'SELECT') return ([...el.options].find(o => o.defaultSelected) ?? el.options[0]).value;
	return el.defaultValue;
}

function writeControl(el, value) {
	if (el.type === 'checkbox') {
		el.checked = Boolean(value ?? getDefault(el));
		return;
	}
	el.value = value ?? getDefault(el);
	// The saved option no longer exists
	if (el.tagName === 'SELECT' && el.selectedIndex === -1) el.value = getDefault(el);
}

export function readProfileFields() {
	const settings = {};
	for (const [key, el] of getFields()) settings[key] = readControl(el);
	for (const prefix of SLIDER_PREFIXES) {
		settings[`filter_${prefix}`] = ['min', 'max'].map(end => Number(document.getElementById(`${prefix}-${end}-range`).value));
	}
	return settings;
}

// Sets every control, using its default when settings has no value for it
export function writeProfileFields(settings) {
	for (const [key, el] of getFields()) writeControl(el, settings[key]);
	for (const prefix of SLIDER_PREFIXES) {
		const min = document.getElementById(`${prefix}-min-range`);
		const max = document.getElementById(`${prefix}-max-range`);
		const [minValue, maxValue] = settings[`filter_${prefix}`] ?? [min.min, max.max];
		// Set both before notifying, since the handlers keep the two from crossing
		min.value = minValue;
		max.value = maxValue;
		min.dispatchEvent(new Event('input'));
		max.dispatchEvent(new Event('input'));
	}
}
