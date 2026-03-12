# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

QQ Farm Bot UI is a Node.js-based automation tool for QQ Farm game with a Web control panel. It supports multi-account management, real-time logs, and data analysis.

## Repository Structure

Monorepo with pnpm workspaces:

```
qq-farm-bot-ui/
├── core/                  # Backend (Node.js bot engine)
│   ├── src/
│   │   ├── config/        # Configuration management
│   │   ├── controllers/   # HTTP API & WebSocket handlers
│   │   ├── gameConfig/    # Game static data (crops, items)
│   │   ├── models/        # Data models & persistence (store.js)
│   │   ├── proto/         # Protobuf protocol definitions
│   │   ├── runtime/       # Runtime engine & Worker management
│   │   │   ├── runtime-engine.js   # Main orchestrator
│   │   │   ├── worker-manager.js   # Worker lifecycle
│   │   │   └── data-provider.js    # Data provider for admin
│   │   ├── services/      # Business logic
│   │   │   ├── farm.js    # Farm operations (harvest, plant, water, etc.)
│   │   │   ├── friend.js  # Friend interactions (steal, help)
│   │   │   ├── task.js    # Task claiming
│   │   │   ├── warehouse.js  # Bag/warehouse management
│   │   │   ├── scheduler.js  # Task scheduling
│   │   │   ├── qrlogin.js    # QR code login
│   │   │   └── push.js       # Push notifications
│   │   └── utils/         # Utilities (network, crypto, protobuf)
│   ├── data/              # Runtime data (accounts.json, store.json)
│   └── client.js          # Main entry point
├── web/                   # Frontend (Vue 3 + Vite + TypeScript)
│   ├── src/
│   │   ├── api/           # Axios API client
│   │   ├── components/    # Vue components
│   │   ├── stores/        # Pinia state management
│   │   └── views/         # Page views
│   └── dist/              # Build output
├── docker-compose.yml
├── pnpm-workspace.yaml
└── package.json
```

## Technology Stack

- **Backend**: Node.js 20+, Express 4, Socket.io 4, ProtobufJS, Winston
- **Frontend**: Vue 3, Vite 7, TypeScript 5, Pinia 3, UnoCSS, Axios
- **Package Manager**: pnpm 10
- **Build**: pkg (for binaries), Docker Compose

## Common Commands

### Development

```bash
# Install dependencies (run from root)
pnpm install

# Build web frontend
pnpm build:web

# Start backend dev server (serves web/dist on port 3000)
pnpm dev:core

# Start frontend dev server (with proxy to backend)
pnpm dev:web

# Build and start both
pnpm dev
```

### Linting

```bash
# Lint all
pnpm lint

# Lint specific package
pnpm lint:core
pnpm lint:web
```

### Packaging

```bash
# Build binaries for all platforms
pnpm package:release

# Build for specific platform
pnpm package:win      # Windows x64
pnpm package:linux    # Linux x64
pnpm package:mac      # macOS x64 & arm64
```

### Docker

```bash
# Build and run
docker compose up -d --build

# View logs
docker compose logs -f

# Stop
docker compose down
```

## Architecture Overview

### Process Model

The application uses a multi-process architecture:

1. **Main Process** (`client.js`): Orchestrates the runtime engine
2. **Runtime Engine** (`runtime/runtime-engine.js`): Manages account lifecycle and worker coordination
3. **Worker Process** (`core/worker.js`): Each account runs in a separate worker (thread or process)

Worker modes (configured via `FARM_RUNTIME_MODE`):
- `thread`: Worker threads (default)
- `process`: Child processes via fork()

### Communication Flow

```
Web Panel (Vue) ←→ HTTP/Socket.io ←→ Admin Controller ←→ Runtime Engine ←→ Workers
                                                         ↓
                                                    Data Provider
                                                         ↓
                                                    Store (JSON files)
```

### Key Components

**Runtime Engine** (`core/src/runtime/runtime-engine.js`):
- Creates worker manager
- Manages runtime state (accounts, logs)
- Handles account lifecycle (start, stop, restart)
- Relogin reminder service

**Worker Manager** (`core/src/runtime/worker-manager.js`):
- Spawns workers using Worker threads or child_process
- Handles IPC communication
- Manages worker lifecycle
- Offline detection and auto-delete

**Data Provider** (`core/src/runtime/data-provider.js`):
- Provides data to admin controller
- Abstracts store access

**Store** (`core/src/models/store.js`):
- JSON file persistence (`data/accounts.json`, `data/store.json`)
- Account CRUD operations
- Global config management

**Admin Controller** (`core/src/controllers/admin.js`):
- Express HTTP server
- Socket.io for real-time updates
- REST API for account management

### Authentication

- Default password: `admin` (set via `ADMIN_PASSWORD` env)
- JWT-like token stored in localStorage (`admin_token`)
- Rate limiting on login attempts

### Game Protocol

- WebSocket connection to `wss://gate-obt.nqf.qq.com/prod/ws`
- Protobuf-based protocol
- Custom crypto (WASM-based in `utils/crypto-wasm.js`)

### Services

Each worker loads services for game automation:
- `farm.js`: Land operations, planting, harvesting
- `friend.js`: Stealing, helping friends
- `task.js`: Daily task claiming
- `warehouse.js`: Bag management, selling
- `mall.js`: Shop purchases
- `qrlogin.js`: QR code authentication

## Data Files

Runtime data stored in `core/data/`:

- `accounts.json`: Account credentials and settings
- `store.json`: Global configuration, automation settings

## Environment Variables

- `ADMIN_PORT`: HTTP server port (default: 3000)
- `ADMIN_PASSWORD`: Admin panel password
- `FARM_RUNTIME_MODE`: Worker mode (`thread` or `process`)
- `FARM_WORKER`: Set to `1` when running as worker process
- `TZ`: Timezone (default: Asia/Shanghai)

## CI/CD

GitHub Actions workflows:

- `.github/workflows/ci.yml`: Lint and build on push/PR
- `.github/workflows/release.yml`: Build binaries and create release

## Development Notes

- Frontend uses `@` alias for `web/src/`
- API base URL is `/` (relative)
- WebSocket proxy configured in `vite.config.ts` for dev
- ESLint uses `@antfu/eslint-config` for both packages
- Core package uses CommonJS, web uses ES modules

## File Naming Conventions

- Core: camelCase for JS files
- Web: PascalCase for Vue components, camelCase for TS files
- Views: PascalCase (e.g., `Dashboard.vue`)
- Stores: camelCase (e.g., `account.ts`)
