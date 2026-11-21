import dotenv from 'dotenv';
import { parseServerEnvironment } from './environment';

dotenv.config({ path: process.env.ENV_FILE });

export const serverEnvironment = parseServerEnvironment(process.env);
