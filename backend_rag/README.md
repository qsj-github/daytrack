# DayTrack RAG Backend

RAG (Retrieval-Augmented Generation) backend service with embedding and vector search capabilities.

## Features

- Embedding generation via ZhipuAI API
- Vector storage and search with ChromaDB
- RESTful API with FastAPI
- Input truncation and rate limiting
- Local caching for embeddings

## Installation

```bash
cd backend_rag
pip install -r requirements.txt
```

## Configuration

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

| Variable | Description | Default |
|----------|-------------|---------|
| ZHIPU_API_KEY | ZhipuAI API key | (required) |
| CHROMA_PERSIST_DIR | ChromaDB storage path | ./data |
| SERVER_PORT | Server port | 8000 |
| EMBEDDING_MODEL | Embedding model name | embedding-2 |
| MAX_INPUT_LENGTH | Max input text length | 1000 |
| RATE_LIMIT_PER_SECOND | API rate limit | 10 |

## Start Server

```bash
python main.py
```

Or with uvicorn:

```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

## API Documentation

### Health Check

```
GET /health
```

### Generate Embeddings

```
POST /embeddings
Content-Type: application/json

{
  "texts": ["Hello world", "Python programming"]
}
```

### Add Documents

```
POST /collections/{name}/documents
Content-Type: application/json

{
  "documents": [
    {
      "id": "doc1",
      "text": "Document content",
      "embedding": [0.1, 0.2, ...],
      "metadata": {"source": "test"}
    }
  ]
}
```

### Search Documents

```
POST /collections/{name}/search
Content-Type: application/json

{
  "query": [0.1, 0.2, ...],
  "top_k": 5,
  "filter": {"source": "test"}
}
```

### List Collections

```
GET /collections
```

### Delete Collection

```
DELETE /collections/{name}
```

## Testing

```bash
pytest tests/ -v
```

## License

MIT
