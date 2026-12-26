import { channelUsage } from '#lib/server/api/channels.ts';
import { endpoint } from '../../endpoint';

export const GET = endpoint(({ url }) => channelUsage(url.searchParams), { maxAge: 300 });
