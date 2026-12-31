app_name = "van_app"
app_title = "VAN_APP"
app_publisher = "enfono"
app_description = "PWA for Sales"
app_email = "ramees@enfono.com"
app_license = "mit"

fixtures = [
    {
        "doctype": "Custom Field",
        "filters": [
            ["name", "in", [
                "Sales Invoice-custom_mode_of_payment",
                "Customer-custom_van_empties_section",
                "Customer-custom_van_empties",
                "Customer-custom_van_empties_balance",
                "Stock Entry-custom_van_customer",
                "Stock Entry-custom_van_sales_invoice",
                "Sales Invoice-custom_van_location_section",
                "Sales Invoice-custom_van_latitude",
                "Sales Invoice-custom_van_longitude",
                "Sales Invoice-custom_van_location_column",
                "Sales Invoice-custom_van_location_accuracy",
                "Sales Invoice-custom_van_map_link",
            ]]
        ]
    }
]

# Serve the PWA SPA at /pwa; all sub-paths are handled by React Router client-side
website_route_rules = [
    {"from_route": "/pwa/<path:subpath>", "to_route": "pwa"},
]

# Add Service-Worker-Allowed header so the SW can cover scope /pwa
after_request = ["van_app.utils.after_request"]

# Empties collected with an invoice follow that invoice (Van App Settings > Returnable Items)
doc_events = {
    "Customer": {
        "validate": "van_app.empties.validate_customer",
    },
    "Sales Invoice": {
        "on_submit": "van_app.pwa.submit_empties",
        "on_cancel": "van_app.pwa.cancel_empties",
        "on_trash": "van_app.pwa.delete_draft_empties",
        "on_discard": "van_app.pwa.delete_draft_empties",
    }
}

doctype_js = {"Customer": "public/js/customer.js"}

scheduler_events = {
    "daily": ["van_app.tracking.delete_old_locations"],
}

# Location history must not stop a user from being deleted
ignore_links_on_delete = ["Van Driver Location"]

# Apps
# ------------------

# required_apps = []

# Frappe 15: tile on the apps page. Frappe 16: desktop_icon/van.json is the icon on the desktop,
# and early versions of 16 fail to open the desktop if this hook is missing for that icon.
add_to_apps_screen = [
    {
        "name": "van_app",
        "logo": "/assets/van_app/images/van-icon.svg",
        "title": "VAN",
        "route": "/desk/van-app-settings",
        "has_permission": "van_app.utils.can_open_settings",
    }
]

# Includes in <head>
# ------------------

# include js, css files in header of desk.html
# app_include_css = "/assets/van_app/css/van_app.css"
# app_include_js = "/assets/van_app/js/van_app.js"

# include js, css files in header of web template
# web_include_css = "/assets/van_app/css/van_app.css"
# web_include_js = "/assets/van_app/js/van_app.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "van_app/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
# doctype_js = {"doctype" : "public/js/doctype.js"}
# doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Svg Icons
# ------------------
# include app icons in desk
# app_include_icons = "van_app/public/icons.svg"

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
# 	"Role": "home_page"
# }

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# Jinja
# ----------

# add methods and filters to jinja environment
# jinja = {
# 	"methods": "van_app.utils.jinja_methods",
# 	"filters": "van_app.utils.jinja_filters"
# }

# Installation
# ------------

# before_install = "van_app.install.before_install"
after_install = "van_app.install.after_install"
after_migrate = "van_app.workspace.add_map_link"

# Uninstallation
# ------------

# before_uninstall = "van_app.uninstall.before_uninstall"
# after_uninstall = "van_app.uninstall.after_uninstall"

# Integration Setup
# ------------------
# To set up dependencies/integrations with other apps
# Name of the app being installed is passed as an argument

# before_app_install = "van_app.utils.before_app_install"
# after_app_install = "van_app.utils.after_app_install"

# Integration Cleanup
# -------------------
# To clean up dependencies/integrations with other apps
# Name of the app being uninstalled is passed as an argument

# before_app_uninstall = "van_app.utils.before_app_uninstall"
# after_app_uninstall = "van_app.utils.after_app_uninstall"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "van_app.notifications.get_notification_config"

# Permissions
# -----------
# Permissions evaluated in scripted ways

# permission_query_conditions = {
# 	"Event": "frappe.desk.doctype.event.event.get_permission_query_conditions",
# }
#
# has_permission = {
# 	"Event": "frappe.desk.doctype.event.event.has_permission",
# }

# DocType Class
# ---------------
# Override standard doctype classes

# override_doctype_class = {
# 	"ToDo": "custom_app.overrides.CustomToDo"
# }

# Document Events
# ---------------
# Hook on document methods and events

# doc_events = {
# 	"*": {
# 		"on_update": "method",
# 		"on_cancel": "method",
# 		"on_trash": "method"
# 	}
# }

# Scheduled Tasks
# ---------------

# scheduler_events = {
# 	"all": [
# 		"van_app.tasks.all"
# 	],
# 	"daily": [
# 		"van_app.tasks.daily"
# 	],
# 	"hourly": [
# 		"van_app.tasks.hourly"
# 	],
# 	"weekly": [
# 		"van_app.tasks.weekly"
# 	],
# 	"monthly": [
# 		"van_app.tasks.monthly"
# 	],
# }

# Testing
# -------

# before_tests = "van_app.install.before_tests"

# Overriding Methods
# ------------------------------
#
# override_whitelisted_methods = {
# 	"frappe.desk.doctype.event.event.get_events": "van_app.event.get_events"
# }
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
# 	"Task": "van_app.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]

# Ignore links to specified DocTypes when deleting documents
# -----------------------------------------------------------

# ignore_links_on_delete = ["Communication", "ToDo"]

# Request Events
# ----------------
# before_request = ["van_app.utils.before_request"]
# after_request = ["van_app.utils.after_request"]

# Job Events
# ----------
# before_job = ["van_app.utils.before_job"]
# after_job = ["van_app.utils.after_job"]

# User Data Protection
# --------------------

# user_data_fields = [
# 	{
# 		"doctype": "{doctype_1}",
# 		"filter_by": "{filter_by}",
# 		"redact_fields": ["{field_1}", "{field_2}"],
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_2}",
# 		"filter_by": "{filter_by}",
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_3}",
# 		"strict": False,
# 	},
# 	{
# 		"doctype": "{doctype_4}"
# 	}
# ]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
# 	"van_app.auth.validate"
# ]

# Automatically update python controller files with type annotations for this app.
# export_python_type_annotations = True

# default_log_clearing_doctypes = {
# 	"Logging DocType Name": 30  # days to retain logs
# }

