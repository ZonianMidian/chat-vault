import { page } from '$app/state';

/** `page.url` stays the same when a page rewrites its own address */
export const currentUrl = (): typeof page.url => page.shallow?.url ?? page.url;
