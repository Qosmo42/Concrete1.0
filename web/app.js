const $ = s => document.querySelector(s),
	make = (tag, props) => Object.assign(document.createElement(tag), props),
	box = $('#box'),
	stage = $('#stage'),
	still = matchMedia('(prefers-reduced-motion: reduce)').matches,
	EXPOSURE = { day: 0.8, night: 1.25 };
const plain = s => s.toLowerCase().replace(/_/g, ' ');
const metres = v => (v < 1 ? `${Math.round(v * 100)} cm` : `${v.toFixed(2)} m`);
/* files that are waited for, counted as they come. Each is fetched once */
const files = new Map(),
	watching = new Set();
function bring(url, size) {
	if (files.has(url)) return files.get(url);
	const f = { size, got: 0 };
	f.url = (async () => {
		const answer = await fetch(url);
		if (!answer.ok) throw new Error(answer.status);
		const parts = [], reader = answer.body.getReader();
		for (let r; !(r = await reader.read()).done; ) {
			parts.push(r.value);
			f.got += r.value.length;
			watching.forEach(draw => draw());
		}
		return URL.createObjectURL(new Blob(parts, { type: url.endsWith('.js') ? 'text/javascript' : 'model/gltf-binary' }));
	})();
	f.url.catch(() => files.delete(url)); // the next visit tries again
	files.set(url, f);
	return f;
}
// the 3D viewer, @google/model-viewer 4.4.0, Apache 2.0. A megabyte: the page does not wait for it
const library = bring('viewer/model-viewer.min.js', 1069272),
	ready = library.url.then(url => import(url));
ready.catch(() => {}); // whoever waits for it says so

// a ring and a number in `place`, from the bytes of the model and, the first time, of the viewer. Returns what takes it away
function count(place, m) {
	const C = 'M34 6H66L94 34V66L66 94H34L6 66V34Z';
	place.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${C}"/><path d="${C}" pathLength="100" stroke-dashoffset="100"/></svg><span></span>`;
	place.classList.remove('done');
	watching.delete(place.draw); // another model had the ring
	const wait = [library, bring(m.files['model.glb'], m.bytes)].filter(f => f.got < f.size),
		had = wait.map(f => f.got),
		all = wait.reduce((sum, f, i) => sum + f.size - had[i], 0) || 1;
	const draw = (place.draw = () => {
		const n = wait.length ? Math.min(99, Math.floor((100 * wait.reduce((sum, f, i) => sum + f.got - had[i], 0)) / all)) : 99; // the last one when it stands there
		place.lastChild.textContent = `${n}%`;
		place.querySelector('path:last-child').setAttribute('stroke-dashoffset', 100 - n);
		place.setAttribute('aria-valuenow', n);
	});
	watching.add(draw);
	draw();
	return () => place.draw === draw && (watching.delete(draw), place.classList.add('done'));
}

let models = [], viewer, opening, current, light = 'day', dimming;

function view(m, src, more = {}) {
	const v = make('model-viewer', {});
	const on = {
		src, alt: m.title, 'camera-controls': '', 'touch-action': 'pan-y', 'interaction-prompt': 'none', 'auto-rotate-delay': 0,
		'environment-image': 'web/day.hdr', exposure: EXPOSURE.day, 'shadow-intensity': 0.9, 'shadow-softness': 0.8,
		// framed by its first pose: what moves needs room to open
		'camera-orbit': `30deg 73deg ${m.seconds ? 135 : 112}%`, 'max-camera-orbit': 'auto auto 220%', ...more
	}; // prettier-ignore
	for (const [k, x] of Object.entries(on)) v.setAttribute(k, x);
	v.dataset.id = m.id;
	return v;
}
// there and back, so that a door closes again instead of jumping shut
const run = v => v.play({ repetitions: Infinity, pingpong: true });

/* the list */
function list() {
	const words = plain($('#q').value).split(/\s+/).filter(Boolean);
	let n = 0;
	for (const m of models) {
		m.tile.hidden = !words.every(w => m.words.includes(w));
		n += !m.tile.hidden;
	}
	$('#note').textContent = `${n} ${n === 1 ? 'model' : 'models'}`;
	$('#none').hidden = n > 0;
}
function search(q) {
	$('#q').value = q;
	q = q.trim();
	history.replaceState(null, '', (q ? `?q=${encodeURIComponent(q)}` : location.pathname) + location.hash);
	list();
}
$('#q').oninput = e => {
	search(e.target.value);
	if ($('#search').getBoundingClientRect().top > innerHeight * 0.4) $('#search').scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
};
$('#all').onclick = () => (search(''), $('#q').focus());

