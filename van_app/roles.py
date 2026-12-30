import frappe
from frappe.permissions import setup_custom_perms

ROLE = "Van Driver"

# Everything the app needs from ERPNext, per doctype: (permission level, rights).
# Many endpoints save with ignore_permissions, but ERPNext still checks some rights itself:
# Item and Customer read on every sale, Account read on every payment.
RIGHTS = {
    "Customer": [(0, "read write create")],
    "Contact": [(0, "read write create")],
    "Address": [(0, "read write create delete")],
    "Lead": [(0, "read write create")],
    "Item": [(0, "read")],
    "Account": [(0, "read")],
    # Level 1 is "Ignore Pricing Rule": without it, converting or amending would reset it
    "Quotation": [(0, "read write create submit cancel amend print"), (1, "read write")],
    "Sales Order": [(0, "read write create submit print"), (1, "read write")],
    "Sales Invoice": [(0, "read write create submit print")],
    "Payment Entry": [(0, "read write create submit print")],
    # Made by ERPNext when an item with a batch or serial number is sold or returned
    "Serial and Batch Bundle": [(0, "read write create submit")],
}


def setup_van_driver_role():
    """
    Create the Van Driver role. Rows that already exist are left alone, so changes made in
    Role Permissions Manager are kept.
    """
    from frappe.core.doctype.doctype.doctype import validate_permissions_for_doctype

    if not frappe.db.exists("Role", ROLE):
        # No desk access: a user with only this role can use the app but not ERPNext Desk
        frappe.get_doc({"doctype": "Role", "role_name": ROLE, "desk_access": 0}).insert(
            ignore_permissions=True
        )

    for doctype, levels in RIGHTS.items():
        if not frappe.db.exists("DocType", doctype):
            continue

        # Custom permissions replace the standard ones, so this first copies those of all other roles
        setup_custom_perms(doctype)

        for permlevel, rights in levels:
            key = {"parent": doctype, "role": ROLE, "permlevel": permlevel}
            if frappe.db.exists("Custom DocPerm", key):
                continue
            row = frappe.new_doc("Custom DocPerm")
            row.update({**key, "parenttype": "DocType", "parentfield": "permissions"})
            for right in ("read", "print", "email", "report", "export", "share"):
                row.set(right, 0)  # some of these are on by default
            for right in rights.split():
                row.set(right, 1)
            row.insert(ignore_permissions=True)

        validate_permissions_for_doctype(doctype)
