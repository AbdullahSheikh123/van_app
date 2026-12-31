// Empties section on the Customer form (Van App Settings > Returnable Items)
frappe.ui.form.on("Customer", {
	setup(frm) {
		frm.set_query("empty_item", "custom_van_empties", () => ({
			filters: { name: ["in", frm.van_empty_items || []] },
		}));
	},

	refresh(frm) {
		const customer = frm.is_new() ? undefined : frm.doc.name;
		frm.toggle_display("custom_van_empties_section", false);
		frappe.call({
			method: "van_app.empties.get_customer_empties",
			type: "GET",
			args: customer ? { customer } : {},
			callback({ message }) {
				// The user may have opened another customer meanwhile
				if (!message || customer !== (frm.is_new() ? undefined : frm.doc.name)) return;
				frm.van_empty_items = message.empty_items;
				frm.toggle_display("custom_van_empties_section", message.empty_items.length > 0);
				frm.get_field("custom_van_empties_balance").$wrapper.html(balance_table(message.balances));
			},
		});
	},
});

function balance_table(balances) {
	if (!balances.length) return "";
	const text = (value) => frappe.utils.escape_html(String(value));
	const rows = balances
		.map(
			(row) => `<tr>
				<td>${text(row.item_name)}</td>
				<td>${row.from_date ? frappe.datetime.str_to_user(row.from_date) : __("All invoices")}</td>
				<td class="text-right">${text(row.allotted)}</td>
				<td class="text-right">${text(row.sold)}</td>
				<td class="text-right">${text(row.received)}</td>
				<td class="text-right"><b>${text(row.balance)}</b></td>
			</tr>`
		)
		.join("");
	return `<label class="control-label">${__("Empties With Customer")}</label>
		<table class="table table-bordered">
			<thead><tr>
				<th>${__("Empty Item")}</th>
				<th>${__("Count From")}</th>
				<th class="text-right">${__("Allotted")}</th>
				<th class="text-right">${__("Full Sold")}</th>
				<th class="text-right">${__("Empties Received")}</th>
				<th class="text-right">${__("Balance")}</th>
			</tr></thead>
			<tbody>${rows}</tbody>
		</table>`;
}
