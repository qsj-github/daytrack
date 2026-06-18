"""Main entry point for RAG data preprocessing pipeline."""

import argparse
import json
import logging
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

from chunker import TextChunker
from uploader import RAGUploader

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

EXAM_PATTERN = "*_exam.json"
KNOWLEDGE_PATTERN = "*_knowledge_tags.json"
TEXTBOOK_PATTERN = "*/full.md"

SUBJECT_MAP = {
    "ds": "数据结构",
    "co": "计算机组成原理",
    "os": "操作系统",
    "network": "计算机网络",
}


def parse_args() -> argparse.Namespace:
    load_dotenv()

    parser = argparse.ArgumentParser(description="RAG data preprocessing pipeline")
    parser.add_argument(
        "--input-dir",
        default=os.getenv("INPUT_DIR", "src/data/questions/"),
        help="Input data directory",
    )
    parser.add_argument(
        "--server-url",
        default=os.getenv("RAG_SERVER_URL", "http://localhost:8000"),
        help="RAG server URL",
    )
    parser.add_argument(
        "--collection",
        default=None,
        help="Specific collection to process (default: all)",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=int(os.getenv("BATCH_SIZE", "100")),
        help="Batch size for upload",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run without uploading",
    )
    return parser.parse_args()


def scan_input_dir(input_dir: str) -> dict:
    input_path = Path(input_dir)
    if not input_path.exists():
        logger.error("Input directory does not exist: %s", input_dir)
        sys.exit(1)

    result = {"exams": [], "knowledge_tags": [], "textbooks": []}

    for f in sorted(input_path.glob(EXAM_PATTERN)):
        result["exams"].append(str(f))
    for f in sorted(input_path.glob(KNOWLEDGE_PATTERN)):
        result["knowledge_tags"].append(str(f))
    for f in sorted(input_path.glob(TEXTBOOK_PATTERN)):
        result["textbooks"].append(str(f))

    logger.info(
        "Found %d exam files, %d knowledge tag files, %d textbook files",
        len(result["exams"]),
        len(result["knowledge_tags"]),
        len(result["textbooks"]),
    )
    return result


def process_exams(exam_files: list[str], chunker: TextChunker) -> list[dict]:
    all_chunks: list[dict] = []
    for path in exam_files:
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, list):
                chunks = chunker.chunk_questions(data)
                all_chunks.extend(chunks)
                logger.info("Processed %s: %d questions -> %d chunks", path, len(data), len(chunks))
        except (json.JSONDecodeError, IOError) as e:
            logger.error("Failed to process exam file %s: %s", path, e)
    return all_chunks


def process_knowledge_tags(tag_files: list[str], chunker: TextChunker) -> list[dict]:
    all_chunks: list[dict] = []
    for path in tag_files:
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict):
                chunks = chunker.chunk_knowledge_tags(data)
                all_chunks.extend(chunks)
                logger.info("Processed %s: %d tags -> %d chunks", path, len(data), len(chunks))
        except (json.JSONDecodeError, IOError) as e:
            logger.error("Failed to process knowledge tag file %s: %s", path, e)
    return all_chunks


def process_textbooks(textbook_files: list[str], chunker: TextChunker) -> list[dict]:
    all_chunks: list[dict] = []
    for path in textbook_files:
        try:
            with open(path, "r", encoding="utf-8") as f:
                text = f.read()
            parent_name = Path(path).parent.name
            subject = parent_name.replace("2026王道", "").split("_")[0]
            metadata = {"subject": subject, "chapter": "", "page": 0}
            chunks = chunker.chunk_textbook(text, metadata)
            all_chunks.extend(chunks)
            logger.info("Processed %s: %d chars -> %d chunks", path, len(text), len(chunks))
        except IOError as e:
            logger.error("Failed to process textbook file %s: %s", path, e)
    return all_chunks


def upload_to_server(uploader: RAGUploader, collection: str, documents: list[dict], batch_size: int) -> bool:
    if not documents:
        logger.warning("No documents to upload for collection '%s'", collection)
        return True
    return uploader.batch_upload(collection, documents, batch_size)


def main():
    args = parse_args()

    logger.info("Starting RAG preprocessing pipeline")
    logger.info("Input: %s | Server: %s | Batch: %d | Dry-run: %s", args.input_dir, args.server_url, args.batch_size, args.dry_run)

    files = scan_input_dir(args.input_dir)
    chunker = TextChunker()

    stats = {"exams": 0, "knowledge_tags": 0, "textbooks": 0, "uploaded": 0, "failed": 0}

    exam_chunks = process_exams(files["exams"], chunker)
    stats["exams"] = len(exam_chunks)

    tag_chunks = process_knowledge_tags(files["knowledge_tags"], chunker)
    stats["knowledge_tags"] = len(tag_chunks)

    textbook_chunks = process_textbooks(files["textbooks"], chunker)
    stats["textbooks"] = len(textbook_chunks)

    logger.info("Chunking complete: %d exam, %d tag, %d textbook chunks", stats["exams"], stats["knowledge_tags"], stats["textbooks"])

    if args.dry_run:
        logger.info("Dry-run mode: skipping upload")
        output = {
            "exam_chunks_sample": exam_chunks[:3],
            "tag_chunks_sample": tag_chunks[:3],
            "textbook_chunks_sample": textbook_chunks[:3],
            "stats": stats,
        }
        print(json.dumps(output, ensure_ascii=False, indent=2))
        return

    uploader = RAGUploader(args.server_url)
    if not uploader.test_connection():
        logger.error("Cannot connect to RAG server at %s", args.server_url)
        sys.exit(1)

    collections = {
        "exam_questions": exam_chunks,
        "knowledge_tags": tag_chunks,
        "textbooks": textbook_chunks,
    }

    if args.collection:
        if args.collection not in collections:
            logger.error("Unknown collection '%s'. Available: %s", args.collection, list(collections.keys()))
            sys.exit(1)
        collections = {args.collection: collections[args.collection]}

    for col_name, col_chunks in collections.items():
        if not col_chunks:
            continue
        ok = upload_to_server(uploader, col_name, col_chunks, args.batch_size)
        if ok:
            stats["uploaded"] += len(col_chunks)
        else:
            stats["failed"] += len(col_chunks)

    logger.info("Pipeline complete: uploaded=%d, failed=%d", stats["uploaded"], stats["failed"])


if __name__ == "__main__":
    main()
