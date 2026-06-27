import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from dotenv import load_dotenv
from models import init_db, User, SessionLocal
from auth import hash_password
from routers import auth, admin, sync, rag_proxy, scoring, feedback

load_dotenv()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        admin_user = db.query(User).filter(User.username == "admin").first()
        if not admin_user:
            admin_password = os.getenv("ADMIN_PASSWORD", "")
            if not admin_password or len(admin_password) < 8:
                raise RuntimeError(
                    "ADMIN_PASSWORD environment variable must be set to a strong password "
                    "(at least 8 characters) before starting the server."
                )
            db.add(User(
                username="admin",
                nickname="管理员",
                password_hash=hash_password(admin_password),
                is_admin=True,
            ))
            db.commit()
    finally:
        db.close()
    yield


app = FastAPI(
    title="DayTrack Backend",
    version="1.0.0",
    lifespan=lifespan,
)

ALLOWED_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")]
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(sync.router)
app.include_router(rag_proxy.router)
app.include_router(scoring.router)
app.include_router(feedback.router)


@app.get("/health")
def health():
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=3001)
