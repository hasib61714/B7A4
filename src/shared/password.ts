import bcrypt from 'bcryptjs';
import { config } from '../config';

export const hashPassword = (plain: string): Promise<string> =>
  bcrypt.hash(plain, config.bcryptSaltRounds);

export const comparePassword = (plain: string, hashed: string): Promise<boolean> =>
  bcrypt.compare(plain, hashed);
