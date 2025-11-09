import chalk from 'chalk';

export class Logger {
  private static formatDate(): string {
    const now = new Date();
    return chalk.gray(now.toISOString().replace('T', ' ').substring(0, 19));
  }

  static info(message: string): void {
    console.log(
      chalk.cyan('[BOT]') + 
      ' ' + chalk.blue('●') + 
      ' ' + chalk.white(message)
    );
  }

  static error(message: string): void {
    console.error(
      chalk.cyan('[BOT]') + 
      ' ' + chalk.red('✕') + 
      ' ' + chalk.red(message)
    );
  }

  static warn(message: string): void {
    console.warn(
      chalk.cyan('[BOT]') + 
      ' ' + chalk.yellow('⚠') + 
      ' ' + chalk.yellow(message)
    );
  }

  static debug(message: string): void {
    if (process.env.DEBUG) {
      console.log(
        chalk.cyan('[BOT]') + 
        ' ' + chalk.magenta('○') + 
        ' ' + chalk.gray(message)
      );
    }
  }

  static success(message: string): void {
    console.log(
      chalk.cyan('[BOT]') + 
      ' ' + chalk.green('✓') + 
      ' ' + chalk.green(message)
    );
  }

  static command(userID: string, command: string): void {
    console.log(
      chalk.cyan('[BOT]') + 
      ' ' + chalk.green('▶') + 
      ' ' + chalk.yellow(`!${command}`) + 
      ' ' + chalk.gray('by') + 
      ' ' + chalk.cyan(userID)
    );
  }

  static chat(threadID: string, senderID: string): void {
    console.log(
      chalk.cyan('[BOT]') + 
      ' ' + chalk.blue('💬') + 
      ' ' + chalk.gray('chat in') + 
      ' ' + chalk.cyan(threadID) + 
      ' ' + chalk.gray('by') + 
      ' ' + chalk.cyan(senderID)
    );
  }
}
