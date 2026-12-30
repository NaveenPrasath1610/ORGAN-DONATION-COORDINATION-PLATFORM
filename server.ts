import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ChatTurnInput {
  role: 'user' | 'model';
  text: string;
}

interface ClinicalContextSummary {
  userRole: string;
  availableOrgans: Array<{
    code: string;
    type: string;
    bloodType: string;
    city: string;
    remainingHours: number;
  }>;
  waitingRecipientsCount: number;
  topRecipients: Array<{
    caseCode: string;
    organNeeded: string;
    bloodType: string;
    urgencyTier: string;
    urgencyScore: number;
  }>;
  activeMatchesCount: number;
  hospitalsCount: number;
}

function sanitizeTurnList(raw: unknown): ChatTurnInput[] {
  if (!Array.isArray(raw)) return [];
  const valid: ChatTurnInput[] = [];
  for (const item of raw.slice(-10)) {
    if (
      item &&
      typeof item === 'object' &&
      (item.role === 'user' || item.role === 'model') &&
      typeof item.text === 'string' &&
      item.text.trim().length > 0
    ) {
      valid.push({
        role: item.role,
        text: item.text.trim().slice(0, 2000),
      });
    }
  }
  return valid;
}

function buildClinicalSystemInstruction(ctx?: ClinicalContextSummary): string {
  const base = [
    'You are the Organ Platform Coordination Assistant.',
    'You support registered organ donors, authorized hospital teams, and transplant coordinators.',
    'Provide clear, concise, clinically structured guidance on ABO/Rh compatibility, 6-antigen HLA matching, cold ischemia preservation windows, surgical procurement checklists, donor pledge privacy, and platform workflows.',
    'Keep responses concise (under 220 words unless a checklist is requested), factual, and strictly grounded in the anonymized clinical metrics provided.',
    'Never fabricate patient names or personal contact details, and remind clinical users that final allocation decisions require attending physician and coordinator verification.',
  ];

  if (ctx) {
    const organLines =
      ctx.availableOrgans.length > 0
        ? ctx.availableOrgans
            .slice(0, 8)
            .map(
              (o) =>
                `${o.code} (${o.type}, ${o.bloodType}, ${o.city}, ${o.remainingHours.toFixed(1)}h remaining)`
            )
            .join('; ')
        : 'None currently active';

    const recLines =
      ctx.topRecipients.length > 0
        ? ctx.topRecipients
            .slice(0, 8)
            .map(
              (r) =>
                `${r.caseCode} (${r.organNeeded}, ${r.bloodType}, ${r.urgencyTier} ${r.urgencyScore})`
            )
            .join('; ')
        : 'None currently waiting';

    base.push(
      `Current Anonymized Network Snapshot [Caller Role: ${ctx.userRole}]:`,
      `- Active Available Organs (${ctx.availableOrgans.length}): ${organLines}`,
      `- Waiting Recipients (${ctx.waitingRecipientsCount}): ${recLines}`,
      `- Active Allocations in Pipeline: ${ctx.activeMatchesCount}`,
      `- Accredited Transplant Centers: ${ctx.hospitalsCount}`
    );
  }

  return base.join('\n');
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/bot', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const { message, history, context } = req.body ?? {};
      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'A non-empty message is required.' });
        return;
      }

      const userPrompt = message.trim().slice(0, 2000);
      const turns = sanitizeTurnList(history);
      const safeContext: ClinicalContextSummary | undefined =
        context && typeof context === 'object'
          ? {
              userRole:
                typeof context.userRole === 'string'
                  ? context.userRole.slice(0, 40)
                  : 'participant',
              availableOrgans: Array.isArray(context.availableOrgans)
                ? context.availableOrgans.slice(0, 8).map((o: any) => ({
                    code: String(o?.code || '').slice(0, 24),
                    type: String(o?.type || '').slice(0, 24),
                    bloodType: String(o?.bloodType || '').slice(0, 8),
                    city: String(o?.city || '').slice(0, 60),
                    remainingHours: Number(o?.remainingHours || 0),
                  }))
                : [],
              waitingRecipientsCount: Number(context.waitingRecipientsCount || 0),
              topRecipients: Array.isArray(context.topRecipients)
                ? context.topRecipients.slice(0, 8).map((r: any) => ({
                    caseCode: String(r?.caseCode || '').slice(0, 24),
                    organNeeded: String(r?.organNeeded || '').slice(0, 24),
                    bloodType: String(r?.bloodType || '').slice(0, 8),
                    urgencyTier: String(r?.urgencyTier || '').slice(0, 24),
                    urgencyScore: Number(r?.urgencyScore || 0),
                  }))
                : [],
              activeMatchesCount: Number(context.activeMatchesCount || 0),
              hospitalsCount: Number(context.hospitalsCount || 0),
            }
          : undefined;

      const systemInstruction = buildClinicalSystemInstruction(safeContext);

      const inputBlocks =
        turns.length > 0
          ? [
              ...turns.map((t) =>
                t.role === 'user'
                  ? {
                      type: 'user_input' as const,
                      content: [{ type: 'text' as const, text: t.text }],
                    }
                  : {
                      type: 'model_output' as const,
                      content: [{ type: 'text' as const, text: t.text }],
                    }
              ),
              {
                type: 'user_input' as const,
                content: [{ type: 'text' as const, text: userPrompt }],
              },
            ]
          : userPrompt;

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: inputBlocks as any,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({
          error: 'The coordination assistant returned an empty response.',
        });
        return;
      }

      res.json({ reply });
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'Assistant request failed.';
      const status = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : msg.includes('403') || msg.includes('PERMISSION_DENIED')
        ? 403
        : 500;
      res.status(status).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Organ Platform server running on http://0.0.0.0:${PORT}`);
  });
}

createServer();
