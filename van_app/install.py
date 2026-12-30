import frappe

from van_app.roles import setup_van_driver_role
from van_app.workspace import add_map_link

SETTINGS = "Van App Settings"
OLD_SETTINGS = "Fateh PWA Settings"  # name of the settings before the app was renamed from fateh_pwa


def after_install():
    copy_old_settings()
    set_setting_defaults()
    setup_van_driver_role()
    add_map_link()


def copy_old_settings():
    """
    Copy the saved settings of the former fateh_pwa app, if this site has them.
    Install van_app before uninstalling fateh_pwa: uninstalling deletes these values.
    """
    meta = frappe.get_meta(SETTINGS)
    rows = frappe.db.sql(
        "SELECT field, value FROM `tabSingles` WHERE doctype = %s", OLD_SETTINGS, as_dict=True
    )
    for row in rows:
        if row.value and meta.has_field(row.field):
            frappe.db.set_single_value(SETTINGS, row.field, row.value)


def set_setting_defaults():
    """
    Store the settings whose default is not 0. Frappe does not apply a field's default to a
    settings document that is already saved, so without this they would read as 0.
    """
    defaults = {
        "allow_rate_edit_quotation": 1,
        "location_interval": 30,
        "location_history_days": 30,
    }
    for field, value in defaults.items():
        if not frappe.db.exists("Singles", {"doctype": SETTINGS, "field": field}):
            frappe.db.set_single_value(SETTINGS, field, value)
