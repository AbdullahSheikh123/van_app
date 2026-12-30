frappe.pages["live-van-map"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("Live Van Map"),
		single_column: true,
	});
	wrapper.van_map = new LiveVanMap(page);
};

frappe.pages["live-van-map"].on_page_show = function (wrapper) {
	wrapper.van_map && wrapper.van_map.on_show();
};

const REFRESH_SECONDS = 30;
const LIVE_MINUTES = 5; // a driver heard from this recently is shown as live
const SAME_PLACE_METRES = 30; // invoices made this close together share one marker

// Map pictures: OpenFreeMap (free, no key), drawn by MapLibre inside Leaflet
const MAP_STYLE = "https://tiles.openfreemap.org/styles/";
const MAP_FILES = ["maplibre-gl.css", "maplibre-gl.js", "leaflet-maplibre-gl.js"];
const MAP_VERSION = "5.24.2"; // change it with the files, so that browsers load the new ones

function load_file(name) {
	return new Promise((resolve, reject) => {
		const url = `/assets/van_app/map/${name}?v=${MAP_VERSION}`;
		const el = name.endsWith(".css")
			? Object.assign(document.createElement("link"), { rel: "stylesheet", href: url })
			: Object.assign(document.createElement("script"), { src: url });
		el.onload = resolve;
		el.onerror = () => reject(new Error(`Could not load ${url}`));
		document.head.appendChild(el);
	});
}

class LiveVanMap {
	constructor(page) {
		this.page = page;
		this.esc = (value) => frappe.utils.escape_html(String(value == null ? "" : value));
		this.make_filters();
		this.$map = $('<div class="lvm-map"></div>');
		this.$info = $('<div class="lvm-side"></div>');
		$('<div class="lvm"></div>').append(this.$map, this.$info).appendTo(page.main);
		this.ready = this.make_map();
		this.ready.then(() => this.refresh());
		setInterval(() => {
			const shown = this.$map.is(":visible") && !document.hidden;
			if (shown && !this.driver.get_value()) this.refresh();
		}, REFRESH_SECONDS * 1000);
	}

	make_filters() {
		this.driver = this.page.add_field({
			fieldname: "driver",
			label: __("All Drivers (live)"),
			fieldtype: "Select",
			options: [{ value: "", label: "" }],
			change: () => this.refresh(true),
		});
		this.date = this.page.add_field({
			fieldname: "date",
			label: __("Date"),
			fieldtype: "Date",
			default: frappe.datetime.get_today(),
			change: () => this.driver.get_value() && this.refresh(true),
		});
		this.page.set_primary_action(__("Refresh"), () => this.refresh());
	}

	async make_map() {
		// Frappe 15 always loads Leaflet, Frappe 16 only when asked
		if (!window.L) await frappe.require(["leaflet.bundle.js", "leaflet.bundle.css"]);
		this.map = L.map(this.$map[0], { zoomControl: false, maxZoom: 19 });
		this.map.setView(frappe.utils.map_defaults.center, 5);
		L.control.zoom({ position: "bottomright" }).addTo(this.map);
		this.layer = L.featureGroup().addTo(this.map);
		this.add_background(); // not awaited: drivers show even while the map pictures load
	}

	async add_background() {
		try {
			if (!document.createElement("canvas").getContext("webgl2")) throw new Error("No WebGL");
			const dark = document.documentElement.getAttribute("data-theme") === "dark";
			const response = await fetch(MAP_STYLE + (dark ? "dark" : "liberty"));
			if (!response.ok) throw new Error(`Map style: HTTP ${response.status}`);
			const style = await response.json();
			// One name per place, in English where the map has it
			const name = ["coalesce", ["get", "name:latin"], ["get", "name_en"], ["get", "name"]];
			for (const { layout } of style.layers) {
				if (JSON.stringify((layout && layout["text-field"]) || "").includes("name")) {
					layout["text-field"] = name;
				}
			}
			if (!L.maplibreGL) for (const file of MAP_FILES) await load_file(file);
			L.maplibreGL({ style }).addTo(this.map);
		} catch (error) {
			console.warn("Live Van Map: using the plain map.", error);
			const defaults = frappe.utils.map_defaults;
			const tile = defaults.tiles.default_tile || { url: defaults.tiles, options: defaults.options };
			L.tileLayer(tile.url, tile.options).addTo(this.map);
		}
	}

