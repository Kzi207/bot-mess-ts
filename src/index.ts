import fs from 'fs';
import path from 'path';
import { main } from './main';
import { Config } from './types';
import { Logger } from './utils';
import { getFCALibrary, getFCALibraryName } from './utils/fca';
import chalk from 'chalk';

console.log(chalk.cyan('\n╔══════════════════════════════════════╗'));
console.log(chalk.cyan('║    𝐛𝐨𝐭-𝐯𝟏 𝐛𝐲 𝐤𝐡𝐚́𝐧𝐡 𝐝𝐮𝐲               ║'));
console.log(chalk.cyan('╚══════════════════════════════════════╝\n'));

async function start() {
  // Load config
  const configPath = path.join(process.cwd(), 'config.json');
  if (!fs.existsSync(configPath)) {
    console.error(`${chalk.red('✕')} config.json not found!`);
    process.exit(1);
  }
  const configRaw = fs.readFileSync(configPath, 'utf-8');
  if (!configRaw || !configRaw.trim()) {
    console.error(`${chalk.red('✕')} config.json is empty or invalid!`);
    process.exit(1);
  }
  const config: Config = JSON.parse(configRaw);

  // Lấy tên FCA library từ config
  const fcaName = getFCALibraryName();
  Logger.info(`Using FCA library: ${fcaName}`);

  // Load appstate
  const appStatePath = path.join(process.cwd(), config.appStatePath);
  
  if (!fs.existsSync(appStatePath)) {
    console.error(`${chalk.red('✕')} appstate.json not found! Please create it first.`);
    process.exit(1);
  }

  const appStateRaw = fs.readFileSync(appStatePath, 'utf-8');
  if (!appStateRaw || !appStateRaw.trim()) {
    console.error(`${chalk.red('✕')} appstate.json is empty or invalid!`);
    process.exit(1);
  }
  const appState = JSON.parse(appStateRaw);

  // Check if appstate is empty
  if (!appState || appState.length === 0) {
    console.error(`${chalk.red('✕')} appstate.json is empty! Please login first.`);
    process.exit(1);
  }

  Logger.info('Logging in to Facebook...');

  try {
    // Dynamic import FCA library
    const fcaLibrary = await getFCALibrary();
    const { login } = fcaLibrary;

    // Login to Facebook
    login(
      { appState },
      {
        randomUserAgent: config.randomUserAgent
      },
      async (err: Error | null, api: any) => {
        if (err) {
          Logger.error(`Login failed: ${err.message}`);
          process.exit(1);
        }

        Logger.success('Logged in successfully!');
        
        // Start main bot logic
        await main(api, config);
      }
    );
  } catch (error: any) {
    Logger.error(`Failed to load FCA library "${fcaName}": ${error?.message || error}`);
    Logger.error(`Make sure the library is installed: npm install ${fcaName}`);
    process.exit(1);
  }
}

start();

