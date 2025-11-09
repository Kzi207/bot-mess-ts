import { DatabaseManager } from '../database';
import { Logger } from '../../utils';

export async function handleCreateDatabase(dbPath: string): Promise<DatabaseManager> {
  try {
    const db = new DatabaseManager(dbPath);
    Logger.success('Database created successfully');
    return db;
  } catch (error) {
    Logger.error(`Error creating database: ${error}`);
    throw error;
  }
}

