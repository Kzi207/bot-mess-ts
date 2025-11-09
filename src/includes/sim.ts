import { Utils } from '../utils';
import path from 'path';

interface SimData {
  question: string;
  answer: string;
}

export class SimChat {
  private data: SimData[];

  constructor() {
    const dataPath = path.join(process.cwd(), 'src/includes/datajson', 'datasim.json');
    this.data = Utils.loadJSON<SimData[]>(dataPath);
  }

  search(query: string): string | null {
    const lowerQuery = query.toLowerCase().trim();
    
    // Exact match first
    const exactMatch = this.data.find(item => 
      item.question.toLowerCase() === lowerQuery
    );
    
    if (exactMatch) {
      return exactMatch.answer;
    }

    // Partial match
    const partialMatch = this.data.find(item => 
      lowerQuery.includes(item.question.toLowerCase()) ||
      item.question.toLowerCase().includes(lowerQuery)
    );
    
    if (partialMatch) {
      return partialMatch.answer;
    }

    // Random answer if no match
    if (this.data.length > 0) {
      const random = this.data[Utils.random(0, this.data.length - 1)];
      return random.answer;
    }

    return null;
  }

  add(question: string, answer: string): void {
    this.data.push({ question, answer });
    const dataPath = path.join(process.cwd(), 'src/includes/datajson', 'datasim.json');
    Utils.saveJSON(dataPath, this.data);
  }
}

