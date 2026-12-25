// Named settings profiles, stored in localStorage. This module only handles storage:
// reading the settings from the page and applying them is done in app.js.
//
// Stored as { activeId, profiles: [{ id, name, settings, world }] }, where settings is
// keyed as in profile_fields.js and world is { seed, ng } (seed is a number or 'daily'),
// or null if no world was opened yet. Missing settings mean "use the default".

const STORAGE_KEY = 'noitaTelescopeProfiles';
const LEGACY_KEY = 'noitaTelescopeSettings'; // Single settings object used before profiles existed
const DEFAULT_NAME = 'Default';
const MAX_NAME_LENGTH = 40;

let store = null;
// Each tab keeps its own active profile, the stored activeId is only the one to open next time
let activeId = null;
let activeName = DEFAULT_NAME;
// Last saved state of the active profile, to skip writes when nothing changed. This also keeps
// an idle tab from overwriting what another tab saved to the same profile.
let lastSaved = null;

function createProfile(name, settings = {}, world = null) {
	const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
	return { id, name, settings, world };
}

const REGION_KEY_MIGRATIONS = {
	tower_coalmine: 'solid_wall_tower_1',
	tower_excavationsite: 'solid_wall_tower_2',
	tower_snowcave: 'solid_wall_tower_3',
	tower_snowcastle: 'solid_wall_tower_4',
	tower_fungicave: 'solid_wall_tower_5',
	tower_rainforest: 'solid_wall_tower_6',
	tower_vault: 'solid_wall_tower_7',
	tower_crypt: 'solid_wall_tower_8',
	tower_end: 'solid_wall_tower_9',
	snowchasm: 'winter_caves',
};

// One-time import of the settings saved before profiles existed
function importLegacySettings() {
	try {
		const { lastSeed, lastNgPlusCount, ...settings } = JSON.parse(localStorage.getItem(LEGACY_KEY)) ?? {};
		settings.ewPeerIds ??= settings.ewPeerId;
		delete settings.ewPeerId;
		for (const [oldKey, newKey] of Object.entries(REGION_KEY_MIGRATIONS)) {
			settings[`region_${newKey}`] ??= settings[`region_${oldKey}`];
			delete settings[`region_${oldKey}`];
		}
		const world = lastSeed === undefined || lastSeed === null ? null : { seed: lastSeed, ng: lastNgPlusCount ?? 0 };
		return createProfile(DEFAULT_NAME, settings, world);
	} catch (e) {
		console.warn('Could not import the old settings:', e);
		return createProfile(DEFAULT_NAME);
	}
}

// Picks up changes made by other tabs. Keeps the copy in memory if storage is unavailable.
function readStore() {
	try {
		const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
		if (Array.isArray(stored?.profiles) && stored.profiles.length > 0) store = stored;
	} catch (e) {
		console.warn('Could not read the profiles:', e);
	}
	if (!store) {
		const profile = importLegacySettings();
		store = { activeId: profile.id, profiles: [profile] };
		if (writeStore()) localStorage.removeItem(LEGACY_KEY);
	}
	return store;
}

function writeStore() {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
		return true;
	} catch (e) {
		console.warn('Could not save the profiles:', e);
		return false;
	}
}

function cleanName(name) {
	return String(name ?? '').trim().slice(0, MAX_NAME_LENGTH);
}

function uniqueName(name, ignoredId = null) {
	const taken = new Set(store.profiles.filter(p => p.id !== ignoredId).map(p => p.name));
	if (!taken.has(name)) return name;
	let i = 2;
	while (taken.has(`${name} (${i})`)) i++;
	return `${name} (${i})`;
}

export function listProfiles() {
	const profiles = readStore().profiles.map(({ id, name }) => ({ id, name }));
	// Deleted by another tab while still in use here: the next save restores it
	if (activeId && !profiles.some(p => p.id === activeId)) profiles.push({ id: activeId, name: activeName });
	return profiles;
}

export function getActiveProfileId() {
	return activeId;
}

// The profile to open when the page loads
export function getInitialProfileId() {
	readStore();
	return (store.profiles.find(p => p.id === store.activeId) ?? store.profiles[0]).id;
}

export function activateProfile(id) {
	readStore();
	const profile = store.profiles.find(p => p.id === id);
	if (!profile) return null;
	activeId = id;
	activeName = profile.name;
	store.activeId = id;
	lastSaved = null;
	writeStore();
	return profile;
}

// Saves to the active profile. A null world keeps the stored one.
export function saveActiveProfile(settings, world) {
	const serialized = JSON.stringify([settings, world]);
	if (serialized === lastSaved) return;
	readStore();
	let profile = store.profiles.find(p => p.id === activeId);
	if (!profile) {
		// Deleted by another tab while still in use here
		profile = { id: activeId, name: uniqueName(activeName), settings: {}, world: null };
		store.profiles.push(profile);
	}
	profile.settings = settings;
	if (world) profile.world = world;
	if (writeStore()) lastSaved = serialized;
}

// Adds a profile without activating it. Returns its id, or null if the name is empty.
export function addProfile(name, settings = {}, world = null) {
	const cleaned = cleanName(name);
	if (!cleaned) return null;
	readStore();
	const profile = createProfile(uniqueName(cleaned), structuredClone(settings), structuredClone(world));
	store.profiles.push(profile);
	writeStore();
	return profile.id;
}

export function renameProfile(id, name) {
	const cleaned = cleanName(name);
	readStore();
	const profile = store.profiles.find(p => p.id === id);
	if (!cleaned || !profile) return;
	profile.name = uniqueName(cleaned, id);
	if (id === activeId) activeName = profile.name;
	writeStore();
}

// Deletes a profile and returns the id of the one to use instead. The last profile is kept.
export function deleteProfile(id) {
	readStore();
	const index = store.profiles.findIndex(p => p.id === id);
	if (index === -1) return store.profiles[0].id; // Already deleted by another tab
	if (store.profiles.length === 1) return null;
	store.profiles.splice(index, 1);
	const next = store.profiles[Math.min(index, store.profiles.length - 1)];
	if (store.activeId === id) store.activeId = next.id;
	writeStore();
	return next.id;
}

// Calls back when another tab changed the profiles
export function onProfilesChangedElsewhere(callback) {
	window.addEventListener('storage', (event) => {
		if (event.key === STORAGE_KEY) callback();
	});
}
