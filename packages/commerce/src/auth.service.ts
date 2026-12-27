import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@twiggy/database';
import {
  AuthContext,
  canonicalizeAllergens,
  normalizeCityName,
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

const DEV_FALLBACK_SECRET = 'twiggy-genie-dev-jwt-secret-change-in-production';

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET;
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set to a strong secret (>= 16 chars) in production.');
  }
  return DEV_FALLBACK_SECRET;
}

function getBcryptRounds(): number {
  return Math.max(4, Math.min(14, Number(process.env.BCRYPT_ROUNDS || 10)));
}

export interface JwtClaims {
  sub: string;
  email: string;
  isEvalUser: boolean;
  iat?: number;
  exp?: number;
}

export class AuthService {
  constructor(private readonly db: PrismaClient) {}

  signToken(claims: Omit<JwtClaims, 'iat' | 'exp'>): string {
    const expiresIn = (process.env.JWT_EXPIRES_IN || '24h') as jwt.SignOptions['expiresIn'];
    return jwt.sign(claims, getJwtSecret(), {
      algorithm: 'HS256',
      expiresIn,
      issuer: 'buildtwiggy-genie',
    });
  }

  verifyToken(rawToken: string): AuthContext {
    if (!rawToken || typeof rawToken !== 'string') {
      throw new CommerceError('UNAUTHORIZED', 'Missing bearer token.', 401);
    }
    try {
      const payload = jwt.verify(rawToken, getJwtSecret(), {
        algorithms: ['HS256'],
        issuer: 'buildtwiggy-genie',
      }) as JwtClaims;
      if (!payload.sub || !payload.email) {
        throw new CommerceError('UNAUTHORIZED', 'Malformed authentication token.', 401);
      }
      return {
        userId: payload.sub,
        email: payload.email,
        isEvalUser: Boolean(payload.isEvalUser),
      };
    } catch (err) {
      if (err instanceof CommerceError) throw err;
      throw new CommerceError('UNAUTHORIZED', 'Invalid or expired authentication token.', 401);
    }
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
        cart: {
          create: { version: 1 },
        },
      },
      include: { profile: true },
    });

    const token = this.signToken({
      sub: user.id,
      email: user.email,
      isEvalUser: user.isEvalUser,
    });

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

    let profile = user.profile;
    if (!profile) {
      profile = await this.db.userProfile.create({
        data: { userId: user.id, diet: 'veg', allergens: [], city: 'Bengaluru' },
      });
    }

    const token = this.signToken({
      sub: user.id,
      email: user.email,
      isEvalUser: user.isEvalUser,
    });

    return {
      token,
      user: this.mapUserProfile(user, profile),
    };
  }

  /**
   * Mandatory evaluation token contract:
   * Every call creates a fresh isolated user with the exact supplied profile
   * and returns a JWT bearer token that works directly with REST API & /mcp.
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
        cart: {
          create: { version: 1 },
        },
      },
    });

    const token = this.signToken({
      sub: user.id,
      email: user.email,
      isEvalUser: true,
    });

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
    if (input.language !== undefined) updateData.language = input.language;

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
        language: input.language ?? 'en',
      },
      update: updateData,
    });

    // Invalidate any active order confirmation when dietary/allergen/budget profile changes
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
      language: string;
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
      language: profile.language,
    };
  }
}
