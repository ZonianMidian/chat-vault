# Adding a provider

A provider is a folder in `src/lib/providers/`. The app finds it at build time: there is no list to register it in. Its folder name is its ID.

```text
src/lib/providers/<id>/
  index.ts            Metadata: names, links, ID formats, search options. Runs in the browser too
  index.server.ts     Capabilities: the functions that fetch data. Server only
  <topic>.server.ts   The code behind them, e.g. emotes.server.ts, search.server.ts
  types.ts            Raw upstream response types
  data/*.json         Bundled data, imported only from .server.ts files
static/logos/<id>.svg The logo
```

The `.server.ts` suffix makes SvelteKit refuse to bundle a file into the browser, so tokens and API code stay on the server. A provider never imports another provider. Code several providers share lives in [`src/lib/server/sources/`](../src/lib/server/sources) (PotatBotat, Lurkology, StreamDatabase, Supibot, Twitch GraphQL) or [`src/lib/server/providers/`](../src/lib/server/providers).

[FrankerFaceZ](../src/lib/providers/ffz) is a small, complete example; [Twitch](../src/lib/providers/twitch) uses most hooks.

## Skeleton

`index.ts`:

```ts
import { defineProvider } from '../types';

export default defineProvider({
	id: 'example',
	name: 'Example',
	website: 'https://example.com',
	order: 6,
	kind: 'extension'
});
```

`index.server.ts`:

```ts
import { defineServerProvider } from '#lib/server/providers/types.ts';
import { getExampleGlobals, getExampleEmote } from './emotes.server';

export default defineServerProvider({
	emote: getExampleEmote,
	globalEmotes: getExampleGlobals
});
```

Add `static/logos/example.svg`, then run `pnpm dev`: the provider appears on the home page, in global emotes, `/emote/example/<id>`, `/api/providers` and the OpenAPI document.

## Metadata (`index.ts`)

[`ProviderMeta`](../src/lib/providers/types.ts) holds plain data and pure functions. Keep its imports to `../types` and `#lib/utils/ids.ts`.

