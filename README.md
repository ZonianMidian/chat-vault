<img src="static/favicon.svg" alt="Chat Vault Logo" width="20"> Chat Vault by [Zonian](https://zonian.dev) [![Crowdin](https://badges.crowdin.net/chat-vault/localized.svg)](https://crowdin.com/project/chat-vault)
============

Explores channels and chat content, such as emotes, badges and emote sets, across Twitch, YouTube, Kick, BetterTTV, FrankerFaceZ and 7TV.

## Features

- Search emotes across 7TV, BetterTTV, FrankerFaceZ and Twitch, or paste an emote link to open it.
- Add `?hl=<language>` to any page to open it in that language, e.g. `/?hl=es`. The visitor's own language does not change.
- Open `/emote/<provider>/<id>` to see an emote's images, owner, variants, origin and the channels that use it.
- Browse global emotes at `/emote/global`, special ones at `/emote/special` and global badges at `/badge/global`.
- Search channels on Twitch, Kick and YouTube, or open `/channel/<platform>/<login>` to see a channel's profile and emotes from every provider.
- Open `/set/<provider>/<id>` to see an emote set.
- Emote and badge lists include upload dates and, where [PotatBotat](https://potat.app) tracks them, how often each emote is used in chat.
- Every page has a JSON twin in the [public API](#api).

## Setup

```sh
git clone https://github.com/ZonianMidian/chat-vault.git
cd chat-vault
pnpm install
cp example_config.json config.json
pnpm dev
```

Open [localhost:4935](http://localhost:4935). Set `redis.enabled` to `false` to skip Redis connection attempts.

For production, set `server.origin` to the public origin, stop the development server and run

```sh
pnpm build
pnpm start
```

Do not serve the site with `pnpm preview`: it answers as plain `http` and ignores `server.addressHeader`, so every visitor shares the same rate limits.

## Configuration

The app reads `config.json` from the working directory. Set `CHAT_VAULT_CONFIG` to use another file path.
Omitted keys, at any depth, use the values in [example_config.json](example_config.json), which is bundled into the build. Keep credentials out of version control.

| Key                    | Purpose                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `server.host`          | Bind address for the Node server.                                                               |
| `server.port`          | Port for development, preview and production.                                                   |
| `server.origin`        | Public origin, e.g. `https://chatvau.lt`. Used in canonical URLs, the sitemap and IndexNow.     |
| `server.addressHeader` | Client IP header for rate limits, e.g. `CF-Connecting-IP`. Set only behind a trusted proxy.     |
| `limits.api`           | JSON API requests per client per minute.                                                        |
| `limits.search`        | Emote and channel search pages per client per minute, on top of `limits.api`.                   |
| `limits.channels`      | Channel details and emote channel lists per client per minute, on top of `limits.api`.          |
| `limits.translate`     | Origin translations (internal, not part of the public API) per client per minute.               |
| `limits.previews`      | Images for link previews drawn by the server (`/og/...`) per client per minute.                 |
| `indexNow.key`         | [IndexNow](https://www.indexnow.org) key, 8 to 128 letters, digits or dashes. Empty is off.     |
| `analytics.script`     | Umami script URL. Both analytics keys are required to enable tracking.                          |
| `analytics.websiteId`  | Umami website ID.                                                                               |
| `redis.enabled`        | Enable shared caching and rate limits.                                                          |
| `redis.host`           | Redis hostname or IP address.                                                                   |
| `redis.port`           | Redis TCP port.                                                                                 |
| `redis.username`       | Optional Redis ACL username.                                                                    |
| `redis.password`       | Optional Redis password.                                                                        |
| `redis.db`             | Redis database number.                                                                          |
| `redis.tls`            | Use TLS for Redis.                                                                              |
| `redis.keyPrefix`      | Prefix for this installation's Redis keys.                                                      |
| `cache.staleAfter`     | Seconds cached content is fresh. Then it is refreshed, or served stale if upstream fails.       |
| `cache.globalsMaxAge`  | Seconds global emote and badge lists may age before a background refresh. `0` turns it off.     |
| `http.timeout`         | Upstream request timeout in milliseconds.                                                       |
| `http.userAgent`       | `User-Agent` sent to upstream APIs. Empty keeps the default one.                                |
| `git.publishEmotes`    | Commits global and special emotes that are added, removed or renamed and pushes them.           |
| `git.publishBadges`    | The same for Twitch and Kick global badges.                                                     |
| `youtube.apiKey`       | Optional YouTube Data API v3 key, used when the keyless API fails.                              |
| `youtube.invidious`    | Optional Invidious instance (domain or address) used as another fallback.                       |
| `youtube.cookie`       | Optional `Cookie` header of a signed-in youtube.com session, for data YouTube hides from bots.  |
| `auth.betterttv`       | Optional BetterTTV token. Shows the additional sets of its account and the channels it edits.   |
| `twitch.clientId`      | Client-Id for Twitch GraphQL. The default one, from the Twitch website, works without a token.  |
| `twitch.oauth`         | Optional OAuth token of that client ID. Without it the special emotes are just the bundled set. |
| `log.level`            | Minimum log level (`debug`, `info`, `warn` or `error`). `debug` logs every upstream request.    |
| `log.slowRequest`      | Milliseconds before an upstream request counts as slow.                                         |

## Scripts

| Command                           | Purpose                                           |
| --------------------------------- | ------------------------------------------------- |
| `pnpm dev`                        | Start Vite with hot reload.                       |
| `pnpm build`                      | Build the Node application in `build/`.           |
| `pnpm preview`                    | Preview the build with Vite.                      |
| `pnpm start`                      | Run the build through `server.js`.                |
| `pnpm prepare`                    | Generate SvelteKit types during installation.     |
| `pnpm check` / `pnpm check:watch` | Check Svelte and TypeScript once or continuously. |
| `pnpm test`                       | Run Vitest.                                       |
| `pnpm format`                     | Apply Prettier formatting.                        |
| `pnpm lint`                       | Check formatting and run ESLint.                  |

## Project structure

```text
src/
  routes/            Pages, the JSON API, sitemap and robots.txt
  lib/
    components/      Svelte UI
    providers/       One folder per provider, found at build time (see below)
    emotes/          Emote links and search options shared by client and server
    channels/        Channel links and search options shared by client and server
    i18n/locales/    Translation dictionaries
    server/          Cache, HTTP helpers, rate limits and the OpenAPI document
      metadata/      Upload dates and usage counts added to emote and badge lists
      providers/     Provider registry, its checks and the shared provider types
      sources/       Data sources shared by providers: PotatBotat, Lurkology, StreamDatabase,
                     Supibot and Twitch GraphQL
static/              Icons, flags and logos
docs/                Contributor guides
```

## Providers

Each provider is a folder in `src/lib/providers/<id>/`: `index.ts` holds client-safe metadata and `index.server.ts` the functions that fetch its data. The app discovers the folders at build time, so adding one needs no registration; pages, search filters, `/api/providers` and the OpenAPI document follow from what each provider supports. See [Adding a provider](docs/adding-a-provider.md).

## API

Open `/api` for interactive Swagger documentation or download the OpenAPI document at `/api/openapi.yml`. No key is needed.

- Each IPv4 address or IPv6 /64 can make 120 JSON requests per minute. Past that, the API answers `429` with `Retry-After`.
- Emote and channel searches count towards that limit and share another of 60 per minute. So do channel details and the lists of channels or users of an emote, badge or paint, with their own 60.
- Preview images and Discord layouts (`/og/...`) have a separate limit of 120 per minute, without `Retry-After`.
- Public responses include `Cache-Control` and an `ETag`; send it back in `If-None-Match` to get `304 Not Modified`.
- API errors look like `{"error":{"status":404,"message":"Resource not found"}}`.

These are the default limits. Change them with the `limits.*` keys of the [configuration](#configuration).

## Contributing

- [Add a provider](docs/adding-a-provider.md)
- [Report an issue or suggest a feature](https://github.com/ZonianMidian/chat-vault/issues)
- Help translate Chat Vault on [Crowdin](https://crowdin.com/project/chat-vault). If your language is missing, open an issue to request it.

## Special thanks

- [@Paauulli](https://paauulli.me): Donor of the domain for the website.
- [@treejadey](https://treejadey.com): Helped with the logo and design of the website.
- [PotatBotat](https://potat.app): Emote usage counts. [StreamDatabase](https://streamdatabase.com) and [Supibot](https://supinic.com): Dates and origins of Twitch emotes and badges.
- [@catamphetamine](https://gitlab.com/catamphetamine): For their repository of [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) used in this project.

## License

[GNU Affero General Public License v3.0](LICENSE)
