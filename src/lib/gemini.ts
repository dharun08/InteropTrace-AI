import Groq from "groq-sdk";
import { ValidationError } from "../types";

const groq = new Groq({
  apiKey: import.meta.env.VITE_GROQ_API_KEY,
  dangerouslyAllowBrowser: true
});

export async function explainErrors(
  errors: ValidationError[],
  rawMessage: string
): Promise<ValidationError[]> {

  if (errors.length === 0) return [];

  const prompt = `
You are an HL7 and FHIR expert. Explain the following validation errors found in a healthcare message.

Message:
${rawMessage}

Errors:
${errors.map(e => `- ${e.location}: ${e.message}`).join('\n')}

For each error:
1. Explain why the error occurs
2. Explain how to fix it

Return ONLY a JSON array of explanations in the same order.
`;

  try {

    const completion = await groq.chat.completions.create({
      model: "llama3-70b-8192",
      messages: [
        {
          role: "user",
          content: prompt
        }
      ]
    });

    const text = completion.choices[0]?.message?.content || "[]";

    let explanations: string[] = [];

    try {
      explanations = JSON.parse(text);
    } catch {
      explanations = errors.map(() => "Explanation could not be generated.");
    }

    return errors.map((e, i) => ({
      ...e,
      explanation: explanations[i] || "No explanation available."
    }));

  } catch (error) {
    console.error("Groq Error explaining errors:", error);
    return errors;
  }
}

export async function generateClinicalStory(parsedData: any): Promise<string> {

  const prompt = `
You are a clinical analyst.

Convert the following structured healthcare message data into a human-readable clinical summary.

The story should explain:
• Who the patient is
• What encounter or order occurred
• Any results or observations

Data:
${JSON.stringify(parsedData, null, 2)}

Write a professional clinical summary.
`;

  try {

    const completion = await groq.chat.completions.create({
      model: "llama3-70b-8192",
      messages: [
        {
          role: "user",
          content: prompt
        }
      ]
    });

    return completion.choices[0]?.message?.content || "Could not generate clinical story.";

  } catch (error) {
    console.error("Groq Error generating story:", error);
    return "Error generating clinical story.";
  }
}