| Field            | Purpose                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| `id`             | Lowercase letters, digits or `-`; must match the folder. Used in URLs, the API and cache keys          |
| `name`           | Display name in the UI and the API                                                                     |
| `website`        | Shown in `/api/providers`                                                                              |
| `order`          | Position in tabs, home page lists, mixed lists and the API                                             |
| `kind`           | `platform` hosts channels (Twitch); `extension` adds emotes to them (7TV)                              |
| `aliases`        | Other names accepted in URLs and the API, e.g. `['stv', 'seventv']`                                    |
| `logo`           | Logo path. Default `/logos/<id>.svg`                                                                   |
| `canonicalId`    | Converts alternative ID formats, e.g. BetterTTV base58 to ObjectId                                     |
| `baseEmoteId`    | ID of the emote a variant derives from; dates and origins are looked up for it                         |
| `emoteDate`      | Reads the upload date from an emote ID, e.g. `ulidDate`                                                |
| `emoteImage`     | Largest image of an emote by ID, for lists built from IDs only                                         |
| `emoteIdPattern` | Emote ID format the API accepts. Default `/^[\w-]+$/`                                                  |
| `emoteLinks`     | `{ hosts, path }` rules: links pasted into emote search open the emote. `path`'s first group is the ID |
| `emoteIdScore`   | How likely a bare pasted ID is this provider's; `0` skips it, higher is tried first                    |
| `channel`        | Channel links, login format and URL. Required with the `channel` capability                            |
| `emoteSearch`    | Search filter support and position. Required with `searchEmotes`                                       |
| `emoteChannels`  | `paging: 'page' \| 'cursor'` and an optional `pageLimit`. Required with `emoteChannels`                |
| `detectMotion`   | Kinds (`emote`, `badge`, `paint`) whose API has no animation flag; see [Animation](#animation)         |
| `images`         | Image sizes, and hosts that block hotlinking, are slow or lack CORS headers                            |

Set `pageLimit` to the last full page upstream can return: the site stops there and the API answers `400` past it. 7TV, for example, returns at most 10 requests of 100 channels, so its limit is page 55.

`channel.searchOrder` lists the platform in channel search and live channels; it needs `searchChannels`. The registry checks these pairs when it loads.

List the image kinds whose CDN sends no CORS headers in `images.noCors`. Previews then load them through wsrv.nl, and the server reads their file sizes with a HEAD or a one-byte range request, cached for days, because the browser can't read the original's size and the wsrv.nl copy is re-encoded.

## Capabilities (`index.server.ts`)

[`ServerProvider`](../src/lib/server/providers/types.ts) lists every capability. Only `emote` and `globalEmotes` are required. Leave the rest out and the UI hides the matching tabs, buttons and filters, and the API answers `400` for them. Every function returns the shared types in [`src/lib/types/common.ts`](../src/lib/types/common.ts).

| Capability                           | Called for                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| `emote(id, context)`                 | `/emote/<id>/<emote>`                                                          |
| `globalEmotes()`                     | `/emote/global`                                                                |
| `specialEmotes()`                    | `/emote/special`, see [Special emotes](#special-emotes)                        |
| `set(id)`                            | `/set/<id>/<set>`                                                              |
| `searchEmotes(options, page)`        | `/emote/search`. Use `fetchRange` and `toOffset` from `server/emotes/pages.ts` |
| `emoteChannels(id, page, before)`    | The Channels tab of an emote                                                   |
| `channelEmotes[platform](channelId)` | The provider's tab on a channel of `platform`, e.g. `{ twitch: … }`            |
| `variants(emote)`                    | The Variants tab                                                               |
| `badge(id, context)`                 | `/badge/<id>/<badge>`                                                          |
| `badgeUsers(id, page)`               | The Users tab of a badge                                                       |
| `resolveBadge(id, globals)`          | Turns an alternative badge ID into the canonical one                           |
| `globalBadges(i18n)`                 | `/badge/global`                                                                |
| `paint(id, context)`                 | `/paint/<id>/<paint>`. Goes with `globalPaints`                                |
| `paintUsers(id, page)`               | The Users tab of a paint. Needs `paint`                                        |
| `globalPaints()`                     | `/paint/global`                                                                |
| `channel(login, i18n)`               | `/channel/<id>/<login>`                                                        |
| `resolveChannel(login)`              | Turns a handle or ID into the canonical login. Default: lowercase              |
| `searchChannels(query)`              | `/channel/search`                                                              |
| `liveChannels`                       | Channel search without a query: `page(cursor, count)`, `isCursor`, `retry`     |

Optional hooks add metadata from outside sources:

| Hook                                       | Adds                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `dates.local`                              | Bundled records of emotes and badges, see [Global records](#global-records)                                                                |
| `dates.track`                              | Kinds (`emotes`, `badges`, `specials`) whose records are kept up to date with the list                                                     |
| `dates.partial`                            | Kinds whose list can miss available items: nothing in them counts as removed                                                               |
| `dates.emoteAdded(id)`                     | When a new global or special emote was uploaded                                                                                            |
| `dates.globalEmotes`, `dates.globalBadges` | Remote dates for global lists. `dates.globalSet` names the set that gets them                                                              |
| `usage.channel(channelId, page)`           | One page of chat usage counts (`{ counts, more }`) for channel tabs and sets, most used first; `potatChannelUsage(code)` covers PotatBotat |
| `usage.tracksChat(channelId)`              | On a platform: whether the usage source reads that channel's chat                                                                          |
| `usage.globalBadges()`                     | How many chatters wear each global badge                                                                                                   |
| `usage.globalPaints()`                     | How many users own each global paint                                                                                                       |
| `extras.emote`, `extras.badge`             | Dates and history on emote and badge pages                                                                                                 |
| `extras.supportsEmote`, `supportsBadge`    | Which items the extras source covers; others skip the lookup and the cache                                                                 |
| `origins`                                  | How Supibot origin notes match this provider's emotes                                                                                      |
| `cache`                                    | Per-capability cache overrides; see [Caching](#caching)                                                                                    |

Fill the `Emotes` fields list responses already carry (`animated`, `zero_width`, `approved`, `createdAt`) without extra requests. Leave `uses` and missing dates to these hooks.

The `extras` hooks return `null` when the source has no record; `null` is not cached, so declare `supportsEmote` and `supportsBadge` when the source only covers some items (Twitch's StreamDatabase covers global emotes, global badges and campaign badges) instead of requesting the rest.

For unversioned global badges, use a stable provider ID, `version: ''` and `badge: globalBadgeById('example')` from [globalBadge.ts](../src/lib/server/providers/globalBadge.ts). The detail view reads the cached global list, so set `cache: { badge: false }`. Return the largest URL in `image` and all sizes in `images` (smallest first) when there are several. Set `animated` as described in [Animation](#animation). Include `color`, `tags` and the number of users in `uses` when the catalog provides them. Separate usage sources return counts keyed by `id/` for these badges.

For badges with individual users, implement `badgeUsers(id, page)` alongside `badge` in `index.server.ts`. A positive `uses` count enables the Users tab. Omit `uses` for badges without data. Providers that only report counts can leave out `badgeUsers` to keep the count in Info.

Paints follow the same pattern: `paint: globalPaintById('example')` from [globalPaint.ts](../src/lib/server/providers/globalPaint.ts) reads the cached `globalPaints` list, and `paintUsers` works like `badgeUsers`.

Return `Channels` with the number of available entries in `total` and one page in `list`. Pages start at 1 and contain up to `CHANNELS_PER_PAGE` entries (18). The registry caches each page by provider and badge ID. For Twitch IDs or logins, [twitchUserPage](../src/lib/providers/twitch/users.server.ts) slices the list before requesting profiles and skips missing accounts; `twitchIdPage` does the same for a source that pages its IDs with an offset and a limit. Both fill short pages from the next entries and adjust `total`. The site loads the first page on demand through `/api/badge/users?provider=...&id=...&page=1`, also exposed at `/api/badge/{provider}/{id}/users?page=1`.

## Global sets

If the global emotes belong to sets that `set(id)` can open, give each one its `setId` in `globalEmotes()`. The emote page then links to its set, and the page of that set is marked as global. Leave it out when the provider has no such set, like BetterTTV or YouTube.

## Global records

`dates.local` holds what is known about a provider's global `emotes` and `badges`, bundled as `data/global-emote-dates.json` and `data/global-badge-dates.json`. Emotes are keyed by ID and badges by `<id>`, or `<id>~<version>` for any version but `1`. Each entry is a `GlobalRecord` from [types.ts](../src/lib/server/providers/types.ts): `addedAt` is the oldest known date, `removedAt` the latest one, and `removed: true` marks a removal without a known date. Write `animated` in every record, `true` or `false`, so its file is never read to find out; new records get it on their own. Numeric IDs go in ascending order, except the ones much older than the IDs below them, which go by date. The rest follow by `addedAt`, with the undated ones first. The default order of the global lists follows it.

List a kind in `dates.track` when its file has every current item, or all the missing ones count as new. [records.ts](../src/lib/server/metadata/records.ts) then compares the global list with the records on every background refresh. New and restored items count at once; removals, new names and new badge images must last two hours, and a list that lost more than a quarter of its items is ignored. The changes show up on the site right away, and with `git.publishEmotes` or `git.publishBadges` they are also committed to the file. The date of a new item comes from `dates.emoteAdded`, then `dates.globalEmotes` or `dates.globalBadges`, then the time it was first seen.

`/emote/global` and `/badge/global` list removed items under their status filter, so they need an image. Emotes get it from `emoteImage` in the metadata, badges from `image` in the record. When the original file is gone, set `image` to a copy, or to `null` to leave the item out of the list. If no endpoint lists the badges, the records can be the list itself, as in Kick, and then every badge needs an `image`.

## Special emotes

`specialEmotes()` lists the emotes that are neither global nor of a channel and that people unlock: events, drops, Hype Trains, collectibles, or hidden ones that only work by typing their name. An emote is in one list only, so leave them out of `globalEmotes()`.

Their records are the `specials` kind, bundled as `data/special-emote-dates.json`, with the same rules as the [global records](#global-records). An emote that can no longer be earned but still works is not removed. When the provider does not answer, the page shows the records. Give each one its `type` when the name or the provider tells it: a new record keeps it, and the `type` written in the file wins. If no endpoint lists them all, return the ones you can find and add the kind to `dates.partial`, as in Kick: the records complete the list.

## Animation

`animated` on emotes, badges and paints drives the Animated row of the Info tab and the animated/static filter, which only appears when a list has both. Leave it `undefined` when unknown, never guess `false`.

1. Read it from the API whenever the API has it, requesting the field if needed (7TV `flags.animated`, Twitch `assetType`, BetterTTV `animated`).
2. Set `false` when the format can't be animated, e.g. Twitch and YouTube badges.
3. Only when the API has no flag, read it from the image with `imageAnimated(url)` or `withImageMotion(items)` from [files.ts](../src/lib/server/metadata/files.ts). Results are cached per URL and requests run in parallel, 12 at a time. Use them in channel and set lists and for the main item of a detail page, never for related items or variants.
4. List those kinds in `detectMotion`: the shared global lists of emotes, badges and paints, and `globalBadgeById` and `globalPaintById` details, fill the missing flags from the image only for providers that declare them.

## Fetch and validate

- Use `requestJson<T>(source, url)` or `requestOk` from [`http.ts`](../src/lib/server/http.ts). They apply the timeout and user agent from the config, log slow and failed requests, and share identical concurrent reads. Name the source `[Provider] Action`, e.g. `[FrankerFaceZ] Search`.
- Throw `new ProviderError(source, 404)` when the item does not exist and `new ProviderError(source, 502)` for a malformed answer. The API turns a 404 into `404 Not Found` and other provider failures into `503`. Throw `RequestError(400, …)` for invalid input before calling upstream.
- With a fallback source, try it on any failure, including a 404, and rethrow the first error if it fails too. See `getTwitchEmote` in [`twitch/emotes.server.ts`](../src/lib/providers/twitch/emotes.server.ts).
- Report an upstream rate limit as `ProviderError(source, 503)`, like `gql` in [`7tv/shared.server.ts`](../src/lib/providers/7tv/shared.server.ts). Search waits for each provider only up to a deadline, so a slow one is left out of the page instead of delaying it.

## Caching

Caching is automatic. The registry wraps every capability and hook above (except `resolveBadge`, which makes no requests) in the shared cache from [`cache.ts`](../src/lib/server/cache.ts), keyed by provider, capability and arguments. Write plain async functions and do not call the cache yourself.

- TTLs are set per capability in [`server/providers/cache.ts`](../src/lib/server/providers/cache.ts). Override one in `index.server.ts` with `cache: { searchEmotes: 60 }` (fresh seconds), or `cache: { globalBadges: false }` for data that needs no network.
- A value past its TTL is refreshed from upstream. If upstream fails or takes longer than a few seconds, the last good value is served instead (it is kept for days) and the request keeps running to update it. While upstream stays down, stale values are served at once and it is retried in the background.
- Throw on failure; never return placeholder data such as `[]` or `null` for an outage. Errors are never stored, so a throw is what lets the stale value be served.
- Only data shared beyond one capability, such as an index built from responses or a list every page reads, gets its own `cached(...)` call, with a comment saying why.
- `globalEmotes`, `globalBadges` and `globalPaints` are also kept warm in the background: a timer started by the `init` hook in [`hooks.server.ts`](../src/hooks.server.ts) checks them every minute and refetches the ones older than `cache.globalsMaxAge` (five minutes by default), one at a time, skipping lists whose upstream is down. A list that takes many requests to build, like Kick's badges, should spread them over several refreshes. Global badges stay warm in the default locale and in any other locale a visitor has cached. See [`server/providers/refresh.ts`](../src/lib/server/providers/refresh.ts).
- Channel pages leave `usage.channel` alone. If the visitor turned the usage counter on, the open tab asks `/api/channel/usage` for its provider's pages, one after another, until every emote has its count, the source runs out or `USAGE_PAGES` is reached.
- Usage hooks answer within a deadline of under two seconds. A page whose counts miss it renders without them and streams them once they arrive; the JSON API leaves them out until they are cached.

## Test

1. Add fetch cases to [`providers.test.ts`](../src/lib/server/providers/providers.test.ts): stub fetch with `responses({ host: [replies] })` and assert the parsed result, the 404 and malformed-response paths, and any fallback.
2. Add the provider's links and aliases to [`links.test.ts`](../src/lib/links.test.ts), and its order and capabilities to the registry tests in [`src/lib/providers/registry.test.ts`](../src/lib/providers/registry.test.ts) and [`src/lib/server/providers/registry.test.ts`](../src/lib/server/providers/registry.test.ts).
3. Run `pnpm test`, `pnpm check`, `pnpm lint` and `pnpm build`. The registry throws on a missing export, a duplicate ID or alias, or metadata without its capability.
4. Run `pnpm dev` and open the provider's pages and their JSON twins, e.g. `/emote/<id>/<emote>` and `/api/emote/<id>/<emote>`, plus `/api/providers`.
