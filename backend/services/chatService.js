import { ChatGroq } from "@langchain/groq";

import {
    searchDocuments,
    saveChat,
} from "./vectorService.js";

let llm = null;

function getLlm() {
    if (!llm) {
        llm = new ChatGroq({
            apiKey: process.env.GROQ_API_KEY,
            model: process.env.MODEL_NAME,
            temperature: 0.3,
        });
    }

    return llm;
}

export async function askQuestion(
    question,
    pdfId
) {
    try {
        // SEARCH VECTOR DB

        const docs =
            await searchDocuments(
                question,
                pdfId
            );

        // CREATE CONTEXT

        const context =
            docs
                .map(
                    (d) =>
                        d.pageContent
                )
                .join("\n\n");

        // PROMPT

        const prompt = `
You are a professional AI assistant.

Answer ONLY from the given PDF context.

IMPORTANT RULES:
- Return response in CLEAN MARKDOWN
- Use proper headings
- Use bullet points
- Add spacing between sections
- Make response readable
- Never return one long paragraph
- If answer not found say:
"Answer not found in PDF."

Context:
${context}

Question:
${question}
`;

        // LLM CALL

        const response =
            await getLlm().invoke(
                prompt
            );

        // SAFE CONTENT

        const answer =
            typeof response.content ===
                "string"
                ? response.content
                : JSON.stringify(
                    response.content
                );

        // SAVE CHAT

        await saveChat(
            pdfId,
            question,
            answer
        );

        return answer;
    } catch (error) {
        console.log(error);

        return "Something went wrong.";
    }
}