	on_show() {
		this.ready.then(() => {
			this.map.invalidateSize();
			this.refresh();
		});
	}

	async refresh(fit) {
		if (!this.map) return;
		const user = this.driver.get_value();
		const date = this.date.get_value() || frappe.datetime.get_today();
		const request = (this.request = {}); // ignore answers that arrive after a newer request
		const method = user ? "get_driver_route" : "get_driver_positions";
		const { message } = await frappe.call({
			method: `van_app.tracking.${method}`,
			type: "GET",
			args: user ? { user, date } : {},
		});
		if (request !== this.request) return;
		this.layer.clearLayers();
		if (user) this.show_route(message);
		else this.show_drivers(message || []);

		const view = `${user || ""}|${user ? date : ""}`;
		if ((fit || view !== this.fitted) && this.layer.getLayers().length) {
			this.map.fitBounds(this.layer.getBounds(), { padding: [60, 60], maxZoom: 16 });
			this.fitted = view;
		}
	}

	marker(row, type, content, popup) {
		const place = L.latLng(row.latitude, row.longitude);
		// Keep a pin visible when another one is already at this place
		const beside = this.layer
			.getLayers()
			.some((other) => other.getLatLng && other.getLatLng().distanceTo(place) <= SAME_PLACE_METRES);
		const icon = L.divIcon({
			className: `lvm-icon ${beside ? "lvm-beside" : ""}`,
			html: `<div class="lvm-pin lvm-${type}">${content}</div>`,
			iconSize: [0, 0], // the pin centres itself on the position
		});
		return L.marker(place, { icon, riseOnHover: true })
			.bindPopup(popup, { offset: [0, -12] })
			.addTo(this.layer);
	}

	/** A row of the side list. Clicking it shows its marker on the map. */
	item(type, content, title, detail, marker) {
		return $(`<div class="lvm-item">
			<div class="lvm-pin lvm-${type}">${content}</div>
			<div class="lvm-text"><div class="lvm-title">${title}</div><div class="lvm-detail">${detail}</div></div>
		</div>`).on("click", () => {
			this.map.setView(marker.getLatLng(), Math.max(this.map.getZoom(), 16));
			marker.openPopup();
		});
	}

	show_side(title, detail, items, empty) {
		const $list = $('<div class="lvm-list"></div>').append(
			items.length ? items : `<p class="text-muted p-3">${empty}</p>`
		);
		this.$info
			.empty()
			.append(`<div class="lvm-head"><div class="lvm-title">${title}</div><div class="lvm-detail">${detail}</div></div>`, $list);
	}

	/** Time of day, without the date and the seconds */
	time(value) {
		const time = frappe.datetime.str_to_user(value).split(" ").slice(1).join(" ");
		return this.esc(time.replace(/^(\d+:\d+):\d+/, "$1"));
	}

	ago(row) {
		if (row.minutes_ago < 1) return __("Just now");
		if (row.minutes_ago < 60) return __("{0} minutes ago", [row.minutes_ago]);
		return this.esc(frappe.datetime.str_to_user(row.recorded_at));
	}

	async open_driver(user) {
		await this.driver.set_value(user);
		this.refresh(true);
	}

