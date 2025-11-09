import { DatabaseManager } from '../database';
import { Currency } from '../database/models';

export class CurrencyController {
  constructor(private db: DatabaseManager) {}

  getCurrencies(): Currency[] {
    return this.db.getCurrencies();
  }

  getCurrency(name: string): Currency | undefined {
    const currencies = this.getCurrencies();
    return currencies.find(c => c.name.toLowerCase() === name.toLowerCase());
  }

  createCurrency(currency: Currency): void {
    this.db.createCurrency(currency);
  }

  deleteCurrency(name: string): void {
    this.db.db.prepare('DELETE FROM currencies WHERE name = ?').run(name);
  }

  convert(amount: number, from: string, to: string): number | null {
    const fromCurrency = this.getCurrency(from);
    const toCurrency = this.getCurrency(to);

    if (!fromCurrency || !toCurrency) {
      return null;
    }

    // Convert to base currency first, then to target currency
    const baseAmount = amount / fromCurrency.exchangeRate;
    return baseAmount * toCurrency.exchangeRate;
  }
}

