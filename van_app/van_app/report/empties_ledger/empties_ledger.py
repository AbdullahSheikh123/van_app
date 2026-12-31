import frappe
from frappe import _
from frappe.utils import getdate

from van_app.empties import get_item_names, get_ledger, get_summary

FILTERS = ("empty_item", "from_date", "to_date", "company")


def execute(filters=None):
    """With a customer: every movement and a running balance. Without: one row per customer and item."""
    filters = frappe._dict(filters or {})
    if filters.from_date and filters.to_date and getdate(filters.from_date) > getdate(filters.to_date):
        frappe.throw(_("From Date must be before To Date"))
    options = {key: filters.get(key) for key in FILTERS if filters.get(key)}
    if filters.customer:
        return _ledger(filters.customer, options)
    return _summary(options)


def _column(fieldname, label, fieldtype="Float", options=None, width=120):
    return {"fieldname": fieldname, "label": label, "fieldtype": fieldtype, "options": options, "width": width}


def _ledger(customer, options):
    data = get_ledger(customer, **options)
    names = get_item_names(row.empty_item for row in data)
    for row in data:
        row.item_name = names.get(row.empty_item)
        row.particulars = {
            None: _("Opening"),
            "Sales Invoice": _("Returned") if row.issued < 0 else _("Issued"),
            "Stock Entry": _("Received"),
        }[row.voucher_type]
    columns = [
        _column("date", _("Date"), "Date", width=110),
        _column("empty_item", _("Empty Item"), "Link", "Item", 150),
        _column("item_name", _("Item Name"), "Data", width=160),
        _column("particulars", _("Particulars"), "Data", width=110),
        _column("voucher_type", _("Document Type"), "Data", width=130),
        _column("voucher_no", _("Document"), "Dynamic Link", "voucher_type", 190),
        _column("issued", _("Issued")),
        _column("received", _("Received")),
        _column("balance", _("Balance")),
    ]
    return columns, data


def _summary(options):
    summary = {
        key: values for key, values in get_summary(**options).items()
        if values.opening or values.issued or values.received
    }
    names = get_item_names(item for _customer, item in summary)
    customer_names = dict(frappe.get_all("Customer", fields=["name", "customer_name"], as_list=True))
    data = [
        {
            "customer": customer,
            "customer_name": customer_names.get(customer),
            "empty_item": empty_item,
            "item_name": names.get(empty_item),
            "opening": values.opening,
            "issued": values.issued,
            "received": values.received,
            "balance": values.balance,
        }
        for (customer, empty_item), values in summary.items()
    ]
    data.sort(key=lambda row: (-row["balance"], row["customer"]))
    columns = [
        _column("customer", _("Customer"), "Link", "Customer", 180),
        _column("customer_name", _("Customer Name"), "Data", width=180),
        _column("empty_item", _("Empty Item"), "Link", "Item", 150),
        _column("item_name", _("Item Name"), "Data", width=160),
        _column("opening", _("Opening")),
        _column("issued", _("Issued")),
        _column("received", _("Received")),
        _column("balance", _("Balance")),
    ]
    return columns, data
