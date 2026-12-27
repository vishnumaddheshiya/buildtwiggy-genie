import { Router } from 'express';
import { GenieAgentService } from '@twiggy/agent';
import { AuthService } from '@twiggy/commerce';
import { ChatRequestSchema } from '@twiggy/validation';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

export function createChatRoutes(agentService: GenieAgentService, authService: AuthService): Router {
  const router = Router();
  const auth = requireAuth(authService);

  router.get(
    '/conversations',
    auth,
    asyncHandler(async (req, res) => {
      const conversations = await agentService.listConversations(req.auth!.userId);
      res.json({
        conversations: conversations.map((c) => ({
          id: c.id,
          title: c.title,
          created_at: c.createdAt.toISOString(),
          updated_at: c.updatedAt.toISOString(),
          preview: c.messages[0]?.content?.slice(0, 80) ?? '',
        })),
      });
    })
  );

  router.get(
    '/conversations/:id',
    auth,
    asyncHandler(async (req, res) => {
      const conversation = await agentService.getConversation(req.auth!.userId, String(req.params.id));
      if (!conversation) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Conversation not found.' } });
        return;
      }
      res.json({
        id: conversation.id,
        title: conversation.title,
        messages: conversation.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          metadata: m.metadataJson,
          created_at: m.createdAt.toISOString(),
        })),
      });
    })
  );

  router.post(
    '/chat',
    auth,
    asyncHandler(async (req, res) => {
      const input = ChatRequestSchema.parse(req.body);

      if (!input.stream) {
        const result = await agentService.runTurn({
          userId: req.auth!.userId,
          email: req.auth!.email,
          isEvalUser: req.auth!.isEvalUser,
          message: input.message,
          conversationId: input.conversation_id,
          bearerToken: req.bearerToken,
        });
        res.json(result);
        return;
      }

      // SSE Streaming response with real tool-call traces
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const writeEvent = (event: string, data: unknown) => {
        if (!res.writableEnded) {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
      };

      writeEvent('status', { label: 'Understanding your request' });

      try {
        const result = await agentService.runTurn({
          userId: req.auth!.userId,
          email: req.auth!.email,
          isEvalUser: req.auth!.isEvalUser,
          message: input.message,
          conversationId: input.conversation_id,
          bearerToken: req.bearerToken,
          onEvent: (event, data) => writeEvent(event, data),
        });

        // Stream reply chunks smoothly for responsive UX
        const words = result.reply.split(/(\s+)/);
        const chunkSize = 4;
        for (let i = 0; i < words.length; i += chunkSize) {
          writeEvent('token', { text: words.slice(i, i + chunkSize).join('') });
        }

        writeEvent('done', result);
      } catch (err) {
        writeEvent('error', {
          message: err instanceof Error ? err.message : 'Agent processing error',
        });
      } finally {
        res.end();
      }
    })
  );

  return router;
}
