/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Play, Pause, Image as ImageIcon, Download, Settings, ChevronRight, CheckCircle, 
  Loader2, Volume2, VolumeX, Edit3, X, Eye, RefreshCw, AlertCircle, Copy, Check, 
  Share2, Music, Mic, Video, Film, Layers 
} from 'lucide-react';
import { motion } from "motion/react";
import { GoogleGenAI, Type, Modality } from "@google/genai";

// Initialize AI SDK
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

// -------------------------
// Helper API Functions
// -------------------------

const createWavFromBase64Array = (base64Array: string[], sampleRate = 24000) => {
  let totalLength = 0;
  const buffers: Uint8Array[] = [];
  
  for (const b64 of base64Array) {
    if(!b64) continue;
    const binaryString = atob(b64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
    totalLength += bytes.length;
    buffers.push(bytes);
  }

  if(totalLength === 0) return null;

  const buffer = new ArrayBuffer(44 + totalLength);
  const view = new DataView(buffer);
  const writeString = (v: DataView, o: number, s: string) => { for (let i=0; i<s.length; i++) v.setUint8(o+i, s.charCodeAt(i)); };

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + totalLength, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); 
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); 
  view.setUint16(32, 2, true); 
  view.setUint16(34, 16, true); 
  writeString(view, 36, 'data');
  view.setUint32(40, totalLength, true);

  const pcmData = new Uint8Array(buffer, 44);
  let offset = 0;
  for(const b of buffers) {
      pcmData.set(b, offset);
      offset += b.length;
  }
  
  return URL.createObjectURL(new Blob([view], { type: 'audio/wav' }));
};

const drawImageWithBlurBg = (ctx: CanvasRenderingContext2D, img: HTMLImageElement | HTMLVideoElement, x: number, y: number, w: number, h: number, isThumbnail = false) => {
  if (!img) return;
  const imgW = (img as HTMLVideoElement).videoWidth || (img as HTMLImageElement).width;
  const imgH = (img as HTMLVideoElement).videoHeight || (img as HTMLImageElement).height;
  if (!imgW || !imgH) return;
  
  const imgRatio = imgW / imgH;
  const canvasRatio = w / h;

  ctx.save();
  ctx.globalAlpha = 0.8;
  ctx.filter = isThumbnail ? 'blur(20px) brightness(1.2) saturate(1.5)' : 'blur(40px) brightness(0.5)';
  let bgW, bgH, bgX, bgY;
  if (imgRatio < canvasRatio) { bgW = w; bgH = w / imgRatio; bgX = x; bgY = y + (h - bgH) / 2; }
  else { bgH = h; bgW = h * imgRatio; bgX = x + (w - bgW) / 2; bgY = y; }
  ctx.drawImage(img, bgX, bgY, bgW, bgH);
  ctx.restore();

  ctx.save();
  ctx.filter = isThumbnail ? 'brightness(1.1) contrast(1.15) saturate(1.3)' : 'brightness(1.05) contrast(1.05) saturate(1.1)'; 
  let fgW, fgH, fgX, fgY;
  if (imgRatio > canvasRatio) { fgW = w; fgH = w / imgRatio; fgX = x; fgY = y + (h - fgH) / 2; }
  else { fgH = h; fgW = h * imgRatio; fgY = y; fgX = x + (w - fgW) / 2; }
  ctx.drawImage(img, fgX, fgY, fgW, fgH);
  ctx.restore();
};

const loadCanvasImage = (src: string): Promise<HTMLImageElement | null> => {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image(); img.crossOrigin = "Anonymous";
    img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src;
  });
};

