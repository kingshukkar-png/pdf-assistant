import { MemoryVectorStore }
    from "langchain/vectorstores/memory";

import {
    HuggingFaceTransformersEmbeddings,
} from "@langchain/community/embeddings/hf_transformers";

import fs from "fs";

// ==================== STORAGE ====================

let vectorStore = null;

let allDocuments = [];

let pdfMetadata = {};

// NEW
let pdfChats = {};

// ==================== EMBEDDINGS ====================

function getEmbeddings() {
    return new HuggingFaceTransformersEmbeddings({
        model:
            "Xenova/all-MiniLM-L6-v2",
    });
}

// ==================== SAVE PDF ====================

export async function saveToVectorDB(
    chunks,
    pdfName,
    filePath
) {
    const embeddings =
        getEmbeddings();

    const pdfId =
        Date.now().toString();

    const documents =
        chunks.map((chunk) => ({
            pageContent: chunk,
            metadata: {
                pdfId,
                pdfName,
            },
        }));

    // Store all chunks
    allDocuments.push(
        ...documents
    );

    // Create vector store
    vectorStore =
        await MemoryVectorStore.fromDocuments(
            allDocuments,
            embeddings
        );

    // Save metadata
    pdfMetadata[pdfId] = {
        id: pdfId,
        name: pdfName,
        uploadedAt:
            new Date().toLocaleString(
                "en-IN"
            ),
        filePath,
    };

    // Initialize chats
    pdfChats[pdfId] = [];

    return {
        pdfId,
        pdfName,
    };
}

// ==================== GET PDFS ====================

export function getAllPdfs() {
    return Object.values(
        pdfMetadata
    );
}

// ==================== SEARCH DOCUMENTS ====================

export async function searchDocuments(
    query,
    pdfId
) {
    if (!vectorStore) {
        throw new Error(
            "Upload PDF first"
        );
    }

    let results =
        await vectorStore.similaritySearch(
            query,
            10
        );

    // Filter selected PDF
    results = results.filter(
        (doc) =>
            doc.metadata.pdfId ===
            pdfId
    );

    return results;
}

// ==================== SAVE CHAT ====================

export function saveChat(
    pdfId,
    question,
    answer
) {
    if (!pdfChats[pdfId]) {
        pdfChats[pdfId] = [];
    }

    pdfChats[pdfId].push({
        id: Date.now(),
        question,
        answer,
        createdAt:
            new Date().toLocaleString(
                "en-IN"
            ),
    });
}

// ==================== GET PDF CHATS ====================

export function getPdfChats(
    pdfId
) {
    return pdfChats[pdfId] || [];
}

// ==================== DELETE PDF ====================

export async function removePdf(
    pdfId
) {
    if (!pdfMetadata[pdfId]) {
        throw new Error(
            "PDF not found"
        );
    }

    const filePath =
        pdfMetadata[pdfId]
            .filePath;

    // Delete file
    if (
        filePath &&
        fs.existsSync(filePath)
    ) {
        fs.unlinkSync(filePath);

        console.log(
            "Deleted file:",
            filePath
        );
    }

    // Remove chunks
    allDocuments =
        allDocuments.filter(
            (doc) =>
                doc.metadata.pdfId !==
                pdfId
        );

    // Remove metadata
    delete pdfMetadata[pdfId];

    // Remove chats
    delete pdfChats[pdfId];

    // Rebuild vector store
    const embeddings =
        getEmbeddings();

    if (
        allDocuments.length > 0
    ) {
        vectorStore =
            await MemoryVectorStore.fromDocuments(
                allDocuments,
                embeddings
            );
    } else {
        vectorStore = null;
    }

    return true;
}