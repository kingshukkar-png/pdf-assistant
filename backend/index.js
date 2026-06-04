import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import fs from "fs";

import {
    processPdf,
} from "./services/pdfService.js";

import {
    askQuestion,
    evaluateCandidate,
} from "./services/chatService.js";

import {
    getAllPdfs,
    removePdf,
    getPdfChats,
    savePdfData,
    saveEvaluation,
    getPdfText,
} from "./services/vectorService.js";

const app = express();

// Ensure uploads folder exists
if (!fs.existsSync("uploads")) {
    fs.mkdirSync("uploads");
}

// ==================== MIDDLEWARE ====================

app.use(cors());
app.use(express.json());

// ==================== MULTER ====================

const upload = multer({
    dest: "uploads/",
    limits: {
        fileSize: (parseInt(process.env.MAX_PDF_SIZE_MB) || 10) * 1024 * 1024 // e.g. 10MB limit
    }
});

// ==================== GET ALL PDFS ====================

app.get("/pdfs", (req, res) => {
    try {
        const pdfs = getAllPdfs();
        res.json({
            success: true,
            pdfs,
        });
    } catch (error) {
        console.error("Error fetching PDFs:", error);
        res.status(500).json({
            error: error.message,
        });
    }
});

// ==================== GET PDF CHATS ====================

app.get("/pdfs/:id/chats", (req, res) => {
    try {
        const chats = getPdfChats(req.params.id);
        res.json({
            success: true,
            chats,
        });
    } catch (error) {
        console.error("Error fetching PDF chats:", error);
        res.status(500).json({
            error: error.message,
        });
    }
});

// ==================== UPLOAD PDF (SINGLE) ====================

app.post("/upload", upload.single("pdf"), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                error: "No PDF uploaded",
            });
        }

        const { text, pdfName } = await processPdf(
            req.file.path,
            req.file.originalname
        );

        const pdfId = Date.now().toString() + "_" + Math.random().toString(36).substring(2, 7);
        const result = savePdfData(pdfId, pdfName, text);

        res.json({
            success: true,
            pdfId: result.id,
            pdfName: result.name,
        });
    } catch (error) {
        console.error("Error uploading single PDF:", error);
        res.status(500).json({
            error: error.message,
        });
    }
});

// ==================== UPLOAD BULK PDFS ====================

app.post("/upload-bulk", upload.array("pdfs", parseInt(process.env.MAX_BULK_PDFS) || 75), async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({
                error: "No PDF files uploaded",
            });
        }

        const uploadedResults = [];
        const errors = [];

        for (const file of req.files) {
            try {
                const { text, pdfName } = await processPdf(
                    file.path,
                    file.originalname
                );

                const pdfId = Date.now().toString() + "_" + Math.random().toString(36).substring(2, 7);
                const saved = savePdfData(pdfId, pdfName, text);

                uploadedResults.push({
                    id: saved.id,
                    name: saved.name,
                });
            } catch (err) {
                console.error(`Failed to process ${file.originalname}:`, err);
                errors.push({
                    fileName: file.originalname,
                    error: err.message,
                });
            }
        }

        res.json({
            success: true,
            uploadedCount: uploadedResults.length,
            pdfs: uploadedResults,
            errors: errors.length > 0 ? errors : undefined,
        });
    } catch (error) {
        console.error("Error in bulk upload:", error);
        res.status(500).json({
            error: error.message,
        });
    }
});

// ==================== EVALUATE SINGLE CANDIDATE ====================

app.post("/pdfs/:id/evaluate", async (req, res) => {
    try {
        const { id } = req.params;
        const { jobDescription } = req.body;

        if (!jobDescription || jobDescription.trim() === "") {
            return res.status(400).json({
                error: "Job Description is required for evaluation",
            });
        }

        const resumeText = getPdfText(id);
        if (!resumeText) {
            return res.status(404).json({
                error: "Resume text not found for the specified PDF ID",
            });
        }

        // Call Groq to evaluate the resume text against the Job Description
        const evaluation = await evaluateCandidate(resumeText, jobDescription);
        
        // Save evaluation results back to the database
        saveEvaluation(id, evaluation);

        res.json({
            success: true,
            evaluation,
        });
    } catch (error) {
        console.error(`Error screening PDF ${req.params.id}:`, error);
        res.status(500).json({
            error: error.message,
        });
    }
});

// ==================== ASK QUESTION ====================

app.post("/ask", async (req, res) => {
    try {
        const { question, pdfId } = req.body;

        if (!question) {
            return res.status(400).json({
                error: "Question required",
            });
        }

        if (!pdfId) {
            return res.status(400).json({
                error: "PDF ID required",
            });
        }

        const answer = await askQuestion(question, pdfId);

        res.json({
            success: true,
            answer,
        });
    } catch (error) {
        console.error("Error in /ask:", error);
        res.status(500).json({
            error: error.message,
        });
    }
});

// ==================== DELETE PDF ====================

app.delete("/pdfs/:id", async (req, res) => {
    try {
        await removePdf(req.params.id);
        res.json({
            success: true,
            message: "PDF deleted successfully",
        });
    } catch (error) {
        console.error("Error deleting PDF:", error);
        res.status(500).json({
            error: error.message,
        });
    }
});

// ==================== START SERVER ====================

const port = process.env.PORT || 5000;
const server = app.listen(port, () => {
    console.log(`Server running on port ${port}`);
});
