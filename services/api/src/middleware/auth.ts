import { NextFunction, Request, Response } from 'express';
import { AuthService, CommerceError } from '@twiggy/commerce';
import { AuthContext } from '@twiggy/shared';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      bearerToken?: string;
    }
  }
}

export function extractTokenFromRequest(req: Request, allowQuery = false): string | null {
  const header = req.headers.authorization;
  if (header && typeof header === 'string') {
    const parts = header.trim().split(/\s+/);
    if (parts.length === 2 && parts[0].toLowerCase() === 'bearer' && parts[1]) {
      return parts[1].trim();
    }
  }
  if (allowQuery && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export function requireAuth(authService: AuthService, allowQuery = false) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = extractTokenFromRequest(req, allowQuery);
      if (!token) {
        throw new CommerceError('UNAUTHORIZED', 'Authentication required. Supply Authorization: Bearer <token>.', 401);
      }
      req.auth = authService.verifyToken(token);
      req.bearerToken = token;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function optionalAuth(authService: AuthService) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = extractTokenFromRequest(req, false);
    if (token) {
      try {
        req.auth = authService.verifyToken(token);
        req.bearerToken = token;
      } catch {
        // Ignore invalid optional token
      }
    }
    next();
  };
}
