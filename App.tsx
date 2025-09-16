import React, { useState, useCallback, useRef, ChangeEvent, useEffect } from 'react';
import { generateStagedImage, generateCombinedImage, analyzeImageForObjects } from './services/geminiService';

// --- Helper Functions ---
const convertFileToBase64 = (file: File): Promise<{ dataUrl: string; mimeType: string }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({ dataUrl: reader.result as string, mimeType: file.type });
    };
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
};

const HISTORY_STORAGE_KEY = 'ai-interior-designer-history-v2';

// Unified type for design history
interface DesignHistoryItem {
    id: number;
    type: 'redesign' | 'combine';
    generatedImage: string;
    prompt: string;
    // Redesign specific
    originalImage?: { dataUrl: string; mimeType: string };
    colorPalette?: string;
    furnitureStyle?: string;
    lightingStyle?: string;
    // Combine specific
    referenceImage?: { dataUrl: string; mimeType: string };
    roomImage?: { dataUrl: string; mimeType: string };
}


const getHistoryFromStorage = (): DesignHistoryItem[] => {
    try {
        const storedHistory = localStorage.getItem(HISTORY_STORAGE_KEY);
        return storedHistory ? JSON.parse(storedHistory) : [];
    } catch (error) {
        console.error("Failed to parse history from localStorage", error);
        return [];
    }
};

const saveHistoryToStorage = (history: DesignHistoryItem[]) => {
    try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch (error) {
        console.error("Failed to save history to localStorage", error);
    }
};


// --- Icon Components ---
const SparklesIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.898 20.562L16.25 22.5l-.648-1.938a3.375 3.375 0 00-2.456-2.456L11.25 18l1.938-.648a3.375 3.375 0 002.456-2.456L16.25 13l.648 1.938a3.375 3.375 0 002.456 2.456L21.75 18l-1.938.648a3.375 3.375 0 00-2.456 2.456z" />
    </svg>
);
const UploadIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" /></svg>
);
const DownloadIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>
);
const RetryIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0011.664 0l3.181-3.183m-3.181-4.991v4.99" /></svg>
);
const HistoryIcon: React.FC<{ className?: string }> = ({ className }) => (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
);

// --- UI Components ---

const LoadingSpinner: React.FC = () => (
    <div className="flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 border-4 border-t-4 border-gray-200 border-t-blue-500 rounded-full animate-spin"></div>
        <p className="text-gray-500 text-center">Generating your design... <br/> This can take a moment.</p>
    </div>
);

interface ImageUploaderProps {
  uploadedImage: string | null;
  onImageSelect: (file: File) => void;
  label: string;
}
const ImageUploader: React.FC<ImageUploaderProps> = ({ uploadedImage, onImageSelect, label }) => {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) onImageSelect(e.target.files[0]);
    };
    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer.files && e.dataTransfer.files[0]) onImageSelect(e.dataTransfer.files[0]);
    };
    return (
        <div className="w-full">
            <label className="text-sm font-medium text-gray-700 mb-2 block">{label}</label>
            <div 
                className="w-full aspect-video border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center text-gray-500 hover:border-blue-500 hover:bg-blue-50 transition-colors cursor-pointer relative"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
            >
                <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/png, image/jpeg, image/webp" className="hidden" />
                {uploadedImage ? (
                    <img src={uploadedImage} alt="Uploaded room" className="w-full h-full object-contain rounded-lg" />
                ) : (
                    <div className="text-center">
                        <UploadIcon className="mx-auto h-8 w-8 text-gray-400" />
                        <p>Click to upload or drag & drop</p>
                        <p className="text-xs text-gray-400 mt-1">PNG, JPG, WEBP</p>
                    </div>
                )}
            </div>
        </div>
    );
};

