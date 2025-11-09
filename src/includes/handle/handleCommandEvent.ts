import { API } from '../../utils/fca';
import { DatabaseManager } from '../database';
import { UserController } from '../controllers/users';
import { ThreadController } from '../controllers/threads';
import { CurrencyController } from '../controllers/currencies';
import { Logger } from '../../utils';

export class CommandEventHandler {
  private userController: UserController;
  private threadController: ThreadController;
  private currencyController: CurrencyController;

  constructor(
    private api: API,
    private db: DatabaseManager
  ) {
    this.userController = new UserController(db);
    this.threadController = new ThreadController(db);
    this.currencyController = new CurrencyController(db);
  }

  async handle(event: any): Promise<void> {
    // Handle command events from commands
    const { type, data } = event;

    try {
      switch (type) {
        case 'addExp':
          await this.userController.addExp(data.userID, data.exp);
          break;

        case 'addMoney':
          await this.userController.addMoney(data.userID, data.money);
          break;

        case 'updateThreadSettings':
          if (data.settings) {
            await this.threadController.updateSettings(data.threadID, data.settings);
          }
          break;

        default:
          Logger.debug(`Unknown command event type: ${type}`);
      }
    } catch (error) {
      Logger.error(`Error handling command event ${type}: ${error}`);
    }
  }
}

