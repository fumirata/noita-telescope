// Marks: user bookmarks for PoIs or map spots, kept per seed / NG+ / game mode in localStorage.
import { getWorldSize, getWorldCenter } from './utils.js';
import { MIN_CAM_Z } from './constants.js';
import { updateTooltip } from './tooltip_generator.js';

const STORAGE_KEY = 'noitaTelescopeMarks';
const MARK_COLOR = '#ffd700';
const MARK_HIT_PX = 12; // Screen pixels around a mark that count as clicking it

let marks = loadMarks();
let app = null;

function loadMarks() {
	try {
		const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
		return Array.isArray(parsed) ? parsed : [];
	} catch (e) {
		console.error('Failed to load marks', e);
		return [];
	}
}

function saveMarks() {
	localStorage.setItem(STORAGE_KEY, JSON.stringify(marks));
}

function worldKey() {
	return `${app.seed}|${app.ngPlusCount}|${app.gameMode || 'normal'}`;
}

function escapeHtml(text) {
	return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function getCurrentMarks() {
	if (!app || !app.seed && app.seed !== 0) return [];
	const key = worldKey();
	return marks.filter(m => m.world === key);
}

// Absolute world coordinates of a PoI, as shown in its tooltip footer
function poiPosition(poi) {
	let x = poi.x;
	if (poi.type === 'item' && poi.item === 'orb') {
		// Orbs are generated before the PW shift (see generateFooterHtml)
		x += app.pw * 512 * getWorldSize(app.isNGP, app.gameMode);
	}
	return { x: Math.floor(x), y: Math.floor(poi.y) };
}

// Name a PoI the way its tooltip heading does
function poiLabel(poi) {
	try {
		const scratch = document.createElement('div');
		updateTooltip(null, poi, scratch);
		const text = scratch.querySelector('.item-header b')?.textContent?.trim();
		if (text) return text.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
	} catch (e) {
		console.warn('Could not name PoI for mark', e);
	}
	const raw = poi.item || poi.name || poi.type || 'Mark';
	return String(raw).replace(/_/g, ' ');
}

function findMarkAt(x, y) {
	const key = worldKey();
	return marks.find(m => m.world === key && m.x === x && m.y === y);
}

export function isPoiMarked(poi) {
	if (!app || !poi) return false;
	const { x, y } = poiPosition(poi);
	return !!findMarkAt(x, y);
}

function addMark(mark) {
	marks.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), world: worldKey(), created: Date.now(), ...mark });
	saveMarks();
	refresh();
}

function removeMark(id) {
	marks = marks.filter(m => m.id !== id);
	saveMarks();
	refresh();
}

// Add or remove the mark for a PoI. Returns true if the PoI is now marked.
export function togglePoiMark(poi) {
	const { x, y } = poiPosition(poi);
	const existing = findMarkAt(x, y);
	if (existing) {
		removeMark(existing.id);
		return false;
	}
	addMark({ x, y, pw: app.pw, pwVertical: app.pwVertical, label: poiLabel(poi), kind: 'poi', poiType: poi.type });
	return true;
}

// World coordinates (absolute) under the mouse
function eventToAbsolute(e) {
	const rect = document.getElementById('view').getBoundingClientRect();
	const wx = (e.clientX - rect.left - app.canvas.width / 2) / app.cam.z + app.cam.x;
	const wy = (e.clientY - rect.top - app.canvas.height / 2) / app.cam.z + app.cam.y;
	const W = getWorldSize(app.isNGP, app.gameMode);
	const x = Math.floor(wx - 512 * getWorldCenter(app.isNGP, app.gameMode)) + app.pw * 512 * W;
	const y = Math.floor(wy - 512 * 14) + app.pwVertical * 512 * 48;
	return { x, y };
}

function markToView(m) {
	const W = getWorldSize(app.isNGP, app.gameMode);
	return {
		vx: m.x - app.pw * 512 * W + getWorldCenter(app.isNGP, app.gameMode) * 512,
		vy: m.y + 14 * 512 - app.pwVertical * 24576,
	};
}

function markUnderMouse(e) {
	const rect = document.getElementById('view').getBoundingClientRect();
	const sx = e.clientX - rect.left;
	const sy = e.clientY - rect.top;
	for (const m of getCurrentMarks()) {
		const { vx, vy } = markToView(m);
		const px = (vx - app.cam.x) * app.cam.z + app.canvas.width / 2;
		const py = (vy - app.cam.y) * app.cam.z + app.canvas.height / 2;
		if (Math.hypot(px - sx, py - sy) < MARK_HIT_PX) return m;
	}
	return null;
}

// Right click on the map: toggle a mark on the PoI or spot under the mouse
function onContextMenu(e) {
	e.preventDefault();
	if (!app.biomeData) return;
	const existing = markUnderMouse(e);
	if (existing) {
		removeMark(existing.id);
		return;
	}
	const hit = app.getHitObject(e);
	if (hit) {
		togglePoiMark(hit);
		return;
	}
	const { x, y } = eventToAbsolute(e);
	addMark({ x, y, pw: app.pw, pwVertical: app.pwVertical, label: `Spot ${x}, ${y}`, kind: 'spot' });
}

