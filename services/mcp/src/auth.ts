import { Request } from 'express';
import { AuthService, CommerceError } from '@twiggy/commerce';
import { AuthContext } from '@twiggy/shared';

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1].trim() || null;
}

export async function authenticateMcpRequest(
  req: Request,
  authService: AuthService
): Promise<AuthContext> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new CommerceError(
      'UNAUTHORIZED',
      'Missing Authorization: Bearer <token> header for MCP request.',
      401
    );
  }
  return authService.verifyToken(token);
}
