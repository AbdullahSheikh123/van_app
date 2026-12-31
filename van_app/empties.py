"""
Empties (for example bottles) that customers hold.

Balance = allotted + full items sold - empties received. It is always calculated from submitted
documents and never stored, so cancelling an invoice corrects it. The Customer form, the Empties
Ledger report and the app all use get_summary and get_ledger, so that they agree.
"""

import frappe
from frappe import _
from frappe.utils import add_days, cint, flt, getdate

from van_app.pwa import _denied, _get_returnable_items

# Only what happened from the Count From date of the customer's allotted row counts
_COUNTED = """
    LEFT JOIN `tabVan App Customer Empties` ce
        ON ce.parent = {customer} AND ce.parenttype = 'Customer' AND ce.empty_item = {empty_item}
    WHERE doc.docstatus = 1 AND doc.posting_date >= COALESCE(ce.from_date, '1900-01-01')
"""

# Returned full items have a negative quantity, so they lower what was issued
_ISSUED = """
    SELECT doc.customer AS customer, ri.empty_item AS empty_item, SUM(child.stock_qty) AS qty {columns}
    FROM `tabSales Invoice Item` child
    INNER JOIN `tabSales Invoice` doc ON doc.name = child.parent
    INNER JOIN `tabVan App Returnable Item` ri
        ON ri.full_item = child.item_code AND ri.parent = 'Van App Settings'
""" + _COUNTED.format(customer="doc.customer", empty_item="ri.empty_item")

_RECEIVED = """
    SELECT doc.custom_van_customer AS customer, child.item_code AS empty_item,
        SUM(child.transfer_qty) AS qty {columns}
    FROM `tabStock Entry Detail` child
    INNER JOIN `tabStock Entry` doc ON doc.name = child.parent
""" + _COUNTED.format(customer="doc.custom_van_customer", empty_item="child.item_code") + """
    AND doc.purpose = 'Material Receipt' AND doc.custom_van_customer != ''
    AND child.item_code IN (
        SELECT empty_item FROM `tabVan App Returnable Item` WHERE parent = 'Van App Settings'
    )
"""


def _movements(query, customer_field, item_field, filters, by_document=False):
    """Quantity per customer and empty item, or per document as well."""
    conditions = {
        "customer": f"{customer_field} = %(customer)s",
        "empty_item": f"{item_field} = %(empty_item)s",
        "company": "doc.company = %(company)s",
        "from_date": "doc.posting_date >= %(from_date)s",
        "to_date": "doc.posting_date <= %(to_date)s",
    }
    sql = query.format(
        columns=", doc.name AS voucher_no, doc.posting_date AS date, doc.posting_time AS time"
        if by_document else ""
    )
    sql += "".join(f" AND {condition}" for key, condition in conditions.items() if filters.get(key))
    sql += f" GROUP BY {customer_field}, {item_field}"
    if by_document:
        sql += ", doc.name, doc.posting_date, doc.posting_time"
    return frappe.db.sql(sql, filters, as_dict=True)


def _issued(filters, by_document=False):
    return _movements(_ISSUED, "doc.customer", "ri.empty_item", filters, by_document)


def _received(filters, by_document=False):
    return _movements(_RECEIVED, "doc.custom_van_customer", "child.item_code", filters, by_document)


def get_summary(**filters):
    """
    {(customer, empty item): opening, issued, received, balance, from_date}
    filters: customer, empty_item, company, from_date, to_date; all optional. Opening is the
    allotted quantity plus what happened before from_date.
    """
    empty_items = set(_get_returnable_items().values())
    summary = {}
    if not empty_items:
        return summary

    def entry(row):
        return summary.setdefault((row.customer, row.empty_item), frappe._dict(
            opening=0.0, issued=0.0, received=0.0, balance=0.0, from_date=None
        ))

    allotted_filters = {"parenttype": "Customer", "empty_item": ["in", list(empty_items)]}
    if filters.get("customer"):
        allotted_filters["parent"] = filters["customer"]
    for row in frappe.get_all(
        "Van App Customer Empties",
        filters=allotted_filters,
        fields=["parent as customer", "empty_item", "qty", "from_date"],
    ):
        if filters.get("empty_item") and row.empty_item != filters["empty_item"]:
            continue
        if filters.get("to_date") and getdate(row.from_date) > getdate(filters["to_date"]):
            continue  # not counted yet on that date
        values = entry(row)
        values.opening = flt(row.qty)
        values.from_date = row.from_date

    if filters.get("from_date"):
        before = {**filters, "from_date": None, "to_date": add_days(filters["from_date"], -1)}
        for row in _issued(before):
            entry(row).opening += flt(row.qty)
        for row in _received(before):
            entry(row).opening -= flt(row.qty)
    for row in _issued(filters):
        entry(row).issued = flt(row.qty)
    for row in _received(filters):
        entry(row).received = flt(row.qty)

    for values in summary.values():
        values.balance = values.opening + values.issued - values.received
    return summary


