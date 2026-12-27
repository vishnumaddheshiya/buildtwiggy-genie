import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@twiggy/database';
import {
  AuthContext,
  canonicalizeAllergens,
  generateSecureToken,
  normalizeCityName,
  sha256Hex,
  toNumber,
  UserProfileDTO,
} from '@twiggy/shared';
import {
  EvalTokenRequest,
  LoginInput,
  SignupInput,
  UpdateProfileInput,
} from '@twiggy/validation';
import { CommerceError } from './errors.js';

function getBcryptRounds(): number {
  return Math.max(4, Math.min(14, Number(process.env.BCRYPT_ROUNDS || 10)));
}

function getSessionTtlMs(): number {
  const hours = Math.max(1, Number(process.env.SESSION_TTL_HOURS || 24));
  return hours * 60 * 60 * 1000;
}

/**
 * M1: Authentication & User Profile Service using opaque, cryptographically secure
 * server-side Bearer session tokens (SHA-256 hash stored in `sessions` table — no JWT).
 */
export class AuthService {
  constructor(private readonly db: PrismaClient) {}

  private async createSessionToken(userId: string): Promise<string> {
    const rawToken = `twg_${generateSecureToken(24)}`;
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + getSessionTtlMs());

    await this.db.session.create({
      data: {
        tokenHash,
        userId,
        expiresAt,
      },
    });
    return rawToken;
  }

  async verifyToken(rawToken: string): Promise<AuthContext> {
    if (!rawToken || typeof rawToken !== 'string' || !rawToken.trim()) {
      throw new CommerceError('UNAUTHORIZED', 'Missing bearer token.', 401);
    }
    const tokenHash = sha256Hex(rawToken.trim());
    const session = await this.db.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= Date.now() ||
      !session.user
    ) {
      throw new CommerceError('UNAUTHORIZED', 'Invalid or expired bearer token.', 401);
    }
    return {
      userId: session.user.id,
      email: session.user.email,
      isEvalUser: session.user.isEvalUser,
    };
  }

  async revokeToken(rawToken: string): Promise<void> {
    if (!rawToken) return;
    const tokenHash = sha256Hex(rawToken.trim());
    await this.db.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async signup(input: SignupInput): Promise<{ token: string; user: UserProfileDTO }> {
    const existing = await this.db.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new CommerceError('EMAIL_EXISTS', 'An account with this email already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(input.password, getBcryptRounds());
    const allergens = canonicalizeAllergens(input.allergens);
    const city = normalizeCityName(input.city || 'Bengaluru');

    const user = await this.db.user.create({
      data: {
        email: input.email,
        name: input.name ?? input.email.split('@')[0],
        passwordHash,
        isEvalUser: false,
        profile: {
          create: {
            diet: input.diet ?? 'veg',
            allergens,
            city,
            budget: input.budget ?? null,
            address: input.address ?? `${city} City Center`,
            lat: input.lat ?? null,
            lng: input.lng ?? null,
          },
        },
        cart: { create: { version: 1 } },
      },
      include: { profile: true },
    });

    const token = await this.createSessionToken(user.id);
    return {
      token,
      user: this.mapUserProfile(user, user.profile!),
    };
  }

  async login(input: LoginInput): Promise<{ token: string; user: UserProfileDTO }> {
    const user = await this.db.user.findUnique({
      where: { email: input.email },
      include: { profile: true },
    });
    if (!user) {
      throw new CommerceError('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
    }
    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new CommerceError('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
    }

    const profile =
      user.profile ??
      (await this.db.userProfile.create({
        data: { userId: user.id, diet: 'veg', allergens: [], city: 'Bengaluru' },
      }));

    const token = await this.createSessionToken(user.id);
    return {
      token,
      user: this.mapUserProfile(user, profile),
    };
  }

  /**
   * Mandatory evaluation token contract:
   * POST /api/eval/token -> creates a fresh isolated user with the exact supplied
   * profile and returns a secure opaque Bearer session token valid on /mcp and REST.
   */
  async issueEvalToken(input: EvalTokenRequest): Promise<{ token: string; userId: string }> {
    const nonce = crypto.randomBytes(8).toString('hex');
    const email = `eval-${Date.now()}-${nonce}@eval.twiggy.local`;
    const randomPassword = crypto.randomBytes(24).toString('hex');
    const passwordHash = await bcrypt.hash(randomPassword, 4);
    const allergens = canonicalizeAllergens(input.allergens);
    const city = input.city.trim();

    const user = await this.db.user.create({
      data: {
        email,
        name: `Eval User (${input.diet})`,
        passwordHash,
        isEvalUser: true,
        profile: {
          create: {
            diet: input.diet,
            allergens,
            city,
            budget: input.budget ?? null,
            address: `${city} Evaluation Address`,
          },
        },
        cart: { create: { version: 1 } },
      },
    });

    const token = await this.createSessionToken(user.id);
    return { token, userId: user.id };
  }

  async getProfile(userId: string): Promise<UserProfileDTO> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user) {
      throw new CommerceError('UNAUTHORIZED', 'Authenticated user no longer exists.', 401);
    }
    const profile =
      user.profile ??
      (await this.db.userProfile.create({
        data: { userId: user.id, diet: 'veg', allergens: [], city: 'Bengaluru' },
      }));
    return this.mapUserProfile(user, profile);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<UserProfileDTO> {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new CommerceError('UNAUTHORIZED', 'Authenticated user no longer exists.', 401);
    }

    if (input.name !== undefined) {
      await this.db.user.update({ where: { id: userId }, data: { name: input.name } });
    }

    const updateData: Record<string, unknown> = {};
    if (input.diet !== undefined) updateData.diet = input.diet;
    if (input.allergens !== undefined) updateData.allergens = canonicalizeAllergens(input.allergens);
    if (input.city !== undefined) updateData.city = input.city.trim();
    if (input.budget !== undefined) updateData.budget = input.budget;
    if (input.address !== undefined) updateData.address = input.address;
    if (input.lat !== undefined) updateData.lat = input.lat;
    if (input.lng !== undefined) updateData.lng = input.lng;

    await this.db.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        diet: input.diet ?? 'veg',
        allergens: canonicalizeAllergens(input.allergens),
        city: input.city?.trim() ?? 'Bengaluru',
        budget: input.budget ?? null,
        address: input.address ?? null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
      },
      update: updateData,
    });

    // Invalidate any active confirmations if safety/budget constraints changed
    if (input.diet !== undefined || input.allergens !== undefined || input.budget !== undefined) {
      await this.db.orderConfirmation.updateMany({
        where: { userId, usedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      });
    }

    return this.getProfile(userId);
  }

  private mapUserProfile(
    user: { id: string; email: string; name: string | null },
    profile: {
      diet: string;
      allergens: string[];
      city: string;
      budget: unknown;
      address: string | null;
      lat: unknown;
      lng: unknown;
    }
  ): UserProfileDTO {
    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      diet: profile.diet as UserProfileDTO['diet'],
      allergens: canonicalizeAllergens(profile.allergens),
      city: profile.city,
      budget: profile.budget === null || profile.budget === undefined ? null : toNumber(profile.budget),
      address: profile.address,
      lat: profile.lat === null || profile.lat === undefined ? null : toNumber(profile.lat),
      lng: profile.lng === null || profile.lng === undefined ? null : toNumber(profile.lng),
    };
  }
}
