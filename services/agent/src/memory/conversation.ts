import { PrismaClient } from '@twiggy/database';

export interface ConversationContextState {
  lastRestaurantId?: string;
  lastRestaurantName?: string;
  lastDishIds?: string[];
  lastOrderId?: string;
  pendingConfirmationId?: string;
  pendingCartVersion?: number;
  pendingHighValue?: boolean;
  pendingTotal?: number;
  pendingOverrideBudget?: boolean;
  requestedConstraints?: {
    maxBudget?: number;
    maxEtaMinutes?: number;
    minSpiceLevel?: number;
    cuisine?: string;
    dishQuery?: string;
    quantity?: number;
  };
}

export class ConversationMemoryStore {
  constructor(private readonly db: PrismaClient) {}

  async getOrCreateConversation(userId: string, conversationId?: string) {
    if (conversationId) {
      const existing = await this.db.conversation.findFirst({
        where: { id: conversationId, userId },
        include: { messages: { orderBy: { createdAt: 'asc' }, take: 24 } },
      });
      if (existing) return existing;
    }

    return this.db.conversation.create({
      data: { userId, title: 'New Food Chat', contextJson: {} },
      include: { messages: { orderBy: { createdAt: 'asc' }, take: 24 } },
    });
  }

  async listConversations(userId: string) {
    return this.db.conversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 30,
      include: {
        messages: { orderBy: { createdAt: 'asc' }, take: 1 },
      },
    });
  }

  async getConversationWithMessages(userId: string, conversationId: string) {
    return this.db.conversation.findFirst({
      where: { id: conversationId, userId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async saveMessage(
    conversationId: string,
    role: 'user' | 'assistant' | 'system' | 'tool',
    content: string,
    metadata?: Record<string, unknown>
  ) {
    return this.db.message.create({
      data: {
        conversationId,
        role,
        content,
        metadataJson: metadata ? (metadata as object) : undefined,
      },
    });
  }

  async updateContext(conversationId: string, context: ConversationContextState, title?: string) {
    return this.db.conversation.update({
      where: { id: conversationId },
      data: {
        contextJson: context as object,
        ...(title ? { title: title.slice(0, 80) } : {}),
      },
    });
  }
}