interface ResultDisplayProps {
  isLoading: boolean;
  generatedImage: string | null;
  error: string | null;
  onDownload: () => void;
  onRetry: () => void;
}
const ResultDisplay: React.FC<ResultDisplayProps> = ({ isLoading, generatedImage, error, onDownload, onRetry }) => {
    return (
        <div className="w-full h-full bg-gray-900 rounded-lg flex items-center justify-center p-4 relative">
            {isLoading && <LoadingSpinner />}
            {!isLoading && error && (
                <div className="text-center p-4">
                    <h3 className="font-semibold text-lg text-red-400">Oops! Something went wrong.</h3>
                    <p className="text-sm mt-2 text-gray-400">{error}</p>
                    <button onClick={onRetry} className="mt-6 bg-blue-600 text-white font-semibold py-2 px-5 rounded-lg hover:bg-blue-700 transition-all duration-200 flex items-center gap-2 mx-auto" aria-label="Retry image generation">
                        <RetryIcon className="h-5 w-5" /><span>Try Again</span>
                    </button>
                </div>
            )}
            {!isLoading && !error && generatedImage && (
                 <>
                    <img src={generatedImage} alt="Generated interior design" className="max-w-full max-h-full object-contain rounded-md" />
                    <button onClick={onDownload} className="absolute bottom-4 right-4 bg-white/20 backdrop-blur-sm text-white font-semibold py-2 px-4 rounded-lg hover:bg-white/30 transition-all duration-200 flex items-center gap-2" aria-label="Download generated image">
                       <DownloadIcon className="h-5 w-5" /><span>Download</span>
                    </button>
                 </>
            )}
            {!isLoading && !error && !generatedImage && (
                <div className="text-center text-gray-500">
                    <SparklesIcon className="mx-auto h-12 w-12" />
                    <h2 className="mt-4 text-xl font-semibold text-gray-300">Your design will appear here</h2>
                    <p className="mt-2 text-sm">Select a mode, upload an image, and describe your vision.</p>
                </div>
            )}
        </div>
    );
};

// --- REDESIGN TAB COMPONENTS ---
const REDESIGN_PROMPT_TEMPLATE = "Ultra-realistic interior design of a [room type] inside the same consistent room with plain white walls, tiled flooring, and ceiling lights as in the reference. Do not alter the wall structure, proportions, or ceiling design. Only add [furniture], [decor], [lighting], and [style elements]. Render in photorealistic quality with natural shadows and realistic textures.";
const REDESIGN_EXAMPLE_PROMPTS = [
  { label: "Modern Living Room", value: REDESIGN_PROMPT_TEMPLATE.replace('[room type]', 'living room').replace('[furniture]', 'a plush L-shaped sofa, a minimalist oak coffee table, and a sleek media console').replace('[decor]', 'abstract art on the wall, a large potted ficus tree, and some decorative cushions').replace('[lighting]', 'a modern floor lamp beside the sofa').replace('[style elements]', 'a modern and clean aesthetic') },
  { label: "Bohemian Bedroom", value: REDESIGN_PROMPT_TEMPLATE.replace('[room type]', 'bedroom').replace('[furniture]', 'a low-profile wooden bed frame with linen bedding, rattan side tables, and a vintage dresser').replace('[decor]', 'macrame wall hangings, multiple hanging plants, and layered Persian rugs').replace('[lighting]', 'warm fairy lights and a woven pendant light').replace('[style elements]', 'a cozy Bohemian style') },
  { label: "Minimalist Office", value: REDESIGN_PROMPT_TEMPLATE.replace('[room type]', 'home office').replace('[furniture]', 'a simple white desk, an ergonomic black office chair, and floating wall shelves').replace('[decor]', 'a single piece of framed line art and a small succulent').replace('[lighting]', 'a sleek LED desk lamp').replace('[style elements]', 'a minimalist and clutter-free design') },
];
const COLOR_PALETTES = [{ value: 'warm-neutrals', label: 'Warm Neutrals (Beige, Cream, Taupe)' },{ value: 'cool-neutrals', label: 'Cool Neutrals (Gray, White, Light Blue)' },{ value: 'earth-tones', label: 'Earth Tones (Brown, Green, Terracotta)' },{ value: 'monochromatic', label: 'Monochromatic' },{ value: 'bold-and-vibrant', label: 'Bold & Vibrant' }];
const FURNITURE_STYLES = [{ value: 'modern', label: 'Modern' },{ value: 'minimalist', label: 'Minimalist' },{ value: 'scandinavian', label: 'Scandinavian' },{ value: 'industrial', label: 'Industrial' },{ value: 'bohemian', label: 'Bohemian' },{ value: 'mid-century-modern', label: 'Mid-Century Modern' }];
const LIGHTING_STYLES = [{ value: 'warm-and-cozy', label: 'Warm and Cozy' },{ value: 'bright-and-airy', label: 'Bright and Airy' },{ value: 'dramatic-and-moody', label: 'Dramatic and Moody' },{ value: 'natural-light', label: 'Natural Light' }];

