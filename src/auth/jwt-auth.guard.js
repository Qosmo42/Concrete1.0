import { Dependencies, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { revokedTokens } from './token-blacklist';

@Injectable()
@Dependencies(JwtService)
export class JwtAuthGuard {
  constructor(jwtService) {
    this.jwtService = jwtService;
  }

  async canActivate(context) {
    const request = context.switchToHttp().getRequest();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];

    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('Token tidak ditemukan');
    }

    if (revokedTokens.has(token)) {
      throw new UnauthorizedException('Token sudah tidak berlaku, silakan login kembali');
    }

    try {
      request.user = await this.jwtService.verifyAsync(token);
      request.token = token;
    } catch {
      throw new UnauthorizedException('Token tidak valid atau kedaluwarsa');
    }

    return true;
  }
}