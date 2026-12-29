import frappe

# "fateh_pwa" is this app's former name: phones that installed it still ask for its service worker
SERVICE_WORKER_APPS = ("van_app", "fateh_pwa")


def after_request(response, request):
    """Add Service-Worker-Allowed header so the SW at /assets/.../sw.js can claim scope /pwa."""
    if request.path.endswith("/sw.js") and any(app in request.path for app in SERVICE_WORKER_APPS):
        response.headers["Service-Worker-Allowed"] = "/pwa"
    return response