export async function gotoMark(m) {
	if (app.pw !== m.pw || app.pwVertical !== m.pwVertical) {
		document.getElementById('pw').value = m.pw;
		document.getElementById('pw-vertical').value = m.pwVertical;
		await app.generate(false, false);
	}
	if (m.kind === 'poi') {
		const pois = app.poisByPW[`${app.pw},${app.pwVertical}`] || [];
		const poi = pois.find(p => {
			const pos = poiPosition(p);
			return pos.x === m.x && pos.y === m.y;
		});
		if (poi) {
			app.gotoPOI(poi);
			return;
		}
	}
	// Plain spot, or the PoI is not generated with the current settings
	const { vx, vy } = markToView(m);
	app.cam.z = Math.max(app.cam.z, 0.25, MIN_CAM_Z);
	app.cam.x = vx;
	app.cam.y = vy;
	app.checkBounds();
	app.draw();
}

export function drawMarks(ctx) {
	const current = getCurrentMarks();
	if (current.length === 0) return;
	const z = app.cam.z;
	const r = 9 / z; // Constant size on screen
	ctx.save();
	ctx.font = `bold ${12 / z}px sans-serif`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'bottom';
	for (const m of current) {
		const { vx, vy } = markToView(m);
		// Star
		ctx.beginPath();
		for (let i = 0; i < 10; i++) {
			const rad = i % 2 === 0 ? r : r * 0.45;
			const a = -Math.PI / 2 + i * Math.PI / 5;
			ctx.lineTo(vx + rad * Math.cos(a), vy + rad * Math.sin(a));
		}
		ctx.closePath();
		ctx.fillStyle = MARK_COLOR;
		ctx.fill();
		ctx.lineWidth = 1.5 / z;
		ctx.strokeStyle = '#000';
		ctx.stroke();
		// Label
		ctx.lineWidth = 3 / z;
		ctx.strokeText(m.label, vx, vy - r * 1.2);
		ctx.fillStyle = MARK_COLOR;
		ctx.fillText(m.label, vx, vy - r * 1.2);
	}
	ctx.restore();
}

export function renderMarksList() {
	const list = document.getElementById('marks-list');
	if (!list || !app) return;
	const current = getCurrentMarks();
	document.getElementById('marks-label').innerText = `Marks (${current.length}) ${list.style.display === 'none' ? '▼' : '▲'}`;
	document.getElementById('marks-clear').style.display = current.length ? '' : 'none';
	if (current.length === 0) {
		list.innerHTML = `<li class="marks-empty">Right click the map (or ★ in a pinned tooltip) to mark something.</li>`;
		return;
	}
	const filter = (document.getElementById('marks-filter').value || '').toLowerCase();
	list.innerHTML = current
		.filter(m => !filter || m.label.toLowerCase().includes(filter))
		.map(m => `
			<li class="mark-item" data-id="${m.id}" title="Go to this mark">
				<span class="mark-star">★</span>
				<span class="mark-text">
					<span class="mark-name">${escapeHtml(m.label)}</span>
					<small>${m.x}, ${m.y}${m.pw || m.pwVertical ? ` · PW ${m.pw}, ${m.pwVertical}` : ''}</small>
				</span>
				<button class="mark-rename" title="Rename">✎</button>
				<button class="mark-delete" title="Remove">×</button>
			</li>`).join('');
}

function refresh() {
	renderMarksList();
	app?.draw();
	// Keep the button in a pinned tooltip in sync
	updateTooltipMarkButton();
}

// Put a mark button at the top of the pinned tooltip (the bottom is often off screen)
export function updateTooltipMarkButton() {
	const tip = document.getElementById('tooltip');
	if (!app?.pinnedTooltip || !tip.classList.contains('pinned')) return;
	let btn = tip.querySelector('.tooltip-mark-btn');
	if (!btn) {
		btn = document.createElement('button');
		btn.className = 'tooltip-mark-btn';
		btn.title = 'Mark this so you can find it again in the Marks list (or right click it on the map)';
		tip.prepend(btn);
	}
	const marked = isPoiMarked(app.pinnedTooltip);
	btn.textContent = marked ? '★ Marked' : '☆ Mark';
	btn.classList.toggle('active', marked);
}

export function initMarks(appRef) {
	app = appRef;
	app.canvas.addEventListener('contextmenu', onContextMenu);

	document.getElementById('marks-label').onclick = () => {
		const body = document.getElementById('marks-body');
		const list = document.getElementById('marks-list');
		const hidden = list.style.display === 'none';
		list.style.display = hidden ? '' : 'none';
		body.style.display = hidden ? '' : 'none';
		renderMarksList();
	};
	document.getElementById('marks-filter').oninput = () => renderMarksList();
	document.getElementById('marks-clear').onclick = () => {
		const current = getCurrentMarks();
		if (!current.length) return;
		if (!confirm(`Remove all ${current.length} marks for this seed?`)) return;
		const ids = new Set(current.map(m => m.id));
		marks = marks.filter(m => !ids.has(m.id));
		saveMarks();
		refresh();
	};

	document.getElementById('marks-list').onclick = (e) => {
		const item = e.target.closest('.mark-item');
		if (!item) return;
		const m = marks.find(mk => mk.id === item.dataset.id);
		if (!m) return;
		if (e.target.closest('.mark-delete')) {
			removeMark(m.id);
		} else if (e.target.closest('.mark-rename')) {
			const name = prompt('Mark name', m.label);
			if (name !== null && name.trim()) {
				m.label = name.trim();
				saveMarks();
				refresh();
			}
		} else {
			gotoMark(m);
		}
	};

	// Mark button inside a pinned tooltip
	document.getElementById('tooltip').addEventListener('click', (e) => {
		if (!e.target.closest('.tooltip-mark-btn')) return;
		e.stopPropagation();
		if (app.pinnedTooltip) togglePoiMark(app.pinnedTooltip);
	});

	renderMarksList();
}
