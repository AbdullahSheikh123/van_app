"""
Location of van drivers: positions sent by the app while a driver is logged in, and the place
where each invoice was made. Switched on in Van App Settings > Location Tracking.
"""

import hashlib
import json
import math
from datetime import timedelta

import frappe
from frappe.utils import add_days, cint, get_datetime, getdate, now_datetime

from van_app.roles import ROLE

SETTINGS = "Van App Settings"
LOCATION = "Van Driver Location"
MAX_POINTS = 500  # per request
MAX_AGE = 7 * 24 * 60 * 60  # seconds a phone may keep a position before sending it


def _setting(field):
    """Integer setting, or 0 if this site has not been migrated yet."""
    if not frappe.db.exists("DocType", SETTINGS) or not frappe.get_meta(SETTINGS).has_field(field):
        return 0
    return cint(frappe.db.get_single_value(SETTINGS, field))


def is_tracked():
    """Only users with the Van Driver role are tracked, and only when tracking is switched on."""
    user = frappe.session.user
    if user in ("Administrator", "Guest") or not _setting("enable_location_tracking"):
        return False
    return ROLE in frappe.get_roles(user)


def get_tracking_settings():
    return {
        "track_location": int(is_tracked()),
        "location_interval": min(max(_setting("location_interval") or 30, 10), 600),
    }


def parse_location(data):
    """(latitude, longitude, accuracy) from what a phone sent, or None if it is not usable."""
    try:
        latitude, longitude = float(data["latitude"]), float(data["longitude"])
        accuracy = float(data.get("accuracy") or 0)
    except (AttributeError, KeyError, TypeError, ValueError):
        return None
    if not (abs(latitude) <= 90 and abs(longitude) <= 180) or (latitude == 0 and longitude == 0):
        return None
    if not (math.isfinite(accuracy) and 0 <= accuracy < 1_000_000):
        accuracy = 0
    return round(latitude, 7), round(longitude, 7), round(accuracy)


def set_invoice_location(invoice, location):
    """
    Store where the driver made the invoice. Never raises: an invoice must be saved whether or
    not the phone knows where it is.
    """
    try:
        point = parse_location(location)
        if not point or not invoice.meta.has_field("custom_van_latitude"):
            return
        latitude, longitude, accuracy = point
        invoice.custom_van_latitude = latitude
        invoice.custom_van_longitude = longitude
        invoice.custom_van_location_accuracy = accuracy
        invoice.custom_van_map_link = f"https://www.google.com/maps?q={latitude},{longitude}"
    except Exception:
        frappe.log_error("Invoice Location Error", frappe.get_traceback())


@frappe.whitelist(allow_guest=False, methods=["POST"])
def save_locations():
    """
    Save positions of the logged-in driver.
    Body: {"points": [{"id", "age", "latitude", "longitude", "accuracy"}]}

    age is in seconds, so a phone with a wrong clock or time zone does no harm. id makes a
    position that is sent twice count once.
    """
    if not is_tracked():
        return {"status": "success", "tracking": 0}  # tells the app to stop

    user = frappe.session.user
    now = now_datetime()
    points = json.loads(frappe.request.data or "{}").get("points") or []
    rows = []
    for point in points[:MAX_POINTS]:
        location = parse_location(point)
        try:
            age = float(point.get("age"))
        except (AttributeError, TypeError, ValueError):
            continue
        if not location or not 0 <= age <= MAX_AGE:
            continue
        name = hashlib.sha256(f"{user}|{point.get('id')}".encode()).hexdigest()[:32]
        rows.append((name, user, user, now, now, user, *location, now - timedelta(seconds=age)))

    if rows:
        fields = [
            "name", "owner", "modified_by", "creation", "modified",
            "user", "latitude", "longitude", "accuracy", "recorded_at",
        ]
        frappe.db.bulk_insert(LOCATION, fields, rows, ignore_duplicates=True)
    return {"status": "success", "tracking": 1}


@frappe.whitelist(allow_guest=False, methods=["GET"])
def get_driver_positions():
    """Last known position of every driver, for the Live Van Map page."""
    frappe.has_permission(LOCATION, "read", throw=True)
    rows = frappe.db.sql(
        """
        SELECT l.`user`, l.latitude, l.longitude, l.accuracy, l.recorded_at
        FROM `tabVan Driver Location` l
        INNER JOIN (
            SELECT `user`, MAX(recorded_at) AS recorded_at
            FROM `tabVan Driver Location`
            GROUP BY `user`
        ) latest ON latest.`user` = l.`user` AND latest.recorded_at = l.recorded_at
        """,
        as_dict=True,
    )
    now = now_datetime()
    drivers = {}
    for row in rows:
        row.full_name = frappe.get_cached_value("User", row.user, "full_name") or row.user
        row.minutes_ago = max(int((now - row.recorded_at).total_seconds() // 60), 0)
        drivers[row.user] = row
    return sorted(drivers.values(), key=lambda row: row.full_name.lower())


@frappe.whitelist(allow_guest=False, methods=["GET"])
def get_driver_route(user, date):
    """One driver's positions, stops and invoices on a day, for the Live Van Map page."""
    frappe.has_permission(LOCATION, "read", throw=True)
    start = get_datetime(getdate(date))
    day = ["between", [start, start + timedelta(days=1) - timedelta(seconds=1)]]
    points = frappe.get_all(
        LOCATION,
        filters={"user": user, "recorded_at": day},
        fields=["latitude", "longitude", "accuracy", "recorded_at"],
        order_by="recorded_at asc",
        limit_page_length=0,
    )
    invoices = []
    if frappe.get_meta("Sales Invoice").has_field("custom_van_latitude") and frappe.has_permission(
        "Sales Invoice", "read"
    ):
        invoices = frappe.get_list(
            "Sales Invoice",
            filters={"owner": user, "creation": day, "custom_van_latitude": ["!=", 0]},
            fields=[
                "name", "customer_name", "grand_total", "currency", "creation",
                "custom_van_latitude as latitude", "custom_van_longitude as longitude",
            ],
            order_by="creation asc",
            limit_page_length=0,
        )
    return {"points": points, "stops": find_stops(points), "invoices": invoices}


def _distance(a, b):
    """Metres between two positions."""
    lat1, lat2 = math.radians(a["latitude"]), math.radians(b["latitude"])
    half_lat = (lat2 - lat1) / 2
    half_lng = math.radians(b["longitude"] - a["longitude"]) / 2
    h = math.sin(half_lat) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(half_lng) ** 2
    return 2 * 6371000 * math.asin(min(1, math.sqrt(h)))


def find_stops(points, radius=60, minutes=5):
    """Places where the driver stayed within `radius` metres for at least `minutes`."""
    stops = []
    start = 0
    while start < len(points):
        end = start
        while end + 1 < len(points) and _distance(points[start], points[end + 1]) <= radius:
            end += 1
        stayed = (points[end]["recorded_at"] - points[start]["recorded_at"]).total_seconds() / 60
        if stayed >= minutes:
            stops.append({
                "latitude": points[start]["latitude"],
                "longitude": points[start]["longitude"],
                "from_time": points[start]["recorded_at"],
                "to_time": points[end]["recorded_at"],
                "minutes": int(stayed),
            })
        start = end + 1
    return stops


def delete_old_locations():
    """Daily: keep only as many days of history as Van App Settings asks for."""
    days = _setting("location_history_days") or 30
    frappe.db.delete(LOCATION, {"recorded_at": ["<", add_days(now_datetime(), -days)]})
