import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { UserService } from './user.service.js';

function setup() {
  const users = {
    findOne: vi.fn(),
    insertOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    deleteOne: vi.fn(),
    find: vi.fn(),
  };
  const db = { collection: vi.fn(() => users), nextId: vi.fn(async () => 7) };
  const logger = { log: vi.fn() };
  const service = new UserService(logger as never, db as never);
  return { service, users };
}

describe('UserService', () => {
  it('login rejects non-string input without querying', async () => {
    const { service, users } = setup();
    await expect(service.login({ $ne: '' } as never, 'x')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.login('a@b.co', { $ne: '' } as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(users.findOne).not.toHaveBeenCalled();
  });

  it('login throws 401 on bad credentials and normalizes email', async () => {
    const { service, users } = setup();
    users.findOne.mockResolvedValue(null);
    await expect(service.login('  A@B.CO ', 'pw')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(users.findOne).toHaveBeenCalledWith(
      { email: 'a@b.co', password: 'pw' },
      { projection: { _id: 0, password: 0 } },
    );
  });

  it('login returns the plain user', async () => {
    const { service, users } = setup();
    users.findOne.mockResolvedValue({ id: 1, name: 'John', email: 'a@b.co' });
    await expect(service.login('a@b.co', 'pw')).resolves.toEqual({ id: 1, name: 'John', email: 'a@b.co' });
  });

  it('createUser strips the password and normalizes email', async () => {
    const { service, users } = setup();
    users.findOne.mockResolvedValue(null);
    const result = await service.createUser({ name: 'Johnny', email: ' J@X.CO ', password: 'secret1' });
    expect(result).toEqual({ id: 7, name: 'Johnny', email: 'j@x.co' });
    expect(result).not.toHaveProperty('password');
  });

  it('createUser maps duplicate email (pre-check and Mongo 11000) to 409', async () => {
    const { service, users } = setup();
    users.findOne.mockResolvedValueOnce({ id: 1 });
    await expect(
      service.createUser({ name: 'Johnny', email: 'a@b.co', password: 'secret1' }),
    ).rejects.toBeInstanceOf(ConflictException);

    users.findOne.mockResolvedValue(null);
    users.insertOne.mockRejectedValue({ code: 11000 });
    await expect(
      service.createUser({ name: 'Johnny', email: 'a@b.co', password: 'secret1' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('updateUser throws 404, 400 and 409 appropriately', async () => {
    const { service, users } = setup();
    await expect(service.updateUser(1, {})).rejects.toBeInstanceOf(BadRequestException);

    users.findOne.mockResolvedValueOnce(null);
    await expect(service.updateUser(1, { name: 'Johnny' })).rejects.toBeInstanceOf(NotFoundException);

    users.findOne.mockResolvedValue({ id: 1 });
    users.findOneAndUpdate.mockRejectedValue({ code: 11000 });
    await expect(service.updateUser(1, { name: 'Johnny' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('updateUser returns the projected user', async () => {
    const { service, users } = setup();
    users.findOne.mockResolvedValue({ id: 1 });
    users.findOneAndUpdate.mockResolvedValue({ id: 1, name: 'Johnny', email: 'a@b.co' });
    await expect(service.updateUser(1, { name: 'Johnny' })).resolves.toEqual({
      id: 1,
      name: 'Johnny',
      email: 'a@b.co',
    });
  });

  it('getById and deleteUser throw 404 when missing', async () => {
    const { service, users } = setup();
    users.findOne.mockResolvedValue(null);
    users.deleteOne.mockResolvedValue({ deletedCount: 0 });
    await expect(service.getById(9)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.deleteUser(9)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deleteUser returns { id }', async () => {
    const { service, users } = setup();
    users.deleteOne.mockResolvedValue({ deletedCount: 1 });
    await expect(service.deleteUser(3)).resolves.toEqual({ id: 3 });
  });
});
