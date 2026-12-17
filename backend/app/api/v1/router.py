from fastapi import APIRouter

from app.api.v1 import (
    auth,
    bills,
    calendar,
    dashboard,
    documents,
    events,
    extractions,
    notification_preferences,
    notifications,
    push_subscriptions,
    reminders,
    settings,
    tasks,
)

api_v1_router = APIRouter()
api_v1_router.include_router(auth.router)
api_v1_router.include_router(dashboard.router)
api_v1_router.include_router(tasks.router)
api_v1_router.include_router(reminders.router)
api_v1_router.include_router(bills.router)
api_v1_router.include_router(documents.router)
api_v1_router.include_router(extractions.router)
api_v1_router.include_router(events.router)
api_v1_router.include_router(calendar.router)
api_v1_router.include_router(notifications.router)
api_v1_router.include_router(notification_preferences.router)
api_v1_router.include_router(push_subscriptions.router)
api_v1_router.include_router(settings.router)
