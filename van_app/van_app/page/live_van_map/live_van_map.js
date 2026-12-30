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

class LiveVanMap {
	constructor(page) {
		this.page = page;
		this.esc = (value) => frappe.utils.escape_html(String(value == null ? "" : value));
		this.make_filters();
		this.$map = $('<div style="height: 60vh; z-index: 0" class="border rounded"></div>');
		this.$info = $('<div class="mt-3 mb-5"></div>');
		$(page.main).append(this.$map, this.$info);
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
		const defaults = frappe.utils.map_defaults;
		const tile = defaults.tiles.default_tile || { url: defaults.tiles, options: defaults.options };
		this.map = L.map(this.$map[0]).setView(defaults.center, 5);
		L.tileLayer(tile.url, tile.options).addTo(this.map);
		this.layer = L.featureGroup().addTo(this.map);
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
			this.map.fitBounds(this.layer.getBounds(), { padding: [40, 40], maxZoom: 16 });
			this.fitted = view;
		}
	}

	dot(row, color, html, radius = 9) {
		return L.circleMarker([row.latitude, row.longitude], {
			radius,
			color: "#fff",
			weight: 2,
			fillColor: color,
			fillOpacity: 1,
		})
			.bindPopup(html)
			.addTo(this.layer);
	}

	time(value) {
		return this.esc(frappe.datetime.str_to_user(value));
	}

	ago(row) {
		if (row.minutes_ago < 1) return __("Just now");
		if (row.minutes_ago < 60) return __("{0} minutes ago", [row.minutes_ago]);
		return this.time(row.recorded_at);
	}

	show_drivers(drivers) {
		const options = drivers.map((row) => ({ value: row.user, label: row.full_name }));
		this.driver.df.options = [{ value: "", label: "" }, ...options];
		this.driver.set_options();
		if (!drivers.length) {
			this.$info.html(`<p class="text-muted">${__("No driver has sent a position yet.")}</p>`);
			return;
		}
		const $rows = drivers.map((row) => {
			const live = row.minutes_ago < LIVE_MINUTES;
			const name = this.esc(row.full_name);
			const marker = this.dot(
				row,
				live ? "#16a34a" : "#6b7280",
				`<b>${name}</b><br>${this.ago(row)}<br>± ${cint(row.accuracy)} m`
			).bindTooltip(name, { permanent: true, direction: "top", offset: [0, -8] });
			return $(`<tr style="cursor: pointer">
				<td>${name}</td>
				<td><span class="indicator-pill ${live ? "green" : "gray"}">${live ? __("Live") : __("Last known")}</span></td>
				<td>${this.ago(row)}</td>
			</tr>`).on("click", () => {
				this.map.setView(marker.getLatLng(), 16);
				marker.openPopup();
			});
		});
		const $table = $(`<table class="table table-bordered"><thead><tr>
			<th>${__("Driver")}</th><th>${__("Status")}</th><th>${__("Last seen")}</th>
		</tr></thead><tbody></tbody></table>`);
		$table.find("tbody").append($rows);
		this.$info.empty().append($table);
	}

	show_route({ points, stops, invoices }) {
		if (points.length) {
			const line = points.map((p) => [p.latitude, p.longitude]);
			L.polyline(line, { color: "#2563eb", weight: 4, opacity: 0.7 }).addTo(this.layer);
			const last = points[points.length - 1];
			this.dot(points[0], "#16a34a", `<b>${__("First position")}</b><br>${this.time(points[0].recorded_at)}`);
			this.dot(last, "#dc2626", `<b>${__("Last position")}</b><br>${this.time(last.recorded_at)}`);
		}
		stops.forEach((stop) =>
			this.dot(
				stop,
				"#f59e0b",
				`<b>${__("Stopped {0} minutes", [stop.minutes])}</b><br>${this.time(stop.from_time)} – ${this.time(stop.to_time)}`
			)
		);
		invoices.forEach((row) =>
			this.dot(
				row,
				"#7c3aed",
				`<b><a href="${frappe.utils.get_form_link("Sales Invoice", row.name)}">${this.esc(row.name)}</a></b><br>
				${this.esc(row.customer_name)}<br>${format_currency(row.grand_total, row.currency)}<br>${this.time(row.creation)}`,
				7
			)
		);
		const legend = [
			["#16a34a", __("First position")],
			["#dc2626", __("Last position")],
			["#f59e0b", __("Stops: {0}", [stops.length])],
			["#7c3aed", __("Invoices: {0}", [invoices.length])],
		]
			.map(([color, text]) => `<span class="mr-4"><span style="color: ${color}">&#9679;</span> ${text}</span>`)
			.join("");
		const empty = points.length || invoices.length ? "" : `<p class="text-muted">${__("No positions on this day.")}</p>`;
		this.$info.html(empty + legend);
	}
}
