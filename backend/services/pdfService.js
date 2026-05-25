import {
    PDFLoader,
} from "@langchain/community/document_loaders/fs/pdf";

import {
    RecursiveCharacterTextSplitter,
} from "@langchain/textsplitters";

import {
    saveToVectorDB,
} from "./vectorService.js";

// ==================== GENERATE PDF NAME ====================

function generateReadablePdfName(
    originalFileName
) {
    const safeFileName =
        originalFileName ||
        `document_${Date.now()}.pdf`;

    const fileName =
        safeFileName.replace(
            /\.pdf$/i,
            ""
        );

    const now = new Date();

    const formattedDate =
        now
            .toLocaleString("en-IN", {
                year: "numeric",
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
            })
            .replace(/,/g, "")
            .replace(/\s/g, "_")
            .replace(/:/g, "-");

    return `${fileName}_${formattedDate}.pdf`;
}

// ==================== PROCESS PDF ====================

export async function processPdf(
    filePath,
    originalFileName
) {
    try {
        const loader =
            new PDFLoader(filePath);

        const docs =
            await loader.load();

        const splitter =
            new RecursiveCharacterTextSplitter({
                chunkSize: 1000,
                chunkOverlap: 200,
            });

        const splitDocs =
            await splitter.splitDocuments(
                docs
            );

        const chunks =
            splitDocs.map(
                (doc) =>
                    doc.pageContent
            );

        // Readable PDF name
        const pdfName =
            generateReadablePdfName(
                originalFileName
            );

        // Save into vector DB
        return await saveToVectorDB(
            chunks,
            pdfName,
            filePath
        );
    } catch (error) {
        console.log(error);

        throw error;
    }
}