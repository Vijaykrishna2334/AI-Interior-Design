import { GoogleGenAI, Modality, Type } from "@google/genai";

if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Generates a virtually staged image from an empty room photo and a text prompt.
 * @param base64ImageDataURL The base64 data URL of the uploaded image.
 * @param mimeType The MIME type of the uploaded image (e.g., 'image/jpeg').
 * @param prompt The user's text prompt describing the desired design.
 * @returns A promise that resolves to the base64 data URL of the generated image.
 */
export const generateStagedImage = async (
    base64ImageDataURL: string,
    mimeType: string,
    prompt: string
): Promise<string> => {
    try {
        const base64Data = base64ImageDataURL.split(',')[1];
        if (!base64Data) {
            throw new Error("Invalid base64 image data.");
        }

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image-preview',
            contents: {
                parts: [
                    {
                        inlineData: {
                            data: base64Data,
                            mimeType: mimeType,
                        },
                    },
                    {
                        text: prompt,
                    },
                ],
            },
            config: {
                responseModalities: [Modality.IMAGE, Modality.TEXT],
            },
        });
        
        for (const part of response.candidates?.[0]?.content?.parts || []) {
            if (part.inlineData) {
                const generatedBase64 = part.inlineData.data;
                const generatedMimeType = part.inlineData.mimeType;
                return `data:${generatedMimeType};base64,${generatedBase64}`;
            }
        }

        const textResponse = response.text;
        throw new Error(`The model did not return an image. Response: ${textResponse || 'No text response.'}`);

    } catch (error) {
        console.error("Error generating image with Gemini:", error);
        if (error instanceof Error) {
            throw new Error(`Failed to generate image: ${error.message}`);
        }
        throw new Error("An unknown error occurred while generating the image.");
    }
};

interface ImageInput {
    dataUrl: string;
    mimeType: string;
}

/**
 * Generates a new image by combining an original image with multiple reference designs.
 * @param originalImage The base empty room image.
 * @param referenceImages An array of previously generated designs to use as inspiration.
 * @param prompt A text prompt guiding the combination.
 * @returns A promise that resolves to the base64 data URL of the generated combined image.
 */
export const generateCombinedImage = async (
    originalImage: ImageInput,
    referenceImages: ImageInput[],
    prompt: string
): Promise<string> => {
    try {
        const parts: ({ text: string } | { inlineData: { data: string, mimeType: string }})[] = [];

        const originalBase64Data = originalImage.dataUrl.split(',')[1];
        if (!originalBase64Data) throw new Error("Invalid base64 for original image.");
        parts.push({
            inlineData: {
                data: originalBase64Data,
                mimeType: originalImage.mimeType,
            },
        });
        
        for (const refImage of referenceImages) {
            const refBase64Data = refImage.dataUrl.split(',')[1];
            if (!refBase64Data) throw new Error(`Invalid base64 for a reference image.`);
            parts.push({
                inlineData: {
                    data: refBase64Data,
                    mimeType: refImage.mimeType,
                },
            });
        }
        
        parts.push({ text: prompt });

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image-preview',
            contents: { parts },
            config: {
                responseModalities: [Modality.IMAGE, Modality.TEXT],
            },
        });
        
        for (const part of response.candidates?.[0]?.content?.parts || []) {
            if (part.inlineData) {
                const generatedBase64 = part.inlineData.data;
                const generatedMimeType = part.inlineData.mimeType;
                return `data:${generatedMimeType};base64,${generatedBase64}`;
            }
        }

        const textResponse = response.text;
        throw new Error(`The model did not return an image. Response: ${textResponse || 'No text response.'}`);

    } catch (error) {
        console.error("Error generating combined image with Gemini:", error);
        if (error instanceof Error) {
            throw new Error(`Failed to generate combined image: ${error.message}`);
        }
        throw new Error("An unknown error occurred while generating the combined image.");
    }
}

/**
 * Analyzes an image and returns a list of identifiable objects.
 * @param base64ImageDataURL The base64 data URL of the image to analyze.
 * @param mimeType The MIME type of the image.
 * @returns A promise that resolves to an array of strings describing the objects.
 */
export const analyzeImageForObjects = async (
    base64ImageDataURL: string,
    mimeType: string
): Promise<string[]> => {
    try {
        const base64Data = base64ImageDataURL.split(',')[1];
        if (!base64Data) {
            throw new Error("Invalid base64 image data.");
        }

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: {
                parts: [
                    {
                        inlineData: {
                            data: base64Data,
                            mimeType: mimeType,
                        },
                    },
                    {
                        text: 'Analyze the provided image of a room. Identify the main furniture, decor, and style elements (like "wall art", "sofa", "coffee table", "paint color", "lighting style"). Return a JSON array of short, descriptive strings for these items. Example: ["a brown leather sofa", "a round glass coffee table", "a large potted plant", "the warm lighting", "the gray wall paint"]. Only return the JSON array.',
                    },
                ],
            },
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.ARRAY,
                    items: {
                        type: Type.STRING,
                    }
                },
            },
        });
        
        const jsonText = response.text.trim();
        const detectedItems = JSON.parse(jsonText);

        if (Array.isArray(detectedItems) && detectedItems.every(item => typeof item === 'string')) {
            return detectedItems;
        }
        return [];

    } catch (error) {
        console.error("Error analyzing image for objects:", error);
        // Return empty array on failure so the UI can gracefully fall back.
        return [];
    }
};