/* one model. The address says which: #old_door. The picture that was clicked grows into the stage, and shrinks back */
const wanted = () => models.find(m => m.id === location.hash.slice(1));
function show() {
	const from = current, to = wanted();
	if (from === to) return;
	const picture = m => m && !m.tile.hidden && m.tile.querySelector('img');
	const a = from ? stage : picture(to), b = to ? stage : picture(from);
	if (still || !document.startViewTransition || (from && to) || !a || !b) return swap();
	a.style.viewTransitionName = 'model';
	const move = document.startViewTransition(() => {
		a.style.viewTransitionName = '';
		swap();
		b.style.viewTransitionName = 'model';
	});
	move.ready.catch(() => {}); // another click came first
	move.finished.finally(() => (b.style.viewTransitionName = ''));
}
function swap() {
	const m = wanted();
	if (m === current) return;
	current = m;
	viewer?.remove();
	viewer = null;
	document.title = m ? `${m.title}, Shab Models` : document.querySelector('meta[property="og:title"]').content;
	if (!m) {
		box.close();
		if (opening?.loaded && !still) run(opening);
		return;
	}
	if (opening?.loaded) opening.pause();
	$('#title').textContent = m.title;
	$('#text').textContent = m.description;
	const facts = { Size: [m.size_m.width, m.size_m.depth, m.size_m.height].map(metres).join(' × '), Triangles: m.triangles.toLocaleString('en'), File: `${Math.round(m.bytes / 1024)} KB` };
	if (m.grips.length) facts.Grips = m.grips.join(', ');
	if (m.status === 'demo') facts.Status = 'Demo, made to test the toolkit';
	$('dl').replaceChildren(...Object.entries(facts).flatMap(([k, v]) => [make('dt', { textContent: k, className: 'opacity-70' }), make('dd', { textContent: v, className: 'font-semibold [overflow-wrap:anywhere]' })]));
	$('#tags').replaceChildren(...m.tags.map(t => make('button', { textContent: t, className: 'cut [--cut:7px] bg-ink/10 px-3 py-1.5 transition-colors hover:bg-brass hover:text-ink night:bg-white/10', onclick: () => (leave(), search(t), $('#search').scrollIntoView()) })));
	$('#get').href = m.files['model.glb'];
	$('#get').download = `${m.id}.glb`;
	$('#folder').href = `https://github.com/LordVersA/shab-models/tree/main/models/${m.id}`;

	$('#motion').hidden = !m.seconds;
	press('#turn', !m.seconds && !still);
	press('#play', !still);
	$('#time').max = m.seconds;
	clock(0);
	if (!box.open) box.showModal();
	box.scrollTop = 0;

	const arrived = count($('#loading'), m);
	const failed = () => {
		if (current !== m) return;
		arrived();
		$('#text').textContent = 'The 3D view could not load. Reload the page to try again, or download the model.';
	};
	const model = bring(m.files['model.glb'], m.bytes).url;
	ready.then(() => model).then(src => {
		if (current !== m) return; // gone on to another while it came
		const v = (viewer = view(m, src, { 'environment-image': `web/${light}.hdr`, exposure: EXPOSURE[light] }));
		v.addEventListener('error', e => e.detail.type === 'loadfailure' && failed());
		v.addEventListener('load', () => {
			arrived();
			if (m.seconds) still ? v.pause() : run(v);
		});
		v.autoRotate = pressed('#turn');
		$('#view').replaceChildren(v);
	}).catch(failed);
}
const leave = () => (history.pushState(null, '', location.pathname + location.search), show());
$('#close').onclick = leave;
box.oncancel = e => (e.preventDefault(), leave()); // Esc
const step = by => {
	const open = models.filter(m => !m.tile.hidden || m === current);
	location.hash = open[(open.indexOf(current) + by + open.length) % open.length].id;
};
$('#back').onclick = () => step(-1);
$('#next').onclick = () => step(1);
addEventListener('hashchange', show);
addEventListener('popstate', show);

