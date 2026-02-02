import fs from 'fs';
import path from 'path';
import { Logger } from './log';

export class Utils {
  static loadJSON<T>(filePath: string): T {
    try {
      if (!fs.existsSync(filePath)) {
        Logger.error(`File not found: ${filePath}`);
        return {} as T;
      }
      const data = fs.readFileSync(filePath, 'utf-8');
      if (!data || !data.trim()) {
        Logger.error(`File is empty: ${filePath}`);
        return {} as T;
      }
      return JSON.parse(data) as T;
    } catch (error) {
      Logger.error(`Failed to load JSON from ${filePath}: ${error}`);
      return {} as T;
    }
  }

  static saveJSON(filePath: string, data: any): boolean {
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
      return true;
    } catch (error) {
      Logger.error(`Failed to save JSON to ${filePath}: ${error}`);
      return false;
    }
  }

  static ensureDir(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  static readFile(filePath: string): string {
    try {
      return fs.readFileSync(filePath, 'utf-8');
    } catch (error) {
      Logger.error(`Failed to read file ${filePath}: ${error}`);
      return '';
    }
  }

  static writeFile(filePath: string, content: string): boolean {
    try {
      fs.writeFileSync(filePath, content, 'utf-8');
      return true;
    } catch (error) {
      Logger.error(`Failed to write file ${filePath}: ${error}`);
      return false;
    }
  }

  static random(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  static delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  static formatNumber(num: number): string {
    return num.toLocaleString('vi-VN');
  }

  static capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}

export * from './log';
export * from './permission';