const RedesignExamplePrompts: React.FC<{ onSelect: (prompt: string) => void; isLoading: boolean;}> = ({ onSelect, isLoading }) => (
    <div className="mt-2"><p className="text-xs font-medium text-gray-500 mb-2">Or try an example:</p><div className="flex flex-wrap gap-2">{REDESIGN_EXAMPLE_PROMPTS.map((p) => (<button key={p.label} onClick={() => onSelect(p.value)} disabled={isLoading} className="text-xs bg-gray-100 text-gray-700 px-2.5 py-1.5 rounded-full hover:bg-gray-200 hover:text-gray-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">{p.label}</button>))}</div></div>
);

const DesignElementsSelector: React.FC<{colorPalette: string; setColorPalette: (v: string) => void; furnitureStyle: string; setFurnitureStyle: (v:string) => void; lightingStyle: string; setLightingStyle: (v: string) => void; isLoading: boolean;}> = ({ colorPalette, setColorPalette, furnitureStyle, setFurnitureStyle, lightingStyle, setLightingStyle, isLoading}) => (
    <div><label className="text-sm font-bold text-gray-700 mb-2 block">3. Refine with design elements</label><div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><div><label htmlFor="color-palette" className="text-xs font-medium text-gray-600 mb-1 block">Color Palette</label><select id="color-palette" value={colorPalette} onChange={(e) => setColorPalette(e.target.value)} disabled={isLoading} className="w-full p-2 bg-white text-gray-900 border border-gray-300 rounded-md focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition text-sm"><option value="">Default</option>{COLOR_PALETTES.map(p => <option key={p.value} value={p.label}>{p.label}</option>)}</select></div><div><label htmlFor="furniture-style" className="text-xs font-medium text-gray-600 mb-1 block">Furniture Style</label><select id="furniture-style" value={furnitureStyle} onChange={(e) => setFurnitureStyle(e.target.value)} disabled={isLoading} className="w-full p-2 bg-white text-gray-900 border border-gray-300 rounded-md focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition text-sm"><option value="">Default</option>{FURNITURE_STYLES.map(s => <option key={s.value} value={s.label}>{s.label}</option>)}</select></div><div className="sm:col-span-2"><label htmlFor="lighting-style" className="text-xs font-medium text-gray-600 mb-1 block">Lighting Style</label><select id="lighting-style" value={lightingStyle} onChange={(e) => setLightingStyle(e.target.value)} disabled={isLoading} className="w-full p-2 bg-white text-gray-900 border border-gray-300 rounded-md focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition text-sm"><option value="">Default</option>{LIGHTING_STYLES.map(l => <option key={l.value} value={l.label}>{l.label}</option>)}</select></div></div></div>
);

// --- COMBINE TAB COMPONENTS ---
const STATIC_COMBINE_PROMPTS = ['Add the sofa','Add the coffee table','Add the fireplace','Add the large artwork','Match the lighting','Match the style','Add the plants','Add the rug','Add the wall art'];

const CombineExamplePrompts: React.FC<{prompts: string[], onSelect: (p: string) => void, isLoading: boolean, isAnalyzing: boolean}> = ({ prompts, onSelect, isLoading, isAnalyzing }) => (
    <div className="mt-2">
      <div className="flex items-center gap-2 mb-2">
        <p className="text-xs font-medium text-gray-500">Or try an example:</p>
        {isAnalyzing && <div className="w-4 h-4 border-2 border-t-2 border-gray-300 border-t-blue-500 rounded-full animate-spin"></div>}
      </div>
      <div className="flex flex-wrap gap-2">
        {(prompts.length > 0 ? prompts : STATIC_COMBINE_PROMPTS).map((p) => (
          <button key={p} onClick={() => onSelect(`Add ${p}`)} disabled={isLoading || isAnalyzing} className="text-xs bg-gray-100 text-gray-700 px-2.5 py-1.5 rounded-full hover:bg-gray-200 hover:text-gray-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
            {`Add ${p.charAt(0).toLowerCase() + p.slice(1)}`}
          </button>
        ))}
      </div>
    </div>
);