const compositeThumbnail = async (imgSrc: string, text: string, ratio: string, genre: string) => {
    const canvas = document.createElement('canvas');
    let canvasW = ratio === '16:9' ? 1280 : ratio === '1:1' ? 1080 : 720;
    let canvasH = ratio === '16:9' ? 720 : ratio === '1:1' ? 1080 : 1280;
    canvas.width = canvasW; canvas.height = canvasH;
    const ctx = canvas.getContext('2d')!;
    
    const img = await loadCanvasImage(imgSrc);
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, canvasW, canvasH);
    if (img) drawImageWithBlurBg(ctx, img, 0, 0, canvasW, canvasH, true);
    
    // Top Dark Gradient
    const topGrad = ctx.createLinearGradient(0, 0, 0, canvasH * 0.4);
    topGrad.addColorStop(0, 'rgba(0,0,0,0.9)');
    topGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topGrad; ctx.fillRect(0, 0, canvasW, canvasH * 0.4);

    ctx.font = '900 85px "Inter", sans-serif'; 
    ctx.textAlign = 'center';

    const words = text.split(' ');
    const lines = [];
    let currentLine = '';
    const maxTextWidth = canvasW * 0.9;

    words.forEach(word => {
        let testLine = currentLine + word + ' ';
        if (ctx.measureText(testLine).width > maxTextWidth && currentLine.length > 0) {
            lines.push(currentLine.trim());
            currentLine = word + ' ';
        } else {
            currentLine = testLine;
        }
    });
    lines.push(currentLine.trim());

    let textY = 130; 
    const lineHeight = 110;

    lines.forEach((line) => {
        let gradient: CanvasGradient;
        
        if (genre === 'medical') {
            gradient = ctx.createLinearGradient(0, textY - 80, 0, textY + 20);
            gradient.addColorStop(0, '#fef08a');
            gradient.addColorStop(0.5, '#fde047');
            gradient.addColorStop(1, '#eab308');

            ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 15; ctx.shadowOffsetX = 6; ctx.shadowOffsetY = 6;
            ctx.strokeStyle = '#6b21a8';
            ctx.lineWidth = 26; ctx.lineJoin = 'round';
            ctx.strokeText(line, canvasW / 2, textY);
            
            ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6;
            ctx.strokeText(line, canvasW / 2, textY);

            ctx.fillStyle = gradient; 
            ctx.fillText(line, canvasW / 2, textY);
        } else {
            gradient = ctx.createLinearGradient(0, textY - 80, 0, textY + 20);
            gradient.addColorStop(0, '#fef08a'); 
            gradient.addColorStop(0.5, '#fde047'); 
            gradient.addColorStop(1, '#ea580c'); 

            ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 15; ctx.shadowOffsetX = 8; ctx.shadowOffsetY = 8;
            ctx.strokeStyle = '#000000'; ctx.lineWidth = 28; ctx.lineJoin = 'round';
            ctx.strokeText(line, canvasW / 2, textY);
            
            ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10;
            ctx.strokeText(line, canvasW / 2, textY);

            ctx.fillStyle = gradient; 
            ctx.fillText(line, canvasW / 2, textY);
        }
        
        textY += lineHeight;
    });

    if (genre === 'medical') {
        const badgeY = textY + 20;
        ctx.font = '900 65px "Arial Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 10; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 4;
        
        ctx.strokeStyle = '#450a0a'; ctx.lineWidth = 18; ctx.lineJoin = 'round';
        ctx.strokeText("BEFORE", canvasW * 0.25, badgeY);
        ctx.fillStyle = '#ffffff'; ctx.fillText("BEFORE", canvasW * 0.25, badgeY);
        
        ctx.strokeStyle = '#064e3b'; ctx.lineWidth = 18;
        ctx.strokeText("AFTER", canvasW * 0.75, badgeY);
        ctx.fillStyle = '#4ade80'; ctx.fillText("AFTER", canvasW * 0.75, badgeY);
    }
    
    return canvas.toDataURL('image/jpeg', 0.95);
};

const drawKineticPopText = (ctx: CanvasRenderingContext2D, text: string, centerX: number, y: number, scaleValue: number, maxWidth = 680) => {
  if (!text) return;
  const parts = text.split('*');
  let totalWidth = 0;
  
  ctx.font = '900 70px "Inter", sans-serif';
  parts.forEach(part => totalWidth += ctx.measureText(part).width);
  let baseScale = totalWidth > maxWidth ? maxWidth / totalWidth : 1;
  let finalScale = baseScale * scaleValue;

  ctx.save(); ctx.translate(centerX, y); ctx.scale(finalScale, finalScale);
  let currentX = -totalWidth / 2; ctx.textAlign = 'left'; 
  
  parts.forEach((part, idx) => {
      ctx.font = '900 70px "Inter", sans-serif';
      ctx.fillStyle = idx % 2 !== 0 ? '#10b981' : '#ffffff'; 
      ctx.shadowColor = "rgba(0, 0, 0, 1)"; ctx.shadowBlur = 15; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 4;
      ctx.strokeStyle = '#000000'; ctx.lineWidth = 14; ctx.lineJoin = 'round';
      ctx.strokeText(part, currentX, 0); ctx.fillText(part, currentX, 0);
      currentX += ctx.measureText(part).width;
  });
  ctx.restore();
};

const setupAudioEffects = (audioCtx: AudioContext) => {
    const filter = audioCtx.createBiquadFilter(); filter.type = 'highshelf'; filter.frequency.value = 4000; filter.gain.value = 6.0;
    const gainNode = audioCtx.createGain(); gainNode.gain.value = 2.0; 
    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-20, audioCtx.currentTime); compressor.ratio.setValueAtTime(8, audioCtx.currentTime);
    return { filter, gainNode, compressor };
};

const playWhooshSFX = (audioCtx: AudioContext, dest: AudioNode) => {
    try {
        const bufferSize = audioCtx.sampleRate * 0.6;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        const noise = audioCtx.createBufferSource(); noise.buffer = buffer;
        const filter = audioCtx.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = 1;
        const gain = audioCtx.createGain();
        noise.connect(filter); filter.connect(gain); gain.connect(dest);
        
        const now = audioCtx.currentTime;
        filter.frequency.setValueAtTime(200, now); filter.frequency.exponentialRampToValueAtTime(3000, now + 0.3); filter.frequency.exponentialRampToValueAtTime(200, now + 0.6);
        gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.1, now + 0.3); gain.gain.linearRampToValueAtTime(0, now + 0.6);
        noise.start(now); noise.stop(now + 0.6);
    } catch(e) {}
};