/* the tools */
const press = (id, on) => $(id).setAttribute('aria-pressed', on),
	pressed = id => $(id).getAttribute('aria-pressed') === 'true';
$('#light').onclick = () => {
	light = light === 'day' ? 'night' : 'day';
	box.dataset.light = light;
	press('#light', light === 'night');
	if (!viewer) return; // it will come in this light
	const v = viewer, from = v.exposure, start = performance.now(), T = still ? 1 : 420;
	cancelAnimationFrame(dimming);
	// down to dusk, change the sky, and up again
	const dusk = now => {
		const u = Math.min(1, (now - start) / T);
		v.exposure = from + (0.12 - from) * u;
		if (u < 1) return (dimming = requestAnimationFrame(dusk));
		v.environmentImage = `web/${light}.hdr`;
		v.addEventListener('environment-change', () => rise(performance.now()), { once: true });
	};
	const rise = begun => {
		const to = EXPOSURE[light];
		const up = now => {
			const u = Math.min(1, Math.max(0, (now - begun) / T));
			v.exposure = 0.12 + (to - 0.12) * u;
			if (u < 1) dimming = requestAnimationFrame(up);
		};
		dimming = requestAnimationFrame(up);
	};
	dimming = requestAnimationFrame(dusk);
};
$('#turn').onclick = () => {
	press('#turn', !pressed('#turn'));
	if (viewer) viewer.autoRotate = pressed('#turn');
};
let nudge = 0;
$('#centre').onclick = () => {
	if (!viewer) return;
	viewer.resetTurntableRotation();
	viewer.cameraTarget = 'auto auto auto';
	viewer.fieldOfView = 'auto';
	nudge = 0.01 - nudge; // the same words twice would not move the camera
	viewer.cameraOrbit = `${30 + nudge}deg 73deg ${current.seconds ? 135 : 112}%`;
};
const clock = t => ($('#time').value = t, $('#time').style.setProperty('--done', `${(100 * t) / ($('#time').max || 1)}%`));
$('#play').onclick = () => {
	if (!viewer?.loaded) return;
	viewer.paused ? run(viewer) : viewer.pause();
	press('#play', !viewer.paused);
};
$('#time').oninput = e => {
	if (!viewer?.loaded) return;
	viewer.pause();
	press('#play', false);
	const t = +e.target.value;
	viewer.currentTime = t;
	if (Math.abs(viewer.currentTime - t) > 0.01) viewer.currentTime = viewer.duration - t; // on the way back its clock is mirrored
	clock(t);
};
(function tick() {
	if (viewer?.loaded && !viewer.paused && current.seconds) clock(viewer.currentTime);
	requestAnimationFrame(tick);
})();

/* start */
try {
	const answer = await fetch('index.json');
	if (!answer.ok) throw new Error(answer.status);
	models = (await answer.json()).models.sort((a, b) => a.status.localeCompare(b.status));
	for (const m of models) {
		m.words = plain([m.id, m.title, m.description, m.category, ...m.tags].join(' '));
		m.tile = document.querySelector(`.tile[data-id="${m.id}"]`);
		m.tile.onclick = e => {
			if (e.metaKey || e.ctrlKey || e.shiftKey) return;
			e.preventDefault();
			location.hash = m.id;
		};
	}
	$('#q').value = new URLSearchParams(location.search).get('q') || '';
	list();
	const door = models.find(m => m.id === 'old_door') || models[0];
	show();
	const ring = make('div', { className: 'loading' }), arrived = count(ring, door);
	$('#opening').append(ring);
	ready.then(() => bring(door.files['model.glb'], door.bytes).url).then(src => {
		opening = view(door, src, { 'camera-orbit': '-28deg 80deg 112%', 'disable-zoom': '' });
		opening.addEventListener('load', () => {
			arrived();
			if (!still && !current) run(opening);
		});
		$('#opening').prepend(opening);
	}).catch(arrived);
} catch (e) {
	console.error(e);
	$('#note').textContent = '';
	$('#why').textContent = 'The list could not load. Reload the page, or open the repository on GitHub.';
	$('#all').hidden = true;
	$('#none').hidden = false;
}