// --- HISTORY COMPONENT ---
interface DesignHistoryProps {
    history: DesignHistoryItem[];
    onLoad: (item: DesignHistoryItem) => void;
}
const DesignHistory: React.FC<DesignHistoryProps> = ({ history, onLoad }) => {
    if (history.length === 0) return null;
    return (
        <div className="mt-12"><h2 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2"><HistoryIcon className="h-6 w-6 text-gray-500" />Design History</h2><div className="flex gap-4 overflow-x-auto pb-4 -mx-4 px-4">{history.map(item => (<button key={item.id} onClick={() => onLoad(item)} className="flex-shrink-0 w-48 h-32 rounded-lg overflow-hidden group relative focus:outline-none focus:ring-4 focus:ring-blue-500 focus:ring-offset-2" aria-label={`Load design from ${new Date(item.id).toLocaleString()}`}><img src={item.generatedImage} alt="A previously generated interior design" className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110" /><div className="absolute inset-0 bg-black/20 group-hover:bg-black/40 transition-all duration-300"></div></button>))}</div></div>
    );
};


// --- Main App Component ---
export default function App() {
  const [activeTab, setActiveTab] = useState<'redesign' | 'combine'>('redesign');
  
  // Shared state
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [designHistory, setDesignHistory] = useState<DesignHistoryItem[]>([]);

  // Redesign state
  const [redesignImage, setRedesignImage] = useState<{ dataUrl: string; mimeType: string } | null>(null);
  const [redesignPrompt, setRedesignPrompt] = useState<string>('A cozy, modern living room with a gray sectional sofa, a circular wooden coffee table, a large abstract painting on the wall, and a tall potted plant in the corner.');
  const [colorPalette, setColorPalette] = useState<string>('');
  const [furnitureStyle, setFurnitureStyle] = useState<string>('');
  const [lightingStyle, setLightingStyle] = useState<string>('');
  
  // Combine state
  const [referenceImage, setReferenceImage] = useState<{ dataUrl: string; mimeType: string } | null>(null);
  const [roomImage, setRoomImage] = useState<{ dataUrl: string; mimeType: string } | null>(null);
  const [combinePrompt, setCombinePrompt] = useState<string>('');
  const [dynamicCombinePrompts, setDynamicCombinePrompts] = useState<string[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  
  useEffect(() => {
    setDesignHistory(getHistoryFromStorage());
  }, []);

  const handleImageUpload = useCallback(async (file: File, type: 'redesign' | 'reference' | 'room') => {
    try {
      const image = await convertFileToBase64(file);
      setGeneratedImage(null);
      setError(null);
      if (type === 'redesign') {
        setRedesignImage(image);
      } else if (type === 'reference') {
        setReferenceImage(image);
        setIsAnalyzing(true);
        setDynamicCombinePrompts([]);
        const analysisResults = await analyzeImageForObjects(image.dataUrl, image.mimeType);
        setDynamicCombinePrompts(analysisResults);
        setIsAnalyzing(false);
      } else if (type === 'room') {
        setRoomImage(image);
      }
    } catch (err) {
      setError("Failed to read the image file.");
      console.error(err);
      if (type === 'reference') setIsAnalyzing(false);
    }
  }, []);

  const handleGenerateRedesign = useCallback(async () => {
    if (!redesignImage) { setError("Please upload an image."); return; }
    if (!redesignPrompt.trim()) { setError("Please enter a design prompt."); return; }
    
    setIsLoading(true); setError(null); setGeneratedImage(null);

    let finalPrompt = redesignPrompt;
    if (colorPalette) finalPrompt += ` Use a ${colorPalette} color palette.`;
    if (furnitureStyle) finalPrompt += ` The furniture style should be ${furnitureStyle}.`;
    if (lightingStyle) finalPrompt += ` The lighting should be ${lightingStyle}.`;

    try {
      const resultImageUrl = await generateStagedImage(redesignImage.dataUrl, redesignImage.mimeType, finalPrompt);
      setGeneratedImage(resultImageUrl);
      const newHistoryItem: DesignHistoryItem = { id: Date.now(), type: 'redesign', originalImage: redesignImage, generatedImage: resultImageUrl, prompt: redesignPrompt, colorPalette, furnitureStyle, lightingStyle };
      const updatedHistory = [newHistoryItem, ...designHistory];
      setDesignHistory(updatedHistory);
      saveHistoryToStorage(updatedHistory);
    } catch (err) {
      console.error("Redesign Generation failed:", err);
      const message = err instanceof Error && err.message.includes("did not return an image") ? "The AI couldn't create an image from your request. Please try adjusting your prompt." : "An unexpected error occurred during image generation.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [redesignImage, redesignPrompt, colorPalette, furnitureStyle, lightingStyle, designHistory]);

  const handleGenerateCombine = useCallback(async () => {
    if (!referenceImage) { setError("Please upload a reference design image."); return; }
    if (!roomImage) { setError("Please upload an image of your room."); return; }
    if (!combinePrompt.trim()) { setError("Please describe what to add from the reference image."); return; }

    setIsLoading(true); setError(null); setGeneratedImage(null);

    const finalPrompt = `Create a new image by combining elements from two images. The first image is the target empty room. The second is a furnished reference design. Take elements described in the user prompt from the reference and place them realistically into the empty room. The final image should be a photorealistic rendering of the furnished room. Maintain the original room's structure, perspective, and lighting. User prompt: "${combinePrompt.trim()}"`;

    try {
      const resultImageUrl = await generateCombinedImage(roomImage, [referenceImage], finalPrompt);
      setGeneratedImage(resultImageUrl);
      const newHistoryItem: DesignHistoryItem = { id: Date.now(), type: 'combine', referenceImage, roomImage, generatedImage: resultImageUrl, prompt: combinePrompt };
      const updatedHistory = [newHistoryItem, ...designHistory];
      setDesignHistory(updatedHistory);
      saveHistoryToStorage(updatedHistory);
    } catch (err) {
      console.error("Combine Generation failed:", err);
      const message = err instanceof Error && err.message.includes("did not return an image") ? "The AI couldn't create an image from your request. Please try adjusting your prompt." : "An unexpected error occurred during image generation.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [referenceImage, roomImage, combinePrompt, designHistory]);

  const handleGenerate = () => {
    if (activeTab === 'redesign') handleGenerateRedesign();
    else handleGenerateCombine();
  };

  const handleDownload = useCallback(() => {
    if (!generatedImage) return;
    const link = document.createElement('a');
    link.href = generatedImage;
    link.download = `ai-interior-design-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [generatedImage]);

  const handleLoadFromHistory = useCallback((item: DesignHistoryItem) => {
    setActiveTab(item.type);
    setGeneratedImage(item.generatedImage);
    setError(null);
    setDynamicCombinePrompts([]); // Clear dynamic prompts when loading from history
    if (item.type === 'redesign') {
        setRedesignImage(item.originalImage!);
        setRedesignPrompt(item.prompt);
        setColorPalette(item.colorPalette || '');
        setFurnitureStyle(item.furnitureStyle || '');
        setLightingStyle(item.lightingStyle || '');
    } else {
        setReferenceImage(item.referenceImage!);
        setRoomImage(item.roomImage!);
        setCombinePrompt(item.prompt);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleCombineExampleSelect = (examplePrompt: string) => {
    setCombinePrompt(prev => prev.trim() === '' ? examplePrompt : `${prev.trim()}. ${examplePrompt}`);
  };

  const isGenerateDisabled = isLoading || (activeTab === 'redesign' && !redesignImage) || (activeTab === 'combine' && (!referenceImage || !roomImage));

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white/80 backdrop-blur-md border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center gap-4">
          <div className="p-2 bg-blue-500 rounded-lg"><SparklesIcon className="h-6 w-6 text-white" /></div>
          <h1 className="text-xl font-bold text-gray-900">AI Interior Designer</h1>
        </div>
      </header>

      <main className="flex-grow container mx-auto p-4 md:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 h-full">
            
            {/* Left Panel: Controls */}
            <div className="flex flex-col gap-6 p-6 bg-white rounded-xl border border-gray-200 shadow-sm">
                {/* --- TABS --- */}
                <div className="border-b border-gray-200">
                    <nav className="-mb-px flex space-x-6" aria-label="Tabs">
                        <button onClick={() => setActiveTab('redesign')} className={`${activeTab === 'redesign' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center gap-2`}>
                            <SparklesIcon className="h-5 w-5" /> Redesign Room
                        </button>
                        <button onClick={() => setActiveTab('combine')} className={`${activeTab === 'combine' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center gap-2`}>
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg>
                            Combine Images
                        </button>
                    </nav>
                </div>

                {/* --- TAB CONTENT --- */}
                {activeTab === 'redesign' ? (
                    <>
                        <ImageUploader uploadedImage={redesignImage?.dataUrl || null} onImageSelect={(file) => handleImageUpload(file, 'redesign')} label="1. Upload an empty room photo" />
                        <div>
                            <label htmlFor="prompt-redesign" className="text-sm font-medium text-gray-700 mb-2 block">2. Describe your vision</label>
                            <textarea id="prompt-redesign" rows={5} className="w-full p-3 bg-white text-gray-900 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition" placeholder="e.g., A minimalist space with a leather sofa..." value={redesignPrompt} onChange={(e) => setRedesignPrompt(e.target.value)} disabled={isLoading} />
                            <RedesignExamplePrompts onSelect={setRedesignPrompt} isLoading={isLoading} />
                        </div>
                        <DesignElementsSelector colorPalette={colorPalette} setColorPalette={setColorPalette} furnitureStyle={furnitureStyle} setFurnitureStyle={setFurnitureStyle} lightingStyle={lightingStyle} setLightingStyle={setLightingStyle} isLoading={isLoading} />
                    </>
                ) : (
                    <>
                        <ImageUploader uploadedImage={referenceImage?.dataUrl || null} onImageSelect={(file) => handleImageUpload(file, 'reference')} label="1. Upload a reference design" />
                        <ImageUploader uploadedImage={roomImage?.dataUrl || null} onImageSelect={(file) => handleImageUpload(file, 'room')} label="2. Upload Your Room" />
                        <div>
                            <label htmlFor="prompt-combine" className="text-sm font-medium text-gray-700 mb-2 block">3. Describe what to add from the reference</label>
                            <textarea id="prompt-combine" rows={4} className="w-full p-3 bg-white text-gray-900 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition" placeholder="e.g., Add the sofa from the reference image..." value={combinePrompt} onChange={(e) => setCombinePrompt(e.target.value)} disabled={isLoading} />
                            <CombineExamplePrompts prompts={dynamicCombinePrompts} onSelect={handleCombineExampleSelect} isLoading={isLoading} isAnalyzing={isAnalyzing} />
                        </div>
                    </>
                )}
                
                <button onClick={handleGenerate} disabled={isGenerateDisabled} className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white font-semibold py-3 px-4 rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-all duration-200 mt-auto">
                    {isLoading ? (<><div className="w-5 h-5 border-2 border-t-2 border-white/50 border-t-white rounded-full animate-spin"></div><span>Generating...</span></>) : (<><SparklesIcon className="h-5 w-5" /><span>Generate Design</span></>)}
                </button>
            </div>
            
            {/* Right Panel: Result */}
            <div className="min-h-[400px] lg:min-h-0">
                <ResultDisplay isLoading={isLoading} generatedImage={generatedImage} error={error} onDownload={handleDownload} onRetry={handleGenerate} />
            </div>
        </div>
        
        <DesignHistory history={designHistory} onLoad={handleLoadFromHistory} />
      </main>
    </div>
  );
}
