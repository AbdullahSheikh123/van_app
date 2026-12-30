import frappe
from frappe.model.document import Document


class VanDriverLocation(Document):
    pass


def on_doctype_update():
    frappe.db.add_index("Van Driver Location", ["user", "recorded_at"])
