import logging
import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from config import SERVER_PORT
from embedding_service import EmbeddingService
from chroma_service import ChromaService

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

embedding_service: EmbeddingService = None
chroma_service: ChromaService = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global embedding_service, chroma_service
    logger.info("Starting RAG backend service...")
    embedding_service = EmbeddingService()
    chroma_service = ChromaService()
    logger.info("Services initialized successfully")
    yield
    logger.info("Shutting down RAG backend service...")


app = FastAPI(
    title="DayTrack RAG Backend",
    description="RAG backend service with embedding and vector search",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    process_time = time.time() - start_time
    logger.info(
        f"{request.method} {request.url.path} - "
        f"Status: {response.status_code} - "
        f"Time: {process_time:.4f}s"
    )
    return response


class EmbeddingRequest(BaseModel):
    texts: list[str]


class DocumentItem(BaseModel):
    id: str
    text: str
    embedding: list[float]
    metadata: dict = {}


class DocumentAddRequest(BaseModel):
    documents: list[DocumentItem]


class SearchRequest(BaseModel):
    query: list[float]
    top_k: int = 5
    filter: dict = None


@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "rag-backend"}


@app.post("/embeddings")
async def create_embeddings(request: EmbeddingRequest):
    try:
        embeddings = embedding_service.embed_texts(request.texts)
        return {"embeddings": embeddings, "count": len(embeddings)}
    except Exception as e:
        logger.error(f"Embedding generation failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/collections/{name}/documents")
async def add_documents(name: str, request: DocumentAddRequest):
    try:
        chroma_service.create_collection(name)
        documents = [doc.model_dump() for doc in request.documents]
        chroma_service.add_documents(name, documents)
        return {"status": "success", "count": len(documents)}
    except Exception as e:
        logger.error(f"Failed to add documents: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/collections/{name}/search")
async def search_documents(name: str, request: SearchRequest):
    try:
        results = chroma_service.search(
            collection_name=name,
            query=request.query,
            top_k=request.top_k,
            filter=request.filter
        )
        return {"results": results, "count": len(results)}
    except Exception as e:
        logger.error(f"Search failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/collections")
async def list_collections():
    try:
        collections = chroma_service.list_collections()
        return {"collections": collections, "count": len(collections)}
    except Exception as e:
        logger.error(f"Failed to list collections: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/collections/{name}")
async def delete_collection(name: str):
    try:
        chroma_service.delete_collection(name)
        return {"status": "success", "message": f"Collection '{name}' deleted"}
    except Exception as e:
        logger.error(f"Failed to delete collection: {e}")
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=SERVER_PORT)
