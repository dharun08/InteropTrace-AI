import { GoogleGenAI } from "@google/genai";
import { ValidationError } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function explainErrors(errors: ValidationError[], rawMessage: string): Promise<ValidationError[]> {
  if (errors.length === 0) return [];

  const prompt = `
    You are an HL7 and FHIR expert. Explain the following validation errors found in a healthcare message.
    Message:
    ${rawMessage}

    Errors:
    ${errors.map(e => `- ${e.location}: ${e.message}`).join('\n')}

    For each error, provide a concise explanation of why it is an error and how to fix it.
    Return the explanations as a JSON array of strings, in the same order as the errors provided.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: { responseMimeType: "application/json" }
    });

    const explanations = JSON.parse(response.text || "[]");
    return errors.map((e, i) => ({
      ...e,
      explanation: explanations[i] || "No explanation available."
    }));
  } catch (error) {
    console.error("Gemini Error explaining errors:", error);
    return errors;
  }
}

export async function generateClinicalStory(parsedData: any): Promise<string> {
  const prompt = `
    You are a clinical analyst. Convert the following structured healthcare message data into a human-readable "Clinical Story".
    The story should summarize who the patient is, what happened (orders, encounters), and what the results are (if any).
    Keep it professional but easy to read.

    Data:
    ${JSON.stringify(parsedData, null, 2)}

    Format the output as a clean clinical summary.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });

    return response.text || "Could not generate clinical story.";
  } catch (error) {
    console.error("Gemini Error generating story:", error);
    return "Error generating clinical story.";
  }
}