	show_drivers(drivers) {
		const options = drivers.map((row) => ({ value: row.user, label: row.full_name }));
		this.driver.df.options = [{ value: "", label: "" }, ...options];
		this.driver.set_options();
		const items = drivers.map((row) => {
			const live = row.minutes_ago < LIVE_MINUTES;
			const type = live ? "driver lvm-live" : "driver";
			const name = this.esc(row.full_name);
			const initials = this.esc(
				row.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase()
			);
			const marker = this.marker(
				row,
				type,
				`${initials}<span class="lvm-name">${name}</span>`,
				`<b>${name}</b><br>${this.ago(row)}<br>± ${cint(row.accuracy)} m`
			);
			const status = live ? __("Live") : __("Last known");
			const $item = this.item(type, initials, name, `${status} · ${this.ago(row)}`, marker);
			return $(`<button class="btn btn-xs btn-default">${__("Route")}</button>`)
				.on("click", (event) => {
					event.stopPropagation();
					this.open_driver(row.user);
				})
				.appendTo($item)
				.parent();
		});
		const live = drivers.filter((row) => row.minutes_ago < LIVE_MINUTES).length;
		this.show_side(
			__("Drivers"),
			__("{0} live of {1}", [live, drivers.length]),
			items,
			__("No driver has sent a position yet.")
		);
	}

	show_route({ points, stops, invoices }) {
		const events = []; // [time, side list row]
		// Invoices first: pins drawn later make room for them
		this.group_by_place(invoices).forEach((group) => {
			const popup = group.map(
				({ row }) => `<b><a href="${frappe.utils.get_form_link("Sales Invoice", row.name)}">${this.esc(row.name)}</a></b><br>
				${this.esc(row.customer_name)}<br>${format_currency(row.grand_total, row.currency)} · ${this.time(row.creation)}`
			);
			const label = group.length > 1 ? `×${group.length}` : group[0].number;
			const marker = this.marker(group[0].row, "invoice", label, `<div class="lvm-popup">${popup.join("<hr>")}</div>`);
			group.forEach(({ row, number }) => {
				const detail = `${format_currency(row.grand_total, row.currency)} · ${this.time(row.creation)}`;
				events.push([row.creation, this.item("invoice", number, this.esc(row.customer_name), detail, marker)]);
			});
		});
		if (points.length) {
			const line = points.map((p) => [p.latitude, p.longitude]);
			L.polyline(line, { color: "#fff", weight: 9, opacity: 0.9 }).addTo(this.layer);
			L.polyline(line, { color: "#2563eb", weight: 5 }).addTo(this.layer);
			const last = points[points.length - 1];
			for (const [row, type, title] of [
				[points[0], "start", __("First position")],
				[last, "end", __("Last position")],
			]) {
				const time = this.time(row.recorded_at);
				const marker = this.marker(row, type, "", `<b>${title}</b><br>${time}`);
				events.push([row.recorded_at, this.item(type, "", title, time, marker)]);
			}
		}
		stops.forEach((stop) => {
			const title = __("Stopped {0} minutes", [stop.minutes]);
			const time = `${this.time(stop.from_time)} – ${this.time(stop.to_time)}`;
			const marker = this.marker(stop, "stop", "P", `<b>${title}</b><br>${time}`);
			events.push([stop.from_time, this.item("stop", "P", title, time, marker)]);
		});
		// Stable sort: at equal times the first position stays on top
		events.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

		const user = this.driver.get_value();
		const option = this.driver.df.options.find((row) => row.value === user);
		this.show_side(
			this.esc(option ? option.label : user),
			[__("Stops: {0}", [stops.length]), __("Invoices: {0}", [invoices.length])].join(" · "),
			events.map((event) => event[1]),
			__("No positions on this day.")
		);
		$(`<button class="btn btn-xs btn-default">${__("All Drivers")}</button>`)
			.on("click", () => this.open_driver(""))
			.appendTo(this.$info.find(".lvm-head"));
	}

	/** Invoices numbered in order of time; those made at one place share a marker. */
	group_by_place(invoices) {
		const groups = [];
		invoices.forEach((row, index) => {
			const place = L.latLng(row.latitude, row.longitude);
			let group = groups.find((g) => g.place.distanceTo(place) <= SAME_PLACE_METRES);
			if (!group) groups.push((group = Object.assign([], { place })));
			group.push({ row, number: index + 1 });
		});
		return groups;
	}
}
