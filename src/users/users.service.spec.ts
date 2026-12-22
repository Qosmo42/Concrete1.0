import { Model } from 'mongoose';
import { UsersService } from './users.service.js';
import { UserDocument } from './entities/user.entity.js';

describe('UsersService', () => {
  it('returns timestamps when registering a user', async () => {
    const createdAt = new Date('2026-12-20T00:00:00.000Z');
    const updatedAt = new Date('2026-12-20T00:00:00.000Z');
    const savedUser = {
      _id: 'user-id',
      name: 'Test User',
      email: 'test@example.com',
      username: 'testuser',
      role: 'user',
      createdAt,
      updatedAt,
    };
    const save = vi.fn().mockResolvedValue(savedUser);
    const userModel = vi.fn(function (this: { save: typeof save }) {
      this.save = save;
    });

    Object.assign(userModel, {
      findOne: vi.fn().mockResolvedValue(null),
    });

    const service = new UsersService(
      userModel as unknown as Model<UserDocument>,
    );

    await expect(
      service.create({
        name: 'Test User',
        email: 'test@example.com',
        username: 'testuser',
        password: 'password123',
      }),
    ).resolves.toMatchObject({ createdAt, updatedAt });
  });
});
