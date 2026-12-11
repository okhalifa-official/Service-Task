import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { UserDTO } from './dto/user.dto.js';
import { UpdateUserDTO } from './dto/update-user.dto.js';
import { UserLogger } from './user.logger.js';
import { DatabaseService } from '../database.js';

interface StoredUser {
  id: number;
  name: string;
  email: string;
  password: string;
}

// Public shape of a user: the password is never returned.
export type User = Omit<StoredUser, 'password'>;

const PUBLIC_PROJECTION = { _id: 0, password: 0 } as const;

const isDuplicateKeyError = (error: unknown) =>
  (error as { code?: number } | null)?.code === 11000;

const normalizeEmail = (email: string) => email.trim().toLowerCase();

@Injectable()
export class UserService {
  constructor(
    private readonly userLogger: UserLogger,
    private readonly db: DatabaseService,
  ) {}

  private get users() {
    return this.db.collection<StoredUser>('users');
  }

  async login(email: string, password: string): Promise<User> {
    // Defensive: the query must only ever receive strings (no operator objects).
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      throw new BadRequestException('Email and password are required');
    }

    const normalized = normalizeEmail(email);
    const user = await this.users.findOne(
      { email: normalized, password },
      { projection: PUBLIC_PROJECTION },
    );
    if (!user) {
      this.userLogger.log(`Invalid login attempt for email: ${normalized}`);
      throw new UnauthorizedException('Invalid email or password');
    }
    this.userLogger.log(`User logged in: ${user.email}`);
    return user;
  }

  async createUser(userDto: UserDTO): Promise<User> {
    const email = normalizeEmail(userDto.email);

    if (await this.users.findOne({ email })) {
      this.userLogger.log(`Email already exists: ${email}`);
      throw new ConflictException('Email already exists');
    }

    const newUser: StoredUser = {
      id: await this.db.nextId('users'),
      name: userDto.name,
      email,
      password: userDto.password,
    };

    try {
      // insertOne adds _id to the object it is given, so insert a copy.
      await this.users.insertOne({ ...newUser });
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException('Email already exists');
      throw error;
    }

    this.userLogger.log(`User created: ${newUser.email}`);
    const { password: _password, ...created } = newUser;
    return created;
  }

  async updateUser(id: number, userDto: UpdateUserDTO): Promise<User> {
    const changes: Partial<Omit<StoredUser, 'id'>> = {};
    if (userDto.name !== undefined) changes.name = userDto.name;
    if (userDto.email !== undefined) changes.email = normalizeEmail(userDto.email);
    if (userDto.password !== undefined) changes.password = userDto.password;

    if (Object.keys(changes).length === 0) {
      throw new BadRequestException('Provide name, email, or password to update');
    }

    if (!(await this.users.findOne({ id }))) {
      this.userLogger.log(`User not found for update: ${id}`);
      throw new NotFoundException('User not found');
    }

    if (changes.email !== undefined) {
      const existing = await this.users.findOne({ email: changes.email, id: { $ne: id } });
      if (existing) {
        this.userLogger.log(`Email already exists for update: ${changes.email}`);
        throw new ConflictException('Email already exists');
      }
    }

    let updated: User | null;
    try {
      updated = await this.users.findOneAndUpdate(
        { id },
        { $set: changes },
        { returnDocument: 'after', projection: PUBLIC_PROJECTION },
      );
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException('Email already exists');
      throw error;
    }
    if (!updated) throw new NotFoundException('User not found');

    this.userLogger.log(`User updated: ${updated.email}`);
    return updated;
  }

  async getAllUsers(): Promise<User[]> {
    this.userLogger.log('Retrieving all users');
    return this.users.find({}, { projection: PUBLIC_PROJECTION }).sort({ id: 1 }).toArray();
  }

  async getById(id: number): Promise<User> {
    const user = await this.users.findOne({ id }, { projection: PUBLIC_PROJECTION });
    if (!user) {
      this.userLogger.log(`User not found: ${id}`);
      throw new NotFoundException('User not found');
    }
    this.userLogger.log(`User retrieved: ${user.email}`);
    return user;
  }

  async deleteUser(id: number): Promise<{ id: number }> {
    const result = await this.users.deleteOne({ id });
    if (result.deletedCount === 0) {
      this.userLogger.log(`User not found for deletion: ${id}`);
      throw new NotFoundException('User not found');
    }
    this.userLogger.log(`User deleted: ${id}`);
    return { id };
  }
}
