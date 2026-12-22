import {
  ConflictException,
  Dependencies,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { revokedTokens } from './token-blacklist';

@Injectable()
@Dependencies(UsersService, JwtService)
export class AuthService {
  constructor(usersService, jwtService) {
    this.usersService = usersService;
    this.jwtService = jwtService;
  }

  async register(data) {
    if (await this.usersService.findByEmail(data.email)) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const user = await this.usersService.create({
      name: data.name,
      email: data.email,
      password: await bcrypt.hash(data.password, 10),
    });

    return {
      message: 'Registrasi berhasil',
      user: { id: user.id, name: user.name, email: user.email },
    };
  }

  async login(data) {
    const user = await this.usersService.findByEmail(data.email);
    const valid = user && (await bcrypt.compare(data.password, user.password));

    if (!valid) {
      throw new UnauthorizedException('Email atau password salah');
    }

    const payload = { sub: user.id, email: user.email, name: user.name };
    return {
      message: 'Login berhasil',
      token_type: 'Bearer',
      access_token: await this.jwtService.signAsync(payload),
      user: { id: user.id, name: user.name, email: user.email },
    };
  }

  async me(userId) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Pengguna tidak ditemukan');
    }
    return { id: user.id, name: user.name, email: user.email };
  }

  logout(token) {
    revokedTokens.add(token);
    return { message: 'Logout berhasil' };
  }
}