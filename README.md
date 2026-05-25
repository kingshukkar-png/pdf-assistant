# PDF Assistant RAG Application

PDF Assistant is a full-stack Retrieval-Augmented Generation application that lets users upload PDF documents, ask questions against a selected PDF, and receive structured markdown answers generated from the document context.

The project is split into two applications:

- `backend`: Express API for PDF upload, text extraction, chunking, vector search, chat generation, and PDF/chat lifecycle management.
- `frontend`: React single-page application for uploading PDFs, selecting a document, asking questions, viewing answers, and deleting PDFs.

## Table of Contents

- [Business Goal](#business-goal)
- [Core Workflow](#core-workflow)
- [Architecture](#architecture)
- [Business Logic](#business-logic)
- [Request Lifecycle](#request-lifecycle)
- [Project Structure](#project-structure)
- [Environment Variables](#environment-variables)
- [Local Setup](#local-setup)
- [API Reference](#api-reference)
- [Data and Storage Model](#data-and-storage-model)
- [Production Considerations](#production-considerations)
- [Troubleshooting](#troubleshooting)

## Business Goal

The application solves a common document intelligence workflow:

1. A user uploads a PDF.
2. The system extracts and indexes the document text.
3. The user selects a PDF and asks a question.
4. The backend retrieves the most relevant chunks from that PDF.
5. The LLM answers only from the retrieved PDF context.
6. The conversation history is shown for the selected PDF.

This creates a focused PDF Q&A assistant where answers are grounded in uploaded documents rather than general model knowledge.

## Core Workflow

```mermaid
flowchart TD
    A[User opens React app] --> B[Upload PDF]
    B --> C[Backend receives multipart file]
    C --> D[PDFLoader extracts text]
    D --> E[Text splitter creates overlapping chunks]
    E --> F[HuggingFace MiniLM creates embeddings]
    F --> G[MemoryVectorStore stores chunks and metadata]
    G --> H[PDF appears in sidebar]
    H --> I[User selects PDF]
    I --> J[Frontend loads chat history]
    J --> K[User asks question]
    K --> L[Backend searches similar chunks]
    L --> M[Search results filtered by selected PDF ID]
    M --> N[Groq LLM receives prompt and context]
    N --> O[Markdown answer returned]
    O --> P[Chat saved in memory]
    P --> Q[Frontend reloads and renders chat]
```

## Architecture

```mermaid
flowchart LR
    subgraph Client[Frontend - React]
        UI[PDF Assistant UI]
        Upload[Upload control]
        Chat[Chat interface]
        Markdown[Markdown renderer]
    end

    subgraph API[Backend - Express]
        Routes[REST API routes]
        PdfService[pdfService.js]
        VectorService[vectorService.js]
        ChatService[chatService.js]
    end

    subgraph AI[AI and Retrieval Layer]
        Loader[LangChain PDFLoader]
        Splitter[RecursiveCharacterTextSplitter]
        Embeddings[Xenova all-MiniLM-L6-v2 embeddings]
        VectorStore[LangChain MemoryVectorStore]
        Groq[Groq chat model]
    end

    subgraph Runtime[Runtime Storage]
        Uploads[backend/uploads]
        Metadata[In-memory PDF metadata]
        Chats[In-memory chat history]
        Chunks[In-memory document chunks]
    end

    UI --> Routes
    Upload --> Routes
    Chat --> Routes
    Routes --> PdfService
    Routes --> VectorService
    Routes --> ChatService
    PdfService --> Loader
    PdfService --> Splitter
    PdfService --> VectorService
    VectorService --> Embeddings
    VectorService --> VectorStore
    VectorService --> Metadata
    VectorService --> Chats
    VectorService --> Chunks
    PdfService --> Uploads
    ChatService --> VectorService
    ChatService --> Groq
    Markdown --> UI
```

## Business Logic

### PDF Upload and Indexing

The upload flow starts from the frontend sidebar. The user chooses a PDF file and submits it to `POST /upload` as multipart form data under the `pdf` field.

Backend processing:

1. `multer` stores the uploaded PDF in `backend/uploads`.
2. `processPdf(filePath, originalFileName)` loads the PDF through LangChain `PDFLoader`.
3. `RecursiveCharacterTextSplitter` splits extracted text into chunks with:
   - `chunkSize`: `1000`
   - `chunkOverlap`: `200`
4. `saveToVectorDB(chunks, pdfName, filePath)` generates a timestamp-based PDF ID.
5. Each chunk is stored with metadata:
   - `pdfId`
   - `pdfName`
6. The in-memory vector store is rebuilt from all currently uploaded document chunks.
7. PDF metadata is stored in memory and returned to the frontend.

### Question Answering

The question flow starts when a user selects a PDF and submits a question.

Backend processing:

1. `POST /ask` validates that both `question` and `pdfId` are present.
2. `askQuestion(question, pdfId)` calls `searchDocuments(question, pdfId)`.
3. The vector store runs similarity search against all chunks.
4. Search results are filtered so only chunks from the selected PDF are used.
5. The selected chunks are joined into a context block.
6. A strict prompt instructs the model to:
   - answer only from PDF context
   - return clean markdown
   - use headings and bullet points
   - say `Answer not found in PDF.` when the context does not contain the answer
7. The Groq model returns the answer.
8. The answer is saved into the selected PDF chat history.
9. The frontend reloads the chat history and renders the markdown answer.

### PDF Deletion

When a user deletes a PDF:

1. `DELETE /pdfs/:id` validates that the PDF exists.
2. The uploaded file is removed from disk.
3. The PDF chunks are removed from the in-memory document list.
4. PDF metadata and chat history are deleted.
5. The vector store is rebuilt from remaining chunks, or reset to `null` when no PDFs remain.

## Request Lifecycle

### Upload Sequence

```mermaid
sequenceDiagram
    participant User
    participant Frontend as React Frontend
    participant API as Express API
    participant PDF as PDF Service
    participant Vector as Vector Service
    participant Store as MemoryVectorStore

    User->>Frontend: Choose PDF and click Upload PDF
    Frontend->>API: POST /upload multipart/form-data
    API->>PDF: processPdf(filePath, originalName)
    PDF->>PDF: Extract PDF text
    PDF->>PDF: Split text into chunks
    PDF->>Vector: saveToVectorDB(chunks, pdfName, filePath)
    Vector->>Store: Build vector index with embeddings
    Vector-->>API: Return pdfId and pdfName
    API-->>Frontend: success response
    Frontend->>API: GET /pdfs
    API-->>Frontend: Updated PDF list
```

### Question Sequence

```mermaid
sequenceDiagram
    participant User
    participant Frontend as React Frontend
    participant API as Express API
    participant Chat as Chat Service
    participant Vector as Vector Service
    participant LLM as Groq LLM

    User->>Frontend: Select PDF and ask question
    Frontend->>API: POST /ask { question, pdfId }
    API->>Chat: askQuestion(question, pdfId)
    Chat->>Vector: searchDocuments(question, pdfId)
    Vector-->>Chat: Relevant selected-PDF chunks
    Chat->>LLM: Prompt with context and question
    LLM-->>Chat: Markdown answer
    Chat->>Vector: saveChat(pdfId, question, answer)
    Chat-->>API: Answer
    API-->>Frontend: success response
    Frontend->>API: GET /pdfs/:id/chats
    API-->>Frontend: Updated chat history
```

## Project Structure

```text
.
|-- backend
|   |-- services
|   |   |-- chatService.js
|   |   |-- pdfService.js
|   |   `-- vectorService.js
|   |-- .env.example
|   |-- index.js
|   `-- package.json
|-- frontend
|   |-- public
|   |-- src
|   |   |-- App.css
|   |   |-- App.js
|   |   |-- index.css
|   |   `-- index.js
|   |-- .env.example
|   |-- package.json
|   |-- postcss.config.js
|   `-- tailwind.config.js
|-- .gitignore
`-- README.md
```

## Environment Variables

Create local `.env` files from the examples:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

### Backend

File: `backend/.env`

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | Yes | Port used by the Express API. Example: `5000`. |
| `GROQ_API_KEY` | Yes | Groq API key used by `@langchain/groq`. |
| `MODEL_NAME` | Yes | Groq chat model name used for answer generation. |

### Frontend

File: `frontend/.env`

| Variable | Required | Description |
| --- | --- | --- |
| `REACT_APP_API_URL` | Intended | API base URL for the backend. Example: `http://localhost:5000`. |

Current frontend note: `frontend/src/App.js` currently uses a hardcoded `API_BASE_URL = "http://localhost:5000"`. To fully use `REACT_APP_API_URL`, update it to read from `process.env.REACT_APP_API_URL`.

## Local Setup

### Prerequisites

- Node.js 18 or newer
- npm
- A valid Groq API key

### Install Backend Dependencies

```powershell
cd backend
npm install
```

### Install Frontend Dependencies

```powershell
cd frontend
npm install
```

### Start Backend

```powershell
cd backend
npm start
```

Expected result:

```text
Server running on port 5000
```

### Start Frontend

```powershell
cd frontend
npm start
```

The React app should open in the browser, usually at:

```text
http://localhost:3000
```

## API Reference

### `GET /pdfs`

Returns all uploaded PDFs currently available in memory.

Response:

```json
{
  "success": true,
  "pdfs": [
    {
      "id": "1716380000000",
      "name": "document_22-May-2026_06-30-pm.pdf",
      "uploadedAt": "22/5/2026, 6:30:00 pm",
      "filePath": "uploads/example"
    }
  ]
}
```

### `GET /pdfs/:id/chats`

Returns chat history for a selected PDF.

Response:

```json
{
  "success": true,
  "chats": [
    {
      "id": 1716380000000,
      "question": "What is this document about?",
      "answer": "## Summary\n\n...",
      "createdAt": "22/5/2026, 6:35:00 pm"
    }
  ]
}
```

### `POST /upload`

Uploads and indexes a PDF.

Request:

- Content type: `multipart/form-data`
- Field name: `pdf`
- File type: PDF

Response:

```json
{
  "success": true,
  "pdfId": "1716380000000",
  "pdfName": "document_22-May-2026_06-30-pm.pdf"
}
```

### `POST /ask`

Asks a question against a selected PDF.

Request:

```json
{
  "pdfId": "1716380000000",
  "question": "What are the main points?"
}
```

Response:

```json
{
  "success": true,
  "answer": "## Main Points\n\n- ..."
}
```

### `DELETE /pdfs/:id`

Deletes an uploaded PDF, its chunks, metadata, and chat history.

Response:

```json
{
  "success": true,
  "message": "PDF deleted successfully"
}
```

## Data and Storage Model

The current implementation uses in-memory storage for fast local development:

| Data | Location | Persistence |
| --- | --- | --- |
| Uploaded PDF files | `backend/uploads` | Persisted on disk until deleted or manually removed |
| PDF metadata | `pdfMetadata` object in `vectorService.js` | Lost on server restart |
| Document chunks | `allDocuments` array in `vectorService.js` | Lost on server restart |
| Vector index | `MemoryVectorStore` | Lost on server restart |
| Chat history | `pdfChats` object in `vectorService.js` | Lost on server restart |

This is suitable for prototypes and local demos. For production, use persistent storage for files, metadata, vector embeddings, and chat history.

## Production Considerations

Before deploying this application to production, address the following items:

- Replace `MemoryVectorStore` with a persistent vector database such as Chroma, Pinecone, Qdrant, Weaviate, or pgvector.
- Persist PDF metadata and chat history in a database.
- Move uploaded PDFs to durable object storage such as S3, Azure Blob Storage, or Google Cloud Storage.
- Validate uploaded files by MIME type, extension, and file size.
- Add authentication and authorization before exposing uploaded documents or chat history.
- Restrict CORS to approved frontend domains.
- Add structured logging and request tracing.
- Add rate limiting for upload and question endpoints.
- Return consistent API error objects.
- Add automated tests for upload, retrieval, deletion, and question-answering flows.
- Configure the frontend API base URL through `REACT_APP_API_URL` instead of a hardcoded local URL.
- Use environment-specific configuration for development, staging, and production.

## Troubleshooting

### Backend says `Upload PDF first`

The in-memory vector store is empty. Upload at least one PDF before asking questions.

### Answers disappear after restarting the backend

PDF metadata, vector chunks, and chat history are stored in memory. Restarting the backend clears them.

### Frontend cannot connect to backend

Check that:

- the backend is running
- `PORT` is set correctly in `backend/.env`
- the frontend API URL points to the same backend port
- CORS is enabled on the backend

### The answer says `Answer not found in PDF.`

The retrieved context did not contain enough information to answer the question. Try asking a more specific question or verify that the uploaded PDF contains the relevant text.
