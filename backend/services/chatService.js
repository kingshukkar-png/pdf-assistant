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
            model: process.env.MODEL_NAME || "llama-3.1-8b-instant",
            temperature: 0.2, // Lower temperature for more consistent, analytical evaluation
        });
    }
    return llm;
}

// ==================== ASK QUESTION ====================

export async function askQuestion(question, pdfId) {
    try {
        const docs = await searchDocuments(question, pdfId);
        const context = docs.map((d) => d.pageContent).join("\n\n");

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
- If answer not found say: "Answer not found in PDF."

Context:
${context}

Question:
${question}
`;

        const response = await getLlm().invoke(prompt);
        const answer = typeof response.content === "string" 
            ? response.content 
            : JSON.stringify(response.content);

        await saveChat(pdfId, question, answer);
        return answer;
    } catch (error) {
        console.error("Error in askQuestion:", error);
        return "Something went wrong.";
    }
}

// ==================== EVALUATE CANDIDATE ====================

export async function evaluateCandidate(resumeText, jobDescription) {
    try {
        // Enforce length constraints from environment variables or defaults
        const maxResumeChars = parseInt(process.env.ASSESSMENT_RESUME_MAX_CHARS) || 16000;
        const maxJdChars = parseInt(process.env.ASSESSMENT_JD_MAX_CHARS) || 8000;

        const trimmedResume = resumeText.substring(0, maxResumeChars);
        const trimmedJd = jobDescription.substring(0, maxJdChars);

        const prompt = `
You are an expert recruitment system and senior ATS screener. 
Your task is to analyze the candidate's resume and assess how closely it matches the provided Job Description.

Analyze the resume and return a JSON object with the following fields:
1. "candidateName": Full name of the candidate. If not found, output "Unknown".
2. "email": Email address of the candidate. If not found, output "Not provided".
3. "phone": Phone or contact number. If not found, output "Not provided".
4. "atsScore": An integer from 0 to 100 representing the percentage match to the Job Description. Be objective and analytical.
5. "matchedTechnologies": An array of technical terms, programming languages, tools, frameworks, databases, or technologies from the resume that are matching or relevant to the Job Description. Keep this strictly technical.
6. "assessmentSummary": A concise 2-sentence summary describing the candidate's fit, alignment with requirements, and justification for the ATS score.

Job Description:
"""
${trimmedJd}
"""

Candidate Resume:
"""
${trimmedResume}
"""

Return ONLY a valid JSON object. Do not include markdown code block formatting (like \`\`\`json) or any conversational text around the JSON.
`;

        // Bind JSON format configuration if supported, and call LLM
        const jsonModel = getLlm().bind({
            response_format: { type: "json_object" }
        });

        const response = await jsonModel.invoke(prompt);
        const contentText = typeof response.content === "string" 
            ? response.content.trim() 
            : JSON.stringify(response.content);

        // Attempt to parse the response
        let evaluationResult;
        try {
            // Clean up any markdown blocks if the model ignored instructions
            let cleanJson = contentText;
            if (cleanJson.startsWith("```json")) {
                cleanJson = cleanJson.substring(7);
            } else if (cleanJson.startsWith("```")) {
                cleanJson = cleanJson.substring(3);
            }
            if (cleanJson.endsWith("```")) {
                cleanJson = cleanJson.slice(0, -3);
            }
            cleanJson = cleanJson.trim();
            
            evaluationResult = JSON.parse(cleanJson);
        } catch (jsonErr) {
            console.error("Failed to parse JSON response directly. Content:", contentText);
            // Fallback parsing or default object if parsing completely fails
            evaluationResult = {
                candidateName: "Unknown Candidate",
                email: "Not provided",
                phone: "Not provided",
                atsScore: 0,
                matchedTechnologies: [],
                assessmentSummary: "Failed to parse assessment results automatically. Please inspect manually."
            };
        }

        // Validate and clean up numeric score
        let score = parseInt(evaluationResult.atsScore);
        if (isNaN(score)) {
            score = 0;
        } else {
            score = Math.min(100, Math.max(0, score));
        }
        evaluationResult.atsScore = score;

        return evaluationResult;
    } catch (error) {
        console.error("Error evaluating candidate:", error);
        throw error;
    }
}