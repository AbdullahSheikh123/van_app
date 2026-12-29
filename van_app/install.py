import frappe

SETTINGS = "Van App Settings"
OLD_SETTINGS = "Fateh PWA Settings"  # name of the settings before the app was renamed from fateh_pwa


def after_install():
    copy_old_settings()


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