const createAmbientBGM = (audioCtx: AudioContext, destination: AudioNode, genre: string) => {
  const masterGain = audioCtx.createGain();
  masterGain.gain.value = 0.05; masterGain.connect(destination);

  let freqs = [130.81, 164.81, 196.00, 246.94]; let oscType = 'sine' as OscillatorType;
  if (genre === 'ghost') { freqs = [65.41, 69.30, 98.00, 103.83]; oscType = 'sawtooth'; masterGain.gain.value = 0.03; } 
  else if (genre === 'fairytale') { freqs = [523.25, 659.25, 783.99, 1046.50]; masterGain.gain.value = 0.04; } 
  else if (genre === 'animal') { freqs = [41.20, 55.00, 73.42]; oscType = 'square'; masterGain.gain.value = 0.02; }

  const oscillators: { osc: OscillatorNode, lfo: OscillatorNode }[] = [];
  freqs.forEach(f => {
    const osc = audioCtx.createOscillator(); osc.type = oscType; osc.frequency.value = f;
    const lfo = audioCtx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = genre === 'ghost' ? 0.3 : (genre === 'animal' ? 0.5 : 0.1 + (Math.random() * 0.1)); 
    const lfoGain = audioCtx.createGain(); lfoGain.gain.value = genre === 'ghost' ? 0.15 : (genre === 'animal' ? 0.1 : 0.06);
    lfo.connect(lfoGain.gain); osc.connect(lfoGain); lfoGain.connect(masterGain);
    osc.start(); lfo.start(); oscillators.push({ osc, lfo });
  });
  return { stop: () => { oscillators.forEach(o => { o.osc.stop(); o.lfo.stop(); }); masterGain.disconnect(); } };
};

