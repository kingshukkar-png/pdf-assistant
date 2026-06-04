import fs from "fs";
import pdf from "pdf-parse/lib/pdf-parse.js";

// ==================== GENERATE PDF NAME ====================

function generateReadablePdfName(originalFileName) {
    const safeFileName = originalFileName || `document_${Date.now()}.pdf`;
    const fileName = safeFileName.replace(/\.pdf$/i, "");
    const now = new Date();
    const formattedDate = now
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

export async function processPdf(filePath, originalFileName) {
    try {
        if (!fs.existsSync(filePath)) {
            throw new Error(`File does not exist: ${filePath}`);
        }

        const dataBuffer = fs.readFileSync(filePath);
        const data = await pdf(dataBuffer);
        const text = data.text || "";

        // Generate clean display name
        const pdfName = generateReadablePdfName(originalFileName);

        // Delete the temporary file from multer immediately after parsing
        try {
            fs.unlinkSync(filePath);
            console.log(`Successfully cleaned up temp file: ${filePath}`);
        } catch (unlinkErr) {
            console.error(`Error deleting temp file ${filePath}:`, unlinkErr);
        }

        return {
            text,
            pdfName,
        };
    } catch (error) {
        console.error("Error processing PDF:", error);
        throw error;
    }
}