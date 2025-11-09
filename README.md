# Facebook Messenger Bot TypeScript

A TypeScript-based Facebook Messenger bot with various features including games, utilities, admin commands, and more.

## Features

- **Admin Commands**: User management, auto-messaging, bot rental system
- **Games**: ALTP (Ai Là Triệu Phú), Bài Cáo, Caro, and more
- **Group Management**: Auto XS (Xổ số), member management
- **Utilities**: 
  - Weather information
  - YouTube download
  - Lyrics search
  - AFK status
  - System monitoring
  - Spotify integration
  - And more!

## Project Structure

```
src/
├── includes/         # Core functionality
├── controllers/      # Data controllers
├── database/         # Database models
├── handle/          # Event handlers
├── languages/       # Language files
└── modules/         # Bot commands
    ├── commands/    # Command modules
    └── event/       # Event modules
```

## Prerequisites

- Node.js (v14 or higher)
- TypeScript
- Facebook account credentials

## Installation

1. Clone the repository:
```bash
git clone https://github.com/Kzi207/bot-mess-ts.git
cd bot-mess-ts
```

2. Install dependencies:
```bash
npm install
```

3. Configure the bot:
- Copy `config.json.example` to `config.json`
- Update the configuration with your Facebook credentials

4. Build the project:
```bash
npm run build
```

5. Start the bot:
```bash
npm start
```

## Configuration

The bot can be configured through several JSON files:

- `config.json`: Main bot configuration
- `fca-config.json`: Facebook Chat API configuration
- Various data files in `data/` directory

## Commands

Commands are organized into categories:

- **Admin**: Bot management and administration
- **Game**: Various interactive games
- **Nhóm** (Group): Group management features
- **Tiện ích** (Utilities): General purpose tools
- **Thống kê** (Statistics): System and usage statistics

## Development

To add new commands:

1. Create a new TypeScript file in appropriate category folder under `src/modules/commands/`
2. Implement the command following the project's command structure
3. Build and test your changes

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

[Your chosen license]

## Support

For support, please [contact details or issue tracker information]