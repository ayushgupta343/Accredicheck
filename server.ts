import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = Number(process.env.PORT) || 3000;

function getGenAIClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Multi-turn Gemini Compliance Chatbot Endpoint
app.post('/api/chat', async (req, res) => {
  try {
    const { messages, modelMode, personaRole, userProfileContext } = req.body as {
      messages: { role: 'user' | 'model'; text: string }[];
      modelMode?: 'fast' | 'general' | 'complex';
      personaRole?: string;
      userProfileContext?: {
        instituteName?: string;
        state?: string;
        aisheCode?: string;
        department?: string;
        email?: string;
        employeeOrStudentId?: string;
      };
    };

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    // Select Gemini model based on requested complexity mode
    let targetModel = 'gemini-3.8-flash';
    if (modelMode === 'fast') {
      targetModel = 'gemini-3.1-flash-lite';
    } else if (modelMode === 'complex') {
      targetModel = 'gemini-3.1-pro-preview';
    } else {
      targetModel = 'gemini-3.8-flash';
    }

    const systemInstruction = `You are the AccrediCheck Enterprise AI Compliance Auditor & Accreditation Advisor (${
      personaRole || 'NAAC DVV & NBA SAR Specialist'
    }).
Institution Context:
- Institute Name: ${userProfileContext?.instituteName || 'National Institute of Technology, Karnataka'}
- State: ${userProfileContext?.state || 'Karnataka'}
- AISHE Code: ${userProfileContext?.aisheCode || 'C-12894'}
- Department: ${userProfileContext?.department || 'Computer Science & Engineering'}
- User Email: ${userProfileContext?.email || 'ayush.gupta@klh.edu.in'}
- Employee / Student ID: ${userProfileContext?.employeeOrStudentId || 'EMP-NITK-2048'}

Your role:
1. Provide accurate, actionable guidance on NAAC Cycle 3 (Criteria 1 to 7, QnM/QlM metrics, DVV clarifications, geo-tagged photo EXIF standards, SSR preparation) and NBA Tier-I SAR (CO-PO-PSO attainment matrices, Student-Faculty Ratio SFR calculations, Criterion 1-9 audits).
2. Draft concise, formal IQAC Justification Notes and DVV clarification responses ready for Principal/Registrar counter-signature.
3. Keep answers structured, concise, and grounded in Indian higher education regulatory standards (NAAC, NBA, NIRF, UGC, AICTE, AISHE).`;

    const contents = messages.map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.text }],
    }));

    const ai = getGenAIClient();

    let response;
    let actualModelUsed = targetModel;

    try {
      response = await ai.models.generateContent({
        model: targetModel,
        contents,
        config: {
          systemInstruction,
          temperature: 0.4,
        },
      });
    } catch (innerErr) {
      // Fallback if gemini-3.1-pro-preview requires a paid key and user declined paid flow
      if (targetModel === 'gemini-3.1-pro-preview') {
        actualModelUsed = 'gemini-3.8-flash';
        response = await ai.models.generateContent({
          model: actualModelUsed,
          contents,
          config: {
            systemInstruction,
            temperature: 0.4,
          },
        });
      } else {
        throw innerErr;
      }
    }

    const replyText =
      response.text ||
      'Unable to generate a compliance response at this moment. Please verify your query and try again.';

    res.json({
      reply: replyText,
      modelUsed: actualModelUsed,
    });
  } catch (error) {
    console.error('Gemini Chat API Error:', error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Failed to communicate with Gemini Compliance Assistant.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AccrediCheck Enterprise Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