export default function App() {
  const [step, setStep] = useState(1); 
  const [formData, setFormData] = useState({ 
      prompt: '', duration: '1', ratio: '9:16', voice: 'm1', genre: 'medical', visualStyle: 'realistic'
  });
  const [scriptData, setScriptData] = useState<any>(null);
  const [scriptScenes, setScriptScenes] = useState<any[]>([]);
  const [videoCaption, setVideoCaption] = useState("");
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  
  const [processingIndex, setProcessingIndex] = useState(0);
  const [generatedAssets, setGeneratedAssets] = useState<any>({});
  const [isStep3Complete, setIsStep3Complete] = useState(false);
  
  const [fullAudioUrl, setFullAudioUrl] = useState<string | null>(null);
  const [isGeneratingFullAudio, setIsGeneratingFullAudio] = useState(false);
  
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null); 
  const [isRegeneratingThumbnail, setIsRegeneratingThumbnail] = useState(false);
  const [copiedStates, setCopiedStates] = useState<any>({});
  
  const [isCombining, setIsCombining] = useState(false);
  const [combineProgress, setCombineProgress] = useState(0);
  const [combinedVideoUrl, setCombinedVideoUrl] = useState<string | null>(null);
  const [combinedVideoExt, setCombinedVideoExt] = useState('mp4'); 
  const [previewScene, setPreviewScene] = useState<any>(null);

  const playingAudioRef = useRef<HTMLAudioElement | null>(null);

  const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 720 1280"><rect width="720" height="1280" fill="#111827"/><text x="360" y="600" font-family="sans-serif" font-size="40" fill="#ef4444" text-anchor="middle">Failed</text></svg>`;
  const fallbackImageSrc = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(fallbackSvg)}`;

  const voices = [
    { id: 'm1', name: 'ကိုအောင် (Angry)', aiVoice: 'Fenrir' }, { id: 'm2', name: 'ကိုထက် (Narrator)', aiVoice: 'Puck' },
    { id: 'm3', name: 'ကိုဇော် (Calm)', aiVoice: 'Charon' }, { id: 'f1', name: 'မဆု (Energetic)', aiVoice: 'Kore' },
    { id: 'f2', name: 'မနှင်း (Story)', aiVoice: 'Aoede' }, { id: 'f3', name: 'မအေး (Soft)', aiVoice: 'Leda' },
  ];

  const genres = [
    { id: 'medical', name: 'ကျန်းမာရေး / ဆေးမီးတို', prompt: 'Myanmar traditional medicine (ဆေးမီးတို). Focus explicitly on herbal remedies, leaves, roots, how to formulate them, usage, and curing the disease. Logical flow: Problem -> Ingredients -> Formulation -> Cure.' },
    { id: 'ghost', name: 'သရဲ / ထိတ်လန့်ဖွယ်', prompt: 'Horror/Ghost story. Spooky storyteller persona. Include scary, suspenseful tone. Logical flow: Creepy introduction -> Strange event occurs -> Rising fear/tension -> Terrifying climax. Keep the story highly engaging.' },
    { id: 'fairytale', name: 'ပုံပြင် / ဒဏ္ဍာရီ', prompt: 'Fairy tale or myth. Magical, storytelling tone. Once upon a time style. Logical flow: Introduction to the magical world/character -> A conflict or journey begins -> Magical resolution.' },
    { id: 'animal', name: 'တိရစ္ဆာန်အမြင် (POV)', prompt: 'Angry Animal POV. The viewer IS the specific animal mentioned in the topic. Write in FIRST-PERSON from that specific animal\'s perspective. Very aggressive, territorial. Include animal sound effects. Logical flow: Scene 1 (Watching/Staring/Warning) -> Middle Scenes (Threat appears, anger builds up, creeping closer) -> Final Scenes (Fast chasing, sudden lunging attack at the viewer).' },
  ];

  const stopCurrentAudio = () => { 
    if (playingAudioRef.current) { playingAudioRef.current.pause(); playingAudioRef.current = null; } 
  };

  const openPreview = (scene: any) => {
    stopCurrentAudio(); 
    setPreviewScene(scene);
  };
  const closePreview = () => { setPreviewScene(null); };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedStates((prev: any) => ({...prev, [id]: true})); 
    setTimeout(() => setCopiedStates((prev: any) => ({...prev, [id]: false})), 2000);
  };

  const generateScriptData = async () => {
    stopCurrentAudio(); setIsGeneratingScript(true);
    try {
      const dur = parseFloat(formData.duration);
      let sceneCount = Math.floor((dur * 60) / 5); 

      const selGenre = genres.find(g => g.id === formData.genre);
      const isCartoon = formData.visualStyle === 'cartoon';
      
      const sysPrompt = `You are an expert viral scriptwriter and AI video prompt engineer.
      GENRE: ${selGenre?.prompt}
      TARGET DURATION: ${dur} minutes.
      SCENES: Exactly ${sceneCount} scenes. Each scene is a 5-second video clip.
      VISUAL STYLE: ${isCartoon ? '3D Cartoon / Pixar Animation Style, vibrant colors' : 'Photorealistic, cinematic, highly detailed'}.
      
      CRITICAL VIRAL RULES:
      1. LANGUAGES: 'spokenBurmese' (Native, natural flow) and 'subtitleEnglish'.
      2. STORY FLOW & HOOK: Scene 1 MUST start with a strong "Curiosity Gap". NO greetings. The story MUST flow logically from beginning to end with rising tension/interest.
      3. SEAMLESS LOOP: The final scene's spoken text MUST end mid-sentence so it loops back perfectly into Scene 1.
      4. CHARACTER & BACKGROUND CONSISTENCY: Invent a highly specific "Master Setting & Character Description". Paste this EXACT same prefix at the beginning of EVERY 'imagePrompt' and 'videoPrompt'.
      5. AUDIO PACING: Use commas and periods properly in 'spokenBurmese'.
      6. IF ANIMAL POV: NEVER mention the animal's name. Describe eyes/POV.
      7. THUMBNAIL: Create a high-engagement thumbnail prompt and text.
      Format output as JSON.`;
      
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Topic: ${formData.prompt}`,
        config: {
          systemInstruction: sysPrompt,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.INTEGER },
                    spokenBurmese: { type: Type.STRING },
                    subtitleEnglish: { type: Type.STRING },
                    imagePrompt: { type: Type.STRING },
                    videoPrompt: { type: Type.STRING }
                  }
                }
              },
              caption: { type: Type.STRING },
              thumbnailPrompt: { type: Type.STRING },
              thumbnailText: { type: Type.STRING }
            }
          }
        }
      });

      const data = JSON.parse(response.text || "{}");
      if (!data.scenes || data.scenes.length === 0) throw new Error("Empty scenes");
      setScriptData(data); setScriptScenes(data.scenes); setVideoCaption(data.caption || ""); setStep(2);
    } catch (e) { 
        console.error(e);
        alert("Script ဖန်တီးရာတွင် အခက်အခဲရှိပါသည်။ Topic ကို ပြောင်းလဲရေးသားကြည့်ပါ။"); 
    }
    setIsGeneratingScript(false);
  };

  const generateAudioBase64 = async (text: string, voiceId: string) => {
    try {
      const selectedVoice = voices.find(v => v.id === voiceId)?.aiVoice || 'Kore';
      const cleanText = text.replace(/[*#_\[\]"':;()]/g, '').trim(); 
      if (!cleanText) return null;

      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-tts-preview",
        contents: [{ parts: [{ text: cleanText }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: selectedVoice }
            }
          }
        }
      });

      return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
    } catch (e) { 
        console.error("Audio API Error:", e);
        return null; 
    }
  };

  const generateImage = async (prompt: string, ratio: string) => {
    try {
      let styleAppend = formData.visualStyle === 'cartoon' ? '3D Pixar Disney Animation style, cute cartoon, highly stylized, vibrant colors, extremely bright lighting' : 'PHOTOREALISTIC, 8k, highly detailed, lifelike, bright cinematic lighting';
      if (formData.genre === 'animal') styleAppend += ', GoPro POV, extreme first-person perspective through eyes, action camera view';
      
      const finalPrompt = `[${ratio === '9:16' ? 'VERTICAL 9:16' : '1:1'}]. ${prompt}. ${styleAppend}. No text.`;
      
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ text: finalPrompt }],
        config: {
          imageConfig: {
            aspectRatio: ratio === '9:16' ? "9:16" : "1:1"
          }
        }
      });

      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          return `data:image/png;base64,${part.inlineData.data}`;
        }
      }
      return null;
    } catch (e) { 
        console.error("Image generation error:", e);
        return null; 
    }
  };

  const testVoice = async (id: string) => {
    stopCurrentAudio();
    setPlayingVoice(id);
    const tempAudio = new Audio();
    playingAudioRef.current = tempAudio;
    try {
        const b64 = await generateAudioBase64("မင်္ဂလာပါ။ ဤအသံသည် အသံစမ်းသပ်မှုဖြစ်ပါသည်။", id);
        if (b64) {
            const audioUrl = createWavFromBase64Array([b64]);
            if (!audioUrl) throw new Error("Decode failed");
            tempAudio.src = audioUrl;
            tempAudio.onended = () => setPlayingVoice(null);
            await tempAudio.play();
        } else {
            setPlayingVoice(null);
        }
    } catch (error) {
        console.error(error);
        setPlayingVoice(null);
    }
  };

  const handleStartGeneration = async () => {
    setStep(3); setProcessingIndex(0); setIsStep3Complete(false); setGeneratedAssets({}); setFullAudioUrl(null); setCombinedVideoUrl(null); setThumbnailUrl(null);

    const combinedScript = scriptScenes.map(s => s.spokenBurmese || s.text).join(' ');
    setIsGeneratingFullAudio(true);
    generateAudioBase64(combinedScript, formData.voice).then(b64 => {
        if (b64) setFullAudioUrl(createWavFromBase64Array([b64]));
        setIsGeneratingFullAudio(false);
    });

    generateImage(scriptData?.thumbnailPrompt || "Dramatic cinematic shot", formData.ratio).then(url => { 
        if (url) compositeThumbnail(url, scriptData?.thumbnailText || "အံ့မခန်း!", formData.ratio, formData.genre).then(setThumbnailUrl);
    });

    const currentAssets: any = {};
    for (let i = 0; i < scriptScenes.length; i++) {
       setProcessingIndex(i); 
       const scene = scriptScenes[i];
       const imgUrl = await generateImage(scene.imagePrompt, formData.ratio);
       currentAssets[scene.id] = { imageUrl: imgUrl };
       setGeneratedAssets({ ...currentAssets });
    }
    
    setProcessingIndex(scriptScenes.length); setIsStep3Complete(true);
  };

  const handleRegenerateFullAudio = async () => {
      stopCurrentAudio(); setIsGeneratingFullAudio(true); setFullAudioUrl(null);
      const combinedScript = scriptScenes.map(s => s.spokenBurmese || s.text).join(' ');
      const b64 = await generateAudioBase64(combinedScript, formData.voice);
      if (b64) setFullAudioUrl(createWavFromBase64Array([b64]));
      setIsGeneratingFullAudio(false);
  };

  const handleRegenerateAsset = async (sceneBy: any) => {
    setGeneratedAssets((prev: any) => ({...prev, [sceneBy.id]: { ...prev[sceneBy.id], isRegenImg: true }}));
    const newUrl = await generateImage(sceneBy.imagePrompt, formData.ratio);
    setGeneratedAssets((prev: any) => ({...prev, [sceneBy.id]: { ...prev[sceneBy.id], imageUrl: newUrl || prev[sceneBy.id]?.imageUrl, isRegenImg: false }}));
  };

  const handleCombineAndDownload = async () => {
    if (!fullAudioUrl) return alert("အသံဖိုင် ဖန်တီးဆဲဖြစ်ပါသည်။");
    if (combinedVideoUrl) { 
      const a = document.createElement('a'); a.href = combinedVideoUrl; a.download = `ViralVideo.${combinedVideoExt}`; a.click(); 
      return; 
    }
    
    setIsCombining(true); stopCurrentAudio();
    try {
      const audio = new Audio(fullAudioUrl);
      await new Promise(r => { audio.onloadedmetadata = r; });
      
      const totalAudioDurationMs = (audio.duration * 1000);
      const exactSceneDurationMs = totalAudioDurationMs / scriptScenes.length;

      const canvas = document.createElement('canvas');
      let canvasW = formData.ratio === '16:9' ? 1280 : formData.ratio === '1:1' ? 1080 : 720;
      let canvasH = formData.ratio === '16:9' ? 720 : formData.ratio === '1:1' ? 1080 : 1280;
      canvas.width = canvasW; canvas.height = canvasH;
      const ctx = canvas.getContext('2d')!;
      const stream = canvas.captureStream(30); 
      
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const dest = audioCtx.createMediaStreamDestination();
      const bgmNode = createAmbientBGM(audioCtx, dest, formData.genre);
      
      const source = audioCtx.createMediaElementSource(audio); 
      const { filter, gainNode, compressor } = setupAudioEffects(audioCtx);
      source.connect(filter); filter.connect(gainNode); gainNode.connect(compressor); compressor.connect(dest);
      
      let mimeType = 'video/webm; codecs=vp8,opus';
      if (MediaRecorder.isTypeSupported('video/mp4')) mimeType = 'video/mp4';
      
      const recorder = new MediaRecorder(new MediaStream([...stream.getTracks(), ...dest.stream.getTracks()]), { mimeType });
      const chunks: any[] = []; recorder.ondataavailable = e => chunks.push(e.data);
      
      const exportPromise = new Promise(resolve => { 
          recorder.onstop = () => { 
              setCombinedVideoUrl(URL.createObjectURL(new Blob(chunks, { type: mimeType }))); 
              resolve(null); 
          }; 
      });
      
      recorder.start();
      audio.play();
      
      for (let i = 0; i < scriptScenes.length; i++) {
        setCombineProgress(i + 1); 
        const scene = scriptScenes[i]; 
        const asset = generatedAssets[scene.id];
        const visualElement = await loadCanvasImage(asset?.imageUrl || fallbackImageSrc);
        const sceneStartTime = Date.now(); 
        const captionChunks = (scene.subtitleEnglish || '').split(' ').reduce((acc: string[], val, idx, arr) => { if (idx % 2 === 0) acc.push(arr.slice(idx, idx + 2).join(' ')); return acc; }, []);
        
        if (i > 0) playWhooshSFX(audioCtx, dest);

        const renderLoop = setInterval(() => {
          const elapsed = Date.now() - sceneStartTime;
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height); 
          if (visualElement) drawImageWithBlurBg(ctx, visualElement, 0, 0, canvas.width, canvas.height);

          const chunkDuration = exactSceneDurationMs / (captionChunks.length || 1);
          const cIdx = Math.min(Math.floor(elapsed / chunkDuration), captionChunks.length - 1);
          if (captionChunks[cIdx]) drawKineticPopText(ctx, captionChunks[cIdx], canvas.width / 2, canvas.height * 0.7, 1.0, canvas.width - 40);
        }, 1000 / 30);
        
        await new Promise(r => setTimeout(r, exactSceneDurationMs));
        clearInterval(renderLoop); 
      }
      
      bgmNode.stop(); audio.pause(); recorder.stop(); 
      await exportPromise; audioCtx.close();
    } catch (err) { console.error(err); }
    setIsCombining(false);
  };

  const cleanTextForUI = (t: string) => (t || '').replace(/\*/g, '');

  return (
    <div className="min-h-screen bg-gray-900 text-white p-4 md:p-6 font-sans selection:bg-purple-500/30">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-8 pb-4 border-b border-gray-800">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-purple-600 rounded-lg shadow-lg shadow-purple-900/20">
              <Film className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-black italic tracking-tighter bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-500 uppercase">Viral AI Video Studio</h1>
          </div>
        </div>

        {step === 1 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-gray-800 rounded-2xl p-8 border border-gray-700/50 space-y-6 shadow-2xl overflow-hidden relative">
            <div className="absolute top-0 right-0 w-96 h-96 bg-purple-600/5 rounded-full blur-[100px] -mr-48 -mt-48" />

            <div className="space-y-4">
              <label className="text-xs font-black uppercase tracking-widest text-gray-500">Video Topic</label>
              <textarea 
                className="w-full bg-gray-900/50 border border-gray-700 rounded-xl p-4 text-white placeholder:text-gray-600 focus:ring-2 focus:ring-purple-500/50 outline-none transition text-lg leading-relaxed shadow-inner" 
                rows={3} 
                value={formData.prompt} 
                onChange={(e) => setFormData({...formData, prompt: e.target.value})} 
                placeholder="What is your video about? (e.g., A scary ghost story in an old village...)" 
              />
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <label className="text-xs font-black uppercase tracking-widest text-gray-500">Genre</label>
                <select className="w-full bg-gray-900 border border-gray-700 rounded-xl p-4 outline-none appearance-none cursor-pointer hover:bg-gray-850 transition" value={formData.genre} onChange={(e) => setFormData({...formData, genre: e.target.value})}>
                  {genres.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
              <div className="space-y-4">
                 <label className="text-xs font-black uppercase tracking-widest text-gray-500">Visual Style</label>
                 <div className="flex gap-4">
                    {['realistic', 'cartoon'].map(style => (
                      <button 
                        key={style}
                        onClick={() => setFormData({...formData, visualStyle: style})}
                        className={`flex-1 p-4 rounded-xl border transition-all capitalize font-bold ${formData.visualStyle === style ? 'bg-purple-600 border-purple-500 text-white shadow-lg' : 'bg-gray-900 border-gray-700 text-gray-500 hover:border-gray-600'}`}
                      >
                        {style}
                      </button>
                    ))}
                 </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6">
                <div className="space-y-4">
                  <label className="text-xs font-black uppercase tracking-widest text-gray-500">Duration</label>
                  <select className="w-full bg-gray-900 border border-gray-700 rounded-xl p-4 outline-none" value={formData.duration} onChange={(e) => setFormData({...formData, duration: e.target.value})}>
                    <option value="1">1 Minute</option><option value="3">3 Minutes</option><option value="5">5 Minutes</option>
                  </select>
                </div>
                <div className="space-y-4">
                  <label className="text-xs font-black uppercase tracking-widest text-gray-500">Ratio</label>
                  <select className="w-full bg-gray-900 border border-gray-700 rounded-xl p-4 outline-none" value={formData.ratio} onChange={(e) => setFormData({...formData, ratio: e.target.value})}>
                    <option value="9:16">Vertical (TikTok)</option><option value="1:1">Square (IG)</option>
                  </select>
                </div>
            </div>

            <div className="space-y-4">
              <label className="text-xs font-black uppercase tracking-widest text-gray-500">Voice Persona</label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {voices.map(v => (
                  <div 
                    key={v.id} 
                    onClick={() => setFormData({...formData, voice: v.id})}
                    className={`flex justify-between items-center p-4 rounded-xl border transition-all group cursor-pointer ${formData.voice === v.id ? 'bg-purple-600/20 border-purple-500' : 'bg-gray-900 border-gray-700 hover:border-gray-600'}`}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setFormData({...formData, voice: v.id}); e.preventDefault(); } }}
                  >
                    <span className={`text-sm font-bold ${formData.voice === v.id ? 'text-white' : 'text-gray-500'}`}>{v.name}</span>
                    <button onClick={(e) => { e.stopPropagation(); testVoice(v.id); }} className="hover:scale-110 transition active:scale-95">
                      {playingVoice === v.id ? <Volume2 className="w-4 h-4 text-purple-400 animate-pulse"/> : <Play className="w-4 h-4 text-gray-600 group-hover:text-purple-400"/>}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button 
              onClick={generateScriptData} 
              disabled={isGeneratingScript || !formData.prompt} 
              className="w-full bg-gradient-to-r from-purple-600 to-pink-600 py-6 rounded-2xl font-black uppercase tracking-[0.1em] flex justify-center items-center gap-3 mt-8 hover:brightness-110 disabled:opacity-50 transition-all shadow-xl active:scale-[0.98]"
            >
              {isGeneratingScript ? <Loader2 className="w-6 h-6 animate-spin" /> : <Edit3 className="w-6 h-6" />} Generate AI Viral Script
            </button>
          </motion.div>
        )}

        {step === 2 && (
          <div className="bg-gray-800 rounded-3xl p-8 border border-gray-700 space-y-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-black text-white flex items-center gap-3">
                <CheckCircle className="text-green-500 w-8 h-8" />
                Script Ready ({scriptScenes.length} Scenes)
              </h2>
            </div>
            <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-4 scrollbar-thin scrollbar-thumb-gray-700">
              {scriptScenes.map((s, i) => (
                <div key={s.id} className="bg-gray-900 p-6 rounded-2xl border border-gray-700/50 space-y-4">
                  <span className="text-[10px] font-black uppercase tracking-widest bg-purple-600/30 text-purple-400 px-3 py-1 rounded-full">Scene {i + 1}</span>
                  <p className="text-lg text-white font-medium leading-relaxed">{cleanTextForUI(s.spokenBurmese || s.text)}</p>
                  <div className="bg-black/50 p-4 rounded-xl border border-white/5">
                    <p className="text-xs text-yellow-500/80 font-mono tracking-tight">{cleanTextForUI(s.subtitleEnglish)}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-4 pt-6">
              <button onClick={() => setStep(1)} className="px-8 py-5 bg-gray-700 hover:bg-gray-600 transition rounded-2xl font-black text-sm uppercase tracking-widest">Back</button>
              <button onClick={handleStartGeneration} className="flex-1 bg-green-600 hover:bg-green-500 transition py-5 rounded-2xl font-black uppercase tracking-widest text-lg shadow-xl shadow-green-900/20 active:scale-[0.98]">Generate Assets</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-8 pb-24">
            <div className={`p-6 rounded-2xl border flex items-center gap-4 font-black uppercase tracking-widest transition-all ${isStep3Complete ? 'bg-green-600 text-white border-green-500' : 'bg-purple-600 text-white border-purple-500'}`}>
              {isStep3Complete ? <CheckCircle /> : <Loader2 className="animate-spin" />}
              {isStep3Complete ? 'Assets Generated' : `Creating Scene ${processingIndex + 1}/${scriptScenes.length}`}
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {scriptScenes.map((scene, index) => {
                const asset = generatedAssets[scene.id];
                const status = index < processingIndex ? 'done' : index === processingIndex && !isStep3Complete ? 'processing' : 'waiting';
                
                return (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    key={scene.id} 
                    className={`group relative aspect-[9/16] bg-gray-800 rounded-3xl overflow-hidden border transition-all duration-500 ${status === 'processing' ? 'ring-4 ring-purple-600 border-transparent' : 'border-gray-700'}`}
                  >
                    {status === 'done' || (isStep3Complete && index === processingIndex) ? (
                      <>
                        <img src={asset?.imageUrl || fallbackImageSrc} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                        
                        <div className="absolute top-4 left-4 z-10">
                          <span className="text-[10px] font-black uppercase tracking-widest bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10">Scene {index + 1}</span>
                        </div>

                        <div className="absolute inset-0 flex items-center justify-center gap-4 opacity-0 group-hover:opacity-100 translate-y-4 group-hover:translate-y-0 transition-all">
                          <button onClick={() => openPreview(scene)} className="p-4 bg-white text-black rounded-full shadow-2xl hover:scale-110 transition"><Eye /></button>
                          <button onClick={() => handleRegenerateAsset(scene)} className="p-4 bg-purple-600 text-white rounded-full shadow-2xl hover:scale-110 transition"><RefreshCw className={asset?.isRegenImg ? 'animate-spin' : ''} /></button>
                        </div>
                      </>
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-gray-600">
                        {status === 'processing' ? <Loader2 className="w-12 h-12 animate-spin text-purple-600" /> : <ImageIcon className="w-12 h-12 opacity-20" />}
                        <span className="text-[10px] font-black tracking-[0.2em] uppercase">{status}</span>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>

            {isStep3Complete && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
                <div className="bg-gradient-to-br from-purple-900/40 to-indigo-900/40 rounded-3xl p-10 border border-white/10 text-center space-y-6">
                    <h3 className="text-3xl font-black tracking-tighter">Everything Is Ready.</h3>
                    <p className="text-gray-400 max-w-xl mx-auto font-medium">Click below to combine all characters, audio, and visual effects into a high-quality viral video.</p>
                    
                    <div className="pt-6">
                      {!fullAudioUrl ? (
                         <div className="flex items-center justify-center gap-3 text-purple-400 font-bold uppercase tracking-widest text-sm">
                           <Loader2 className="animate-spin" /> Finalizing Audio...
                         </div>
                      ) : (
                        <button 
                          onClick={handleCombineAndDownload} 
                          disabled={isCombining}
                          className="w-full max-w-xl bg-white text-black py-8 rounded-3xl font-black uppercase tracking-[0.2em] shadow-2xl hover:scale-[1.02] active:scale-[0.98] transition disabled:opacity-50"
                        >
                          {isCombining ? `Combining... ${combineProgress}/${scriptScenes.length}` : combinedVideoUrl ? 'Download Viral Video' : 'Combine & Generate Final Video'}
                        </button>
                      )}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700/50 space-y-6">
                    <h4 className="text-xs font-black uppercase tracking-widest text-gray-500">Viral Thumbnail</h4>
                    {thumbnailUrl ? (
                      <img src={thumbnailUrl} className="w-full rounded-2xl shadow-2xl border border-white/10" />
                    ) : <div className="aspect-[9/16] bg-black rounded-2xl animate-pulse" />}
                    <button 
                      onClick={() => {if(thumbnailUrl){const a = document.createElement('a'); a.href = thumbnailUrl; a.download='thumbnail.jpg'; a.click();}}}
                      className="w-full py-4 bg-gray-700 hover:bg-gray-600 rounded-2xl font-black uppercase tracking-widest text-xs transition active:scale-95"
                    >
                      Download Thumbnail
                    </button>
                  </div>

                  <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700/50 space-y-6 flex flex-col">
                    <h4 className="text-xs font-black uppercase tracking-widest text-gray-500">Caption & Metadata</h4>
                    <div className="bg-gray-900 border border-gray-700 p-6 rounded-2xl flex-1 font-medium text-gray-300 leading-relaxed italic whitespace-pre-wrap">
                      {videoCaption}
                    </div>
                    <button 
                      onClick={() => handleCopy(videoCaption, 'cap')}
                      className="w-full py-4 bg-purple-600 hover:bg-purple-500 rounded-2xl font-black uppercase tracking-widest text-xs mt-6 transition active:scale-95"
                    >
                      {copiedStates['cap'] ? 'Copied!' : 'Copy Caption'}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        )}
      </div>

      {previewScene && (
        <div className="fixed inset-0 bg-black/95 z-[100] flex items-center justify-center p-8 backdrop-blur-xl animate-in fade-in duration-300">
          <button onClick={closePreview} className="absolute top-8 right-8 p-4 text-white hover:bg-white/10 rounded-full transition"><X /></button>
          <div className="relative aspect-[9/16] h-[85vh] bg-black rounded-[3rem] overflow-hidden border-8 border-gray-900 shadow-2xl ring-1 ring-white/10">
             <img src={generatedAssets[previewScene.id]?.imageUrl} className="absolute inset-0 w-full h-full object-cover" />
             <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-12 text-center pb-24">
                <p className="text-3xl font-black text-white leading-tight drop-shadow-2xl">
                  {cleanTextForUI(previewScene.subtitleEnglish)}
                </p>
             </div>
          </div>
        </div>
      )}
    </div>
  );
}
