import frappe

WORKSPACE = "Selling"
CARDS = ("Selling", "Sales Team Reports")  # the first one found; newer ERPNext has no "Selling" card
PAGE = "live-van-map"
LABEL = "Live Van Map"


def add_map_link():
    """
    Add Live Van Map to a card of ERPNext's Selling page. Runs after every migrate, because an
    ERPNext update can replace that page.

    Only the link row is inserted. Saving the Workspace itself would write into ERPNext's own
    files on a bench in developer mode.
    """
    if not frappe.db.exists("Page", PAGE):
        return

    links = frappe.get_all(
        "Workspace Link",
        filters={"parent": WORKSPACE, "parenttype": "Workspace"},
        fields=["name", "idx", "type", "label", "link_to", "link_count"],
        order_by="idx asc",
    )
    if any(link.link_to == PAGE for link in links):
        return

    cards = {link.label: link for link in links if link.type == "Card Break"}
    card = next((cards[label] for label in CARDS if label in cards), None)
    if not card:
        return

    # Last row of the card: just before the next card
    following = [link for link in links if link.type == "Card Break" and link.idx > card.idx]
    idx = following[0].idx if following else links[-1].idx + 1
    for link in links:
        if link.idx >= idx:
            frappe.db.set_value("Workspace Link", link.name, "idx", link.idx + 1, update_modified=False)
    if card.link_count:
        frappe.db.set_value(
            "Workspace Link", card.name, "link_count", card.link_count + 1, update_modified=False
        )

    frappe.get_doc({
        "doctype": "Workspace Link",
        "parent": WORKSPACE,
        "parenttype": "Workspace",
        "parentfield": "links",
        "idx": idx,
        "type": "Link",
        "label": LABEL,
        "link_type": "Page",
        "link_to": PAGE,
    }).db_insert()
    frappe.clear_document_cache("Workspace", WORKSPACE)
