import "dotenv/config";

import express from "express";

import cors from "cors";

import multer from "multer";

import {
    processPdf,
} from "./services/pdfService.js";

import {
    askQuestion,
} from "./services/chatService.js";

import {
  getAllPdfs,
  removePdf,
  getPdfChats,
} from "./services/vectorService.js";

const app = express();

// ==================== MIDDLEWARE ====================

app.use(cors());

app.use(express.json());

// ==================== MULTER ====================

const upload = multer({
    dest: "uploads/",
});

// ==================== GET ALL PDFS ====================

app.get("/pdfs", (req, res) => {
    try {
        const pdfs =
            getAllPdfs();

        res.json({
            success: true,
            pdfs,
        });
    } catch (error) {
        console.log(error);

        res.status(500).json({
            error: error.message,
        });
    }
});

// ==================== GET PDF CHATS ====================

app.get(
  "/pdfs/:id/chats",
  (req, res) => {
    try {
      const chats =
        getPdfChats(
          req.params.id
        );

      res.json({
        success: true,
        chats,
      });
    } catch (error) {
      console.log(error);

      res.status(500).json({
        error:
          error.message,
      });
    }
  }
);

// ==================== UPLOAD PDF ====================

app.post(
    "/upload",
    upload.single("pdf"),
    async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    error:
                        "No PDF uploaded",
                });
            }

            const result =
                await processPdf(
                    req.file.path,
                    req.file.originalname
                );

            res.json({
                success: true,
                ...result,
            });
        } catch (error) {
            console.log(error);

            res.status(500).json({
                error: error.message,
            });
        }
    }
);

// ==================== ASK QUESTION ====================

app.post(
    "/ask",
    async (req, res) => {
        try {
            const {
                question,
                pdfId,
            } = req.body;

            if (!question) {
                return res.status(400).json({
                    error:
                        "Question required",
                });
            }

            if (!pdfId) {
                return res.status(400).json({
                    error:
                        "PDF ID required",
                });
            }

            const answer =
                await askQuestion(
                    question,
                    pdfId
                );

            res.json({
                success: true,
                answer,
            });
        } catch (error) {
            console.log(error);

            res.status(500).json({
                error: error.message,
            });
        }
    }
);

// ==================== DELETE PDF ====================

app.delete(
    "/pdfs/:id",
    async (req, res) => {
        try {
            await removePdf(
                req.params.id
            );

            res.json({
                success: true,
                message:
                    "PDF deleted successfully",
            });
        } catch (error) {
            console.log(error);

            res.status(500).json({
                error: error.message,
            });
        }
    }
);

// ==================== START SERVER ====================

const server = app.listen(
    process.env.PORT,
    () => {
        console.log(
            `Server running on port ${process.env.PORT}`
        );
    }
);