def get_ledger(customer, **filters):
    """Every movement of one customer, oldest first per empty item, with a running balance."""
    filters["customer"] = customer
    movements = {}
    for row in _issued(filters, by_document=True):
        row.update(voucher_type="Sales Invoice", issued=flt(row.qty), received=0.0)
        movements.setdefault(row.empty_item, []).append(row)
    for row in _received(filters, by_document=True):
        row.update(voucher_type="Stock Entry", issued=0.0, received=flt(row.qty))
        movements.setdefault(row.empty_item, []).append(row)

    ledger = []
    for (_customer, empty_item), values in sorted(get_summary(**filters).items()):
        balance = values.opening
        dates = [getdate(date) for date in (values.from_date, filters.get("from_date")) if date]
        if balance or values.from_date:
            ledger.append(frappe._dict(
                customer=customer, empty_item=empty_item, date=max(dates) if dates else None,
                voucher_type=None, voucher_no=None, issued=0.0, received=0.0, balance=balance,
            ))
        rows = movements.get(empty_item, [])
        # An invoice comes before the empties received with it
        rows.sort(key=lambda row: (getdate(row.date), row.voucher_type != "Sales Invoice", str(row.time)))
        for row in rows:
            balance += row.issued - row.received
            ledger.append(frappe._dict(
                customer=customer, empty_item=empty_item, date=row.date,
                voucher_type=row.voucher_type, voucher_no=row.voucher_no,
                issued=row.issued, received=row.received, balance=balance,
            ))
    return ledger


def get_item_names(item_codes):
    item_codes = list(set(item_codes))
    if not item_codes:
        return {}
    return dict(frappe.get_all(
        "Item", filters={"name": ["in", item_codes]}, fields=["name", "item_name"], as_list=True
    ))


def show_in_app():
    """True if Van App Settings lets app users see the empties balance of customers."""
    if not frappe.get_meta("Van App Settings").has_field("show_empties_balance"):
        return False
    if not cint(frappe.db.get_single_value("Van App Settings", "show_empties_balance")):
        return False
    return bool(_get_returnable_items())


def get_customer_totals():
    """Empties per customer over all empty items, for the customer list of the app."""
    totals = {}
    for (customer, _item), values in get_summary().items():
        totals[customer] = totals.get(customer, 0) + values.balance
    return totals


def validate_customer(doc, method=None):
    """Customer validate: one allotted row per empty item, otherwise the count is ambiguous."""
    seen = set()
    for row in doc.get("custom_van_empties") or []:
        if row.empty_item in seen:
            frappe.throw(_("Empties: {0} is entered more than once").format(row.empty_item))
        seen.add(row.empty_item)


def _get_balances(customer):
    empty_items = list(dict.fromkeys(_get_returnable_items().values()))
    names = get_item_names(empty_items)
    summary = get_summary(customer=customer)
    balances = []
    for empty_item in empty_items:
        values = summary.get((customer, empty_item)) or frappe._dict()
        balances.append({
            "empty_item": empty_item,
            "item_name": names.get(empty_item) or empty_item,
            "from_date": values.from_date,
            "allotted": flt(values.opening),
            "sold": flt(values.issued),
            "received": flt(values.received),
            "balance": flt(values.balance),
        })
    return balances


@frappe.whitelist(allow_guest=False, methods=["GET"])
def get_customer_empties(customer=None):
    """Customer form: empty items in use and the customer's balances. Without a customer: only the items."""
    result = {"empty_items": list(set(_get_returnable_items().values())), "balances": []}
    if customer and result["empty_items"]:
        frappe.has_permission("Customer", "read", doc=customer, throw=True)
        result["balances"] = _get_balances(customer)
    return result


@frappe.whitelist(allow_guest=False, methods=["GET"])
def get_customer_empties_ledger(customer=None):
    """App: balances and ledger (newest first) of one customer, if switched on in Van App Settings."""
    try:
        if not customer:
            return {"status": "error", "message": _("Customer is required")}
        denied = _denied("Customer", "read", customer)
        if denied:
            return denied
        if not show_in_app():
            return {"status": "error", "message": _("Empties balance is switched off in Van App Settings")}

        balances = _get_balances(customer)
        names = {row["empty_item"]: row["item_name"] for row in balances}
        ledger = get_ledger(customer)
        for row in ledger:
            row.item_name = names.get(row.empty_item) or row.empty_item
        return {"status": "success", "data": {"balances": balances, "ledger": ledger[::-1]}}
    except Exception as e:
        frappe.log_error("Customer Empties Error", frappe.get_traceback())
        return {"status": "error", "message": str(e)}
