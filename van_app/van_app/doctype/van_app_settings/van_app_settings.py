import frappe
from frappe import _
from frappe.model.document import Document


class VanAppSettings(Document):
    def validate(self):
        if self.enable_returnable_items:
            self.validate_returnable_items()

    def validate_returnable_items(self):
        full_items = [row.full_item for row in self.returnable_items]
        for row in self.returnable_items:
            if full_items.count(row.full_item) > 1:
                frappe.throw(_("Row {0}: Full Item {1} is listed more than once").format(row.idx, row.full_item))
            if row.empty_item in full_items:
                frappe.throw(_("Row {0}: {1} cannot be both a Full Item and an Empty Item").format(row.idx, row.empty_item))
            for item_code in (row.full_item, row.empty_item):
                if not frappe.db.get_value("Item", item_code, "is_stock_item"):
                    frappe.throw(_("Row {0}: Item {1} must have Maintain Stock enabled").format(row.idx, item_code))
            item = frappe.db.get_value("Item", row.empty_item, ["has_batch_no", "has_serial_no"], as_dict=True)
            if item.has_batch_no or item.has_serial_no:
                frappe.throw(_("Row {0}: Empty Item {1} must not use batch or serial numbers").format(row.idx, row.empty_item))
