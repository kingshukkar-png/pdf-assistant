import { MemoryVectorStore } from "langchain/vectorstores/memory";
import { HuggingFaceTransformersEmbeddings } from "@langchain/community/embeddings/hf_transformers";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import fs from "fs";
import path from "path";

const UPLOADS_DIR = "./uploads";

// Ensure uploads folder exists
if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Helper to get filepath for a candidate's JSON file
function getCandidateFilePath(pdfId) {
    return path.join(UPLOADS_DIR, `${pdfId}.json`);
}

// ==================== VECTOR STORE CACHE ====================

// Cache vector stores in-memory per PDF ID to avoid recomputing embeddings
const vectorStores = {};

function getEmbeddings() {
    return new HuggingFaceTransformersEmbeddings({
        model: "Xenova/all-MiniLM-L6-v2",
    });
}

// Helper to build a vector store for a specific PDF on demand
async function buildVectorStore(pdfId, text, pdfName) {
    console.log(`Building in-memory vector store on-demand for PDF ${pdfId} (${pdfName})...`);
    const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 1000,
        chunkOverlap: 200,
    });

    const docs = await splitter.createDocuments(
        [text],
        [{ pdfId, pdfName }]
      );

    const embeddings = getEmbeddings();
    const store = await MemoryVectorStore.fromDocuments(docs, embeddings);
    vectorStores[pdfId] = store;
    return store;
}

// ==================== API ACTIONS ====================

// Save PDF text and metadata
export function savePdfData(pdfId, pdfName, text) {
    const pdfData = {
        id: pdfId,
        name: pdfName,
        uploadedAt: new Date().toLocaleString("en-IN"),
        text,
        evaluation: null,
        chats: []
    };

    const filePath = getCandidateFilePath(pdfId);
    fs.writeFileSync(filePath, JSON.stringify(pdfData, null, 2), "utf-8");

    return {
        id: pdfId,
        name: pdfName,
    };
}

// Get all PDFs (excluding raw text for performance / bandwidth)
export function getAllPdfs() {
    try {
        const files = fs.readdirSync(UPLOADS_DIR);
        const pdfs = [];

        for (const file of files) {
            if (file.endsWith(".json")) {
                try {
                    const filePath = path.join(UPLOADS_DIR, file);
                    const content = fs.readFileSync(filePath, "utf-8");
                    const data = JSON.parse(content);
                    
                    // Exclude the heavy 'text' and 'chats' arrays from listing response
                    pdfs.push({
                        id: data.id,
                        name: data.name,
                        uploadedAt: data.uploadedAt,
                        evaluation: data.evaluation,
                    });
                } catch (err) {
                    console.error(`Failed to read candidate profile ${file}:`, err);
                }
            }
        }

        // Sort candidates by upload time (newest first)
        return pdfs.sort((a, b) => b.id.localeCompare(a.id));
    } catch (error) {
        console.error("Error reading uploads directory:", error);
        return [];
    }
}

// Get raw PDF text by ID
export function getPdfText(pdfId) {
    const filePath = getCandidateFilePath(pdfId);
    if (fs.existsSync(filePath)) {
        try {
            const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
            return data.text;
        } catch (err) {
            console.error(`Error reading text for candidate ${pdfId}:`, err);
        }
    }
    return null;
}

// Save candidate evaluation results
export function saveEvaluation(pdfId, evaluation) {
    const filePath = getCandidateFilePath(pdfId);
    if (fs.existsSync(filePath)) {
        try {
            const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
            data.evaluation = evaluation;
            fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
            return true;
        } catch (err) {
            console.error(`Error saving evaluation for candidate ${pdfId}:`, err);
        }
    }
    return false;
}

// Search documents for a PDF using RAG
export async function searchDocuments(query, pdfId) {
    const filePath = getCandidateFilePath(pdfId);
    if (!fs.existsSync(filePath)) {
        throw new Error("Candidate profile not found");
    }

    let store = vectorStores[pdfId];
    if (!store) {
        try {
            const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
            if (!data.text) {
                throw new Error("No text content available for this resume");
            }
            store = await buildVectorStore(pdfId, data.text, data.name);
        } catch (err) {
            throw new Error(`Failed to read resume data: ${err.message}`);
        }
    }

    const results = await store.similaritySearch(query, 5);
    return results;
}

// Save chat message
export function saveChat(pdfId, question, answer) {
    const filePath = getCandidateFilePath(pdfId);
    if (fs.existsSync(filePath)) {
        try {
            const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
            if (!data.chats) {
                data.chats = [];
            }
            data.chats.push({
                id: Date.now(),
                question,
                answer,
                createdAt: new Date().toLocaleString("en-IN"),
            });
            fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
        } catch (err) {
            console.error(`Error saving chat for candidate ${pdfId}:`, err);
        }
    }
}

// Get chat history for a PDF
export function getPdfChats(pdfId) {
    const filePath = getCandidateFilePath(pdfId);
    if (fs.existsSync(filePath)) {
        try {
            const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
            return data.chats || [];
        } catch (err) {
            console.error(`Error reading chats for candidate ${pdfId}:`, err);
        }
    }
    return [];
}

// Delete PDF and all associated data
export async function removePdf(pdfId) {
    const filePath = getCandidateFilePath(pdfId);
    
    // Delete from cache
    delete vectorStores[pdfId];

    // Delete JSON data file
    if (fs.existsSync(filePath)) {
        try {
            fs.unlinkSync(filePath);
            console.log(`Deleted candidate data file: ${filePath}`);
        } catch (err) {
            console.error(`Error deleting candidate data file ${filePath}:`, err);
        }
    }
    return true;
}