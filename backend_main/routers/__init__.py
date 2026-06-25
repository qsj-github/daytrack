from routers.auth import router as auth_router
from routers.admin import router as admin_router
from routers.sync import router as sync_router

__all__ = ["auth_router", "admin_router", "sync_router"]
